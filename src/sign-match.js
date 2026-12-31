import { roadAt } from './trip.js'
import { warningKind } from './road-warnings.js'

const rad = Math.PI / 180
const angle = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180)
const axis = (a, b) => Math.min(angle(a, b), angle(a + 180, b))
const cells = new WeakMap()
const matches = new WeakMap()
const short = {
  street: 'st',
  avenue: 'ave',
  boulevard: 'blvd',
  drive: 'dr',
  road: 'rd',
  place: 'pl',
  lane: 'ln',
  court: 'ct',
  circle: 'cir',
  parkway: 'pkwy',
  terrace: 'ter',
  north: 'n',
  south: 's',
  east: 'e',
  west: 'w',
  northeast: 'ne',
  northwest: 'nw',
  southeast: 'se',
  southwest: 'sw',
}
const streetKey = (name) =>
  name
    .toLowerCase()
    .replace(/[←→.'’]/g, '')
    .trim()
    .replace(/\b[a-z]+\b/g, (w) => short[w] || w)
    .replace(/\s+/g, ' ')

// Make one small spatial index per source array. A city can have tens of
// thousands of signs, while a driving window typically sees only a few dozen.
function grid(rows) {
  if (cells.has(rows)) return cells.get(rows)
  const buckets = new Map()
  function add(x, z, item) {
    const k = Math.floor(x / 40) * 65536 + Math.floor(z / 40)
    if (!buckets.has(k)) buckets.set(k, [])
    const bucket = buckets.get(k)
    if (bucket.at(-1) !== item) bucket.push(item)
  }
  for (const row of rows) {
    if (!row.line) {
      add(row.x, row.z, row)
      continue
    }
    for (let i = 1; i < row.line.length; i++) {
      const [x, z] = row.line[i - 1],
        [u, v] = row.line[i]
      const dx = u - x,
        dz = v - z,
        length = Math.hypot(dx, dz)
      if (!length) continue
      const segment = { x, z, dx, dz, width: row.width, bearing: Math.atan2(dx, -dz) / rad }
      const count = Math.ceil(length / 30)
      for (let j = 0; j <= count; j++) add(x + (dx * j) / count, z + (dz * j) / count, segment)
    }
  }
  function around(x, z, visit) {
    const a = Math.floor(x / 40),
      b = Math.floor(z / 40)
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++) {
        const rows = buckets.get(i * 65536 + j)
        if (rows) for (const row of rows) visit(row)
      }
  }
  cells.set(rows, around)
  return around
}

function project(segment, p) {
  const { x, z, dx, dz } = segment
  const t = Math.min(1, Math.max(0, ((p.x - x) * dx + (p.z - z) * dz) / (dx * dx + dz * dz)))
  return { t, distance: Math.hypot(x + t * dx - p.x, z + t * dz - p.z) }
}

// Non-street controls have no street text. Require a corresponding lane on
// this street and reject any plausible second, parallel road nearer the pole.
function supportedPole(city, face, approach) {
  if (!city.roads?.length) return false
  let supported = false,
    ambiguous = false
  grid(city.roads)(face.x, face.z, (segment) => {
    if (axis(approach.heading, segment.bearing) > 18) return
    const offset = project(segment, approach).distance
    const distance = project(segment, face).distance
    if (offset < 1.5 && distance <= segment.width / 2 + 6.2) supported = true
    // A continuation of this same lane can end several meters ahead. Only
    // count a different centerline when separated laterally as well.
    const delta = Math.abs(
      (approach.x - segment.x) * Math.cos(segment.bearing * rad) +
        (approach.z - segment.z) * Math.sin(segment.bearing * rad),
    )
    if (delta > 3 && distance < approach.distance + 1.5) ambiguous = true
  })
  return supported && !ambiguous
}

// DataSF publishes a face and size, but not always an exact pole. Keep
// crossing-level evidence distinct from SDOT's surveyed pole locations.
function mappedBlade(row, name, heading) {
  const linked = row.sf?.[name]
  const sources = [row.sourceUrl]
  const info = {
    style: row.style,
    point: [row.lon, row.lat],
    sources,
    alternative: row.streets.find((s) => s.name === name)?.alternative,
  }
  if (!linked) return info
  const [blades, range] = linked
  // Prefer the actual street-name blade over an advance direction panel
  // serving the same crossing, respecting any recorded approach bearing.
  const match = (items) =>
    items.find((b) => b[5] !== null && angle(heading, b[5]) < 30) || items.find((b) => b[5] === null)
  const face = match(blades.filter((b) => b[1].startsWith('D3-1'))) || match(blades)
  if (face) {
    const [inventoryId, code, legend, width, height, , support] = face
    Object.assign(info, {
      sfmta: true,
      inventoryId,
      code,
      legend,
      width: width * 0.0254,
      height: height * 0.0254,
      support,
    })
    sources.push(
      'https://data.sfgov.org/resource/m48z-6ji4.json?asset_id=' + encodeURIComponent(inventoryId),
    )
  }
  if (range && axis(heading, range[2]) > 38) {
    info.block = range[1]
    info.blockRight = Math.sin((range[2] - heading) * rad) > 0
    sources.push('https://data.sfgov.org/resource/3psu-pn9h.json?cnn=' + encodeURIComponent(range[0]))
  }
  return info
}

function scan({ city, controls, crossings, route, track }, start, end) {
  const nearCrossing = grid(crossings),
    nearFace = grid(controls)
  const found = new Map()
  function xy(d) {
    const [lon, lat] = track.point(d)
    return city.project(lat, lon)
  }
  // Two-meter chords retain the correct approach even at a sharp turn.
  const first = Math.max(0, Math.floor((start - 150) / 2) * 2),
    last = Math.min(route.distance, end + 150)
  let [x, z] = xy(first)
  for (let s = first; s < last; s += 2) {
    const next = Math.min(s + 2, last),
      [u, v] = xy(next)
    const dx = u - x,
      dz = v - z
    if (dx || dz) {
      const segment = { x, z, dx, dz }
      const visit = (row) => {
        if (Math.abs(row.x - x) > 21 || Math.abs(row.z - z) > 21) return
        const { distance, t } = project(segment, row)
        if (distance > (row.streets ? 2.5 : 17) || distance >= found.get(row)?.distance) return
        found.set(row, { at: s + (next - s) * t, distance, x: x + t * dx, z: z + t * dz })
      }
      nearCrossing(x, z, visit)
      nearFace(x, z, visit)
    }
    x = u
    z = v
  }

  const junctions = []
  for (const [row, hit] of found) {
    if (!row.streets) continue
    const at = Math.max(0, hit.at - 6)
    const heading = track.bearing(at, 5)
    const road = streetKey(roadAt(route, at))
    const along = row.streets.find(
      (s) =>
        (streetKey(s.name) === road || (s.alternative && streetKey(s.alternative) === road)) &&
        axis(s.bearing, heading) < 23,
    )
    const other = row.streets.find(
      (s) => s !== along && streetKey(s.name) !== road && axis(s.bearing, heading) > 28,
    )
    if (!along || !other) continue
    junctions.push({ row, at: hit.at, road, heading, name: other.name, key: streetKey(other.name) })
  }
  const result = []
  for (const [face, hit] of found) {
    if (!['street', 'speed', 'stop', 'yield', 'warning'].includes(face.kind) || hit.distance < 4.6)
      continue
    const { id, code, color, width, height, bearing, sourceDate, x, z } = face
    if (!Number.isFinite(bearing)) continue
    const heading = track.bearing(hit.at, 4)
    if (angle(heading + 180, bearing) > 27) continue
    const side = (x - hit.x) * Math.cos(heading * rad) + (z - hit.z) * Math.sin(heading * rad)
    if (Math.abs(side) < 4.6 || Math.abs(side) > 12 || hit.distance - Math.abs(side) > 1.5) continue
    const sign = {
      type: face.kind,
      at: hit.at,
      evidence: 'inventory',
      x,
      z,
      bearing,
      sourceDate,
      code,
      color,
      width,
      height,
      id,
      sources: [face.sourceUrl],
    }
    if (face.kind === 'street') {
      // A trailing block number is printed on many Seattle blades.
      const key = streetKey(face.text).replace(/\s+\d+$/, '')
      const j = junctions.find(
        (j) =>
          j.key === key &&
          Math.abs(hit.at - j.at) < 18 &&
          angle(j.heading + 180, bearing) < 27 &&
          Math.hypot(x - j.row.x, z - j.row.z) < 22,
      )
      if (!j || (city.roads?.length && !supportedPole(city, face, { ...hit, heading }))) continue
      // Keep a single plate per crossing. Prefer the near-side curb.
      const score =
        (side < 0 ? 5 : 0) + Math.abs(Math.abs(side) - 6) + Math.abs(j.at - hit.at - 7) * 0.35
      if (!j.plate || score < j.score) {
        sign.sources.push(j.row.sourceUrl)
        j.plate = { ...sign, name: face.text }
        j.score = score
      }
    } else {
      const road = streetKey(roadAt(route, hit.at))
      const supported = junctions.some((j) => {
        const ahead = j.at - hit.at
        return (
          j.road === road &&
          angle(j.heading, heading) < 25 &&
          (face.kind === 'speed' || face.kind === 'warning'
            ? Math.abs(ahead) < 140
            : ahead > 1 && ahead < 25)
        )
      })
      if (side < 0 || !supported) continue
      if (!supportedPole(city, face, { ...hit, heading })) continue
      if (face.kind === 'speed') {
        if (!(face.speed > 0)) continue
        sign.limit = face.speed
      }
      if (face.kind === 'warning') {
        sign.kind = warningKind('US:' + code)
        if (!sign.kind) continue
        if (face.grade) sign.grade = face.grade
      }
      result.push(sign)
    }
  }
  // Crossing-only data gives an intersection, not a surveyed pole. Place a
  // simulated blade on the approach curb, clear of the intersecting roadway.
  const left = /^(au|bd|gb|hk|id|ie|in|jp|ke|lk|my|nz|pk|sg|th|za)\//.test(city.id)
  for (const { plate, at, row, heading, name } of junctions) {
    if (plate) {
      result.push(plate)
      continue
    }
    const p = Math.max(0, at - 7),
      [xx, zz] = xy(p),
      offset = left ? -5.7 : 5.7
    result.push({
      type: 'street',
      name,
      at: p,
      ...mappedBlade(row, name, heading),
      evidence: 'intersection',
      x: xx + Math.cos(heading * rad) * offset,
      z: zz + Math.sin(heading * rad) * offset,
      bearing: (heading + 540) % 360,
      sourceDate: row.sourceDate,
      id: row.nodeId,
    })
  }
  // Many SDOT records share a pole. In the absence of mounting heights,
  // retain an existing control and omit any overlapping warning. A pair
  // of conflicting warnings on the same face cannot identify either one.
  const inventory = result.filter((s) => s.evidence === 'inventory')
  return result
    .filter((s) => {
      if (s.type !== 'warning') return true
      return !inventory.some(
        (other) =>
          other !== s &&
          angle(other.bearing, s.bearing) < 27 &&
          Math.hypot(other.x - s.x, other.z - s.z) < 0.85 &&
          (other.type !== 'warning' ||
            other.kind !== s.kind ||
            other.grade !== s.grade ||
            other.id < s.id),
      )
    })
    .sort((a, b) => a.at - b.at)
}

export function matchSigns(args) {
  const { city, controls, crossings, route, track, d } = args
  if (!city || !crossings?.length || !Number.isFinite(d)) return []
  let window = matches.get(track)
  if (
    !window ||
    window.city !== city ||
    window.route !== route ||
    window.controls !== controls ||
    window.crossings !== crossings ||
    d - 210 < window.start ||
    d + 800 > window.end
  ) {
    const start = d - 430,
      end = d + 1020
    const signs = scan({ ...args, controls: controls || [] }, start, end)
    window = { city, route, controls, crossings, start, end, signs }
    matches.set(track, window)
  }
  return window.signs.filter((s) => s.at >= d - 210 && s.at <= d + 800)
}
