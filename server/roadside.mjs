import { districtRoads } from './district-roads.mjs'
import { objectFilters, streetObjects } from './street-objects.mjs'
import { corridorRoads } from './corridor-roads.mjs'
import { postedSpeed } from './signs.mjs'
import { warningFromTags, warningKind } from '../src/road-warnings.js'
// Optional roadside records retain mapped OSM coordinates. Only a verified
// road alignment can assign traffic controls or gantries to a directed drive.
import { normalizeRefs as ref } from '../src/route-shields.js'
import { readFile } from 'node:fs/promises'

const routes = ['sf-oakland', 'sf-monterey', 'seattle-snoqualmie', 'seattle-rainier']
const filters = [
  '["advertising"]',
  '["amenity"="advertising"]',
  '["highway"~"^(milestone|rest_area|services|service_area|destination_sign|gantry)$"]',
  '["man_made"~"^(gantry|advertising|billboard)$"]',
  '["information"="guidepost"]',
  '["railway"="level_crossing"]',
]
const xy = (p) => [p.lon, p.lat]
const id = (e) => e.type + '/' + e.id
const link = (e) => 'https://www.openstreetmap.org/' + id(e)
const rad = Math.PI / 180
const tenth = (n) => Math.round(n * 10) / 10
const compass = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
]
const angle = (a) => ((a % 360) + 360) % 360
function bearing(value) {
  if (compass.includes(value)) return compass.indexOf(value) * 22.5
  if (/^[-+]?\d{1,3}(?:\.\d+)?°?$/.test(value)) return angle(parseFloat(value))
}
function size(raw) {
  const m = /^(\d+(?:\.\d+)?)\s*(m|ft)?$/.exec(raw)
  if (m && +m[1] > 0) return +m[1] * (m[2] === 'ft' ? 0.3048 : 1)
}
function measure(route) {
  if (
    !Array.isArray(route?.coordinates) ||
    route.coordinates.length < 2 ||
    !(route.distance > 0) ||
    !Number.isFinite(route.distance)
  )
    throw Error('Invalid route.')
  const at = [0],
    edges = []
  for (const [i, point] of route.coordinates.entries()) {
    if (
      !Array.isArray(point) ||
      point.length !== 2 ||
      !point.every(Number.isFinite) ||
      Math.abs(point[0]) > 180 ||
      Math.abs(point[1]) > 85.05
    )
      throw Error('Invalid coordinates.')
    if (!i) continue
    const [x, y] = route.coordinates[i - 1]
    const mx = 111195 * Math.cos((point[1] + y) * 0.5 * rad)
    const dx = (point[0] - x) * mx,
      dz = (point[1] - y) * 111195
    const length = Math.hypot(dx, dz)
    if (length) edges.push({ i: i - 1, x, y, mx, length, dx, dz })
    at.push(at[i - 1] + length)
  }
  if (!at.at(-1) || Math.abs(at.at(-1) - route.distance) > route.distance * 0.03)
    throw Error('Route distance mismatch.')
  const scale = route.distance / at.at(-1)
  return { edges, at: at.map((v) => v * scale) }
}
export async function queryRoadside(route) {
  measure(route)
  if (route.distance > 250000 || route.coordinates.length > 6500)
    throw Error('Roadside lookup is too large.')
  const points = route.coordinates.map(([x, y]) => y.toFixed(6) + ',' + x.toFixed(6)).join(',')
  const data =
    '[out:json][timeout:80];node(around:88,' +
    points +
    ')->.near;node.near[~"^traffic_sign(:forward|:backward)?$"~"."]->.signs;(.signs;way(bn.signs)["highway"];way(bn.near)["traffic_sign"];' +
    objectFilters.map((t) => 'node.near' + t + ';').join('') +
    filters.map((t) => 'node.near' + t + ';way(bn.near)' + t + ';').join('') +
    'way(bn.near)["highway"~"^(motorway|trunk)$"];node.near["highway"="street_lamp"];' +
    'way(bn.near)["highway"~"^(primary|secondary|tertiary)$"]["oneway"~"^(yes|true|1|-1)$"];' +
    'node.near["amenity"~"^(restaurant|fast_food|cafe|ice_cream|food_court|pub|bar)$"]["name"];' +
    'node.near["shop"~"^(bakery|pastry|coffee|confectionery|deli|convenience)$"]["name"];' +
    'rel(bn.near)["type"="destination_sign"];);out geom;'
  const response = await fetch(process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: new URLSearchParams({ data }),
    signal: AbortSignal.timeout(95000),
    headers: {
      'User-Agent': process.env.ROUTING_USER_AGENT || 'Byway-local/1.0 (personal route planner)',
    },
  })
  if (!response.ok) throw Error('Roadside data unavailable.')
  return response.json()
}

// North is positive in this local metric frame. Positive lateral offset
// means the right side of the moving vehicle, even on the return route.
function nearest({ edges, at }, [lon, lat], span) {
  let result,
    best = Infinity
  for (const { i, x, y, mx, length, dx, dz } of edges) {
    const u = (lon - x) * mx,
      v = (lat - y) * 111195
    if (Math.abs(v) > length + 180 || Math.abs(u) > length + 180) continue
    let t
    if (span) {
      const [a, b] = span
      const ex = (b[0] - a[0]) * mx,
        ez = (b[1] - a[1]) * 111195
      const ax = (a[0] - x) * mx,
        az = (a[1] - y) * 111195
      const det = dx * ez - dz * ex
      // Reject parallel gantries and structures over adjacent carriageways.
      if (!det || Math.abs(det) < 0.7 * length * Math.hypot(ex, ez)) continue
      const along = (ax * dz - az * dx) / det
      t = (ax * ez - az * ex) / det
      if (t < 0 || t > 1 || along < 0 || along > 1) continue
    } else t = Math.max(0, Math.min(1, (u * dx + v * dz) / (length * length)))
    const dist = Math.hypot(u - dx * t, v - dz * t)
    if (dist >= best) continue
    best = dist
    result = {
      at: tenth(at[i] + (at[i + 1] - at[i]) * t),
      offset: tenth((u * dz - v * dx) / length),
      heading: angle(Math.atan2(dx, dz) / rad),
      dist,
    }
  }
  return result
}

function location(e) {
  if (e.type === 'node') return xy(e)
  if (e.type === 'relation') {
    const m = e.members?.find((m) => m.role === 'sign' && m.type === 'node')
    return m && xy(m)
  }
  if (!e.geometry?.length || e.geometry.some((p) => !p)) return
  const a = e.geometry[0],
    b = e.geometry.at(-1)
  if (a.lon === b.lon && a.lat === b.lat) {
    const points = e.geometry.slice(0, -1)
    return points.reduce(([x, y], p) => [x + p.lon / points.length, y + p.lat / points.length], [0, 0])
  }
  return [(a.lon + b.lon) / 2, (a.lat + b.lat) / 2]
}
function spanLength([a, b]) {
  return tenth(111195 * Math.hypot((a[0] - b[0]) * Math.cos((a[1] + b[1]) * 0.5 * rad), a[1] - b[1]))
}
function classify(t) {
  if (
    t.advertising ||
    t.amenity === 'advertising' ||
    ['advertising', 'billboard'].includes(t.man_made)
  ) {
    const kind = t.advertising || t.man_made || t.amenity
    if (
      ['billboard', 'poster_box', 'column', 'board', 'sign', 'screen', 'totem', 'advertising'].includes(
        kind,
      )
    )
      return ['advertising', kind]
  }
  if (t.highway === 'milestone' && t.distance) return ['milestone', 'milestone']
  if (['rest_area', 'services', 'service_area'].includes(t.highway)) return ['service', t.highway]
  if (t.railway === 'level_crossing') return ['warning', 'level_crossing']
  if (t.information === 'guidepost' && t.hiking !== 'yes') return ['guide', 'guidepost']
  if (t.type === 'destination_sign' || t.highway === 'destination_sign')
    return ['guide', 'destination_sign']
  const code = t.traffic_sign
  for (const dir of ['forward', 'backward']) {
    const sign = t['traffic_sign:' + dir] || code
    if (sign && (warningKind(sign) || postedSpeed(t, sign, dir))) return ['posted', sign]
  }
  if (!code) return
  if (code === 'rest_area' || /^US:D5-(1a?|2a?|5)$/.test(code)) return ['service', 'rest_area']
  if (/^US:D9-18b?$/.test(code) && t['destination:symbol']) return ['service', 'services']
  if (
    t.destination ||
    t['destination:distance'] ||
    t['destination:ref'] ||
    t['destination:ref:to'] ||
    ['destination', 'guide', 'variable_message', 'food'].includes(code)
  )
    return ['guide', code]
}

// A comma groups icons for one destination. Semicolons separate destinations
// and cannot establish that any one site offers all of those services.
const facilities = [
  ['fuel', 'fuel'],
  ['food', 'food'],
  ['lodging', 'lodging'],
  ['charging', 'charging_station', 'ev_charge', 'fuel_ev'],
  ['parking', 'parking'],
  ['toilets', 'toilets'],
  ['water', 'drinking_water'],
  ['picnic', 'picnic_table', 'picnic_site'],
  ['info', 'information', 'info'],
]
function serviceAmenities(t) {
  const symbol = t['destination:symbol'] || ''
  const icons =
    symbol.includes(';') || t.destination?.includes(';') ? [] : symbol.split(',').map((v) => v.trim())
  return facilities
    .filter(
      ([, key, ...alternates]) =>
        t[key] !== 'no' &&
        (t[key] === 'yes' ||
          t.amenity === key ||
          t.tourism === key ||
          icons.includes(key) ||
          alternates.some((name) => icons.includes(name) || t.tourism === name)),
    )
    .map(([name]) => name)
}

// A node's "forward" means the OSM way's order. It is not necessarily the
// simulator's direction of travel. Check adjacent route geometry as well.
function signedWay(node, ways, heading) {
  const candidates = []
  for (const way of ways || []) {
    if (!way.tags.highway || !way.geometry || !way.nodes) continue
    const i = way.nodes.indexOf(node.id)
    if (i < 0) continue
    const a = way.geometry[Math.max(0, i - 1)],
      b = way.geometry[Math.min(way.nodes.length - 1, i + 1)]
    if (!a || !b || (a.lon === b.lon && a.lat === b.lat)) continue
    const dir = Math.atan2((b.lon - a.lon) * Math.cos(node.lat * rad), b.lat - a.lat)
    const dot = Math.cos(heading * rad - dir)
    if (Math.abs(dot) < 0.95) continue
    const forward = dot > 0
    const one = way.tags.oneway ?? (way.tags.highway === 'motorway' ? 'yes' : 'no')
    if (one === '-1' ? forward : one === 'yes' && !forward) continue
    candidates.push({ way, forward, one })
  }
  if (candidates.some((c) => c.forward !== candidates[0].forward)) return
  return candidates[0]
}
// A detached sign must face the driven approach. Relative direction
// requires a unique, aligned OSM way, including for a one-way carriageway.
function postedControl(node, ways, hit, direction, faces, row) {
  if (node.type !== 'node' || ways?.length > 1 || hit.dist > 14) return
  if (
    direction &&
    String(direction)
      .split(';')
      .some((v) => /^[-+]?\d/.test(v) && (parseFloat(v) > 360 || parseFloat(v) < 0))
  )
    return
  const edge = hit.dist <= 0.4 && signedWay(node, ways, hit.heading)
  if (ways?.length && !edge) return
  const dir = edge ? (edge.forward ? 'forward' : 'backward') : undefined
  const t = node.tags
  const directed = dir && t['traffic_sign:' + dir]
  const code = directed || t.traffic_sign
  if (faces.length) {
    const front = faces.find((v) => Math.cos((v - hit.heading) * rad) <= -Math.cos(Math.PI / 6))
    if (front == null) return
    row.bearing = front
  } else {
    if (!edge) return
    if (
      direction
        ? direction !== dir && direction !== 'both'
        : !directed && !['yes', '-1'].includes(edge.one)
    )
      return
  }
  const warning = warningFromTags(t, code)
  const speed = postedSpeed(t, code, dir)
  if (!warning && !speed) return
  if (edge) row.sources.push(link(edge.way))
  return Object.assign(
    row,
    { evidence: 'traffic_sign', code },
    warning ? { type: 'warning', ...warning } : { type: 'speed', kind: code, ...speed },
  )
}
function record(e, type, kind, point, hit) {
  return {
    type,
    kind,
    id: id(e),
    point,
    at: hit.at,
    side: hit.offset < 0 ? 'left' : 'right',
    offset: hit.offset,
    sources: [link(e)],
  }
}
export function extractRoadside(route, osm) {
  if (
    osm.remark ||
    !osm.osm3s?.timestamp_osm_base ||
    !/openstreetmap\.org.*ODbL/i.test(osm.osm3s.copyright)
  )
    throw Error('Incomplete or unattributed roadside response.')
  const frame = measure(route)
  const rows = [],
    signWays = new Map(),
    gantries = new Map()
  for (const e of osm.elements) {
    if (!Number.isSafeInteger(e.id)) throw Error('Unsafe OSM ID.')
    const t = e.tags || {}
    if (e.type === 'way' && t.highway && e.nodes) {
      for (const node of e.nodes) {
        if (!signWays.has(node)) signWays.set(node, [])
        signWays.get(node).push(e)
      }
    }
    if (t.man_made !== 'gantry' && t.highway !== 'gantry') continue
    const point = location(e)
    if (!point?.every(Number.isFinite)) continue
    const ends = e.geometry?.length >= 2 ? [xy(e.geometry[0]), xy(e.geometry.at(-1))] : undefined
    const hit = nearest(frame, point, ends)
    if (!hit || (!ends && hit.dist > 1.5)) continue
    const row = record(e, 'gantry', 'gantry', point, hit)
    if (ends) {
      row.ends = ends
      row.width = spanLength(ends)
    }
    rows.push(row)
    for (const node of e.nodes || []) gantries.set(node, { e, hit })
  }
  for (const e of osm.elements) {
    const t = e.tags || {}
    const kind = classify(t)
    if (!kind) continue
    const [type, label] = kind
    const point = location(e)
    if (!point?.every(Number.isFinite)) continue
    const hit = nearest(frame, point)
    if (!hit) continue
    const row = record(e, type, label, point, hit)
    const gantry = gantries.get(e.id)
    const ad = type === 'advertising'
    const facility = type === 'service' && t.highway === label
    const infrastructure = facility || type === 'milestone'
    const range =
      ad || facility
        ? 88
        : type === 'milestone'
          ? 16
          : label === 'level_crossing'
            ? 0.45
            : label === 'guidepost'
              ? 12
              : 14
    if (!gantry && hit.dist > range) continue
    const direction = t['traffic_sign:direction'] || t.direction
    const faces = String(direction || '')
      .split(';')
      .map(bearing)
      .filter(Number.isFinite)
    const front = faces.find((v) => Math.cos((v - hit.heading) * rad) < -0.55)
    if (type === 'posted') {
      const control = postedControl(e, signWays.get(e.id), hit, direction, faces, row)
      if (control) rows.push(control)
      continue
    }
    if (ad) {
      if (faces.length) row.bearing = front ?? faces[0]
      for (const k of ['support', 'location', 'operator', 'sides']) if (t[k]) row[k] = t[k]
      if (t.lit || t.luminous) row.lit = (t.lit || t.luminous) === 'yes'
      if (t.animated) row.animated = t.animated === 'yes'
      if (size(t.width)) row.width = size(t.width)
      else if (e.geometry?.length === 2) row.width = spanLength(e.geometry.map(xy))
      if (size(t.height)) row.height = size(t.height)
    } else {
      if (faces.length && front == null) continue
      if (front != null) row.bearing = front
      if (['forward', 'backward'].includes(direction)) {
        if (hit.dist > 0.4) continue
        const edge = signedWay(e, signWays.get(e.id), hit.heading)
        if (!edge) continue
        if (edge.forward !== (direction === 'forward')) continue
        row.sources.push(link(edge.way))
      }
      if (
        !infrastructure &&
        !gantry &&
        label !== 'level_crossing' &&
        !faces.length &&
        !direction &&
        hit.dist > 3
      )
        continue
      if (gantry) {
        row.gantryId = id(gantry.e)
        row.sources.push(link(gantry.e))
        row.at = gantry.hit.at
      }
      if (type === 'milestone') {
        // OSM distance defaults to km even where driving distances are in miles.
        // ref names the road. It is never the number printed as a distance.
        const m = /^(\d{1,4}(?:\.\d{1,3})?)\s*(mi|km)?$/i.exec(t.distance.trim())
        if (!m) continue
        row.distance = t.distance.trim()
        row.value = +m[1]
        row.unit = m[2]?.toLowerCase() || 'km'
        if (t.ref) row.routeRef = ref(t.ref)
        if (t.carriageway_ref) row.carriageway = t.carriageway_ref
      } else if (t.distance || t['destination:distance']) {
        row.distance = t.distance || t['destination:distance']
        const m = /^(\d+(?:\.\d+)?)\s*(mi|km)$/.exec(t.distance)
        if (m) {
          row.value = +m[1]
          row.unit = m[2]
        }
      }
      if (type === 'service') {
        if (
          t.disused === 'yes' ||
          t.abandoned === 'yes' ||
          ['no', 'private'].includes(t.access) ||
          ['no', 'private'].includes(t.motor_vehicle)
        )
          continue
        row.amenities = serviceAmenities(t)
        row.evidence = facility ? 'mapped-facility' : 'mapped-sign'
        if (facility && t.toilets === 'no' && label === 'rest_area' && !t.name) {
          if (row.amenities.includes('picnic')) row.kind = 'picnic_area'
          else if (row.amenities.includes('parking')) row.kind = 'parking_area'
          else continue
        }
        if (!facility && row.distance && /^\d+(?:\.\d+)?\s*(mi|km|m)$/i.test(row.distance))
          row.advance = row.distance
        if (!facility && label === 'services' && !row.amenities.length) continue
      }
      if (t.destination) row.dest = t.destination
      if (t['destination:ref:to']) row.refTo = ref(t['destination:ref:to'])
      if (t['destination:symbol']) row.symbol = t['destination:symbol']
      if (t['junction:ref']) row.exit = t['junction:ref']
    }
    if (t.name) row.name = t.name
    // The object's own ref can be an inventory ID. Only destination:ref
    // identifies the signed route on a panel tagged with a junction number.
    const roadRef =
      t['destination:ref'] ||
      (type !== 'guide' || (!t['junction:ref'] && !t['destination:ref:to']) ? t.ref : undefined)
    if (roadRef) row.ref = ref(roadRef)
    if (t.inscription || t.text || t['traffic_sign:text'])
      row.text = t.inscription || t.text || t['traffic_sign:text']
    rows.push(row)
  }
  return rows.sort((a, b) => a.at - b.at || a.offset - b.offset)
}

export async function roadsideFor(routeId, reverse = false) {
  if (!routes.includes(routeId)) return []
  const name = routeId + (reverse ? '-reverse' : '')
  return JSON.parse(
    await readFile(new URL('../data/roadside/' + name + '.json', import.meta.url), 'utf8'),
  ).rows
}

export async function presetRoadside(id, reverse = false) {
  if (!routes.includes(id)) return { rows: [] }
  const [rows, highways] = await Promise.all([
    roadsideFor(id, reverse),
    readFile(new URL('../data/roadside/' + id + '-corridor.json', import.meta.url), 'utf8').then(
      JSON.parse,
    ),
  ])
  return { rows, highways }
}

// Keep restaurant identities separate from traffic controls. Use individual
// nodes, not the centroid of a mall or an assumed location along the street.
export function extractRestaurants(osm) {
  const places = []
  for (const e of osm.elements) {
    const t = e.tags
    if (e.type !== 'node' || !t?.name || !Number.isSafeInteger(e.id) || !xy(e).every(Number.isFinite))
      continue
    const category = /^(restaurant|fast_food|cafe|ice_cream|food_court|pub|bar)$/.test(t.amenity)
      ? t.amenity
      : /^(bakery|pastry|coffee|confectionery|deli|convenience)$/.test(t.shop)
        ? t.shop
        : null
    if (!category || t.disused === 'yes' || t.abandoned === 'yes' || t.access === 'private') continue
    if (t.level && !t.level.split(';').some((s) => s.trim() === '0')) continue
    const number = t['addr:housenumber'],
      street = t['addr:street']
    const address = t['addr:full'] || (number && street ? number + ' ' + street : '')
    const commons = t.wikimedia_commons || t.image
    places.push({
      id: 'n' + e.id,
      point: xy(e),
      name: t.name,
      category,
      address,
      hours: t.opening_hours,
      url: link(e),
      sourceDate: (osm.placesDate || osm.osm3s.timestamp_osm_base).slice(0, 10),
      brandId: /^Q[1-9]\d*$/.test(t['brand:wikidata']) ? t['brand:wikidata'] : undefined,
      photoUrl: /^File:[^/\\?#<>]+\.(jpe?g|png|webp)$/i.test(commons)
        ? 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(commons)
        : undefined,
    })
  }
  return places
}

const cache = new Map()
let nextLookup = 0
export async function roadsideWindow(route, at = 0) {
  if (!Number.isFinite(at)) throw Error('Invalid road position.')
  if (route?.border?.mode === 'historical') return { start: 0, end: route.distance, rows: [] }
  const marks = measure(route).at
  const position = Math.max(0, Math.min(route.distance, at))
  function index(m) {
    let lo = 0,
      hi = marks.length - 1
    while (hi - lo > 1) {
      const i = (lo + hi) >> 1
      if (marks[i] > m) hi = i
      else lo = i
    }
    return lo
  }
  const i = Math.max(index(position - 7000), index(position) - 500)
  const j = Math.min(index(position + 21000) + 1, i + 1900)
  const start = marks[i],
    end = marks[j]
  const local = { distance: end - start, coordinates: route.coordinates.slice(i, j + 1) }
  const key = JSON.stringify(local.coordinates)
  function windowData({ rows, restaurants, highways, objects }) {
    return {
      start,
      end,
      restaurants,
      objects,
      highways,
      rows: rows.map((r) => ({ ...r, at: tenth(start + r.at) })),
    }
  }
  if (cache.has(key)) return windowData(await cache.get(key))
  const district = await districtRoads(local)
  if (cache.has(key)) return windowData(await cache.get(key))
  const job = (async () => {
    if (district?.complete) return district.osm
    try {
      if (Date.now() < nextLookup) throw Error('Please wait before requesting more roadside data.')
      nextLookup = Date.now() + 6000
      return await queryRoadside(local)
    } catch (e) {
      if (!district) throw e
      await Promise.resolve()
      cache.delete(key)
      return district.osm
    }
  })().then((osm) => ({
    rows: extractRoadside(local, osm),
    restaurants: extractRestaurants(osm),
    objects: streetObjects(osm),
    highways: corridorRoads(osm),
  }))
  if (cache.size >= 12) cache.delete(cache.keys().next().value)
  cache.set(key, job)
  try {
    return windowData(await job)
  } catch (e) {
    cache.delete(key)
    throw e
  }
}
