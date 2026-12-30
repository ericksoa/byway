import { roadAt } from './trip.js'
import { bayHeight, onBayBridge } from './bay-bridge.js'

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const radians = Math.PI / 180
// Spatial lookup for elevated street segments. Restrict both alignment and
// lateral distance so a crossing road does not inherit the flyover's height.
function decks(city) {
  const grid = new Map()
  const cell = (x, z) => Math.floor(x / 48) * 10000 + Math.floor(z / 48)
  for (const { width, line } of city?.bridges || []) {
    for (let i = 1; i < line.length; i++) {
      const [x, z, y] = line[i - 1],
        [a, b, h] = line[i]
      const dx = a - x,
        dz = b - z,
        len = Math.hypot(dx, dz)
      if (len < 0.01) continue
      const edge = { x, z, y, h, dx, dz, len, width }
      const n = Math.ceil(len / 30)
      for (let j = 0; j <= n; j++) {
        const id = cell(x + (dx * j) / n, z + (dz * j) / n)
        if (!grid.has(id)) grid.set(id, new Set())
        grid.get(id).add(edge)
      }
    }
  }
  return (x, z, heading) => {
    const key = cell(x, z),
      fx = Math.sin(heading),
      fz = -Math.cos(heading)
    let near = Infinity,
      deck
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++) {
        const candidates = grid.get(key + di * 10000 + dj)
        if (!candidates) continue
        for (const e of candidates) {
          if (Math.abs(fx * e.dx + fz * e.dz) / e.len < 0.9) continue
          const t = clamp(((x - e.x) * e.dx + (z - e.z) * e.dz) / (e.len * e.len), 0, 1)
          const distance = Math.hypot(x - e.x - t * e.dx, z - e.z - t * e.dz)
          if (distance < near && distance < Math.min(4, e.width * 0.34 + 0.65)) {
            deck = e.y + (e.h - e.y) * t
            near = distance
          }
        }
      }
    return deck
  }
}
export function rowAt(rows, at) {
  let lo = 0,
    hi = rows.length
  while (lo < hi) {
    const i = (lo + hi) >> 1
    if (rows[i].at <= at) lo = i + 1
    else hi = i
  }
  const r = rows[lo - 1]
  if (r && at <= r.until + 0.25) return r
  const next = rows[lo]
  if (next && (next.at - at < 1 || (at < 30 && next.at < 30))) return next
  return null
}
// Tagged lane counts and widths win. Unmapped cross sections use conservative
// defaults and remain explicitly marked as estimates in the trip inspector.
export function section(route, at, row, bay) {
  const motorway = row ? row.highway === 'motorway' : /^I-\d/.test(roadAt(route, at))
  const freeway = motorway || row?.highway === 'trunk'
  const oneway = bay || !!(row?.oneway ?? motorway)
  const left = route.drivingSides?.findLast((side) => side.at <= at)?.side === 'left'
  const lanes = bay
    ? 5
    : clamp(
        row?.lanes ||
          (row?.lanesForward || 0) + (row?.lanesBackward || 0) ||
          (oneway ? (freeway ? 3 : 1) : 2),
        1,
        10,
      )
  const half = bay ? 9.45 : clamp((row?.width || lanes * (freeway ? 3.63 : 3.17) + 0.64) / 2, 1.43, 25)
  const lane = (half * 2 - 0.48) / lanes
  const forward = oneway
    ? lanes
    : clamp(
        (row?.dir === 'backward' ? row?.lanesBackward : row?.lanesForward) || Math.ceil(lanes / 2),
        1,
        lanes,
      )
  const direction = left ? -1 : 1
  const divider = direction * (half - 0.24 - lane * forward)
  const offset = oneway
    ? lanes % 2 === 0
      ? direction * lane * 0.5
      : 0
    : lanes === 1
      ? 0
      : divider + direction * lane * 0.5
  return { bay, lanes, half, lane, divider, offset, oneway, forward, freeway, left, direction, row }
}
export function roadProfile(route, track) {
  let city,
    project,
    deck,
    rows = [],
    start,
    end,
    samples = [],
    structures = []
  function setMap(map, frame) {
    city = map
    project = frame
    deck = decks(map)
    samples = []
  }
  function events(features) {
    rows = features.filter((s) => s.type === 'road').sort((a, b) => a.at - b.at)
    structures = []
    for (const row of rows) {
      const type = row.tunnel ? 'tunnel' : row.bridge ? 'bridge' : ''
      if (!type) continue
      const last = structures.at(-1)
      if (last && last.type === type && row.at - last.end < 0.5) last.end = row.until
      else structures.push({ start: row.at, end: row.until, type })
    }
    samples = []
  }
  function raw(d) {
    const [lon, lat] = track.point(d),
      [x, z] = project(lat, lon)
    const angle = track.bearing(d, 3),
      dir = angle * radians
    const row = rowAt(rows, d),
      name = roadAt(route, d)
    const ground = city?.ground(x, z) ?? 0
    const bay = onBayBridge(lon, lat, angle, name)
    const specialized = bayHeight(lon, lat, angle, name, city ? ground : undefined)
    const crossing = specialized ?? (!row?.tunnel ? deck(x, z, dir) : null)
    return { d, x, z, ground, dir, angle, bay, row, crossing, y: crossing ?? ground }
  }
  function build(d) {
    start = Math.max(0, Math.floor((d - 660) / 2) * 2)
    end = Math.min(Math.ceil(track.distance / 2) * 2, Math.ceil((d + 1450) / 2) * 2)
    samples = []
    for (let s = start; s <= end; s += 2) samples.push(raw(s))
    // Interpolate across tagged tunnels and bridge spans that lack their own
    // surveyed deck profile. Terrain underneath can be a river or a hill.
    // Use the actual endpoints of each mapped structure, even when the
    // camera is partway over a long bridge. Rebuilding the view must never
    // move the grade or generate a new crest in front of the driver.
    for (const span of structures) {
      if (span.start > end || span.end < start || span.end <= span.start) continue
      const a = raw(Math.max(0, span.start - 0.5)),
        b = raw(Math.min(track.distance, span.end + 0.5))
      const i = Math.max(0, Math.ceil((span.start - start) / 2))
      for (let k = i; k < samples.length && samples[k].d <= span.end; k++) {
        const s = samples[k]
        if (s.crossing != null) continue
        const t = (s.d - span.start) / (span.end - span.start)
        s.y = a.y + (b.y - a.y) * t
        if (span.type === 'bridge')
          s.y += Math.sin(Math.PI * t) * Math.min(4, (span.end - span.start) * 0.012)
      }
    }
    const slopeLimit = (s) =>
      s.row?.highway === 'motorway' ? 0.18 : s.row?.highway?.endsWith('_link') ? 0.27 : 0.55
    // Remove isolated DEM spikes without flattening a continuous street
    // slope. Position in the horizontal plane is always the OSRM polyline.
    for (let i = 1; i < samples.length; i++) {
      const prev = samples[i - 1].y,
        s = samples[i]
      if (!s.bay) s.y = clamp(s.y, prev - slopeLimit(s), prev + slopeLimit(s))
    }
    for (let i = samples.length - 2; i >= 0; i--) {
      const next = samples[i + 1].y,
        s = samples[i]
      if (!s.bay) s.y = clamp(s.y, next - slopeLimit(s), next + slopeLimit(s))
    }
    const elevations = samples.map((s) => s.y)
    samples.forEach((s, i) => {
      let sum = 0,
        weight = 0
      const radius = s.bay ? 1 : 4
      for (let k = -radius; k <= radius; k++) {
        const w = radius + 1 - Math.abs(k)
        sum += w * elevations[clamp(i + k, 0, samples.length - 1)]
        weight += w
      }
      s.y = sum / weight + 0.075
    })
  }
  function height(d) {
    if (!samples.length) return 0
    const at = clamp((d - start) / 2, 0, samples.length - 1),
      i = Math.floor(at)
    return samples[i].y + ((samples[i + 1]?.y ?? samples[i].y) - samples[i].y) * (at - i)
  }
  function sample(d) {
    const m = clamp(d, 0, track.distance)
    const [lon, lat] = track.point(m),
      [x, z] = project(lat, lon)
    const angle = track.bearing(m, 3.5),
      dir = angle * radians
    const row = rowAt(rows, m),
      bay = onBayBridge(lon, lat, angle, roadAt(route, m))
    const cs = section(route, m, row, bay)
    // Blend the lateral camera offset on lane-count changes, preserving
    // the surveyed centerline even when a lane starts or ends abruptly.
    if (!bay) {
      let sum = 0,
        weight = 0
      for (let k = -3; k <= 3; k++) {
        const at = clamp(m + k * 2, 0, track.distance)
        const w = 4 - Math.abs(k)
        sum += section(route, at, rowAt(rows, at), false).offset * w
        weight += w
      }
      cs.offset = clamp(sum / weight, -cs.half + 1, cs.half - 1)
    }
    return {
      d: m,
      x,
      z,
      y: height(m),
      grade: (height(m + 5) - height(m - 5)) / 10,
      dir,
      dx: Math.cos(dir),
      dz: Math.sin(dir),
      ...cs,
    }
  }
  return { setMap, events, build, sample, height }
}
