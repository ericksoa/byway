import { redwoodDecision } from './redwood-signs.mjs'
import { districtRoads } from './district-roads.mjs'
import { normalizeRefs as ref } from '../src/route-shields.js'
import { warningFromTags } from '../src/road-warnings.js'
import { parkingFlags } from './parking.mjs'
// All points are [longitude, latitude]. Distances are meters along the chosen drive.
import { readFile } from 'node:fs/promises'

const featured = ['seattle-snoqualmie', 'seattle-rainier', 'sf-monterey', 'sf-oakland']
const url = (element) => 'https://www.openstreetmap.org/' + element.type + '/' + element.id
const tenth = (n) => Math.round(n * 10) / 10
const same = (p, [x, y]) => Math.abs(p.lon - x) < 0.0000011 && Math.abs(p.lat - y) < 0.0000011

function distances(route, windowed = false) {
  const coords = route?.coordinates
  if (
    !Array.isArray(coords) ||
    coords.length < 2 ||
    (!windowed && coords.length > 6500) ||
    !Number.isFinite(route.distance) ||
    route.distance <= 0 ||
    (!windowed && route.distance > 250000)
  ) {
    throw Error('Sign coverage is limited to drives of up to 250 km and 6,500 points.')
  }
  const cumulative = [0]
  for (let i = 0; i < coords.length; i++) {
    const c = coords[i]
    if (
      !Array.isArray(c) ||
      c.length !== 2 ||
      !c.every(Number.isFinite) ||
      Math.abs(c[0]) > 180 ||
      Math.abs(c[1]) > 85
    )
      throw Error('Invalid coordinates.')
    if (i === 0) continue
    const [x, y] = coords[i - 1]
    const meters = 111195 * Math.hypot((c[0] - x) * Math.cos(((c[1] + y) * Math.PI) / 360), c[1] - y)
    cumulative.push(cumulative.at(-1) + meters)
  }
  const length = cumulative.at(-1)
  if (Math.abs(length - route.distance) > 0.03 * route.distance)
    throw Error('Route and length disagree.')
  return cumulative.map((d) => tenth((d * route.distance) / length))
}

export async function querySigns(route) {
  distances(route)
  // Only validated numeric values can enter the query. Include crossing streets
  // and ramps even when the drive itself continues along the main carriageway.
  const points = route.coordinates.map(([x, y]) => y.toFixed(6) + ',' + x.toFixed(6)).join(',')
  const data =
    '[out:json][timeout:45];node(around:2,' +
    points +
    ')->.path;' +
    '(node.path["highway"~"^(motorway_junction|traffic_signals|stop|give_way|crossing)$"];' +
    'way(bn.path)["footway"="crossing"];' +
    'node.path[~"^(traffic_sign|maxspeed|junction:ref|junction:name|exit_to)(:forward|:backward)?$"~"."];' +
    'way(bn.path)["highway"!~"^(path|footway|cycleway|pedestrian|steps|bridleway|track|construction|proposed)$"]["highway"];);out geom;'
  const response = await fetch(process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: new URLSearchParams({ data }),
    signal: AbortSignal.timeout(50000),
    headers: {
      'User-Agent': process.env.ROUTING_USER_AGENT || 'Byway-local/1.0 (personal route planner)',
    },
  })
  if (!response.ok) throw Error('Road sign lookup unavailable.')
  return response.json()
}

// A router may cut a segment at a pin. Require a strict interior point
// within the same coordinate tolerance as a complete edge.
function interior([x, y], a, b) {
  const dx = b.lon - a.lon,
    dy = b.lat - a.lat
  const t = ((x - a.lon) * dx + (y - a.lat) * dy) / (dx * dx + dy * dy)
  return t > 0 && t < 1 && same({ lon: x, lat: y }, [a.lon + dx * t, a.lat + dy * t])
}

// An approach matches only if two successive points match an actual drivable
// OSM edge, in order. A nearby road, bridge or opposite carriageway won't do.
function indexMap(elements) {
  const edges = new Map(),
    nodes = new Map(),
    crossingWays = new Map(),
    touching = new Map()
  function add(map, key, value) {
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(value)
  }
  for (const w of elements) {
    if (!Number.isSafeInteger(w.id)) throw Error('Unusable OSM ID.')
    if (w.type === 'node') {
      nodes.set(w.id, w)
      continue
    }
    if (w.type !== 'way' || !w.geometry || w.geometry.length !== w.nodes.length) continue
    // A crossing footway may run beside, over, or even along a driving
    // segment. Only a shared OSM node proves that the two meet.
    if (w.tags.footway === 'crossing') {
      for (const node of w.nodes) add(crossingWays, node, w)
      continue
    }
    const one = w.tags.oneway ?? (w.tags.highway === 'motorway' ? 'yes' : 'no')
    const forward = one !== '-1',
      backward = !['yes', 'true', '1'].includes(one)
    for (let i = 0; i < w.nodes.length; i++) {
      add(touching, w.nodes[i], w)
      const p = w.geometry[i]
      const key = Math.round(p.lon * 1e6) + ',' + Math.round(p.lat * 1e6)
      if (forward && i + 1 < w.nodes.length)
        add(edges, key, { w, i, j: i + 1, dir: 'forward', one: !backward })
      if (backward && i > 0) add(edges, key, { w, i, j: i - 1, dir: 'backward', one: !forward })
    }
  }
  function match([x, y], end) {
    let found
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const key = Math.round(x * 1e6) + a + ',' + (Math.round(y * 1e6) + b)
        for (const edge of edges.get(key) || []) {
          const { w, i, j } = edge
          if (!same(w.geometry[i], [x, y]) || !same(w.geometry[j], end)) continue
          if (found) return // Don't select between overlapping, ambiguous ways.
          found = edge
        }
      }
    return found
  }
  // At an endpoint only one side of the pin is available. Require an
  // exact adjoining edge on the same directed way and an unambiguous
  // segment through the pin. Overlapping ways can have different lengths
  // or node IDs, so check geometry rather than just the shared node ID.
  function clipped(pin, anchor, adjacent, start) {
    if (!adjacent || !publicBranch(adjacent.w.tags, adjacent.dir)) return
    const { w, i, j } = adjacent
    const near = start ? i : j
    const far = start ? i - (j - i) : j + (j - i)
    if (!w.geometry[far] || !interior(pin, w.geometry[near], w.geometry[far])) return
    let found
    for (const group of edges.values()) {
      for (const edge of group) {
        const a = edge.w.geometry[start ? edge.j : edge.i]
        const b = edge.w.geometry[start ? edge.i : edge.j]
        if (!same(a, anchor) || (!same(b, pin) && !interior(pin, a, b))) continue
        if (found) return
        found = edge
      }
    }
    if (found?.w === w && found.dir === adjacent.dir && (start ? found.j : found.i) === near)
      return found
  }
  return { nodes, touching, crossingWays, match, clipped }
}

function speed(tags, dir) {
  if (tags['maxspeed:conditional'] || tags['maxspeed:' + dir + ':conditional']) return
  const raw = tags['maxspeed:' + dir] || tags.maxspeed
  const parsed = /^(\d{1,3})\s*(mph|km\/h)?$/.exec(raw)
  if (parsed && Number(parsed[1]) > 0) return { limit: Number(parsed[1]), unit: parsed[2] || 'km/h' }
}

// Only numeric lane counts and unambiguous units reach the renderer. A
// missing tag is different from an explicit negative or zero value.
function laneCount(value) {
  if (/^[1-9]\d?$/.test(value)) return Number(value)
}
function meters(value) {
  const m = /^(\d+(?:\.\d+)?)\s*(m|ft)?$/.exec(value)
  if (m && Number(m[1]) > 0) return Number(m[1]) * (m[2] === 'ft' ? 0.3048 : 1)
}
const flag = (value) => (value == null ? undefined : !['no', '0', 'false'].includes(value))
// A merge instruction is evidence for the ending lane only when the
// outermost lane itself carries it in the travel direction.
function mergeSide(edge) {
  const t = edge.w.tags
  const raw = t['turn:lanes:' + edge.dir] || (edge.one && t['turn:lanes'])
  if (!raw) return
  const lanes = raw.split('|')
  const count = laneCount(t['lanes:' + edge.dir]) ?? (edge.one ? laneCount(t.lanes) : null)
  if (lanes.length < 2 || (count && lanes.length !== count)) return
  const left = lanes[0] === 'merge_to_right',
    right = lanes.at(-1) === 'merge_to_left'
  if (left !== right) return left ? 'left' : 'right'
}
function road(edge) {
  const { w, dir } = edge
  const t = w.tags
  return {
    type: 'road',
    parking: parkingFlags(t),
    id: w.id,
    highway: t.highway,
    name: t.name,
    ref: ref(t['ref:' + dir] ?? t.ref),
    mergeSide: mergeSide(edge),
    lit: ['yes', 'no'].includes(t.lit) ? t.lit : undefined,
    layer: /^-?\d+$/.test(t.layer) ? Number(t.layer) : undefined,
    lanes: laneCount(t.lanes),
    lanesForward: laneCount(t['lanes:forward']),
    lanesBackward: laneCount(t['lanes:backward']),
    width: meters(t.width),
    oneway: edge.one,
    drivingSide: ['left', 'right'].includes(t.driving_side) ? t.driving_side : undefined,
    bridge: flag(t.bridge),
    tunnel: flag(t.tunnel),
    surface: t.surface,
    markings: ['yes', 'no'].includes(t.lane_markings) ? t.lane_markings : undefined,
    sidewalk: ['left', 'right', 'both', 'yes', 'no', 'separate'].includes(t.sidewalk)
      ? t.sidewalk
      : undefined,
    dir,
    evidence: 'way',
    sources: [url(w)],
  }
}

// Use explicit turn and destination lane tags together. A side is never
// inferred from the fact that a driver stays on or leaves a freeway.
function turnLane(approach, dest) {
  const { tags } = approach.w
  const lanes = tags['turn:lanes:' + approach.dir] || (approach.one && tags['turn:lanes'])
  if (!lanes) return
  const names =
    tags['destination:lanes:' + approach.dir] || (approach.one ? tags['destination:lanes'] : undefined)
  const count = laneCount(tags['lanes:' + approach.dir]) ?? (approach.one ? laneCount(tags.lanes) : null)
  const turnsByLane = lanes.split('|')
  if (
    (count && turnsByLane.length !== count) ||
    (names && names.split('|').length !== turnsByLane.length)
  )
    return
  const found = new Map()
  for (const [i, lane] of turnsByLane.entries()) {
    const sides = new Set(
      lane
        .split(';')
        .map((t) => /^(?:slight_|sharp_)?(left|right)$/.exec(t)?.[1])
        .filter(Boolean),
    )
    if (sides.size !== 1) continue
    const [side] = sides
    const targets =
      names
        ?.split('|')
        [i]?.split(';')
        .filter((s) => s && s !== 'none') || []
    if (dest && !dest.split(';').some((s) => targets.includes(s))) continue
    if (!found.has(side)) found.set(side, new Set())
    targets.forEach((s) => found.get(side).add(s))
  }
  if (found.size !== 1) return
  const [[side, targets]] = found
  // A turn from a shared lane is not an exit-only lane. The outer lane
  // must name this destination AND permit only the indicated turn.
  const outer = side === 'left' ? 0 : lanes.split('|').length - 1
  const turns = lanes.split('|')[outer].split(';')
  const labels = names?.split('|')[outer]?.split(';') || []
  const exclusive =
    !!dest &&
    turns.length === 1 &&
    /^(slight_|sharp_)?(left|right)$/.test(turns[0]) &&
    turns[0].endsWith(side) &&
    dest.split(';').some((label) => labels.includes(label))
  return {
    side,
    exclusive: exclusive || undefined,
    dest: targets.size === 1 ? [...targets][0] : undefined,
  }
}
// Keep the actual OSM slip road when a unique, drivable branch leaves
// the selected carriageway. Never fabricate its continuation or apply it
// to an exit being taken, even when the neighboring road has the same ref.
function alternateRamp(node, ramp, outgoing) {
  if (!outgoing || !ramp || outgoing.id === ramp.id) return
  const t = ramp.tags
  if (
    !['motorway_link', 'trunk_link'].includes(t.highway) ||
    !['yes', '1', 'true', '-1'].includes(t.oneway)
  )
    return
  if (
    flag(t.tunnel) ||
    flag(t.bridge) ||
    ['private', 'no'].includes(t.access) ||
    t.motorcar === 'no' ||
    ramp.geometry.length < 2
  )
    return
  const coords = t.oneway === '-1' ? ramp.geometry.toReversed() : ramp.geometry
  if (!same(node, [coords[0].lon, coords[0].lat]) || coords.some((p) => !Number.isFinite(p.lon + p.lat)))
    return
  return {
    id: ramp.id,
    coordinates: coords.map((p) => [p.lon, p.lat]),
    lanes: laneCount(t.lanes),
    width: meters(t.width),
  }
}

// A ramp's own ref can be an inventory or route number. Only junction:ref
// identifies the exit, and destination:* supplies the signed route names.
function signText(value) {
  if (typeof value !== 'string') return
  const labels = value
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s && !/^(?:none|yes|no|unknown)$/i.test(s))
  if (labels.length) return [...new Set(labels)].join(';')
}
function publicBranch(t, dir) {
  if (
    t.hov === 'designated' ||
    t.psv === 'designated' ||
    t.bus === 'designated' ||
    t.construction ||
    t['oneway:conditional']
  )
    return false
  for (const key of ['access', 'vehicle', 'motor_vehicle', 'motorcar']) {
    if (t[key + ':conditional'] || t[key + ':' + dir + ':conditional']) return false
    const value = t[key + ':' + dir] ?? t[key]
    if (value && !['yes', 'public', 'permissive', 'designated'].includes(value)) return false
  }
  return true
}
// Both carriageways sometimes share one OSM centerline. A one-way ramp
// heading back toward the driver's origin belongs to opposing traffic.
// Do not apply this inference to a maneuver the route actually takes.
function oppositeRamp(approach, ramp, backward) {
  const a = approach.w.geometry[approach.i]
  const b = approach.w.geometry[approach.j]
  const c = backward ? ramp.geometry.at(-2) : ramp.geometry[1]
  const x = Math.cos((b.lat * Math.PI) / 180)
  const u = (b.lon - a.lon) * x,
    v = b.lat - a.lat
  const w = (c.lon - b.lon) * x,
    h = c.lat - b.lat
  return u * w + v * h < -0.75 * Math.hypot(u, v) * Math.hypot(w, h)
}

function exitsAt(node, ways, outgoing, approach, road) {
  const junction = node.tags?.highway === 'motorway_junction'
  const mainline = ['motorway', 'trunk'].includes(approach.w.tags.highway)
  if (!junction && (!mainline || !outgoing)) return []
  // A vehicle arriving from an entrance does not face the signs for
  // drivers who were already traveling along the through lanes.
  const entering = !mainline && ['motorway', 'trunk'].includes(outgoing?.tags.highway)
  const junctionTags = node.tags || {}
  const number =
    junctionTags['ref:signed'] === 'no' || junctionTags.noref === 'yes'
      ? undefined
      : signText(junctionTags['junction:ref'] || (junction ? junctionTags.ref : undefined))
  const nodeName =
    junctionTags['name:signed'] === 'no'
      ? undefined
      : signText(junctionTags['junction:name'] || (junction ? junctionTags.name : undefined))
  const nodeDest = signText(junctionTags.exit_to)
  const candidates = []
  let touchesRamp = false
  for (const w of new Set(ways)) {
    if (w === approach.w || w.nodes.length < 2) continue
    const t = w.tags
    const ramp = ['motorway_link', 'trunk_link'].includes(t.highway)
    if (ramp) touchesRamp = true
    // One entrance can be legal from only one side of a divided approach.
    // Exclude the exact from/via/to movement, not the ramp itself.
    if (approach.w.prohibitedTurns?.some((turn) => turn.via === node.id && turn.to === w.id)) {
      if (ramp) (road.excludedJunctions ??= []).push([node.lon, node.lat])
      continue
    }
    if (entering && !ramp) continue
    if (!ramp && (!junction || !['motorway', 'trunk'].includes(t.highway))) continue
    const backward = w.nodes.at(-1) === node.id
    if (!backward && w.nodes[0] !== node.id) continue
    const dir = backward ? 'backward' : 'forward'
    const one = t.oneway ?? (t.highway === 'motorway' ? 'yes' : undefined)
    const directed = one === '-1' || ['yes', 'true', '1'].includes(one)
    if (directed && backward !== (one === '-1')) continue
    if (!directed && one && !['no', 'false', '0'].includes(one)) continue
    const start = w.geometry[backward ? w.geometry.length - 1 : 0]
    if (!start || !same(start, [node.lon, node.lat]) || !publicBranch(t, dir)) continue
    if (
      mainline &&
      ramp &&
      directed &&
      !approach.one &&
      outgoing &&
      w !== outgoing &&
      oppositeRamp(approach, w, backward)
    ) {
      // A fallback vector tile can contain the same undirected junction.
      // Record the map node on the approach so it cannot recreate the exit.
      ;(road.excludedJunctions ??= []).push([node.lon, node.lat])
      continue
    }
    // A two-way link may carry a destination for the entrance direction.
    // Use directional tags only, unless the travel direction is explicit.
    const read = (key) => signText(t[key + ':' + dir] ?? (directed ? t[key] : undefined))
    const exit = t['junction:ref:signed'] === 'no' ? undefined : read('junction:ref')
    const dest =
      signText([read('destination'), read('destination:street')].filter(Boolean).join(';')) ||
      read('exit_to')
    const highway = ref(read('destination:ref'))
    const refTo = ref(read('destination:ref:to'))
    const name = t['name:signed'] === 'no' ? undefined : read('junction:name')
    if (
      !exit &&
      !dest &&
      !highway &&
      !refTo &&
      !name &&
      !(ramp && (directed || junction) && (junction || nodeDest || nodeName || number))
    )
      continue
    candidates.push({ w, ramp, exit, dest, ref: highway, refTo, name })
  }
  // A continuing mainline often has its own destination tags. Do not use
  // them to fill an exit board for an inbound or inaccessible slip road.
  // A through way may advertise the *next* numbered exit. Do not
  // move that number onto a different, explicitly numbered off-ramp.
  const branches = touchesRamp
    ? candidates.filter((s) => s.ramp || (s.exit && (!number || s.exit === number)))
    : candidates
  if (!branches.length && (!junction || touchesRamp || entering)) return []
  const numbered = new Map()
  for (const candidate of branches) {
    if (!candidate.exit) continue
    if (!numbered.has(candidate.exit)) numbered.set(candidate.exit, [])
    numbered.get(candidate.exit).push(candidate)
  }
  const decisions = numbered.size
    ? [...numbered.entries()].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
    : [[number, branches]]
  const result = []
  for (const [exit, choices] of decisions) {
    // If the number is shared, only an actually driven branch can
    // disambiguate the destination. The common number remains usable.
    const selected = choices.length === 1 ? choices[0] : choices.find((s) => s.w === outgoing)
    const ramp = selected?.w
    const single = decisions.length === 1
    const name = selected?.name || (single ? nodeName : undefined)
    const survey = redwoodDecision(node.id, ramp?.id, exit)
    const dest = survey?.dest || selected?.dest || (single ? nodeDest : undefined)
    const ambiguous =
      dest &&
      branches.some(
        (other) =>
          other !== selected && other.dest?.split(';').some((label) => dest.split(';').includes(label)),
      )
    const arrow =
      !ambiguous && (dest || (single && junction && choices.length <= 1))
        ? turnLane(approach, dest)
        : undefined
    const sources = [url(node), ...(ramp ? [url(ramp)] : choices.map((c) => url(c.w)))]
    if (arrow || !junction) sources.push(url(approach.w))
    if (survey) sources.push(survey.source)
    if (!exit && !dest && !selected?.ref && !selected?.refTo && !name) continue
    result.push({
      type: 'exit',
      exit,
      ...(survey?.mappedUnsigned ||
      junctionTags['ref:signed'] === 'no' ||
      junctionTags.noref === 'yes' ||
      ramp?.tags['junction:ref:signed'] === 'no'
        ? { numberSuppressed: true }
        : {}),
      ref: survey?.ref ?? selected?.ref,
      refTo: selected?.refTo,
      dest: dest || name || (!ramp && arrow?.dest) || undefined,
      side: arrow?.side,
      exclusive: arrow?.exclusive,
      name,
      taken: ramp && outgoing ? ramp === outgoing : undefined,
      evidence: junction ? 'motorway_junction' : 'signed-link',
      branch: alternateRamp(node, ramp, outgoing),
      sources,
    })
  }
  return result
}

// The presence of a signal or pedestrian crossing alone says nothing
// about its paint. Preserve unknown, unmarked or conflicting records as
// gaps rather than inventing a zebra crossing or directional markings.
function crossingPaint(node, footways) {
  const tags = [node, ...footways].map((e) => e.tags)
  if (tags.some((t) => t.crossing === 'unmarked' || t.crossing === 'no')) return
  const markings = new Set(tags.map((t) => t['crossing:markings']).filter((m) => m && m !== 'yes'))
  if (markings.size !== 1) return
  const [pattern] = markings
  if (!['zebra', 'lines', 'ladder', 'zebra:paired'].includes(pattern)) return
  const way = footways.length === 1 ? footways[0] : null
  const width = meters(node.tags.width || way?.tags.width)
  const record = {
    type: 'crossing',
    pattern,
    evidence: 'crossing:markings',
    sources: [url(node), ...footways.map(url)],
  }
  if (width >= 1 && width <= 9) record.width = width
  if (way) {
    const i = way.nodes.indexOf(node.id)
    const a = way.geometry[Math.max(0, i - 1)],
      b = way.geometry[Math.min(i + 1, way.geometry.length - 1)]
    const east = (b.lon - a.lon) * Math.cos((node.lat * Math.PI) / 180),
      north = b.lat - a.lat
    if (Math.hypot(east, north) > 1e-7) record.bearing = tenth((Math.atan2(east, north) * 180) / Math.PI)
  }
  return record
}

// An isolated legal speed or a railway crossing is not evidence of a
// physical sign. Only draw the specific control when its node applies.
const limits = new Set([
  'maxspeed',
  'MX:SR-9',
  'US:R2-1',
  'DE:274',
  'GB:670',
  'CA:RB-1',
  'FR:B14',
  'ES:R-301',
])
export function postedSpeed(tags, code, dir) {
  if (limits.has(code)) return speed(tags, dir)
}

function warningOnApproach(tags, approach, ways) {
  // The direction of a way-relative sign on a shared intersection node
  // cannot be attributed to a single road.
  if (ways.length !== 1) return
  const directed = tags['traffic_sign:' + approach.dir]
  const warning = warningFromTags(tags, directed || tags.traffic_sign)
  if (!warning) return
  const direction = tags['traffic_sign:direction'] || tags.direction
  if (!direction) return directed || approach.one ? warning : undefined
  if (direction === approach.dir || direction === 'both') return warning
  // Compass bearings describe the face of the sign, looking back along
  // the incoming OSM edge. Reject cross traffic and ambiguous angles.
  const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  const bearing = /^\d{1,3}(?:\.\d+)?$/.test(direction) ? +direction : compass.indexOf(direction) * 45
  if (bearing < 0 || bearing > 360) return
  const a = approach.w.geometry[approach.i]
  const b = approach.w.geometry[approach.j]
  const east = (a.lon - b.lon) * Math.cos((b.lat * Math.PI) / 180)
  const north = a.lat - b.lat
  if (Math.hypot(east, north) < 1e-7) return
  if (Math.cos(Math.atan2(east, north) - (bearing * Math.PI) / 180) >= Math.cos(Math.PI / 6))
    return warning
}
export function extractSigns(route, osm) {
  if (
    osm.remark ||
    !osm.osm3s?.timestamp_osm_base ||
    !/openstreetmap\.org.*ODbL/i.test(osm.osm3s.copyright)
  ) {
    throw Error('Incomplete or unattributed Overpass response.')
  }
  // Geographically indexed snapshots can span an entire long drive.
  // Limit network queries in querySigns and signsAlong, not local parsing.
  const offsets = distances(route, true)
  const { nodes, touching, crossingWays, match, clipped } = indexMap(osm.elements)
  const coords = route.coordinates
  const edges = coords.slice(1).map((c, i) => match(coords[i], c))
  const start = !edges[0] && clipped(coords[0], coords[1], edges[1], true)
  if (!edges.at(-1)) edges[edges.length - 1] = clipped(coords.at(-1), coords.at(-2), edges.at(-2), false)
  if (start) edges[0] = start
  // A router can insert a via pin inside one OSM segment. Require the
  // complete directed edge plus its two contiguous neighbors on the same
  // way. The pin itself is never a source of junctions or controls.
  for (let i = 1; i + 2 < edges.length; i++) {
    const prev = edges[i - 1],
      next = edges[i + 2]
    if (edges[i] || edges[i + 1] || !prev || !next || prev.w !== next.w || prev.dir !== next.dir)
      continue
    const a = route.coordinates[i],
      b = route.coordinates[i + 2]
    const whole = match(a, b)
    if (whole?.w !== prev.w || whole.i !== prev.j || whole.j !== next.i || whole.dir !== prev.dir)
      continue
    if (!interior(coords[i + 1], whole.w.geometry[whole.i], whole.w.geometry[whole.j])) continue
    edges[i] = edges[i + 1] = whole
  }
  const results = []
  let lastLimit, lastRef, lastStreet, lastRoad
  for (let i = 0; i < edges.length; i++) {
    const approach = edges[i - 1],
      edge = edges[i],
      at = offsets[i]
    const place = route.coordinates[i]
    function add(record) {
      const sign = { at, point: place, ...record }
      results.push(sign)
      return sign
    }
    if (approach && approach !== edge) {
      const key = approach.w.nodes[approach.j]
      const node = nodes.get(key)
      const t = node?.tags
      const ways = touching.get(key)
      const direction = t?.['traffic_signals:direction'] || t?.['traffic_sign:direction'] || t?.direction
      const applies = !direction || direction === 'both' || direction === approach.dir
      const linked = edge && edge.w.nodes[edge.i] === key
      if (linked && t?.highway === 'crossing' && same(node, place)) {
        const crossing = crossingPaint(node, crossingWays.get(key) || [])
        if (crossing) add(crossing)
      }
      // Overpass returns untagged junctions only as shared node IDs and
      // coordinates within way geometry. An incoming link alone is no exit.
      if (
        applies &&
        (!node || same(node, place)) &&
        (t?.highway === 'motorway_junction' || (linked && ways.length > 1))
      ) {
        const anchor = node ?? { type: 'node', id: key, ...approach.w.geometry[approach.j] }
        for (const record of exitsAt(anchor, ways, linked ? edge.w : null, approach, lastRoad))
          add(record)
      }
      if (
        t &&
        same(node, place) &&
        linked &&
        !['traffic_signals', 'stop', 'give_way'].includes(t.highway)
      ) {
        const warning = warningOnApproach(t, approach, ways)
        if (warning)
          add({
            type: 'warning',
            ...warning,
            evidence: 'traffic_sign',
            sources: [url(node), url(approach.w)],
          })
      }
      if (t && same(node, place) && applies) {
        const directed = t['traffic_sign:' + approach.dir]
        const sign = directed || t.traffic_sign
        const known = direction || approach.one || directed
        const stop = t.highway === 'stop' || sign === 'stop' || sign === 'MX:SR-6' || sign === 'US:R1-1'
        const giveWay =
          t.highway === 'give_way' || sign === 'give_way' || sign === 'MX:SR-7' || sign === 'US:R1-2'
        let control
        if (t.highway === 'traffic_signals') control = 'signal'
        else if (stop && (known || t.stop === 'all')) control = 'stop'
        else if (giveWay && known) control = 'yield'
        if (control) add({ type: control, evidence: t.highway || 'traffic_sign', sources: [url(node)] })
        const limit = postedSpeed(t, sign, approach.dir)
        if (limit && known) {
          lastLimit = add({ type: 'speed', ...limit, evidence: 'traffic_sign', sources: [url(node)] })
        }
      }
      if (linked && !/^(motorway|trunk)/.test(approach.w.tags.highway)) {
        const cross = ways.find(
          (w) =>
            w.tags.name &&
            w.tags.name !== approach.w.tags.name &&
            /^(primary|secondary|tertiary|residential|unclassified|living_street)$/.test(w.tags.highway),
        )
        if (cross && (cross.tags.name !== lastStreet?.name || at - lastStreet.at > 35)) {
          lastStreet = add({
            type: 'street',
            name: cross.tags.name,
            evidence: 'name',
            sources: [url({ type: 'node', id: key }), url(cross)],
          })
        }
      }
    }
    if (!edge) {
      lastLimit = undefined
      lastRef = undefined
      lastRoad = undefined
      continue
    }
    if (lastRoad?.id !== edge.w.id || lastRoad.dir !== edge.dir) lastRoad = add(road(edge))
    lastRoad.until = offsets[i + 1]
    // The clipped departure carries road geometry, never a sign location.
    if (edge === start) continue
    const tags = edge.w.tags
    const limit = speed(tags, edge.dir)
    if (!limit) lastLimit = undefined
    else {
      if (limit.limit !== lastLimit?.limit || limit.unit !== lastLimit?.unit) {
        lastLimit = add({ type: 'speed', ...limit, evidence: 'maxspeed', sources: [url(edge.w)] })
      }
      if (lastLimit.sources.at(-1) !== url(edge.w)) lastLimit.sources.push(url(edge.w))
      lastLimit.until = offsets[i + 1]
    }
    const routeRef = lastRoad.ref
    if (routeRef && routeRef !== lastRef)
      add({ type: 'route', ref: routeRef, evidence: 'ref', sources: [url(edge.w)] })
    lastRef = routeRef
  }
  return results
}

export async function signsFor(id, reverse = false) {
  if (!featured.includes(id)) return []
  const name = id + (reverse ? '-reverse' : '')
  const file = new URL('../data/signs/' + name + '.json', import.meta.url)
  return JSON.parse(await readFile(file, 'utf8')).signs
}

const cache = new Map()
let next = 0
export async function signsAlong(route) {
  distances(route)
  const key = JSON.stringify(route.coordinates)
  if (cache.has(key)) return cache.get(key)
  const local = await districtRoads(route)
  if (cache.has(key)) return cache.get(key)
  const job = (async () => {
    const mapped = local && extractSigns(route, local.osm)
    // Only a matched directed way gives the local packet priority. A
    // long route can leave the district and still needs a network lookup.
    const hasRoad = mapped?.some((r) => r.type === 'road')
    if (local?.complete && hasRoad) return mapped
    try {
      if (Date.now() < next) throw Error('Please wait a moment before requesting more road signs.')
      next = Date.now() + 5000
      return extractSigns(route, await querySigns(route))
    } catch (e) {
      if (hasRoad) {
        await Promise.resolve()
        cache.delete(key)
        return mapped
      }
      throw e
    }
  })()
  if (cache.size >= 12) cache.delete(cache.keys().next().value)
  cache.set(key, job)
  try {
    return await job
  } catch (error) {
    cache.delete(key)
    throw error
  }
}

// API coordinates are normalized to the same linear measure as the player.
// Keep the Overpass request bounded even on a transcontinental route.
const measures = new WeakMap()
export async function signsWindow(route, at = 0) {
  if (!Number.isFinite(at)) throw Error('Invalid road position.')
  if (route?.border?.mode === 'historical') return { start: 0, end: route.distance, rows: [] }
  if (route?.coordinates?.length <= 6500 && route.distance <= 47000) {
    return { start: 0, end: route.distance, rows: await signsAlong(route) }
  }
  if (!measures.has(route)) measures.set(route, distances(route, true))
  const points = measures.get(route)
  const here = Math.max(0, Math.min(route.distance, at))
  const index = (d) => {
    let lo = 0,
      hi = points.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (points[mid] <= d) lo = mid
      else hi = mid
    }
    return lo
  }
  const center = index(here)
  const i = Math.max(index(here - 12000), center - 1650)
  const j = Math.min(index(here + 35000) + 1, i + 6499)
  const start = points[i],
    end = points[j]
  const local = { coordinates: route.coordinates.slice(i, j + 1), distance: end - start }
  const rows = await signsAlong(local)
  return {
    start,
    end,
    rows: rows.map((s) => {
      const item = { ...s, at: tenth(s.at + start) }
      if (s.until !== undefined) item.until = tenth(s.until + start)
      return item
    }),
  }
}
