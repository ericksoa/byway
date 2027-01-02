import { bixbyStation, bixbyHeight, bixbyWay } from './big-sur.js'
import { fitMotorways } from './carriageways.js'
import { turningCircles, turningPose } from './turnaround.js'
import { fitTrackBeds } from './track-reservations.js'
import { goldenGateHeight, goldenGateSection } from './golden-gate.js'
import { roadAt } from './trip.js'
import { crookedWay, lombardRow } from './lombard.js'
import { bayHeight, onBayBridge } from './bay-bridge.js'
import { deckJoins, alignEntrance } from './deck-approaches.js'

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
export function section(route, at, row, bay, gate = false) {
  const fallback = !row && route.roads.findLast((r) => r.at <= at)
  const motorway =
    gate ||
    (row
      ? row.highway === 'motorway'
      : fallback?.freeway || /^(?:I-\d|Golden Gate Bridge)/.test(fallback?.name))
  const freeway = motorway || row?.highway === 'trunk'
  const oneway = gate || bay || !!(row?.oneway ?? motorway)
  const left =
    (row?.drivingSide || route.drivingSides?.findLast((side) => side.at <= at)?.side) === 'left'
  const lanes = gate
    ? 3
    : bay
      ? 5
      : clamp(
          row?.lanes ||
            (row?.lanesForward || 0) + (row?.lanesBackward || 0) ||
            (oneway ? (freeway ? 3 : 1) : 2),
          1,
          10,
        )
  const half =
    row?.id === bixbyWay
      ? 3.65
      : gate
        ? 4.7
        : bay
          ? 9.45
          : clamp((row?.width || lanes * (freeway ? 3.63 : 3.17) + 0.64) / 2, 1.43, 25)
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
  return {
    bay,
    gate,
    lanes,
    half,
    lane,
    divider,
    offset,
    oneway,
    forward,
    freeway,
    left,
    direction,
    row,
  }
}

// Sample cross sections on a fixed two-meter grid tied to the route origin.
// The taper must not move when the street chunk is rebuilt. Metadata remains
// discrete (for signs and details); only the rendered dimensions interpolate.
const smooth = (t) => t * t * (3 - 2 * t)
const mix = (a, b, t) => a + (b - a) * t

// Label lanes in world order, from left to right as seen while driving.
// At a right-hand drop the left index is unchanged. At a left-hand drop
// the right index is unchanged. The OSM way is still the pavement centre.
function throughLanes(route, rows, events) {
  const exits = new Map(events.filter((e) => e.type === 'exit').map((e) => [e.at, e]))
  const result = new Map()
  let run = [],
    low,
    high,
    direction
  function finish() {
    if (!run.length) return
    // Pick an actual lane shared by every section, resolving ties according
    // to the driving side. Do this once per inventory, never at mesh seams.
    const slot = direction === 1 ? Math.ceil((low + high) / 2) : Math.floor((low + high) / 2)
    const start = run[0].row.at,
      end = run.at(-1).row.until
    for (const { row, left, count } of run)
      result.set(row, { index: slot - left - (count - 1) / 2, start, end })
    run = []
  }
  for (const row of rows) {
    const cs = section(route, row.at, row, false)
    const link = row.highway?.endsWith('_link')
    if (!cs.oneway || !row.lanes || (!cs.freeway && !link)) {
      finish()
      continue
    }
    const prev = run.at(-1)
    const exit = exits.get(row.at)
    if (
      prev &&
      (row.at - prev.row.until > 1 || prev.link !== link || cs.direction !== direction || exit?.taken)
    )
      finish()
    let left = 0
    if (run.length) {
      const change = prev.count - cs.lanes
      // mergeSide denotes the lane that ends, not where its traffic goes.
      // With no side evidence, estimate an outer lane change; never turn
      // the estimate into a road sign or an instruction to the driver.
      const side = change > 0 && (prev.row.mergeSide || exit?.side)
      const onLeft = side ? side === 'left' : cs.left
      left = prev.left + (onLeft ? change : 0)
      if (left > high || left + cs.lanes - 1 < low) finish()
    }
    if (!run.length) {
      direction = cs.direction
      low = left = 0
      high = cs.lanes - 1
    } else {
      low = Math.max(low, left)
      high = Math.min(high, left + cs.lanes - 1)
    }
    run.push({ row, left, count: cs.lanes, link })
  }
  finish()
  return result
}

function shapeRoad(samples, joins, track, project) {
  const last = samples.length - 1
  const index = (i) => samples[clamp(i, 0, last)]
  for (let i = 0; i <= last; i++) {
    const s = samples[i]
    let highway = 16,
      deck = 32,
      join
    for (let j = Math.max(0, i - 32); j <= Math.min(last, i + 32); j++) {
      const r = samples[j],
        delta = Math.abs(j - i)
      if (r.cs.freeway || r.row?.highway?.endsWith('_link')) highway = Math.min(highway, delta)
      if ((r.bay || r.cs.gate) && delta <= deck) {
        deck = delta
        join = r
      }
    }
    // A one-lane ramp can meet a five-lane deck. The slab is fixed, so
    // finish widening on the approach rather than shifting the deck rails.
    // A motorway lane takes longer to open than an urban turn pocket. Limit
    // the support at a ramp boundary so the taper cannot reach across it.
    const run = s.through
    const room =
      run && !s.row.highway.endsWith('_link') ? Math.min(s.d - run.start, run.end - s.d) / 2 : 0
    const radius = Math.max(7 + 9 * smooth(1 - highway / 16), Math.min(40, room))
    let sum = 0,
      half = 0,
      offset = 0,
      lane = 0
    for (let k = -Math.floor(radius); k <= radius; k++) {
      const r = index(i + k)
      if (r.bay || r.cs.gate) continue
      const w = 1 + Math.cos((Math.PI * k) / radius)
      sum += w
      half += w * r.cs.half
      offset += w * r.cs.offset
      lane += w * r.cs.lane
    }
    const t = smooth(clamp((32 - deck) / 31, 0, 1))
    s.half = mix(sum ? half / sum : s.cs.half, join?.cs.half ?? 0, t)
    s.offset = mix(sum ? offset / sum : s.cs.offset, join?.cs.offset ?? 0, t)
    s.lane = mix(sum ? lane / sum : s.cs.lane, join?.cs.lane ?? 0, t)
    s.gateShift = 0
    if (join?.gate) {
      // Carry the endpoint tangent just past the abutment. Hold the
      // three lanes in the opening as the map diverges on the approach.
      const k = Math.round((join.d - s.d) / 2)
      const next = index(i + k + Math.sign(k))
      const delta = join.gate.shift - (next.gate?.shift ?? join.gate.shift)
      s.deckShift = t * (join.gate.shift + delta * deck * (1 - smooth(Math.min(1, deck / 8))))
      s.deckWeight = t
    }
    if (joins.length) alignEntrance(s, joins)

    // Average unit vectors, not compass angles that wrap at ±180°. Widen
    // the support on broad roads to avoid inverted curbs at sharp corners.
    const turn = s.row?.id === crookedWay ? 2.2 : Math.max(5, Math.min(16, s.half * 1.9))
    let dx = 0,
      dz = 0
    for (let k = -Math.floor(turn); k <= turn; k++) {
      const dir = index(i + k).dir
      const w = 1 + Math.cos((Math.PI * k) / turn)
      dx += Math.cos(dir) * w
      dz += Math.sin(dir) * w
    }
    const heading = Math.atan2(dz, dx)
    s.dx = Math.cos(heading)
    s.dz = Math.sin(heading)
  }
  // Smooth the *fitted* centerline at the transition from the curved
  // approaches to the fixed deck. The original map stays unmodified.
  for (let i = 0; i <= last; i++) {
    const s = samples[i]
    if (!s.deckWeight) continue
    let shift = 0,
      sum = 0
    for (let k = -5; k <= 5; k++) {
      const p = index(i + k)
      const w = 1 + Math.cos((Math.PI * k) / 6)
      sum += w
      shift += w * ((p.deckShift ?? 0) + (p.x - s.x) * s.dx + (p.z - s.z) * s.dz)
    }
    s.gateShift = mix(s.deckShift, shift / sum, s.deckWeight)
  }
  fitMotorways(samples, track, project)
  for (const s of samples) {
    const off = s.offset + s.gateShift
    s.laneX = s.x + s.dx * off
    s.laneZ = s.z + s.dz * off
  }
  // Vehicle suspension and steering follow a fair curve between the lane
  // centers. The pavement itself still passes through every source vertex.
  for (let i = 0; i <= last; i++) {
    const s = samples[i]
    const fair = (key) => {
      if (i === 0 || i === last) return s[key]
      const near = (index(i - 1)[key] + index(i + 1)[key]) / 2
      if (s.row?.id === crookedWay) return mix(s[key], near, 0.32)
      if (i === 1 || i === last - 1) return (s[key] + near) * 0.5
      const far = (index(i - 2)[key] + index(i + 2)[key]) / 2
      return (3 * s[key] + 4 * near + far) / 8
    }
    s.driveX = fair('laneX')
    s.driveZ = fair('laneZ')
    s.tight = 0
    for (let k = -4; k <= 4; k++)
      if (index(i + k).row?.id === crookedWay) s.tight += (5 - Math.abs(k)) / 25
  }
  // Average the sight line on interpolated roads. Use the outer
  // coefficients of a symmetric nine-tap binomial filter. Keeping a
  // missing pair's weight at the center preserves a straight approach
  // at either endpoint. Axle positions and tight switchbacks stay fixed.
  const weights = [56, 28, 8, 1]
  for (let i = 0; i <= last; i++) {
    const s = samples[i]
    let x = 0,
      z = 0
    const radius = track.pavement ? Math.min(i, last - i, weights.length) : 0
    for (let k = 1; k <= radius; k++) {
      const a = samples[i - k],
        b = samples[i + k]
      x += weights[k - 1] * (a.driveX - s.driveX + (b.driveX - s.driveX))
      z += weights[k - 1] * (a.driveZ - s.driveZ + (b.driveZ - s.driveZ))
    }
    s.aimX = s.driveX + (x * (1 - s.tight)) / 256
    s.aimZ = s.driveZ + (z * (1 - s.tight)) / 256
  }
}

// A bare-earth DEM can miss the narrow bench carrying a highway. A short
// excursion onto the cliff or into a cut has a steep local grade unsupported
// by the road farther ahead and behind. Steady hills, explicit grades,
// surveyed decks and city streets keep their own profiles.
function throughRoad(row) {
  return (row?.highway === 'primary' || row?.highway === 'trunk') && row.incline == null
}

function fitHighway(samples) {
  const last = samples.length - 1
  const grade = (i, r) => {
    const a = samples[Math.max(0, i - r)],
      b = samples[Math.min(last, i + r)]
    return (b.y - a.y) / (b.d - a.d || 1)
  }
  // A single break affects neighbouring stations. Fade into the ordinary
  // profile over the outer 68 metres, independently of the travel direction.
  const mask = new Float32Array(samples.length)
  const eligible = (s) => throughRoad(s.row) && s.crossing == null && !s.row.tunnel
  let any = false
  for (let i = 0; i <= last; i++) {
    if (!eligible(samples[i])) continue
    const short = grade(i, 3)
    // Always blend an inferred approach into its deck, even when filling
    // the gap removed the original steep pixels.
    if (!samples[i].highwayFit && (Math.abs(short) < 0.107 || Math.abs(short - grade(i, 50)) < 0.037))
      continue
    any = true
    for (let j = Math.max(0, i - 76); j <= Math.min(last, i + 76); j++) {
      mask[j] = Math.max(mask[j], smooth(clamp((76 - Math.abs(j - i)) / 34, 0, 1)))
    }
  }
  if (!any) return
  const y = samples.map((s) => s.y)
  // A DEM can follow a narrow drainage channel under the embankment
  // even without a mapped bridge. Interpolate only between two ordinary
  // road shoulders above a drop too steep on *both* sides. Never span
  // a tagged structure, an explicit incline or a change of road class.
  const radius = 24
  for (let i = radius; i + radius <= last; i++) {
    const s = samples[i]
    if (!mask[i] || s.y > samples[i - 1].y || s.y > samples[i + 1].y) continue
    const a = samples[i - radius],
      b = samples[i + radius]
    const run = b.d - a.d
    if (Math.min(a.y, b.y) - s.y < (run / 2) * 0.16 || Math.abs(a.y - b.y) > run * 0.09) continue
    const span = samples.slice(i - radius, i + radius + 1)
    if (span.some((p) => !eligible(p) || p.row.bridge || p.row.highway !== s.row.highway)) continue
    for (let j = i - radius + 1; j < i + radius; j++)
      y[j] = Math.max(y[j], mix(a.y, b.y, (samples[j].d - a.d) / run))
  }
  for (let i = 0; i <= last; i++) {
    const s = samples[i]
    if (!mask[i] || !eligible(s)) continue
    // Symmetric triangular weights preserve a continuous linear grade.
    // Shrink the support on both sides at the boundary of a road class.
    let sum = 25 * y[i],
      weight = 25
    for (let k = 1; k < 25 && i >= k && i + k <= last; k++) {
      if (!eligible(samples[i - k]) || !eligible(samples[i + k])) break
      sum += (25 - k) * (y[i - k] + y[i + k])
      weight += 2 * (25 - k)
    }
    s.y = mix(s.y, sum / weight, mask[i])
    s.highwayFit = mask[i]
  }
  // Bound the steepest unsupported changes symmetrically. A forward-only
  // rate limit drags an uphill outlier downhill for tens of metres, putting
  // passing cars on different elevations when the route is reversed.
  const low = samples.map((s) => s.y)
  const high = low.slice()
  for (const direction of [1, -1]) {
    for (let i = direction > 0 ? 1 : last - 1; i >= 0 && i <= last; i += direction) {
      const j = i - direction
      if (!samples[i].highwayFit || !samples[j].highwayFit) continue
      const limit = mix(0.55, 0.208, Math.max(mask[i], mask[j]))
      low[i] = Math.min(low[i], low[j] + limit)
      high[i] = Math.max(high[i], high[j] - limit)
    }
  }
  for (let i = 0; i <= last; i++) if (samples[i].highwayFit) samples[i].y = (low[i] + high[i]) * 0.5
}

export function roadProfile(route, track) {
  // Sample the same bounded alignment for the mesh, driver and traffic.
  // Keep the original track and station numbers for navigation and signs.
  const pavement = track.pavement ?? track
  let city,
    project,
    deck,
    joins = [],
    rows = [],
    motionEvents = [],
    start,
    end,
    samples = [],
    structures = [],
    circles = [],
    slots = new Map()
  function setMap(map, frame) {
    city = map
    project = frame
    deck = decks(map)
    samples = []
  }
  function events(features) {
    motionEvents = features.filter((s) => ['signal', 'stop', 'speed'].includes(s.type))
    rows = features.filter((s) => s.type === 'road').sort((a, b) => a.at - b.at)
    slots = throughLanes(route, rows, features)
    structures = []
    for (const row of rows) {
      const type = row.tunnel ? 'tunnel' : row.bridge ? 'bridge' : ''
      if (!type) continue
      const last = structures.at(-1)
      if (last && last.type === type && row.at - last.end < 0.5) last.end = row.until
      else structures.push({ start: row.at, end: row.until, type, highway: throughRoad(row) })
    }
    samples = []
  }
  function raw(d, abutment = false) {
    const [lon, lat] = pavement.point(d),
      [x, z] = project(lat, lon)
    const angle = pavement.bearing(d, 3),
      dir = angle * radians
    const name = roadAt(route, d)
    const row = lombardRow(lon, lat, name, rowAt(rows, d))
    const ground = (abutment ? city?.ground.survey?.(lat, lon) : undefined) ?? city?.ground(x, z) ?? 0
    const bay = onBayBridge(lon, lat, angle, name)
    const gate = goldenGateSection(lon, lat, angle, name)
    const bixby = bixbyStation(lon, lat, angle, row, name)
    const specialized =
      bixby != null
        ? bixbyHeight(bixby)
        : (gate?.y ?? bayHeight(lon, lat, angle, name, city ? ground : undefined))
    const crossing = specialized ?? (!row?.tunnel ? deck(x, z, dir) : null)
    const cs = section(route, d, row, bay, gate != null)
    const through = !bay && !cs.gate && slots.get(row)
    if (through) cs.offset = through.index * cs.lane
    return {
      d,
      x,
      z,
      dir,
      bay,
      gate,
      bixby,
      row,
      crossing,
      y: crossing ?? ground,
      through,
      cs,
    }
  }
  // Infer an abutment from the approach itself. The first DEM pixel past
  // a bridge tag often still straddles the ravine. Move the 32 m grade
  // estimate past any steep bank, then extend that measured road back to
  // the deck. Work in route metres, independent of the camera window.
  function abutment(at, sign, fit) {
    const end = raw(clamp(at + sign * 0.5, 0, track.distance), fit)
    if (!fit || end.crossing != null || !throughRoad(end.row)) return end.y
    const points = []
    for (let d = 12; d <= 68 && points.length < 5; d += 8) {
      const m = at + sign * d
      if (m < 0 || m > track.distance) break
      const s = raw(m, true)
      if (!throughRoad(s.row) || s.row.bridge || s.row.tunnel || s.crossing != null) break
      // A climb over 16% here is inconsistent with the road on the
      // bench. Don't include these terrain pixels in the approach fit.
      if (points.length && d <= 36 && s.y - points.at(-1).y > 8 * 0.16) points.length = 0
      points.push({ d, y: s.y })
    }
    if (points.length < 3) return end.y
    const median = (v) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]
    const slopes = []
    for (const [i, a] of points.entries())
      for (const b of points.slice(i + 1)) slopes.push((b.y - a.y) / (b.d - a.d))
    const grade = clamp(median(slopes), -0.105, 0.105)
    const y = median(points.map((p) => p.y - grade * p.d))
    if (points[0].d > 12 && y - end.y > 0.56) {
      // Correct the roadbed itself as well as the endpoint. Otherwise
      // smoothing the raw riverbank into the deck creates a dip at the
      // join and an artificial climb out. Never lower a road for a gap.
      const i = Math.max(0, Math.ceil((at - points[0].d - start) / 2))
      for (let k = i; k < samples.length && samples[k].d <= at + points[0].d; k++) {
        const s = samples[k]
        const d = (s.d - at) * sign
        if (d <= 0 || !throughRoad(s.row) || s.row.bridge || s.row.tunnel || s.crossing != null) continue
        const projected = y + grade * d
        if (s.y < projected) {
          s.y = projected
          s.highwayFit = true
        }
      }
    }
    return Math.abs(y - end.y) > 0.56 ? y : end.y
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
      const fit = city?.tiled && span.highway && span.type === 'bridge'
      const a = abutment(span.start, -1, fit),
        b = abutment(span.end, 1, fit)
      const i = Math.max(0, Math.ceil((span.start - start) / 2))
      for (let k = i; k < samples.length && samples[k].d <= span.end; k++) {
        const s = samples[k]
        if (s.crossing != null) continue
        const t = (s.d - span.start) / (span.end - span.start)
        s.y = a + (b - a) * t
        if (span.type === 'bridge')
          s.y += Math.sin(Math.PI * t) * Math.min(4, (span.end - span.start) * 0.012)
      }
    }
    if (city?.tiled) fitHighway(samples)
    const slopeLimit = (s) =>
      s.row?.highway === 'motorway' ? 0.18 : s.row?.highway?.endsWith('_link') ? 0.27 : 0.55
    // Remove isolated DEM spikes without flattening a continuous street
    // slope. The elevation filter leaves horizontal geometry alone.
    for (let i = 1; i < samples.length; i++) {
      const prev = samples[i - 1].y,
        s = samples[i]
      if (!s.bay && !s.gate && s.bixby == null)
        s.y = clamp(s.y, prev - slopeLimit(s), prev + slopeLimit(s))
    }
    for (let i = samples.length - 2; i >= 0; i--) {
      const next = samples[i + 1].y,
        s = samples[i]
      if (!s.bay && !s.gate && s.bixby == null)
        s.y = clamp(s.y, next - slopeLimit(s), next + slopeLimit(s))
    }
    joins = city ? deckJoins(track, rows, project, start, end) : []
    shapeRoad(samples, joins, track, project)
    if (city?.tramways?.size) {
      for (const s of samples) s.bedShift = 0
      fitTrackBeds(samples, city.tramways)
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
    circles = turningCircles(track, sample, start, end)
  }

  // Cubic Hermite interpolation with centered tangents gives matching first
  // derivatives across grid boundaries. Do not integrate from the last frame:
  // the pose at one station must also be identical when seeking or recording.
  function curve(d, key) {
    const last = samples.length - 1
    if (last <= 0) return samples[0]?.[key] ?? 0
    const u = clamp((d - start) / 2, 0, last)
    const i = Math.min(last - 1, Math.floor(u)),
      t = u - i
    const a = samples[i][key],
      b = samples[i + 1][key]
    const m = i === 0 ? b - a : (b - samples[i - 1][key]) / 2
    const n = i + 1 === last ? b - a : (samples[i + 2][key] - a) / 2
    return mix(a, b, smooth(t)) + t * (1 - t) * ((1 - t) * m - t * n)
  }
  const height = (d) => curve(d, 'y')
  function sample(d) {
    const m = clamp(d, 0, track.distance)
    const [lon, lat] = pavement.point(m),
      [x, z] = project(lat, lon)
    const angle = pavement.bearing(m, 3.5)
    const row = lombardRow(lon, lat, roadAt(route, m), rowAt(rows, m)),
      bay = onBayBridge(lon, lat, angle, roadAt(route, m))
    const gate = goldenGateHeight(lon, lat, angle, roadAt(route, m))
    const cs = section(route, m, row, bay, gate != null)
    const bixby = bixbyStation(lon, lat, angle, row, roadAt(route, m))
    let dir = angle * radians
    if (samples.length) {
      dir = Math.atan2(curve(m, 'dz'), curve(m, 'dx'))
      const nearest = samples[clamp(Math.round((m - start) / 2), 0, samples.length - 1)]
      if (nearest.fittedPair && nearest.row === row) cs.fittedPair = nearest.fittedPair
      cs.half = curve(m, 'half')
      cs.offset = curve(m, 'offset')
      cs.lane = curve(m, 'lane')
      cs.divider = cs.offset - cs.direction * cs.lane * 0.5
      if (joins.length) {
        const join = joins.find((j) => m >= j.at - j.length && m < j.at + 265)
        if (join) {
          cs.entrance = join
          if (m >= join.at) cs.paintOffset = curve(m, 'paintOffset')
        }
      }
    }
    const bedShift = samples.length && city?.tramways?.size ? curve(m, 'bedShift') : 0
    const shift = bedShift + (samples.length ? curve(m, 'gateShift') : 0)
    return {
      d: m,
      bedShift,
      ...(bixby != null && { bixby }),
      ...(samples[clamp(Math.round((m - start) / 2), 0, samples.length - 1)]?.highwayFit &&
        !row?.bridge &&
        !row?.tunnel && { highwayFit: true }),
      x: x + Math.cos(dir) * shift,
      z: z + Math.sin(dir) * shift,
      y: height(m),
      grade: (height(m + 5) - height(m - 5)) / 10,
      dir,
      dx: Math.cos(dir),
      dz: Math.sin(dir),
      ...cs,
    }
  }
  function lane(d) {
    return { x: curve(d, 'driveX'), z: curve(d, 'driveZ'), y: height(d) }
  }
  // Ease the rear and forward sight points onto the available road.
  // A hard clamp would step their velocity from zero to full speed at
  // a fixed distance after departure and before the end of every trip.
  function sight(room, reach) {
    const u = room - reach
    const span = Math.min(4, reach / 2)
    if (u <= -span) return 0
    if (u >= span) return u
    return (u + span) ** 2 / (4 * span)
  }
  function pose(d) {
    const p = sample(d),
      m = p.d
    if (!samples.length) return p
    // A short look-ahead begins steering into the turn. Endpoint clamping
    // prevents a vehicle or camera from driving past the actual route.
    // Keep the look-ahead within one of the eight hairpins. The broad
    // 18 m baseline otherwise points across the garden into the next bend.
    const tight = curve(m, 'tight')
    const a = sight(m, mix(7, 2.25, tight)),
      b = track.distance - sight(track.distance - m, mix(11, 3.45, tight))
    const east = curve(b, 'aimX') - curve(a, 'aimX')
    const north = curve(a, 'aimZ') - curve(b, 'aimZ')
    const dir = Math.hypot(east, north) > 0.01 ? Math.atan2(east, north) : p.dir
    const driver = {
      ...p,
      x: curve(m, 'driveX'),
      z: curve(m, 'driveZ'),
      dir,
      dx: Math.cos(dir),
      dz: Math.sin(dir),
      pitch: Math.atan2(height(b) - height(a), b - a),
    }
    for (const t of circles) if (Math.abs(m - t.at) < t.reach) return turningPose(t, driver, lane)
    return driver
  }
  return {
    setMap,
    events,
    build,
    sample,
    pose,
    height,
    get circles() {
      return circles
    },
    get motionEvents() {
      return motionEvents
    },
  }
}
