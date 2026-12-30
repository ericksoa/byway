// All points are [longitude, latitude]. Distances are meters along the chosen drive.
import { readFile } from 'node:fs/promises'

const featured = ['seattle-snoqualmie', 'seattle-rainier', 'sf-monterey']
const url = (element) => 'https://www.openstreetmap.org/' + element.type + '/' + element.id
const tenth = (n) => Math.round(n * 10) / 10
const ref = (value) => value?.replace(/(^|;)(I|US|SR|CA) (\d)/g, '$1$2-$3')
const same = (p, [x, y]) => Math.abs(p.lon - x) < 0.0000011 && Math.abs(p.lat - y) < 0.0000011

function distances(route) {
  const coords = route?.coordinates
  if (
    !Array.isArray(coords) ||
    coords.length < 2 ||
    coords.length > 6500 ||
    !Number.isFinite(route.distance) ||
    route.distance <= 0 ||
    route.distance > 250000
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
    '(node.path["highway"~"^(motorway_junction|traffic_signals|stop)$"];' +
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
  return { nodes, touching, match }
}

function speed(tags, dir) {
  if (tags['maxspeed:conditional'] || tags['maxspeed:' + dir + ':conditional']) return
  const raw = tags['maxspeed:' + dir] || tags.maxspeed
  const parsed = /^(\d{1,3})\s*(mph|km\/h)?$/.exec(raw)
  if (parsed && Number(parsed[1]) > 0) return { limit: Number(parsed[1]), unit: parsed[2] || 'km/h' }
}

function exit(node, ways, outgoing) {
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
  if (!number && !dest && !highway) return
  return {
    type: 'exit',
    exit: number,
    ref: highway,
    dest,
    name: node.tags.name,
    taken: ramp && outgoing ? ramp === outgoing : undefined,
    evidence: 'motorway_junction',
    sources: ramp ? [url(node), url(ramp)] : [url(node)],
  }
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
  const { nodes, touching, match } = indexMap(osm.elements)
  const edges = route.coordinates.slice(1).map((c, i) => match(route.coordinates[i], c))
  const results = []
  let lastLimit, lastRef, lastStreet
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
      if (t && same(node, place) && applies) {
        if (t.highway === 'motorway_junction') {
          const record = exit(node, ways, linked ? edge.w : null)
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
      continue
    }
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
