import { bixbyBridge } from './big-sur.js'
import {
  headlandShoulder,
  surveyedBoulevard,
  railSurvey,
  safetyRail,
  tunnelSection,
  vaultedBore,
} from './headlands.js'
import { prepareBulbs, drawBulbs } from './turnaround.js'
import { footway } from './curb-returns.js'
import { arrivalDeck } from './terminal.js'
import { isTransitCenter } from './transit-center.js'
import { trackFinish } from './track-reservations.js'
import { regionAt } from './regions.js'
import { oppositeSections, drawOpposite } from './carriageways.js'
import { feederSections, drawFeeders } from './deck-approaches.js'
import { embedTracks, cableDivider } from './railways.js'
import { parkingWidth, parkingApron } from './parking.js'
import { crookedStreet } from './lombard.js'
import { wallShade } from './terrain.js'
import { rampGeometry, planRamps } from './ramps.js'
import { Float32BufferAttribute } from 'three'
import { addLights } from './lighting.js'
const grey = (n) => [n, n, n]
export const pos = (p, w, y = 0) => [p.x + p.dx * w, p.y + y, p.z + p.dz * w]

// The renderer and building-clearance pass must use identical stations.
export function roadPoints(track, sample, d, options) {
  const points = []
  // Keep the regular two-metre grid for lane paint, lights and barriers,
  // and retain all mapped vertices. Add a section between them only when
  // the outside rail would visibly facet through a bend. The decision
  // depends on adjacent stations, independent of the rebuild position.
  for (const at of track.stations(d - 315, d + 890, 2)) {
    const b = sample(at)
    const a = points.at(-1)
    if (a && b.d - a.d > 1 && a.dx * b.dx + a.dz * b.dz < 0.99985) {
      points.push(sample((a.d + b.d) / 2))
    }
    points.push(b)
  }
  prepareBulbs(points, track, sample)
  // Both the active ribbon and the next district's worker use the same ramp sections.
  if (options) points.ramps = planRamps({ ...options, sample, d })
  if (options?.project) oppositeSections(track, points, options.project, options.city)
  if (options?.city) points.feeders = feederSections(points, options.city)
  return points
}

// Index the occupied pavement, not the entire block. At tight turns the
// inside edge can meet an adjacent segment farther along the route. Check
// vertical clearance too, especially where ramps pass under another deck.
export function shoulderClearance(points) {
  const cells = new Map(),
    cell = (v) => Math.floor(v / 16),
    key = (x, z) => x * 65536 + z
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    if (a.omitStroke) continue
    const width = Math.max(a.half, b.half) + 1
    const x0 = cell(Math.min(a.x, b.x) - width),
      x1 = cell(Math.max(a.x, b.x) + width)
    const z0 = cell(Math.min(a.z, b.z) - width),
      z1 = cell(Math.max(a.z, b.z) + width)
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const id = key(x, z)
        if (!cells.has(id)) cells.set(id, [])
        cells.get(id).push(i)
      }
  }
  return (p, offset, radius = 0, height = 1) => {
    const x = p.x + p.dx * offset,
      z = p.z + p.dz * offset
    const candidates = cells.get(key(cell(x), cell(z)))
    if (!candidates) return true
    for (const i of candidates) {
      const a = points[i - 1],
        b = points[i]
      const dx = b.x - a.x,
        dz = b.z - a.z
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
      const dy = a.y + (b.y - a.y) * t - p.y
      if (dy > height + 1 || dy < -3) continue
      // Quantized approach bends can put the next turn less than two
      // meters away. Only exempt the immediate edge's numerical tolerance.
      const local = Math.abs(a.d + (b.d - a.d) * t - p.d) < 2
      const width = a.half + t * (b.half - a.half) + radius - (local ? 0.08 : 0)
      if ((a.x + t * dx - x) ** 2 + (a.z + t * dz - z) ** 2 < width * width) return false
    }
    return true
  }
}

// Faded stretches remain fixed on the road when a neighborhood is rebuilt.
function wear(d) {
  return 0.87 + 0.07 * Math.sin(d * 0.37) + 0.045 * Math.cos(d * 2.21) + 0.03 * Math.sin(d * 0.019)
}
function marker(batch, p, offset, yellow) {
  const shell = yellow ? [1, 0.64, 0.12] : [0.92, 0.91, 0.84]
  const lens = yellow ? [3.9, 2.25, 0.31] : [3.3, 3.3, 3.15]
  function point(x, f, y) {
    const w = offset + x
    return [p.x + p.dx * w + p.dz * f, p.y + f * p.grade + y, p.z + p.dz * w - p.dx * f]
  }
  // Low trapezoid, with a beveled reflector facing each approach.
  const a = point(-0.057, -0.055, 0.012),
    b = point(0.057, -0.055, 0.012)
  const c = point(0.057, 0.055, 0.012),
    d = point(-0.057, 0.055, 0.012)
  const e = point(-0.043, -0.027, 0.039),
    f = point(0.043, -0.027, 0.039)
  const g = point(0.043, 0.027, 0.039),
    h = point(-0.043, 0.027, 0.039)
  batch.quad(e, f, g, h, 1, 1, shell)
  batch.quad(a, b, f, e, 1, 1, lens)
  batch.quad(b, c, g, f, 1, 1, shell)
  batch.quad(c, d, h, g, 1, 1, lens)
  batch.quad(d, a, e, h, 1, 1, shell)
}

// Index segments, including the interior of a long unsplit cross street.
// A route interval is at most two metres, so its midpoint and the nearest
// indexed sample of an intersecting road are always in neighbouring cells.
const roadNodes = new WeakMap()
const sidewalkSamples = new WeakMap()
function armLookup(city) {
  if (roadNodes.has(city)) return roadNodes.get(city)
  const grid = new Map()
  const key = (x, z) => Math.floor(x / 24) * 65536 + Math.floor(z / 24)
  for (const road of city.roads) {
    if (road.path || road.brunnel || road.bridge || road.tunnel || road.width < 2.5) continue
    for (let i = 1; i < road.line.length; i++) {
      const [x, z] = road.line[i - 1]
      const dx = road.line[i][0] - x,
        dz = road.line[i][1] - z
      const length = Math.hypot(dx, dz)
      if (length < 0.01) continue
      const edge = { road, i, x, z, dx, dz, length }
      const steps = Math.ceil(length / 16)
      let previous
      for (let j = 0; j <= steps; j++) {
        const cell = key(x + (dx * j) / steps, z + (dz * j) / steps)
        if (cell === previous) continue
        previous = cell
        if (!grid.has(cell)) grid.set(cell, [])
        grid.get(cell).push(edge)
      }
    }
  }
  // Most successive samples lie in the same cell.
  let lastCell, result
  const near = (x, z) => {
    const cell = key(x, z)
    if (cell === lastCell) return result
    lastCell = cell
    result = new Set()
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const edges = grid.get(cell + i * 65536 + j)
        if (edges) for (const edge of edges) result.add(edge)
      }
    return result
  }
  roadNodes.set(city, near)
  return near
}

function atGrade(p, city) {
  return !(
    (p.freeway && !surveyedBoulevard(p.row)) ||
    p.bay ||
    p.gate ||
    p.row?.bridge ||
    p.row?.tunnel ||
    p.row?.highway?.endsWith('_link') ||
    Math.abs(p.y - city.ground(p.x, p.z)) > 2.25
  )
}

// A whole tile can contain a village even when the roadside is an open
// bluff. Infer a sidewalk only where the immediate verge supports it.
// Explicit sidewalk tags always have priority over the vegetation layer.
export function naturalVerge(city, p, side) {
  // The Richardson Grove plan shows an open two-lane forest shoulder.
  // Do not extend that treatment to the Durphy Creek crossing itself.
  if (p.row?.id === 965697081 && !p.row.bridge && !p.row.sidewalk) return true
  // The Whalers Cove approach has an uncurbed dirt verge. Use it in
  // place of a generated sidewalk and its evenly spaced city lamps.
  if (p.row?.id === 10464782 && p.row.highway === 'service' && !p.row.sidewalk) return true
  const pixels = city?.districtGrid
  if (!pixels?.habitat || p.row?.sidewalk) return false
  // These two Scenic Road ways border the separated Carmel Beach path.
  if ([244898135, 10467676].includes(p.row?.id)) return true
  const [x, , z] = pos(p, side * (p.half + 12))
  const i = Math.round((x - pixels.x0) / pixels.step)
  const j = Math.round((z - pixels.z0) / pixels.step)
  if (i < 0 || j < 0 || i >= pixels.size || j >= pixels.size) return false
  const kind = pixels.habitat[i + j * pixels.size]
  if (kind === 255) return false
  if (p.row?.ref === 'CA-1' && p.row.highway === 'primary' && !p.row.oneway) return true
  if (p.row?.name === '17 Mile Drive') return true
  return (
    (kind & 15) !== 0 && ['primary', 'secondary', 'tertiary', 'unclassified'].includes(p.row?.highway)
  )
}

// OSM sidewalk sides follow the mapped way direction.
export function curbSide(row, side) {
  if (row?.sidewalk === 'no' || row?.sidewalk === 'separate') return false
  if (row?.sidewalk === 'left' || row?.sidewalk === 'right') {
    const mapped = (row.sidewalk === 'left' ? -1 : 1) * (row.dir === 'backward' ? -1 : 1)
    return side === mapped
  }
  // The public access lane and circular arrival pavement at Vista House
  // share an apron. Its steps and curbs are part of the landmark.
  return !(row?.highway === 'service' && [145892558, 151181905].includes(row.id))
}

// Look along the nearby mapped road even at rounded corners. Keep explicit
// lane markings and route shields ahead of a low-speed street estimate.
export function unmarkedStreet(row, point, city) {
  if (row?.markings) return row.markings === 'no'
  if (point.freeway || point.lanes > 2 || row?.ref) return false
  if (row) return ['residential', 'living_street', 'service'].includes(row.highway)
  if (!city?.tiled || !city.roads?.length) return false
  let distance = 2.5,
    local = false
  for (const s of armLookup(city)(point.x, point.z)) {
    if (Math.abs(s.dx * point.dz - s.dz * point.dx) < 0.56 * s.length) continue
    const t = Math.min(
      1,
      Math.max(0, ((point.x - s.x) * s.dx + (point.z - s.z) * s.dz) / (s.length * s.length)),
    )
    const gap = Math.hypot(point.x - s.x - t * s.dx, point.z - s.z - t * s.dz)
    if (gap < distance) {
      distance = gap
      local = ['minor', 'service', 'residential', 'living_street'].includes(s.road.class)
    }
  }
  return local
}

export function junctionArms(city, points, sample) {
  if (!city?.roads?.length) return []
  const nearby = armLookup(city)
  const arms = []
  for (let n = 1; n < points.length; n++) {
    const a = points[n - 1],
      b = points[n]
    const ux = b.x - a.x,
      uz = b.z - a.z,
      len = Math.hypot(ux, uz)
    if (len < 0.01) continue
    for (const { road, i, x, z, dx, dz, length } of nearby((a.x + b.x) / 2, (a.z + b.z) / 2)) {
      const det = ux * dz - uz * dx
      if (Math.abs(det) < 0.3 * len * length) continue
      const t = ((x - a.x) * dz - (z - a.z) * dx) / det
      // OSRM rounds the route to six decimal places. A mapped node
      // can be a few centimetres beyond the vertex at a turn.
      if (t * len < -0.15 || (t - 1) * len > 0.15) continue
      const v = ((x - a.x) * uz - (z - a.z) * ux) / det
      // Permit a small endpoint gap between a quantized tile and OSRM.
      // Never extend an interior bend or a parallel road toward the route.
      if (-v * length > (i === 1 ? 1.25 : 0.15)) continue
      if ((v - 1) * length > (i === road.line.length - 1 ? 1.25 : 0.15)) continue
      const p = sample(a.d + t * (b.d - a.d))
      if (!atGrade(p, city) || Number(road.layer || 0) !== Number(p.row?.layer || 0)) continue
      branch: for (const step of [-1, 1]) {
        // Follow a split approach past its short final segments. A stub
        // entirely inside the carriageway cannot interrupt the footway.
        let j = step === 1 ? i : i - 1
        let vx, vz, distance
        while (road.line[j]) {
          vx = road.line[j][0] - p.x
          vz = road.line[j][1] - p.z
          distance = Math.hypot(vx, vz)
          if (distance >= p.half + 3) break
          // A chain of short segments may be the bend we are driving.
          // Check its first real vertex before replacing it with a chord.
          if (distance > 1)
            for (const direction of [-1, 1]) {
              const q = sample(p.d + direction * distance)
              if (Math.hypot(q.x - p.x - vx, q.z - p.z - vz) < 0.65) continue branch
            }
          j += step
        }
        const lateral = vx * p.dx + vz * p.dz
        if (Math.abs(lateral) < p.half + 0.1) continue
        const side = Math.sign(lateral),
          across = Math.abs(lateral) / distance
        if (across < 0.32) continue
        const xDir = vx / distance,
          zDir = vz / distance
        // The route may itself turn sharply at the intersection. Reject
        // an arm that carries the driver into or out of that turn.
        const look = Math.min(distance, p.half + 6)
        const follows = (direction) => {
          const q = sample(p.d + direction * look)
          return Math.hypot(q.x - p.x - look * xDir, q.z - p.z - look * zDir) < 1.8
        }
        if (follows(-1) || follows(1)) continue
        const center = p.d + (p.half * (xDir * p.dz - zDir * p.dx)) / across
        const radius = Math.min(9, (+road.width || 6) / 2) / across
        // The two map tiles or adjacent route intervals can yield the
        // same arm. Distinct forks on one side retain separate bearings.
        if (
          arms.some(
            (arm) =>
              arm.side === side &&
              Math.abs(arm.center - center) < 1.5 &&
              arm.x * xDir + arm.z * zDir > 0.96,
          )
        )
          continue
        arms.push({ p, center, radius, side, across, x: xDir, z: zDir })
      }
    }
  }
  return arms
}

// Slope the paint along the roadbed. A supplied crossing bearing gives
// the angle of a skew crossing; the fallback is perpendicular to traffic.
export function crossingLayout(event, p) {
  const angle = (event.bearing * Math.PI) / 180
  const skew = Number.isFinite(angle)
    ? Math.max(-0.68, Math.min(0.68, Math.tan(p.dir + Math.PI / 2 - angle)))
    : 0
  const half = Math.min(4.5, (event.width || 3.15) * 0.5)
  const stripeCount = Math.max(
    2,
    Math.round(((p.half - 0.4) * 2) / (event.pattern === 'zebra:paired' ? 1.35 : 0.91)),
  )
  return { at: event.at, pattern: event.pattern, skew, half, stripeCount }
}

export function roadRibbon({
  Batch,
  exporting = false,
  parking,
  records,
  furniture,
  group,
  track,
  sample,
  signs,
  events,
  project,
  extra,
  d,
  materials,
  city,
  route,
}) {
  const { asphalt, paint, solid, trim, concrete } = materials
  const pavement = new Batch(),
    ink = new Batch(),
    rails = new Batch(),
    curb = new Batch(),
    walk = new Batch(),
    structure = new Batch()
  const tracks = new Batch()
  const transit = isTransitCenter(city)
  const lights = [],
    asphaltInfo = [],
    paintInfo = []
  function attributes(batch, a, b, sideCond) {
    const array = batch === ink ? paintInfo : asphaltInfo
    const v = (p, x) =>
      array.push(p.half, p.paintOffset ?? p.offset, p.lane, batch === ink ? x : sideCond)
    v(a, -1)
    v(a, 1)
    v(b, 1)
    v(b, 1)
    v(b, -1)
    v(a, -1)
  }
  const region = regionAt(...track.point(d))
  const us = region
    ? region.startsWith('US-')
    : city?.id?.startsWith('us/') || /United States/.test(route.from.detail || '')
  const points = roadPoints(track, sample, d, { events, city, extra, project })
  const clear = shoulderClearance(points)
  // The arch, piers, relief joints and single open railing system replace
  // the ordinary bridge supports, even on a route that doubles back.
  bixbyBridge(
    points,
    structure,
    curb,
    points.some((p) => p.bixby != null && Math.abs(p.d - d) < 440),
  )
  const survey = railSurvey(project)
  const brick = crookedStreet({ Batch, group, materials, points, clear, pos, sample })
  signs.draw(d, sample(d).half)
  // Use the actual offset and station at BOTH ends of each band. A constant
  // quad width reset the asphalt UVs at every join through a lane taper.
  function quad(a, b, batch, near, far, h, tone, high = h, kind = 0, h2 = h, high2 = high) {
    if (batch === pavement || batch === ink) attributes(batch, a, b, kind)
    const al = near(a),
      ar = far(a),
      bl = near(b),
      br = far(b)
    const p = pos(a, al, h),
      q = pos(a, ar, high),
      r = pos(b, br, high2),
      s = pos(b, bl, h2)
    const ca = batch === ink ? tone.map((c) => c * wear(a.d)) : tone
    const cb = batch === ink ? tone.map((c) => c * wear(b.d)) : tone
    // On a vertical curb use height as the other UV axis.
    const v = ar === al && br === bl ? high - h : 0
    batch.vertex(p, al / 6, a.d / 6, ca)
    batch.vertex(q, (ar + v) / 6, a.d / 6, ca)
    batch.vertex(r, (br + v) / 6, b.d / 6, cb)
    batch.vertex(r, (br + v) / 6, b.d / 6, cb)
    batch.vertex(s, bl / 6, b.d / 6, cb)
    batch.vertex(p, al / 6, a.d / 6, ca)
  }
  const left = (p) => -p.half,
    right = (p) => p.half
  const yellow = [2.4, 1.29, 0.11],
    white = grey(2.58)
  // The route starts under the center of the vehicle. Extend only the
  // pavement under the remaining chassis and the near camera frustum.
  // The path, lane markings, and the station of every feature stay unchanged.
  function apron(at, distance) {
    const end = {
      ...at,
      x: at.x + at.dz * distance,
      z: at.z - at.dx * distance,
      y: at.y + at.grade * distance,
      d: at.d + distance,
    }
    // Only meet an actual continuation of the same street. The map may
    // end at a cul-de-sac, a T-junction or a private driveway.
    if (
      !city?.roads?.some(({ line, brunnel }) => {
        if (brunnel === 'tunnel') return false
        for (let i = 1; i < line.length; i++) {
          const [x, z] = line[i - 1],
            dx = line[i][0] - x,
            dz = line[i][1] - z
          const size = dx * dx + dz * dz
          if (size < 0.01 || Math.abs(dx * at.dz - dz * at.dx) < 0.94 * Math.sqrt(size)) continue
          const t = Math.min(1, Math.max(0, ((end.x - x) * dx + (end.z - z) * dz) / size))
          if (Math.hypot(x + t * dx - end.x, z + t * dz - end.z) < 1.4) return true
        }
        return false
      })
    ) {
      // With no continuation the pose is exactly on the edge. Rounding
      // the two endpoints to Float32 can leave the driver a few nanometres
      // outside it. Seal only that boundary, without extending the street.
      const seam = Math.sign(distance) * 0.002
      // Move the edge of the existing pavement quad. Its texture station,
      // material and the centerline all stay tied to the measured span.
      return { ...at, x: at.x + at.dz * seam, z: at.z - at.dx * seam, y: at.y + at.grade * seam }
    }
    const deck = at.bay || /^concrete/.test(at.row?.surface)
    const a = distance < 0 ? end : at,
      b = distance < 0 ? at : end
    quad(a, b, pavement, left, right, 0, grey(deck ? 0.61 : 0.4), 0, deck ? 2 : at.freeway ? 0 : 1)
  }
  const startEdge = points[0]?.d === 0 && !points[0].omitStroke && apron(points[0], -5.25)
  const endEdge = points.at(-1)?.d === track.distance && apron(points.at(-1), 3)
  const openRamp = rampGeometry({
    drawn: points.ramps,
    events,
    project,
    sample,
    city,
    extra,
    d,
    pavement,
    ink,
    asphaltInfo,
    paintInfo,
  })
  const first = points[0]?.d || 0,
    last = points.at(-1)?.d || 0
  const crossings = (signs.crossingPaint?.(first, last) || []).map((e) =>
    crossingLayout(e, sample(e.at)),
  )
  const junctions = signs.junctions?.(first, last) || []
  const controls = junctions.filter((e) => e.type === 'signal' || e.type === 'stop')
  const junctionWindows = []
  function junctionAt(arm) {
    const { p, center, radius, across } = arm
    // Avoid inferring intersecting streets from the Lombard hairpins.
    if (brick?.(p, p)) return
    const left = Math.max(first, center - radius),
      right = Math.min(last, center + radius)
    if (right - left < 0.01) return
    // The stop line is set back farther at a signal. Keep that setback
    // on the mapped approach only, including divided boulevards.
    const signal = controls.some((e) => e.type === 'signal' && Math.abs(e.at - p.d) < 1.7)
    // The opening moves along the driving direction as it crosses the
    // 2.65 m walk. Clear both the curb and the far edge on a skew street.
    const shift = (2.65 * (arm.x * p.dz - arm.z * p.dx)) / across
    junctionWindows.push({
      at: center + shift / 2,
      extent: Math.max(radius + 0.5, signal ? 7 : 0) + Math.abs(shift / 2),
      side: arm.side,
    })
    function corner(along, dist) {
      const q = sample(along)
      const [x, , z] = pos(q, arm.side * q.half)
      const u = x + dist * arm.x,
        v = z + dist * arm.z
      return [u, dist ? city.ground(u, v) - 0.105 : q.y - 0.018, v]
    }
    const count = Math.ceil(radius)
    for (let i = 0; i < count; i++) {
      const lo = left + ((right - left) * i) / count
      const hi = lo + (right - left) / count
      const depth = 3.6 / across
      pavement.quad(
        corner(lo, 0),
        corner(hi, 0),
        corner(hi, depth),
        corner(lo, depth),
        (hi - lo) / 6,
        depth / 6,
        grey(0.46),
      )
      for (let j = 0; j < 6; j++) asphaltInfo.push(0, 0, 0, 0)
    }
  }
  for (const arm of junctionArms(city, points, sample)) junctionAt(arm)
  // Prefer the observed sides. With no road inventory, preserve the signal
  // setback on both sides so a tiny sidewalk island cannot block a junction.
  for (const event of junctions) {
    if (event.type !== 'signal' || !city) continue
    const p = sample(event.at)
    if (atGrade(p, city) && !brick?.(p, p)) {
      if (city.roads?.length) junctionWindows.push({ at: p.d, extent: 7 })
      else for (const side of [-1, 1]) junctionWindows.push({ at: p.d, extent: 7, side })
    }
  }

  // Coordinates local to the crossing, in meters. The local road frame is
  // used only for the paint, never to smooth the mapped asphalt centerline.
  for (const c of crossings) {
    const p = sample(c.at)
    if (p.bay || p.row?.highway === 'motorway') continue
    const margin = Math.max(0.38, p.half * 0.07)
    const edge = p.half - margin
    const corner = (x, y) => {
      const s = Math.min(last, Math.max(first, p.d + y + c.skew * x))
      // Interpolate on the same pairs of vertices as the asphalt. On a
      // tight curve the ideal centerline can be above or below its triangles.
      let i = 0,
        j = points.length - 1
      while (j - i > 1) {
        const mid = (j + i) >> 1
        if (points[mid].d <= s) i = mid
        else j = mid
      }
      const a = points[i],
        b = points[j],
        t = (s - a.d) / (b.d - a.d || 1)
      const blend = (k) => a[k] + t * (b[k] - a[k])
      const q = {
        x: blend('x'),
        y: blend('y'),
        z: blend('z'),
        dx: blend('dx'),
        dz: blend('dz'),
        lane: blend('lane'),
        offset: blend('offset'),
        half: blend('half'),
      }
      const w = (x * q.half) / p.half
      const point = pos(q, w, 0.028)
      return { s, w, q, point }
    }
    function mark(x0, x1, y0, y1) {
      const a = corner(x0, y0),
        b = corner(x1, y0),
        f = corner(x1, y1),
        g = corner(x0, y1)
      const put = (m, edge) => {
        ink.vertex(m.point, m.w / 6, m.s / 6, white)
        paintInfo.push(m.q.half, m.q.offset, m.q.lane, edge)
      }
      put(a, -1)
      put(b, 1)
      put(f, 1)
      put(f, 1)
      put(g, -1)
      put(a, -1)
    }
    const lines = c.pattern === 'lines' || c.pattern === 'ladder'
    if (lines)
      for (const end of [-c.half, c.half]) {
        // Divide long transverse stripes into spans no larger than a lane.
        const n = Math.ceil(p.half)
        for (let i = 0; i < n; i++)
          mark(edge * ((2 * i) / n - 1), edge * ((2 * (i + 1)) / n - 1), end - 0.101, end + 0.101)
      }
    if (c.pattern === 'lines') continue
    const n = c.stripeCount,
      step = (edge * 2) / n
    const y = c.half - (lines ? 0.11 : 0)
    for (let i = 0; i < n; i++) {
      const x = -edge + (i + 0.5) * step
      if (c.pattern === 'zebra:paired') {
        for (const dx of [-0.205, 0.205]) mark(x + dx - 0.117, x + dx + 0.117, -y, y)
      } else mark(x - step * 0.253, x + step * 0.253, -y, y)
    }
  }

  // Smooth the curb into each verified crossing. Both neighboring strips
  // share the exact height at a joint, including on sloping streets.
  function curbHeight(at) {
    let h = 0.143
    for (const w of crossings) {
      const dist = Math.abs(at - w.at) - w.half
      h = Math.min(h, 0.025 + 0.118 * Math.max(0, Math.min(1, dist / 1.75)))
    }
    return h
  }

  const stops = []
  for (const event of controls) {
    const crossing = crossings.findLast((e) => e.at < event.at && e.at > event.at - 18)
    const at = crossing
      ? crossing.at - crossing.half - 1.31
      : event.at - (event.type === 'signal' ? 7.7 : 1.25)
    if (at < first || stops.some((s) => Math.abs(s - at) < 3)) continue
    const p = sample(at)
    if (p.bay || p.row?.highway === 'motorway' || p.row?.tunnel) continue
    const start = (q) => (q.oneway || q.left ? -q.half + 0.35 : q.divider)
    const stop = (q) => (q.oneway || !q.left ? q.half - 0.35 : q.divider)
    quad(p, sample(at + 0.39), ink, start, stop, 0.03, white)
    stops.push(at)
  }

  const slots = parking?.build({
    city,
    records,
    furniture,
    points,
    sample,
    d,
    clear,
    junctions: junctionWindows,
    crossings,
    stops,
  })
  if (slots?.length) points.parking = slots
  const opening = (at) =>
    junctionWindows.some((w) => Math.abs(at - w.at) < w.extent) ||
    crossings.some((w) => Math.abs(at - w.at) < w.half + 1.5)
  // Keep the median connected to the two independently sampled surfaces.
  // Lower it through crossing streets and close the exposed curb returns.
  function medianStrip(a, b) {
    const edge = (p, far, lift) => {
      if (far) return pos(p.paired, p.direction * p.paired.half, lift)
      return pos(p, -p.direction * p.half, lift)
    }
    const height = (p) => (opening(p.d) ? 0 : 0.125)
    const u = height(a),
      v = height(b)
    const near = (p, h) => edge(p, false, h),
      far = (p, h) => edge(p, true, h)
    const width = Math.max(0.1, b.paired.separation - b.half - b.paired.half)
    const span = (b.d - a.d) / 6
    if (!u && !v) {
      pavement.quad(near(a, 0), far(a, 0), far(b, 0), near(b, 0), width / 6, span, grey(0.4))
      for (let i = 0; i < 6; i++) asphaltInfo.push(0, 0, 0, 0)
      return
    }
    for (const rail of [near, far])
      curb.quad(rail(a, -0.34), rail(b, -0.34), rail(b, v), rail(a, u), span, 0.1, grey(0.46))
    const rim = (p, t, h) => {
      const target = far(p, h)
      return near(p, h).map((x, i) => x + (target[i] - x) * t)
    }
    const lip = Math.min(0.32, 0.21 / width)
    for (const [lo, hi, tone] of [
      [0, lip, 0.86],
      [lip, 1 - lip, 0.49],
      [1 - lip, 1, 0.86],
    ])
      walk.quad(
        rim(a, lo, u),
        rim(a, hi, u),
        rim(b, hi, v),
        rim(b, lo, v),
        (width * (hi - lo)) / 6,
        span,
        grey(tone),
      )
  }
  // Road intervals can be interrupted by junctions, parking tapers and
  // nearby road arms. Build each connected sidewalk as one run so that
  // its end faces can close against both the road and the lower DEM.
  const sidewalks = [[], []]
  function streetLamp(b, edge, side, crossing) {
    if (
      !crossing &&
      b.row?.lit !== 'no' &&
      (b.row?.lit === 'yes' || !naturalVerge(city, b, side)) &&
      !city?.coveredWays?.has(b.row?.id) &&
      b.d % 38 === 0 &&
      (b.half >= 4 || side === (b.paired ? b.direction : 1)) &&
      clear(b, edge(b) + 0.62 * side, 0.26, 8)
    ) {
      const [x, y, z] = pos(b, edge(b) + 0.62 * side)
      lights.push({ x, y, z, dx: b.dx, dz: b.dz, side, grade: b.grade, p: b })
    }
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    if (a.omitStroke || b.d - a.d < 0.00001 || brick?.(a, b)) continue
    const strip = (batch, near, far, h, color, high) => quad(a, b, batch, near, far, h, color, high)
    const bay = b.bay,
      row = b.row
    const bixby = a.bixby != null || b.bixby != null
    const bridge =
      bixby ||
      bay ||
      b.gate ||
      row?.bridge ||
      (city && !b.highwayFit && b.y - city.ground(b.x, b.z) > 2.25)
    const mid = (a.d + b.d) * 0.5
    const junction = !bay && junctionWindows.find((w) => Math.abs(mid - w.at) < w.extent)
    const crossing = crossings.some(
      (w) => Math.abs(mid - w.at) < w.half + 0.9 + Math.abs(w.skew) * a.half,
    )
    const stop = stops.some((at) => mid > at - 0.52 && mid < at + 2.5)
    const boulevard = surveyedBoulevard(row)
    const forestShoulder = row?.id === 965697081 && !row.oneway && !row.bridge
    const hasRail =
      (b.freeway && !boulevard && !crossing && !forestShoulder) ||
      bridge ||
      row?.highway?.endsWith('_link')
    const country = headlandShoulder(row)
    const street =
      city &&
      !country &&
      !row?.tunnel &&
      (!b.freeway || boulevard) &&
      !hasRail &&
      (!city.tiled || city.buildings.length > 15)
    // The matching landmark owns the full opening, including the soffit.
    const tunnel = row?.tunnel && !bay && !(transit && row.id === 175507524)
    const deck = bixby || bay || a.row?.surface === 'concrete' || a.row?.surface === 'concrete:plates'
    const joined = b.rampSeam
    const paired = a.paired && b.paired && a.paired.direction === b.paired.direction
    if (paired) medianStrip(a, b)
    const boundary = (p, side) =>
      joined && p.rampSeam?.side === side ? side * p.rampSeam.seam : side * p.half
    const roadStart = pavement.p.length
    quad(
      i === 1 && startEdge ? startEdge : a,
      i === points.length - 1 && endEdge ? endEdge : b,
      pavement,
      (p) => boundary(p, -1),
      (p) => boundary(p, 1),
      0,
      grey(deck ? 0.61 : 0.4),
      0,
      a.row?.surface === 'paving_stones'
        ? 3
        : a.row?.surface === 'sett'
          ? 4
          : deck
            ? 2
            : street && !junction
              ? 1
              : 0,
    )
    if (materials.railSteel && !bridge && !tunnel && !b.freeway && city?.tramways?.size)
      embedTracks(tracks, pavement.p.slice(roadStart), city.tramways, trackFinish.get(row?.id))
    if (bridge && !bay && !b.gate && !bixby) {
      strip(structure, left, right, -0.72, grey(0.18))
      if (b.d % 36 === 0) {
        structure.quad(
          pos(b, -1.3, -b.y - 2),
          pos(b, 1.3, -b.y - 2),
          pos(b, 1.3, -0.7),
          pos(b, -1.3, -0.7),
          1,
          1,
          grey(0.21),
        )
      }
    }
    const section = tunnel && tunnelSection(row)
    if (section) vaultedBore({ a, b, section, structure, rails, curb, ink, quad, web: !exporting })
    else if (tunnel) strip(structure, left, right, 6.2, grey(0.14))
    if (street) {
      // Exposed shoulders at intersections otherwise have no thickness
      // between the driving surface and the lower cross-street triangles.
      for (const sign of [-1, 1]) {
        if (paired && sign === -b.direction) continue
        const border = (p) => sign * (p.half + parkingWidth(slots, p.d, sign) - 0.004)
        strip(curb, border, border, -0.002, grey(0.19), -0.85)
        if (paired && junction)
          strip(pavement, border, (p) => border(p) + sign * 2.65, -0.01, grey(0.39), -0.035)
      }
    }
    if (junction && !street) continue
    // Index stripes relative to the driver's lane rather than always
    // recounting from the left edge. At a merge the surviving lane lines
    // stay connected and the extra stripe ends as the shoulder closes.
    const dashed = Math.floor(a.d / 4) % 3 === 0
    const plain =
      unmarkedStreet(row, b, city) ||
      (!row &&
        b.lanes <= 2 &&
        !b.freeway &&
        unmarkedStreet(a.row, a, city) &&
        unmarkedStreet(points[i + 1]?.row, points[i + 1] || b, city))
    const raised = !plain && us && b.lanes > 1 && b.d % 12 === 8
    const usable = (p) => p.half - 0.58
    const median =
      !b.oneway && b.lanes > 1 && Math.abs(a.divider) < usable(a) && Math.abs(b.divider) < usable(b)
    if (!plain && !junction && median && !crossing && !stop) {
      const dividerA = cableDivider(a, city?.tramways)
      const dividerB = cableDivider(b, city?.tramways)
      const centerLine = (p) => (p === a ? dividerA : dividerB)
      if (us) {
        for (const s of [-1, 1])
          strip(
            ink,
            (p) => centerLine(p) + s * 0.06,
            (p) => centerLine(p) + s * 0.18,
            0.022,
            yellow,
          )
        if (raised) marker(curb, b, dividerB, true)
      } else if (Math.floor(a.d / 4) % 2 === 0)
        strip(
          ink,
          (p) => p.divider - 0.07,
          (p) => p.divider + 0.07,
          0.022,
          white,
        )
    }
    // Use short dotted lead-ins on a narrowing or opening outer lane.
    // The paint reaches a fine tip before the continuous shoulder line.
    const dotted = Math.floor(a.d / 2) % 3 === 0
    if (
      !joined &&
      !junction &&
      Math.abs(b.bedShift || 0) < 0.05 &&
      !plain &&
      (dashed || dotted || raised) &&
      !crossing &&
      !stop
    ) {
      const reach = (p) => (p.half + Math.abs(p.paintOffset ?? p.offset)) / p.lane
      const count = Math.ceil(Math.max(reach(a), reach(b)))
      for (let lane = -count; lane < count; lane++) {
        if (median && lane === (b.left ? 0 : -1)) continue
        const offset = (p) => (p.paintOffset ?? p.offset) + (lane + 0.5) * p.lane
        const space = (p) => (p.half - 0.36 - Math.abs(offset(p))) / p.lane
        const roomA = space(a),
          roomB = space(b)
        if (Math.max(roomA, roomB) <= 0) continue
        const width = (room) => {
          const t = Math.max(0, Math.min(1, room / 0.54))
          return 0.066 * t * t * (3 - 2 * t)
        }
        const mark = (p) => Math.sign(offset(p)) * Math.min(Math.abs(offset(p)), p.half - 0.36)
        const narrow = Math.min(roomA, roomB) < 0.76
        if (narrow ? dotted : dashed)
          strip(
            ink,
            (p) => mark(p) - width(p === a ? roomA : roomB),
            (p) => mark(p) + width(p === a ? roomA : roomB),
            0.02,
            white,
          )
        if (raised && roomB >= 0.6) marker(curb, b, offset(b), false)
      }
    }
    for (const side of [-1, 1]) {
      if (paired && side === -b.direction) continue
      if (junction && junctionWindows.some((w) => w.side === side && Math.abs(mid - w.at) < w.extent))
        continue
      if (joined?.side === side && joined.gap < 0.1) continue
      const inside = (p) => boundary(p, side)
      const edge = (p) => inside(p) + side * parkingWidth(slots, p.d, side)
      if (edge(a) !== inside(a) || edge(b) !== inside(b)) strip(pavement, inside, edge, 0, grey(0.325))
      const line = (n) => (p) => edge(p) + n * side
      const exit = openRamp(mid, side)
      if (
        !junction &&
        !plain &&
        (hasRail || b.lanes > 1) &&
        !crossing &&
        !stop &&
        (!exit || Math.floor(mid / 2) % 3 === 0)
      ) {
        // Follow the through lane past a parking taper. On the Golden Gate
        // clear the movable barrier and match the opposite deck stripe.
        const setback = b.gate && side < 0 ? 0.25 : 0.125
        strip(
          ink,
          (p) => inside(p) - side * (setback + 0.135),
          (p) => inside(p) - side * setback,
          0.019,
          b.oneway && side < 0 && us ? yellow : white,
        )
      }
      if (bay || b.gate || bixby || exit || section) continue
      if (country && !hasRail && !junction)
        safetyRail(a, b, side, survey(a, side), survey(b, side), clear, rails, pos)
      if (tunnel) {
        strip(structure, edge, edge, -0.2, grey(0.26), 6.25)
        continue
      }
      // The lane edge can swing outward through the merge. Check the
      // actual post position against the road, including adjacent bends.
      const trailing = joined?.side === side
      const scale = (p) => (trailing ? (p.rampSeam?.guard ?? 1) : 1)
      const guard = (p) =>
        edge(p) + side * (trailing ? 0.25 * (1 - scale(p)) : (p.rampSeam?.setback ?? 0))
      if (!clear(a, guard(a)) || !clear(b, guard(b))) continue
      if (hasRail) {
        if (!scale(a)) continue
        const base = (p) => scale(p) * 0.41 - 0.03,
          top = (p) => scale(p) * 0.71 - 0.03
        quad(a, b, rails, guard, guard, base(a), grey(0.4), top(a), 0, base(b), top(b))
        quad(
          a,
          b,
          rails,
          guard,
          (p) => guard(p) + 0.14 * side,
          top(a),
          grey(0.65),
          top(a),
          0,
          top(b),
          top(b),
        )
        if (bridge) strip(structure, edge, edge, -0.73, grey(0.29), 0.38)
        if (b.d % 4 === 0 && top(b) > 0.06)
          curb.quad(
            pos(b, guard(b), 0),
            pos(b, guard(b) + 0.13 * side, 0),
            pos(b, guard(b) + 0.13 * side, top(b)),
            pos(b, guard(b), top(b)),
            1,
            1,
            grey(0.2),
          )
      } else if (street && curbSide(row, side) && !naturalVerge(city, b, side)) {
        if (!clear(a, line(2.65)(a)) || !clear(b, line(2.65)(b))) continue

        const runs = sidewalks[Number(side > 0)]
        const run = runs.at(-1)
        if (!run || Math.abs(run.at(-1).b.d - a.d) > 0.0001) runs.push([])
        // Hold the rear edge of the sidewalk steady across parking tapers.
        // Stay inside the same road-clearance envelope at both endpoints.
        const back = (p) => {
          const room = parkingApron(slots, p.d, side)
          if (room <= 0 || !clear(p, line(2.65 + room)(p))) return 0
          return room
        }
        runs.at(-1).push({ a, b, edge, line, crossing, backA: back(a), backB: back(b) })
      } else if (naturalVerge(city, b, side)) {
        // An uncurbed shoulder should continue the dark aggregate to
        // the slope, without a narrow strip of sidewalk paving.
        strip(pavement, edge, line(0.58), 0, [0.39, 0.35, 0.3], -0.25)
      } else strip(walk, edge, line(0.58), 0, grey(0.41), -0.25)
      if (b.freeway && !boulevard) streetLamp(b, edge, side, crossing)
    }
  }
  const apronGrade = (at, side, [x, y, z]) => {
    const junction = junctionWindows.find(
      (w) => w.side === side && Math.abs(Math.abs(w.at - at) - w.extent) < 2.1,
    )
    if (!junction || !city.roads?.length) return 0
    return Math.min(0, Math.max(-0.17, city.ground(x, z) - 0.105 - y))
  }
  const drawWalk = (run, side) =>
    footway(run, side, {
      first: run[0].a.mouth ? run[0].a.d : first,
      last,
      walk,
      curb,
      pavement,
      asphaltInfo,
      curbHeight,
      apronGrade,
    })
  // On a sharp inside bend the two walks can meet behind the corner
  // while their curbs fold into the lane. The clearance check deliberately
  // removes those spans. Seal the exposed wedge against the actual road
  // edges instead of exposing the support skirt and lowered terrain.
  function bendApron(from, to, side, a, b) {
    const span = to.d - from.d
    if (
      span <= 0 ||
      span > 20 ||
      side * (from.dx * to.dz - from.dz * to.dx) < 0.55 ||
      from.dx * to.dx + from.dz * to.dz < -0.45
    )
      return
    if (Math.hypot(a[0] - b[0], a[2] - b[2]) > 3 || Math.abs(a[1] - b[1]) > 0.55) return
    const section = points.filter((p) => p.d >= from.d && p.d <= to.d)
    if (
      section.length < 3 ||
      section.some(
        (p, i) =>
          !atGrade(p, city) ||
          p.mouth ||
          p.omitStroke ||
          p.paired ||
          p.rampSeam ||
          parkingWidth(slots, p.d, side) ||
          (i > 0 && i < section.length - 1 && clear(p, side * p.half)) ||
          junctionWindows.some((w) => w.side === side && Math.abs(p.d - w.at) < w.extent),
      )
    )
      return
    const center = a.map((v, i) => (v + b[i]) * 0.5)
    const boundary = [a, ...section.map((p) => pos(p, side * p.half)), b]
    const tone = grey(0.42)
    for (let i = 1; i < boundary.length; i++) {
      const u = boundary[i - 1],
        v = boundary[i]
      const up = (v[2] - u[2]) * (center[0] - u[0]) - (v[0] - u[0]) * (center[2] - u[2])
      if (Math.abs(up) < 1e-6) continue
      for (const vertex of up > 0 ? [u, v, center] : [v, u, center]) {
        pavement.vertex(vertex, vertex[0] / 6, vertex[2] / 6, tone)
        asphaltInfo.push(0, 0, 0, 0)
      }
    }
  }
  for (const side of [-1, 1]) {
    let previous
    for (const run of sidewalks[Number(side > 0)]) {
      const bounds = drawWalk(run, side)
      if (previous && bounds?.entry)
        bendApron(previous.point, run[0].a, side, previous.tip, bounds.entry)
      previous = bounds?.exit && { point: run.at(-1).b, tip: bounds.exit }
      if (!bounds) continue
      for (const { a, b, edge, line, crossing, backB } of run) {
        if (b.d < bounds.lo + 0.024 || b.d > bounds.hi) continue
        const h2 = curbHeight(b.d),
          outerB = 0.143
        if (b.d % 4 === 0) {
          const joint = sample(Math.max(b.d - 0.024, a.d))
          quad(joint, b, curb, edge, line(2.65 + backB), h2 + 0.002, grey(0.055), outerB + 0.002)
        }
        if (!crossing && (b.d + (side > 0 ? 14 : 38)) % 54 === 0 && b.d - a.d > 0.78) {
          // Drain slots sit flush in the gutter, below the longitudinal
          // paint. Both leading and trailing edges follow the actual grade.
          const grate = sample(b.d - 0.72)
          quad(grate, b, rails, line(-0.274), line(-0.008), 0.008, grey(0.095))
          for (let j = 0; j < 10; j++) {
            const top = sample(b.d - 0.685 + j * 0.069)
            const end = sample(top.d + 0.04)
            quad(top, end, curb, line(-0.25), line(-0.03), 0.011, grey(0.008))
          }
        }
        streetLamp(b, edge, side, crossing)
      }
    }
  }
  if (points.bulbs) drawBulbs(points.bulbs, pavement, asphaltInfo, curb, walk)
  // Shade the existing vertices without adding a second, coplanar surface.
  if (city && walk.p.length) {
    // Overlapping windows share most stations. Retain the footprint queries,
    // but drop the cache if a supplemental map or the neighborhood changes.
    let memo = sidewalkSamples.get(city)
    if (!memo || memo.extra !== extra || memo.cache.size > 32000) {
      memo = { extra, shade: wallShade(city, extra), cache: new Map() }
      sidewalkSamples.set(city, memo)
    }
    const { shade, cache } = memo
    for (const batch of [walk, curb]) {
      const { p, c } = batch
      for (let i = 0; i < p.length; i += 3) {
        if (batch === curb && c[i] < 0.1) continue
        const x = p[i],
          z = p[i + 2]
        const key = Math.round(x * 20) * 16777216 + Math.round(z * 20)
        let ao = cache.get(key)
        if (ao == null) {
          ao = shade(x, z)
          cache.set(key, ao)
        }
        c[i] *= ao * (0.89 + 0.11 * ao)
        c[i + 1] *= ao * (0.95 + 0.05 * ao)
        c[i + 2] *= ao
      }
    }
  }
  if (tracks.p.length) tracks.draw(group, materials.railSteel).name = 'Mapped street rails'
  drawFeeders({ points, quad, pavement, ink, structure, rails, white, yellow, us })
  arrivalDeck({ points, city, quad, pos, clear, structure, rails, curb })
  drawOpposite({ points, quad, pavement, ink, structure, rails, white, yellow, us, drawWalk, opening })
  rails.draw(group, trim, true)
  walk.draw(group, concrete)
  curb.draw(group, solid, true)
  structure.draw(group, concrete, true)
  const paved = pavement.draw(group, asphalt),
    lines = ink.draw(group, paint)
  if (paved) paved.geometry.setAttribute('roadSection', new Float32BufferAttribute(asphaltInfo, 4))
  if (lines) lines.geometry.setAttribute('roadSection', new Float32BufferAttribute(paintInfo, 4))
  return { points, lights: addLights(group, lights, track, city, points) }
}
