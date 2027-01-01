import { bayHeight, inBay } from './bay-bridge.js'
import { createClearance } from './clearance.js'

// The main road keeps its exact polyline. Project the separate OSM way onto
// successive local road frames so the shared shoulder can open gradually
// instead of snapping a second rectangular lane through the main carriageway.
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const mix = (a, b, t) => a + (b - a) * t
const sideAt = (p, w) => [p.x + p.dx * w, p.z + p.dz * w]
const wallCache = new WeakMap()
function bounds(buildings) {
  if (!wallCache.has(buildings)) {
    const list = []
    for (const b of buildings) {
      let west = Infinity,
        east = -Infinity,
        north = Infinity,
        south = -Infinity
      for (const [x, z] of b.outline) {
        west = Math.min(west, x)
        east = Math.max(east, x)
        north = Math.min(north, z)
        south = Math.max(south, z)
      }
      list.push({ b, west, east, north, south })
    }
    wallCache.set(buildings, list)
  }
  return wallCache.get(buildings)
}

// Treat display structures like the driving lane. If a surveyed building
// would intersect the slip lane or its painted nose, omit this optional ramp.
function clearOfBuildings(rows, city, extra) {
  if (!city) return false
  let west = Infinity,
    east = -Infinity,
    north = Infinity,
    south = -Infinity
  const points = rows.map((r) => {
    const inner = Math.min(r.inner, r.p.half + 3)
    const [x, z] = sideAt(r.p, (r.sign * (inner + r.outer)) / 2),
      half = (r.outer - inner) / 2 + 1.2
    west = Math.min(west, x - half)
    east = Math.max(east, x + half)
    north = Math.min(north, z - half)
    south = Math.max(south, z + half)
    return { x, z, dx: r.p.dx, dz: r.p.dz, y: r.y, half }
  })
  let clearance
  for (const buildings of [city.buildings, extra]) {
    if (!buildings?.length) continue
    for (const item of bounds(buildings)) {
      if (item.west > east || item.east < west || item.north > south || item.south < north) continue
      clearance ??= createClearance(points, city)
      if (clearance.intersects(item.b)) return false
    }
  }
  return true
}

// At a connector between city tiles there may be a measured landing but
// no ordinary city DEM yet. Require the connector's own terrain profile.
function connector(event, origin, project) {
  if (!project || !event.point || !inBay(...event.point)) return
  const [lon, lat] = event.point
  const [x, z] = project(lat, lon)
  const dx = (project(lat, lon + 0.001)[0] - x) * 1000
  const dz = (project(lat + 0.001, lon)[1] - z) * 1000
  if (!dx || !dz) return
  return {
    project,
    ground(u, v) {
      return (
        bayHeight(
          lon + (u - x) / dx,
          lat + (v - z) / dz,
          (origin.dir * 180) / Math.PI,
          origin.row?.ref,
        ) ?? NaN
      )
    },
  }
}

export function exitRamp(event, sample, city, extra, project) {
  const { branch, at } = event
  if (event.taken !== false || !branch) return
  const origin = sample(at)
  city ??= connector(event, origin, project)
  if (!city?.project || !city.ground) return
  if (!origin.oneway || !origin.freeway || origin.bay || origin.row?.bridge || origin.row?.tunnel) return
  const way = branch.coordinates.map(([lon, lat]) => city.project(lat, lon))
  if (!way.length || Math.hypot(way[0][0] - origin.x, way[0][1] - origin.z) > 1.2) return
  const lanes = clamp(branch.lanes || 1, 1, 4)
  const half = clamp((branch.width || 3.6 * lanes + 0.9) / 2, 1.6, 8)
  const path = []
  let station = at,
    sign = 0,
    length = 0
  // Interpolate only between supplied vertices. Never lengthen an incomplete
  // or short exit, or continue beyond the first ambiguous bend.
  loop: for (let i = 1; i < way.length; i++) {
    const [x0, z0] = way[i - 1],
      [x1, z1] = way[i]
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2.5)
    if (!n) continue
    for (let j = 1; j <= n; j++) {
      const x = mix(x0, x1, j / n),
        z = mix(z0, z1, j / n)
      const step = Math.hypot(x1 - x0, z1 - z0) / n
      if ((length += step) > 240) break loop
      const prev = sample(station)
      const advance = (x - prev.x) * prev.dz - (z - prev.z) * prev.dx
      if (advance < step * 0.35 || advance > step * 1.9) break loop
      const p = sample(station + advance)
      if (p.d <= station || p.bay || p.row?.tunnel) break loop
      station = p.d
      const side = (x - p.x) * p.dx + (z - p.z) * p.dz
      if (!sign && Math.abs(side) > 1.2) {
        sign = Math.sign(side)
        if (event.side && event.side !== (sign > 0 ? 'right' : 'left')) return
      }
      if (!sign) continue
      if (sign * side < 0 || Math.abs(side) > 78) break loop
      const outer = sign * side + half,
        inner = Math.max(p.half - 0.045, sign * side - half)
      if (outer <= p.half) {
        if (path.length) break loop
        continue
      }
      const gap = Math.max(0, inner - p.half)
      // The shared pavement edge has exactly the mainline grade. Further
      // out, blend into the local ground and limit changes in grade.
      const terrain = city.ground(x, z)
      const wanted = mix(p.y, terrain + 0.16, clamp(gap / 5, 0, 1))
      const prior = path.at(-1)
      const y = gap > 0 && prior ? clamp(wanted, prior.y - 0.125 * step, prior.y + 0.125 * step) : p.y
      if (!Number.isFinite(y) || Math.abs(y - terrain) > 4.6) break loop
      // Beyond the graded shoulder, omit a slip lane which would be
      // buried by higher terrain or hover above a deep cut.
      const groundOuter = city.ground(...sideAt(p, sign * outer))
      if (!Number.isFinite(groundOuter) || groundOuter > y + 0.24 || y - groundOuter > 1.9) break loop
      if (prior && gap > 0 && gap < prior.gap - 0.2) break loop
      path.push({ p, sign, inner, outer, gap, y })
    }
  }
  if (path.length < 6) return
  const first = path[0],
    split = path.find((r) => r.gap >= 1.1)
  if (!split || first.outer - first.inner > 2.6 || path.at(-1).p.d - split.p.d < 5) return
  const lead = sample(Math.max(at, first.p.d - 2.5))
  if (first.p.d > lead.d + 0.05)
    path.unshift({ p: lead, sign, inner: lead.half - 0.045, outer: lead.half, gap: 0, y: lead.y })
  if (!clearOfBuildings(path, city, extra)) return
  return { branch, sign, lanes, half, rows: path, start: path[0].p.d - 2, end: split.p.d + 1.5 }
}

export function planRamps({ events = [], project, sample, city, extra, d }) {
  const drawn = []
  for (const event of events) {
    if (!event.branch || event.at < d - 305 || event.at > d + 545) continue
    const ramp = exitRamp(event, sample, city, extra, project)
    if (ramp) drawn.push(ramp)
  }
  return drawn
}

export function rampGeometry({
  events = [],
  project,
  sample,
  city,
  extra,
  d,
  pavement,
  ink,
  asphaltInfo,
  paintInfo,
  drawn = planRamps({ events, project, sample, city, extra, d }),
}) {
  for (const ramp of drawn) {
    const { rows, lanes, half, sign } = ramp
    const white = [2.22, 2.22, 2.17]
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i]
      function strip(batch, l, r, shade, lift) {
        function push(row, dist, edge) {
          const [x, z] = sideAt(row.p, dist * sign)
          const offset = dist - row.outer + half
          batch.vertex([x, row.y + lift, z], offset / 6, row.p.d / 6, shade)
          const info = batch === pavement ? asphaltInfo : paintInfo
          info.push(half, 0, (2 * half - 0.6) / lanes, batch === pavement ? 0 : edge)
        }
        push(a, l(a), -1)
        push(a, r(a), 1)
        push(b, r(b), 1)
        push(b, r(b), 1)
        push(b, l(b), -1)
        push(a, l(a), -1)
      }
      strip(
        pavement,
        (r) => r.inner,
        (r) => r.outer,
        [0.395, 0.392, 0.39],
        -0.014,
      )
      if (a.outer - a.inner > 0.54 && b.outer - b.inner > 0.54) {
        strip(
          ink,
          (r) => r.outer - 0.31,
          (r) => r.outer - 0.19,
          white,
          0.013,
        )
      }
      if (a.gap > 0 && b.gap > 0) {
        // White diverging edge and short diagonal bars between the two
        // outlines. Do not paint an arrow for an untagged movement.
        strip(
          ink,
          (r) => r.inner + 0.14,
          (r) => r.inner + 0.29,
          white,
          0.013,
        )
        if (a.gap < 3.8 && b.gap < 4.5) {
          strip(
            pavement,
            (r) => r.p.half - 0.04,
            (r) => r.inner,
            [0.32, 0.315, 0.31],
            -0.016,
          )
          if (a.gap > 0.65 && Math.floor(a.p.d / 4) !== Math.floor(b.p.d / 4) && b.p.d - a.p.d > 0.8) {
            const from = (r) => r.p.half + 0.08
            const to = (r) => r.inner - 0.07
            strip(
              ink,
              (r) => (r === a ? from(r) : to(r) - 0.22),
              (r) => (r === a ? from(r) + 0.22 : to(r)),
              white,
              0.011,
            )
          }
        }
      }
      if (lanes > 1 && Math.floor(a.p.d / 4) % 3 === 0)
        for (let lane = 1; lane < lanes; lane++) {
          const at = (r) => r.outer - (2 * half * lane) / lanes
          if (at(a) > a.inner + 0.55 && at(b) > b.inner + 0.55)
            strip(
              ink,
              (r) => at(r) - 0.067,
              (r) => at(r) + 0.067,
              white,
              0.012,
            )
        }
    }
  }
  return (station, side) => drawn.some((r) => r.sign === side && r.start <= station && station <= r.end)
}

// Generic district roads use lower-resolution terrain heights. At a steep
// cut those samples can otherwise draw another surface over the active
// pavement. Index the actual road, touching only the overlapping shoulders.
export function districtGrade(points) {
  const grid = new Map(),
    key = (x, z) => Math.floor(x / 16) * 65536 + Math.floor(z / 16)
  for (const p of points) {
    const r = p.half + 3
    for (let i = Math.floor((p.x - r) / 16); i <= Math.floor((p.x + r) / 16); i++)
      for (let j = Math.floor((p.z - r) / 16); j <= Math.floor((p.z + r) / 16); j++) {
        const k = i * 65536 + j
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push(p)
      }
  }
  return (x, z, y) => {
    const rows = grid.get(key(x, z))
    if (!rows) return y
    let result = y
    for (const p of rows) {
      const u = x - p.x,
        v = z - p.z
      const off = Math.abs(u * p.dx + v * p.dz),
        along = u * p.dz - v * p.dx
      if (off > p.half + 2.3 || Math.abs(along) > 2.5) continue
      const top = p.y + along * p.grade
      if (y > top + 4.5 || (p.row?.tunnel && y > top + 2)) continue
      result = Math.min(result, top - 0.19)
    }
    return result
  }
}

// Clip a secondary surface triangle against the road in plan view. On the
// intersection polygon the difference between the two planes is affine, so
// its maximum occurs at a corner, even when no original vertex is inside.
function penetration(poly, road) {
  for (let i = 0; i < 3 && poly.length; i++) {
    const [x, , z] = road.v[i],
      [u, , v] = road.v[(i + 1) % 3]
    const distance = (p) => road.sign * ((u - x) * (p[2] - z) - (v - z) * (p[0] - x))
    const out = []
    let a = poly.at(-1),
      da = distance(a)
    for (const b of poly) {
      const db = distance(b)
      if (da < 0 !== db < 0) {
        const t = da / (da - db)
        out.push([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)])
      }
      if (db >= 0) out.push(b)
      a = b
      da = db
    }
    poly = out
  }
  const [x, y, z] = road.v[0]
  let high = -Infinity
  for (const p of poly) high = Math.max(high, p[1] - y - (p[0] - x) * road.sx - (p[2] - z) * road.sz)
  return high
}

// Preserve genuine overpasses. Everything else, including coarse DEM faces
// and the interior of wide side roads, must clear the actual pavement.
export function roadbed(points) {
  const grid = new Map()
  const cell = (x) => Math.floor(x / 16)
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity
  function triangle(a, b, c) {
    const ax = b[0] - a[0],
      az = b[2] - a[2],
      ay = b[1] - a[1]
    const bx = c[0] - a[0],
      bz = c[2] - a[2],
      by = c[1] - a[1]
    const det = ax * bz - az * bx
    if (Math.abs(det) < 1e-7) return
    const road = {
      v: [a, b, c],
      sign: Math.sign(det),
      sx: (ay * bz - by * az) / det,
      sz: (by * ax - ay * bx) / det,
      west: Math.min(a[0], b[0], c[0]),
      east: Math.max(a[0], b[0], c[0]),
      top: Math.max(a[1], b[1], c[1]),
      bottom: Math.min(a[1], b[1], c[1]),
      north: Math.min(a[2], b[2], c[2]),
      south: Math.max(a[2], b[2], c[2]),
    }
    // Successive sample centers are 2m apart, with the widest ramp offset
    // capped at 86m. A projection discontinuity must not fill millions of cells.
    if (road.east - road.west > 200 || road.south - road.north > 200) return
    minX = Math.min(minX, road.west)
    maxX = Math.max(maxX, road.east)
    minZ = Math.min(minZ, road.north)
    maxZ = Math.max(maxZ, road.south)
    for (let i = cell(road.west); i <= cell(road.east); i++)
      for (let j = cell(road.north); j <= cell(road.south); j++) {
        const k = i * 65536 + j
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push(road)
      }
  }
  function add(rows, pair) {
    let prev
    for (const r of rows) {
      const next = pair(r)
      if (prev) {
        triangle(prev[0], prev[1], next[1])
        triangle(next[1], next[0], prev[0])
      }
      prev = next
    }
  }
  const edge = (p, x, y) => [p.x + p.dx * x, y, p.z + p.dz * x]
  for (const ribbon of [
    points,
    ...(points.opposite || []),
    ...(points.feeders || []),
    ...(points.bulbs || []),
  ])
    add(ribbon, (p) => [edge(p, -p.half, p.y), edge(p, p.half, p.y)])
  for (const ramp of points.ramps || [])
    add(ramp.rows, (r) => [
      edge(r.p, r.sign * (r.gap < 4.5 ? r.p.half - 0.045 : r.inner), r.y - 0.016),
      edge(r.p, r.sign * r.outer, r.y - 0.016),
    ])
  let serial = 0
  return function lower(pos, index, terrain = false) {
    const size = index?.length ?? pos.length / 3
    // Side streets duplicate vertices at seams. Lower every copy by the same
    // amount and evaluate all constraints against the unmodified surface.
    const drops = new Map()
    const key = (k) =>
      index ? k : [Math.fround(pos[k]), Math.fround(pos[k + 1]), Math.fround(pos[k + 2])].join()

    for (let i = 0; i < size; i += 3) {
      const a = index ? index[i] * 3 : i * 3,
        b = index ? index[i + 1] * 3 : a + 3,
        c = index ? index[i + 2] * 3 : a + 6
      const west = Math.min(pos[a], pos[b], pos[c]),
        east = Math.max(pos[a], pos[b], pos[c])
      const north = Math.min(pos[a + 2], pos[b + 2], pos[c + 2]),
        south = Math.max(pos[a + 2], pos[b + 2], pos[c + 2])
      if (east < minX || west > maxX || south < minZ || north > maxZ) continue
      const high = Math.max(pos[a + 1], pos[b + 1], pos[c + 1]),
        low = Math.min(pos[a + 1], pos[b + 1], pos[c + 1])
      let drop = 0,
        poly
      serial++
      for (let m = cell(west); m <= cell(east); m++)
        for (let n = cell(north); n <= cell(south); n++) {
          const rows = grid.get(m * 65536 + n)
          if (!rows) continue
          for (const road of rows) {
            if (road.seen === serial) continue
            road.seen = serial
            if (
              west > road.east ||
              east < road.west ||
              north > road.south ||
              south < road.north ||
              high < road.bottom - 0.1 ||
              (!terrain && low > road.top + 4.5)
            )
              continue
            poly ??= [a, b, c].map((k) => [pos[k], pos[k + 1], pos[k + 2]])
            drop = Math.max(drop, penetration(poly, road) + 0.1)
          }
        }
      if (drop > 0)
        for (const k of [a, b, c]) {
          const id = key(k)
          drops.set(id, Math.max(drop, drops.get(id) || 0))
        }
    }
    if (index) for (const [k, drop] of drops) pos[k + 1] -= drop
    else if (drops.size) for (let k = 0; k < pos.length; k += 3) pos[k + 1] -= drops.get(key(k)) || 0
  }
}
