import { parkingFlags } from './parking.mjs'
// All points are [longitude, latitude]. Distances are meters along the chosen drive.
import { readFile } from 'node:fs/promises'

const featured = ['seattle-snoqualmie', 'seattle-rainier', 'sf-monterey', 'sf-oakland']
const url = (element) => 'https://www.openstreetmap.org/' + element.type + '/' + element.id
const tenth = (n) => Math.round(n * 10) / 10
const ref = (value) => value?.replace(/(^|;)(I|US|SR|CA) (\d)/g, '$1$2-$3')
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
    '(node.path["highway"~"^(motorway_junction|traffic_signals|stop|crossing)$"];' +
    'way(bn.path)["footway"="crossing"];' +
    'node.path[~"^(traffic_sign|maxspeed)(:forward|:backward)?$"~"."];' +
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
  return { nodes, touching, crossingWays, match }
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
function road(edge) {
  const { w, dir } = edge
  const t = w.tags
  return {
    type: 'road',
    parking: parkingFlags(t),
    id: w.id,
    highway: t.highway,
    name: t.name,
    ref: ref(t.ref),
    lanes: laneCount(t.lanes),
    lanesForward: laneCount(t['lanes:forward']),
    lanesBackward: laneCount(t['lanes:backward']),
    width: meters(t.width),
    oneway: edge.one,
    bridge: flag(t.bridge),
    tunnel: flag(t.tunnel),
    surface: t.surface,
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
  const names = tags['destination:lanes:' + approach.dir] || (approach.one && tags['destination:lanes'])
  const found = new Map()
  for (const [i, lane] of lanes.split('|').entries()) {
    const side = lane.match(/(?:^|;)(?:slight_|sharp_)?(left|right)(?:;|$)/)?.[1]
    if (!side) continue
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

function exit(node, ways, outgoing, approach) {
  // A freeway fork can be two motorway ways, with no motorway_link at all.
  // A numbered branch is authoritative even if the drive stays on the mainline.
  const branches = ways.filter((w) => {
    const t = w.tags
    const directional =
      t['junction:ref'] || t.destination || t['destination:ref'] || t['destination:street']
    return (
      (t.highway.endsWith('_link') || directional) &&
      w.nodes[t.oneway === '-1' ? w.nodes.length - 1 : 0] === node.id
    )
  })
  const options = branches.filter(
    ({ tags: t }) =>
      t.access !== 'no' &&
      t.motor_vehicle !== 'no' &&
      t.hov !== 'designated' &&
      (!node.tags.ref || !t['junction:ref'] || t['junction:ref'] === node.tags.ref),
  )
  if (branches.length && !options.length) return
  const numbered = node.tags.ref && options.find((w) => w.tags['junction:ref'] === node.tags.ref)
  const ramp = numbered || (options.length === 1 ? options[0] : options.find((w) => w === outgoing))
  const tags = ramp?.tags || {}
  const dest =
    [...new Set([tags.destination, tags['destination:street']].filter(Boolean))].join(';') ||
    node.tags.exit_to
  const number = tags['junction:ref'] || node.tags.ref
  const highway = ref(tags['destination:ref'])
  const arrow = turnLane(approach, dest)
  const sources = [url(node)]
  if (ramp) sources.push(url(ramp))
  if (arrow && !sources.includes(url(approach.w))) sources.push(url(approach.w))
  if (!number && !dest && !highway) return
  return {
    type: 'exit',
    exit: number,
    ref: highway,
    dest: dest || (!ramp && arrow?.dest) || undefined,
    side: arrow?.side,
    exclusive: arrow?.exclusive,
    name: node.tags.name,
    taken: ramp && outgoing ? ramp === outgoing : undefined,
    evidence: 'motorway_junction',
    branch: alternateRamp(node, ramp, outgoing),
    sources,
  }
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

export function extractSigns(route, osm) {
  if (
    osm.remark ||
    !osm.osm3s?.timestamp_osm_base ||
    !/openstreetmap\.org.*ODbL/i.test(osm.osm3s.copyright)
  ) {
    throw Error('Incomplete or unattributed Overpass response.')
  }
  const offsets = distances(route)
  const { nodes, touching, crossingWays, match } = indexMap(osm.elements)
  const edges = route.coordinates.slice(1).map((c, i) => match(route.coordinates[i], c))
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
    if (approach) {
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
      if (t && same(node, place) && applies) {
        if (t.highway === 'motorway_junction') {
          const record = exit(node, ways, linked ? edge.w : null, approach)
          if (record) add(record)
        }
        if (
          t.highway === 'traffic_signals' ||
          (t.highway === 'stop' && (direction || approach.one || t.stop === 'all'))
        ) {
          add({
            type: t.highway === 'stop' ? 'stop' : 'signal',
            evidence: t.highway,
            sources: [url(node)],
          })
        }
        const sign = t['traffic_sign:' + approach.dir] || t.traffic_sign
        const limit = speed(t, approach.dir)
        if (
          limit &&
          sign === 'maxspeed' &&
          (direction || approach.one || t['traffic_sign:' + approach.dir])
        ) {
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
    const routeRef = ref(tags.ref)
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
  if (Date.now() < next) throw Error('Please wait a moment before requesting more road signs.')
  next = Date.now() + 5000
  const job = querySigns(route).then((osm) => extractSigns(route, osm))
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
  if (route?.coordinates?.length <= 6500 && route.distance <= 250000) {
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
