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
  if (step.maneuver.type.includes('ramp')) return 'Ramp'
  return 'Local road'
}

function routeData(from, to, route) {
  const { distance, duration, legs, geometry } = route
  if (!(distance > 0 && duration > 0 && geometry?.coordinates?.length >= 2)) {
    throw new Error('Choose two places farther apart on the road network.')
  }
  let meters = 0
  const roads = [],
    drivingSides = []
  for (const leg of legs) {
    for (const step of leg.steps) {
      const name = roadName(step)
      if (step.driving_side && drivingSides.at(-1)?.side !== step.driving_side)
        drivingSides.push({ at: meters, side: step.driving_side })
      if (step.distance > 0 && roads.at(-1)?.name !== name) {
        roads.push({ at: +meters.toFixed(1), name })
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

function key(text) {
  return text.toLowerCase().replace(/[,.]/g, ' ').trim().replace(/\s+/g, ' ')
}

const places = new Map()
for (const { from } of featured) {
  const city = from.name.split(',')[0]
  const region = from.name.endsWith(', WA') ? 'Washington' : 'California'
  for (const alias of [city, from.name, city + ', ' + region, from.detail]) {
    places.set(key(alias), from)
    if (city.startsWith('Mount ')) places.set(key(alias.replace('Mount ', 'Mt ')), from)
  }
}

// Serialize each public service's requests separately, deduplicate concurrent searches,
// and retain a bounded cache in memory. No trip history is written to disk.
function service(label, maxEntries) {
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
          signal: AbortSignal.timeout(15000),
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

const geocode = service('Place search', 256)
const directions = service('Road routing', 12)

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
export async function searchPlaces(query) {
  if (typeof query !== 'string' || !query.trim() || query.length > 180) {
    throw new Error('Enter a place name of up to 180 characters.')
  }
  const q = query.trim()
  const coordinates = q.match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/)
  if (coordinates) return [validatePlace({ lat: +coordinates[1], lon: +coordinates[2] })]
  const builtIn = places.get(key(q))
  if (builtIn) return [builtIn]

  const base = (process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, '')
  const url = new URL(base + '/search')
  url.search = new URLSearchParams({
    q,
    format: 'jsonv2',
    addressdetails: 1,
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
      return validatePlace({
        name: region && region !== label ? label + ', ' + region : label,
        lat: +match.lat,
        lon: +match.lon,
        detail: match.display_name,
      })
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

export async function routeBetween(start, end) {
  const from = await resolvePlace(start)
  const to = await resolvePlace(end)
  if (sameLocation(from, to)) throw new Error('Choose two different places.')
  const preset = featured.find((route) => sameLocation(route.from, from) && sameLocation(route.to, to))
  if (preset) return preset

  const path = [from, to].map((p) => p.lon.toFixed(7) + ',' + p.lat.toFixed(7)).join(';')
  const base = (process.env.OSRM_URL || 'https://router.project-osrm.org').replace(/\/$/, '')
  const url = new URL(base + '/route/v1/driving/' + path)
  url.search = '?overview=full&geometries=geojson&steps=true&radiuses=5000;5000'
  const result = await directions(url)
  if (result.code === 'NoSegment')
    throw new Error('No connected road route found. Choose points within 5 km of the same road network.')
  if (result.code !== 'Ok' || !result.routes?.[0])
    throw new Error('No connected road route found between these places.')
  const data = routeData(from, to, result.routes[0])
  if (result.waypoints)
    data.snaps = result.waypoints.map((w) => ({ name: w.name, meters: w.distance, point: w.location }))
  return data
}
