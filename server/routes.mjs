import { corridors } from './corridor-atlas.mjs'
import { trackFor } from '../src/trip.js'
import { regionalSides } from '../src/traffic-regions.js'
import { normalizeRefs } from '../src/route-shields.js'
import { withCitySigns } from './route-cities.mjs'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

const attribution = [
  { name: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
  { name: 'OSRM', url: 'https://project-osrm.org/' },
]

function roadName(step) {
  const ref = step.ref
    ?.split(';')[0]
    .trim()
    .replace(/^([A-Z]{1,3}) (\d)/, '$1-$2')
  if (ref) return ref
  if (step.name) return step.name
  if (step.mode === 'ferry') return 'Ferry'
  if (step.maneuver?.type?.includes('ramp')) return 'Ramp'
  return 'Local road'
}

// OSRM steps report the roads the driver actually takes. A motorway
// maneuver alone supplies neither a posted exit number nor a destination.
// Never use maneuver.exit, which counts the exits around a roundabout.
function routeExit(step, station) {
  const { type, modifier, location } = step.maneuver || {}
  const exit = typeof step.exits === 'string' ? step.exits.trim() || undefined : undefined
  if (type !== 'off ramp' && (!exit || /roundabout|rotary|^(depart|arrive|on ramp)$/.test(type))) return

  const refs = [],
    connections = [],
    names = []
  // A destination list can be prefixed by one or more route references.
  // Keep unrecognized strings intact rather than promoting a street to a shield.
  const label = typeof step.destinations === 'string' ? step.destinations.trim() : ''
  const parts = (value) =>
    value
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter(Boolean)
  let places = label
  if (label) {
    const split = label.indexOf(':')
    const prefix = parts(split < 0 ? label : label.slice(0, split))
    const isReference =
      /^(?:TO\s+)?(?:[a-z]{1,2}|MEX|U\.S\.|Interstate|State Route|US (?:Route|Highway|Hwy))[- ]?\d+[a-z]?(?:\s+(?:north|south|east|west|[nsew])(?:bound)?)?$/i
    if (prefix.length && prefix.every((s) => isReference.test(s))) {
      for (const r of prefix) {
        if (/^TO\s/i.test(r)) connections.push(r.replace(/^TO\s+/i, ''))
        else refs.push(r)
      }
      places = split < 0 ? '' : label.slice(split + 1)
    }
    names.push(...parts(places))
  }
  // The ramp's own reference (e.g. a spur) need not be a signed
  // destination. Show it only when there is no destination legend.
  const ref = normalizeRefs(refs.length ? refs.join(';') : !label ? step.ref : undefined)
  const refTo = normalizeRefs(connections.join(';'))
  const name = step.name?.trim() || undefined
  if (!exit && !ref && !refTo && !names.length && !name) return
  const side = /^(?:(?:slight|sharp) )?(left|right)$/.exec(modifier)?.[1]
  const point =
    Array.isArray(location) &&
    location.length === 2 &&
    location.every(Number.isFinite) &&
    Math.abs(location[0]) <= 180 &&
    Math.abs(location[1]) <= 90
      ? location
      : undefined
  return {
    type: 'exit',
    at: +station.toFixed(1),
    point,
    exit,
    ref,
    refTo,
    dest: names.join(';') || undefined,
    name,
    side,
    taken: true,
    evidence: 'routing',
    sources: ['https://project-osrm.org/'],
  }
}

function routeData(from, to, route) {
  const { distance, duration, legs, geometry } = route
  if (!(distance > 0 && duration > 0 && geometry?.coordinates?.length >= 2)) {
    throw new Error('Choose two places farther apart on the road network.')
  }
  let meters = 0
  const roads = [],
    exits = [],
    drivingSides = []
  for (const leg of legs) {
    for (const step of leg.steps) {
      const name = roadName(step)
      const exit = routeExit(step, meters)
      if (exit) exits.push(exit)
      if (step.driving_side && drivingSides.at(-1)?.side !== step.driving_side)
        drivingSides.push({ at: meters, side: step.driving_side })
      // Preserve a controlled-access hint when a route number replaces
      // the road name. A US highway number by itself proves no lane layout.
      const freeway =
        /\b(?:freeway|motorway|autobahn|autostrada|autoroute|autopista)\b/i.test(step.name || '') ||
        step.intersections?.[0]?.classes?.includes('motorway') ||
        false
      const ferry = step.mode === 'ferry'
      if (
        step.distance > 0 &&
        (roads.at(-1)?.name !== name ||
          !!roads.at(-1)?.freeway !== freeway ||
          !!roads.at(-1)?.ferry !== ferry)
      ) {
        roads.push({
          at: +meters.toFixed(1),
          name,
          ...(freeway && { freeway }),
          ...(ferry && { ferry }),
        })
      }
      meters += step.distance
    }
  }
  return {
    from,
    to,
    distance,
    duration,
    roads,
    exits,
    coordinates: geometry.coordinates,
    drivingSides,
    attribution,
  }
}

// Opposite directions have different ramps, one-way streets and travel times.
const featured = ['seattle-snoqualmie', 'seattle-rainier', 'sf-monterey', 'sf-oakland'].flatMap((id) =>
  ['', '-reverse'].map((suffix) => ({
    preset: id,
    reverse: !!suffix,
    ...JSON.parse(
      readFileSync(new URL('../data/routes/' + id + suffix + '.json', import.meta.url), 'utf8'),
    ),
  })),
)

// One direction only. In reverse the routing service must respect the
// one-way switchbacks and choose a different road.
const golden = JSON.parse(
  readFileSync(new URL('../data/episodes/future/route.json', import.meta.url), 'utf8'),
)
featured.push({ ...golden, episode: 'golden-lombard' })

// The return leg takes a different highway. These use the live guide and
// normal road matcher, independent of the original narrated presets.
featured.push(...corridors)

function key(text) {
  return text.toLowerCase().replace(/[,.]/g, ' ').trim().replace(/\s+/g, ' ')
}

const places = new Map()
// One-way drives can finish at a place that has no preset starting there.
// A registered start keeps priority if the endpoint names coincide.
const states = { WA: 'Washington', CA: 'California', OR: 'Oregon' }
for (const place of [...corridors.map((r) => r.to), ...featured.map((r) => r.from)]) {
  const [city, code] = place.name.split(', ')
  const aliases = [city, place.name, place.detail]
  if (Object.hasOwn(states, code)) aliases.push(city + ', ' + states[code])
  for (const alias of aliases) {
    places.set(key(alias), place)
    if (city.startsWith('Mount ')) places.set(key(alias.replace('Mount ', 'Mt ')), place)
  }
}

// Serialize each public service's requests separately, deduplicate concurrent searches,
// and retain a bounded cache in memory. No trip history is written to disk.
export function mapService(label, maxEntries, timeout = 15000) {
  let queue = Promise.resolve()
  let nextRequest = 0
  const cache = new Map()
  return function request(url) {
    const id = url.toString()
    if (cache.has(id)) return cache.get(id)
    const result = queue.then(async () => {
      await wait(Math.max(0, nextRequest - Date.now()))
      nextRequest = Date.now() + 1100
      try {
        const response = await fetch(url, {
          headers: {
            'User-Agent': process.env.ROUTING_USER_AGENT || 'Byway-local/1.0 (personal route planner)',
          },
          signal: AbortSignal.timeout(timeout),
        })
        if (response.ok || response.status === 400) return await response.json()
      } catch {
        /* Avoid surfacing upstream URLs or HTML to the client. */
      }
      throw new Error(label + ' is unavailable. Try again later or select a built-in drive.')
    })
    cache.set(id, result)
    if (cache.size > maxEntries) cache.delete(cache.keys().next().value)
    queue = result.catch(() => cache.delete(id))
    return result
  }
}

const geocode = mapService('Place search', 256)
const directions = mapService('Road routing', 12)

function validatePlace(place) {
  if (
    !place ||
    !Number.isFinite(place.lat) ||
    !Number.isFinite(place.lon) ||
    Math.abs(place.lat) > 90 ||
    Math.abs(place.lon) > 180
  ) {
    throw new Error('Enter a place or a valid latitude, longitude pair.')
  }
  const { lat, lon } = place
  const name =
    typeof place.name === 'string' && place.name.trim()
      ? place.name.trim().slice(0, 180)
      : lat + ', ' + lon
  const detail = typeof place.detail === 'string' ? place.detail.slice(0, 380) : name
  return { name, lat, lon, detail }
}

// Only call on explicit submission. Nominatim's public API forbids autocomplete.
export async function searchPlaces(query, { source = false, boundary = false } = {}) {
  if (typeof query !== 'string' || !query.trim() || query.length > 180) {
    throw new Error('Enter a place name of up to 180 characters.')
  }
  const q = query.trim()
  const coordinates = q.match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/)
  if (coordinates) return [validatePlace({ lat: +coordinates[1], lon: +coordinates[2] })]
  const builtIn = places.get(key(q).replace(/^san josé(?= ca(?:lifornia)?$|$)/, 'san jose'))
  if (builtIn && !boundary) return [builtIn]

  const base = (process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, '')
  const url = new URL(base + '/search')
  url.search = new URLSearchParams({
    q,
    format: 'jsonv2',
    addressdetails: 1,
    ...(boundary && { polygon_geojson: 1, polygon_threshold: 0.00001 }),
    limit: 5,
    'accept-language': 'en',
  })
  let matches = await geocode(url)
  if (!Array.isArray(matches)) throw new Error('Try a more specific place name.')
  // A larger administrative area (e.g. Monterey County) can outrank its namesake town.
  const [line, locality, region] = q.split(',').map(key)
  const isAddress = locality && /^\d+\w*\s+/.test(line)
  const inTown = ({ address: a }) =>
    isAddress &&
    a &&
    [a.city, a.town, a.village, a.municipality, a.borough, a.suburb, a.city_district].some(
      (name) => name && key(name).replace(/^(city|town|village) of /, '') === locality,
    )
  // Some geocoders interpret the city as a state, then return a street
  // hundreds of kilometres away. Retry a spelled-out numbered street only
  // when the explicit town is missing from all the first results.
  if (isAddress && region && !matches.some(inTown)) {
    const ordinals = [
      'first',
      'second',
      'third',
      'fourth',
      'fifth',
      'sixth',
      'seventh',
      'eighth',
      'ninth',
      'tenth',
      'eleventh',
      'twelfth',
    ]
    const street = q.split(',')[0]
    const alias = street.replace(
      /\b([a-z]+)(?=\s+(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln)\b)/gi,
      (word) => {
        const n = ordinals.indexOf(word.toLowerCase()) + 1
        return n ? String(n) + (['', 'st', 'nd', 'rd'][n] || 'th') : word
      },
    )
    if (alias !== street) {
      const retry = new URL(url)
      retry.searchParams.set('q', alias + q.slice(street.length))
      const other = await geocode(retry).catch(() => [])
      if (Array.isArray(other) && other.some(inTown)) matches = other
    }
  }
  const score = (match) => (inTown(match) ? 2 : 0) + Number(key(match.name || '') === line)
  return matches
    .slice()
    .sort((a, b) => score(b) - score(a))
    .map((match) => {
      const address = match.address || {}
      const state = address['ISO3166-2-lvl4']?.match(/^(?:US|CA)-(.+)$/)?.[1]
      const street = [address.house_number, address.road].filter(Boolean).join(' ')
      const label =
        match.name ||
        (street
          ? [street, address.city || address.town || address.village].filter(Boolean).join(', ')
          : match.display_name.split(',')[0])
      const region = state || address.country
      const place = validatePlace({
        name: region && region !== label ? label + ', ' + region : label,
        lat: +match.lat,
        lon: +match.lon,
        detail: match.display_name,
      })
      if (
        boundary &&
        ['place', 'boundary'].includes(match.category ?? match.class) &&
        ['Polygon', 'MultiPolygon'].includes(match.geojson?.type)
      )
        place.boundary = match.geojson
      if (
        source &&
        ['node', 'way', 'relation'].includes(match.osm_type) &&
        Number.isSafeInteger(match.osm_id) &&
        match.osm_id > 0
      )
        place.source = 'https://www.openstreetmap.org/' + match.osm_type + '/' + match.osm_id
      return place
    })
}

async function resolvePlace(input) {
  if (typeof input !== 'string') return validatePlace(input)
  const [place] = await searchPlaces(input)
  if (!place)
    throw new Error('No match for “' + input.trim() + '”. Add a region or country and try again.')
  return place
}

const sameLocation = (a, b) => a.lat === b.lat && a.lon === b.lon

// OSRM can collapse a short segment at arrival, putting the nearest full
// overview vertex a few metres off the snapped point. On repeated streets
// prefer the occurrence matching that leg on the playback distance clock.
function markStops(data, legs) {
  const invalid = () => new Error('The road route did not reach every requested stop.')
  if (data.snaps?.length !== data.via.length + 2 || legs.length !== data.snaps.length - 1)
    throw invalid()
  const track = trackFor(data)
  let expected = 0
  data.snaps[0].at = 0
  for (let i = 1; i < data.snaps.length; i++) {
    const snap = data.snaps[i]
    const previous = data.snaps[i - 1].at
    const leg = legs[i - 1]
    expected += leg.distance ?? leg.steps.reduce((d, step) => d + step.distance, 0)
    if (i === data.snaps.length - 1) snap.at = data.distance
    else {
      const [lon, lat] = snap.point ?? []
      const east = 111320 * Math.cos((lat * Math.PI) / 180)
      let best = Infinity
      for (let j = 1; j < data.coordinates.length - 1; j++) {
        const [x, y] = data.coordinates[j]
        const gap = Math.hypot((lon - x) * east, (lat - y) * 111320)
        if (!(gap <= 6)) continue
        const at = track.vertexAt(j)
        const offset = Math.abs(at - expected) + gap * 3
        if (at > previous && offset < best) {
          snap.at = at
          best = offset
        }
      }
    }
    if (!(snap.at > previous && expected > 0)) throw invalid()
  }
}

export async function routeBetween(start, end, via = [], { localLoop = false } = {}) {
  if (!Array.isArray(via) || via.length > (localLoop ? 64 : 8))
    throw Error('Choose up to eight intermediate stops.')
  const from = await resolvePlace(start)
  const to = await resolvePlace(end)
  const stops = []
  for (const point of via) stops.push(await resolvePlace(point))
  const points = [from, ...stops, to]
  if (points.some((point, i) => i > 0 && sameLocation(points[i - 1], point)))
    throw new Error('Choose two different places.')
  if (!stops.length) {
    const preset = featured.find((route) => sameLocation(route.from, from) && sameLocation(route.to, to))
    if (preset) return withCitySigns(preset)
  }

  const path = points.map((p) => p.lon.toFixed(7) + ',' + p.lat.toFixed(7)).join(';')
  const base = (process.env.OSRM_URL || 'https://router.project-osrm.org').replace(/\/$/, '')
  const url = new URL(base + '/route/v1/driving/' + path)
  url.search =
    '?overview=full&geometries=geojson&steps=true&radiuses=' + points.map(() => 5000).join(';')
  if (localLoop) {
    url.searchParams.set(
      'radiuses',
      points.map((_, i) => (i && i < points.length - 1 ? 18 : 80)).join(';'),
    )
    url.searchParams.set('continue_straight', 'true')
  }
  const result = await directions(url)
  if (result.code === 'NoSegment')
    throw new Error('No connected road route found. Choose points within 5 km of the same road network.')
  if (result.code !== 'Ok' || !result.routes?.[0])
    throw new Error('No connected road route found between these places.')
  const data = routeData(from, to, result.routes[0])
  if (result.waypoints)
    data.snaps = result.waypoints.map((w) => ({ name: w.name, meters: w.distance, point: w.location }))
  if (stops.length) {
    data.via = stops
    markStops(data, result.routes[0].legs)
  }
  data.drivingSides = regionalSides(data)
  return withCitySigns(data)
}
