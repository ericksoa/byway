import { corridorWays } from './carriageways.js'
import { profiles } from './car.js'

const mix = (a, b, t) => a + (b - a) * t
const smooth = (t) => {
  t = Math.max(0, Math.min(1, t))
  return t * t * (3 - 2 * t)
}
const point = (p, w) => [p.x + p.dx * w, p.z + p.dz * w]
const sameRef = (a, b) =>
  a && b && a.toUpperCase().replace(/[ -]/g, '') === b.toUpperCase().replace(/[ -]/g, '')

// Only a directed, mapped mainline ending at the ramp's exit node can
// explain an abrupt gain of several lanes. Exclude nearby parallel decks,
// grade-separated crossings and branches with ambiguous lane allocation.
export function deckJoins(track, rows, project, low, high) {
  const ways = corridorWays(track)
  if (!ways.length || !project) return []
  const result = []
  for (let i = 1; i < rows.length; i++) {
    const road = rows[i],
      prior = rows[i - 1],
      at = road.at
    if (
      at < low - 265 ||
      at > high + 200 ||
      !road.point ||
      !road.oneway ||
      road.tunnel ||
      !['motorway', 'trunk'].includes(road.highway) ||
      !prior.highway?.endsWith('_link') ||
      prior.lanes !== 1 ||
      !prior.oneway ||
      prior.tunnel ||
      at - prior.at < 70 ||
      Math.abs(prior.until - at) > 1 ||
      !(road.lanes >= 3 && road.lanes <= 6)
    )
      continue
    let through = road.until
    for (let j = i + 1; through < at + 260 && j < rows.length; j++) {
      const next = rows[j]
      if (
        next.at - through > 1 ||
        next.lanes !== road.lanes ||
        !next.oneway ||
        next.tunnel ||
        !sameRef(next.ref, road.ref)
      )
        break
      through = next.until
    }
    if (through < at + 260) continue
    const [x, z] = project(road.point[1], road.point[0])
    const angle = (track.bearing(at + 8, 5) * Math.PI) / 180
    const candidates = []
    for (const way of ways) {
      if (
        way.id === road.id ||
        way.highway !== road.highway ||
        way.tunnel ||
        way.lanes !== road.lanes - 1 ||
        ((way.layer || 0) !== (road.layer || 0) && (!road.bridge || way.layer !== 0)) ||
        !sameRef(way.ref, road.ref) ||
        !way.line?.length
      )
        continue
      const end = way.line.at(-1)
      const [u, v] = project(end[1], end[0])
      if (Math.hypot(u - x, v - z) > 1.2) continue
      const path = []
      let distance = 0
      for (let j = way.line.length - 2; j >= 0 && distance < 185; j--) {
        const [lon, lat] = way.line[j]
        const [a, b] = project(lat, lon)
        const from = path.at(-1) || { x, z }
        const len = Math.hypot(from.x - a, from.z - b)
        if (len < 0.01) continue
        const dx = (b - from.z) / len,
          dz = (from.x - a) / len
        if (dx * Math.cos(angle) + dz * Math.sin(angle) < 0.84) break
        if (!path.length) path.push({ x, z, d: 0, dx, dz })
        distance += len
        path.push({ x: a, z: b, d: distance, dx, dz })
      }
      if (distance < 70) continue
      const entry = {
        at,
        id: way.id,
        path,
        lanes: way.lanes,
        half: (road.width || road.lanes * 3.63 + 0.64) / 2,
        length: Math.min(distance, 185, at - prior.at),
      }
      // Validate an actual split upstream, in the route's local frame.
      const [lon, lat] = track.point(at - 60)
      const [rx, rz] = project(lat, lon),
        p = upstream(entry, 60)
      const side = (p.x - rx) * p.dx + (p.z - rz) * p.dz
      if (Math.abs(side) < way.lanes * 1.8 + 2 || Math.abs(side) > 50) continue
      candidates.push({ ...entry, side: Math.sign(side) })
    }
    if (candidates.length === 1) result.push(candidates[0])
  }
  return result
}
function upstream(join, distance) {
  const nodes = join.path
  let i = 1
  while (i < nodes.length - 1 && nodes[i].d < distance) i++
  const a = nodes[i - 1],
    b = nodes[i],
    t = (distance - a.d) / (b.d - a.d)
  return { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), dx: b.dx, dz: b.dz }
}

// Stay in the ramp's outside lane through the join. The camera can then
// move toward the normal through lane without dragging the painted lines.
export function alignEntrance(s, joins) {
  s.paintOffset = s.offset
  for (const join of joins) {
    const d = s.d - join.at
    if (d < -64 || d > 260) continue
    if (d >= 0 && (!s.cs.oneway || !s.cs.freeway || s.cs.lanes !== join.lanes + 1)) continue
    // Finish the widening before the two ribbons touch. A centred smoothing
    // kernel would only have opened half of the new lanes at the junction.
    const opened = smooth((d + 64) / 60) * (1 - smooth((d - 4) / 36))
    const full = Math.max(s.half, join.half)
    s.half = Math.max(s.half, mix(1.9, full, opened))
    s.lane = mix(s.lane, (2 * full - 0.48) / (join.lanes + 1), opened)
    const edge = -join.side * (s.half - 0.24 - s.lane * 0.5)
    s.offset = mix(s.offset, edge, smooth((d + 64) / 14) * (1 - smooth((d - 48) / 212)))
    break
  }
}

// The new ribbon uses the upstream way's own cross sections until the
// shared pavement. Its inside edge then meets the ramp at a common vertex.
export function feederSections(points, city) {
  const feeds = []
  if (!city) return feeds
  const entries = new Set(points.map((p) => p.entrance).filter(Boolean))
  for (const join of entries) {
    const { side, lanes, at } = join
    const rows = []
    const last = points.find((p) => p.d >= at)
    if (!last || points[0].d > at - 68) continue
    const upstreamPoint = upstream(join, join.length)
    const delta = city.ground(upstreamPoint.x, upstreamPoint.z) + 0.12 - last.y
    const gain = Math.min(join.length * 0.054, Math.max(-join.length * 0.054, delta))
    for (const p of points) {
      const distance = at - p.d
      if (distance > join.length || p.d > last.d) continue
      const q = upstream(join, Math.max(distance, 0))
      const t = smooth((78 - distance) / 38)
      const lane = mix(3.63, p.lane, t)
      const half = lane * lanes * 0.5 + mix(0.3, 0.12, t)
      const angle = Math.atan2(mix(q.dz, p.dz, t), mix(q.dx, p.dx, t))
      const seam = mix(p.half, side * p.offset + p.lane * 0.5, t)
      const [targetX, targetZ] = point(p, side * (seam + half))
      const x = mix(q.x, targetX, t),
        z = mix(q.z, targetZ, t)
      const y = mix(last.y + (gain * distance) / join.length, p.y, t)
      const gap = side * ((x - p.x) * p.dx + (z - p.z) * p.dz) - half - seam
      const rim = point(p, side * seam)
      rows.push({
        x,
        y,
        z,
        dx: Math.cos(angle),
        dz: Math.sin(angle),
        d: p.d,
        lane,
        half,
        lanes,
        side,
        gap,
        offset: lanes % 2 ? 0 : (side * lane) / 2,
        joinAt: at,
        id: join.id,
        feeder: true,
        freeway: true,
        grade: mix(-gain / join.length, p.grade, t),
        rim: [rim[0], p.y, rim[1]],
      })
      p.rampSeam = { side, seam, gap }
    }
    if (rows.length > 1) {
      // Both streams travel toward the join. End the ramp guard before
      // the painted island, then run the trailing divider down inside it.
      // Use route metres, independent of how many map vertices land here.
      const endAt = (width) => {
        const i = rows.findIndex((r) => r.gap < width)
        return rows[Math.max(0, i - 1)].d
      }
      const guardEnd = endAt(6.5),
        dividerEnd = endAt(1.35)
      const first = points.findIndex((p) => p.d === rows[0].d)
      for (const [i, row] of rows.entries()) {
        row.dividerScale = smooth((dividerEnd - row.d) / 14)
        const seam = points[first + i].rampSeam
        seam.guard = smooth((guardEnd - row.d) / 12)
        seam.setback = 0.26 * smooth((row.d - rows[0].d) / 10) * smooth((join.at - row.d) / 10)
      }
      feeds.push(rows)
    }
  }
  return feeds
}

// A two-sided concrete section with a stepped toe and beveled cap. Use
// only space outside the lane. The last cap meets the paved nose flush.
function trailingDivider(a, b, quad, structure) {
  if (!a.dividerScale) return
  const foot = (p, d) => -p.side * (p.half + d + 0.16 * (1 - p.dividerScale))
  const profile = [
    [0.04, -0.45],
    [0.04, 0.09],
    [0.14, 0.3],
    [0.18, 0.64],
    [0.21, 0.68],
    [0.39, 0.68],
    [0.42, 0.64],
    [0.46, 0.3],
    [0.56, 0.09],
    [0.56, -0.45],
  ]
  // Bury the last edge below the grade of both shoulders.
  const height = (p, h) => (h < 0 ? h : mix(Math.min(0, p.rim[1] - p.y) - 0.03, h, p.dividerScale))
  for (let i = 1; i < profile.length; i++) {
    const [near, low] = profile[i - 1],
      [far, high] = profile[i]
    const tone = low === high ? 0.83 : high + low < 0.3 ? 0.32 : 0.56
    quad(
      a,
      b,
      structure,
      (p) => foot(p, near),
      (p) => foot(p, far),
      height(a, low),
      [tone, tone * 0.99, tone * 0.94],
      height(a, high),
      0,
      height(b, low),
      height(b, high),
    )
  }
}

export function drawFeeders({ points, quad, pavement, ink, structure, rails, white, yellow, us }) {
  for (const rows of points.feeders || []) {
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i]
      const strip = (batch, left, right, y, color, h) => quad(a, b, batch, left, right, y, color, h)
      const left = (p) => -p.half,
        right = (p) => p.half
      strip(pavement, left, right, 0, [0.4, 0.4, 0.4])
      strip(structure, left, right, -0.76, [0.23, 0.23, 0.23])
      if (a.gap < 6.5 && a.gap > 0.001) {
        const near = (p) => {
          const [x, z] = point(p, -p.side * p.half)
          return [x, p.y, z]
        }
        // Grade the paved nose between both sampled edges. Leave the narrow
        // white stripes on the adjoining wearing surfaces.
        const nose = (p, t, lift = -0.025) =>
          near(p).map((x, i) => mix(x, p.rim[i], t) + (i === 1 ? lift : 0))
        structure.quad(
          nose(a, 0),
          nose(a, 1),
          nose(b, 1),
          nose(b, 0),
          a.gap / 5,
          (b.d - a.d) / 5,
          [0.235, 0.23, 0.22],
        )
        if (a.gap > 0.65 && Math.floor(a.d / 4) !== Math.floor(b.d / 4) && b.d - a.d > 0.7) {
          const inset = a.dividerScale ? Math.min(0.66, 0.83 / a.gap) : 0.08
          rails.quad(
            nose(a, inset, 0.006),
            nose(a, inset + 0.24 / a.gap, 0.006),
            nose(b, 0.92, 0.006),
            nose(b, 0.92 - 0.24 / a.gap, 0.006),
            1,
            1,
            [1.8, 1.8, 1.72],
          )
        }
      }
      trailingDivider(a, b, quad, structure)
      for (const side of [-1, 1]) {
        const edge = (n) => (p) => side * (p.half - n)
        const split = side !== b.side
        if (!split || b.gap > 0.1 || Math.floor(a.d / 2) % 3 === 0)
          strip(ink, edge(0.25), edge(0.12), 0.021, us && side < 0 && !split ? yellow : white)
        if (split) continue
        strip(structure, edge(0), edge(0), -0.76, [0.45, 0.44, 0.42], 0.68)
        strip(structure, edge(0), edge(0.21), 0.68, [0.72, 0.71, 0.68])
        strip(rails, edge(0.21), edge(0.21), 0, [0.48, 0.47, 0.44], 0.68)
      }
      if (Math.floor(a.d / 4) % 3 === 0) {
        for (let j = 1; j < b.lanes; j++) {
          const line = (n) => (p) => p.side * (p.half - 0.24 - j * p.lane) + n
          strip(ink, line(-0.066), line(0.066), 0.021, white)
        }
      }
    }
  }
}

// Carry the two outside streams onto the joined carriageway. The car
// station is route-relative so the same vehicle remains on replay and
// across streaming boundaries.
export function enteringTraffic(feeds, d, sample) {
  const result = []
  for (const rows of feeds || []) {
    const { joinAt, side, lanes, id } = rows[0]
    if (d < joinAt - 230 || d > joinAt + 170) continue
    function position(station, j) {
      function lane(p) {
        const [x, z] = point(p, side * (p.half - 0.24 - (j + 0.5) * p.lane))
        return [x, p.y, z]
      }
      if (station >= rows.at(-1).d) return lane(sample(station))
      const i = rows.findIndex((p) => p.d >= station)
      const a = rows[i - 1],
        b = rows[i],
        t = (station - a.d) / (b.d - a.d)
      const p = lane(a),
        q = lane(b)
      return p.map((n, k) => mix(n, q[k], t))
    }
    for (let j = 0; j < Math.min(2, lanes); j++) {
      const station = joinAt + (d - joinAt) * (j ? 1.52 : 1.45) + (j ? 69 : 34)
      const opacity =
        smooth((station - rows[0].d - 4) / 22) * (1 - smooth((d - joinAt - (j ? 15 : 77)) / 38))
      if (!opacity) continue
      const [x, y, z] = position(station, j)
      const [x0, y0, z0] = position(station - 2.7, j),
        [x1, y1, z1] = position(station + 2.7, j)
      const yaw = Math.atan2(x1 - x0, z0 - z1),
        kind = j ? 'wagon' : 'sedan'
      result.push({
        id: 9000000 + (id % 100000) * 3 + j,
        kind,
        originStation: joinAt,
        tint: j ? 0x682f29 : 0xacbbc4,
        x,
        y: y + 0.021,
        z,
        station,
        index: side * (lanes - j),
        against: false,
        width: profiles[kind].width * 1.124,
        length: profiles[kind].length * 2.22,
        dx: Math.cos(yaw),
        dz: Math.sin(yaw),
        yaw,
        pitch: Math.atan2(y1 - y0, Math.hypot(x1 - x0, z1 - z0)),
        steer: 0,
        brake: 0,
        opacity,
      })
    }
  }
  return result
}
