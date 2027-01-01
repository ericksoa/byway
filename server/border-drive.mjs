// Public-domain search seeds compiled by scripts/border-drives.py. The atlas
// supplies actual linework on both sides, never straight-line interpolations
// between geocoded country centres or evidence of a border's current status.
import archive from '../data/border-archive.json' with { type: 'json' }
import catalog from '../data/border-drives.json' with { type: 'json' }
import shapes from '../src/region-boundaries.json' with { type: 'json' }
import { regionIndex } from '../src/regions.js'
import { regionalSides } from '../src/traffic-regions.js'
import { trackFor } from '../src/trip.js'
import { routeBetween } from './routes.mjs'

const atlas = [
  {
    name: 'Natural Earth • Roads 5.0.0 (2021)',
    url: 'https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_roads.zip',
  },
  {
    name: 'Natural Earth • Land boundaries 5.1.0',
    url: 'https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_boundary_lines_land.zip',
  },
  {
    name: 'Natural Earth • Map units 5.1.1',
    url: 'https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_map_units.zip',
  },
]
const names = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' })
const normalize = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .replace(/^the\s+|[^\p{Letter}\p{Number}]/gu, '')
const codes = new Map([
  ['usa', 'US'],
  ['unitedstatesofamerica', 'US'],
  ['uk', 'GB'],
  ['britain', 'GB'],
  ['greatbritain', 'GB'],
  ['russianfederation', 'RU'],
  ['czechrepublic', 'CZ'],
  ['turkey', 'TR'],
  ['uae', 'AE'],
  ['ivorycoast', 'CI'],
  ['drc', 'CD'],
])
for (const code of new Set(shapes.map(([s]) => s.slice(0, 2)))) {
  const name = names.of(code)
  if (name && code !== 'XD') {
    codes.set(normalize(name), code)
    codes.set(code.toLowerCase(), code)
  }
}
function country(input) {
  const code = typeof input === 'string' && input.length <= 100 && codes.get(normalize(input.trim()))
  if (!code) throw new Error('Use two country names or two-letter country codes for a border drive.')
  return code
}

const region = regionIndex(shapes, { strict: true })
const side = (point) => region(...point).slice(0, 2)

// Validate the whole driven path, including original vertices between
// samples. Do not accept a nearby ferry, a trip via a third country, or
// two snaps onto the same shore. A small gap can occur along a river.
function crossing(route, a, b) {
  if (
    !(route.distance > 0 && route.distance <= 40000) ||
    side(route.coordinates[0]) !== a ||
    side(route.coordinates.at(-1)) !== b ||
    route.roads.some((road) => road.ferry || road.name === 'Ferry')
  )
    return
  const track = trackFor(route)
  let lastA = 0,
    firstB,
    lastLand = 0
  for (const d of track.stations(0, route.distance, 80)) {
    const c = side(track.point(d))
    if (!c) continue
    if (d - lastLand > 1200) return
    lastLand = d
    if (c === a && firstB === undefined) lastA = d
    else if (c === b) firstB ??= d
    else return
  }
  if (!(lastA >= 200 && route.distance - firstB >= 200)) return
  return Math.round((lastA + firstB) / 2)
}

function metres([x, y], [u, v]) {
  return 111195 * Math.hypot((u - x) * Math.cos(((v + y) * Math.PI) / 360), v - y)
}

function illustration({ ref, line }, a, b, reverse = false) {
  const coordinates = reverse ? line.toReversed() : line
  const place = (code, [lon, lat]) => ({
    name: names.of(code),
    detail: names.of(code) + ' • border region',
    lon,
    lat,
  })
  let distance = 0
  for (let i = 1; i < coordinates.length; i++) distance += metres(coordinates[i - 1], coordinates[i])
  return {
    from: place(a, coordinates[0]),
    to: place(b, coordinates.at(-1)),
    coordinates,
    distance,
    duration: distance / 15,
    roads: [{ at: 0, name: ref || 'Border region' }],
    exits: [],
    cities: [],
    distanceBoards: [],
    drivingSides: [{ at: 0, side: 'right' }],
    attribution: atlas,
  }
}

// An atlas illustration is the only mode for these requests. No current
// route or crossing search is made in either direction.
const historicalOnly = new Set(['RUUA', 'BYUA', 'KPKR'])

export async function borderDrive(fromCountry, toCountry, directions = routeBetween) {
  const a = country(fromCountry),
    b = country(toCountry)
  if (a === b) throw new Error('Choose two different countries for a border drive.')
  const key = [a, b].sort().join('')
  const from = names.of(a),
    to = names.of(b)
  const identity = { from, to, fromCode: a, toCode: b }
  const recorded = archive.routes[a + b]
  if (recorded) {
    const road = illustration(recorded, a, b)
    const at = trackFor(road).vertexAt(recorded.crossing)
    const [way, version] = archive.boundary
    const sources = [
      { name: archive.source, url: archive.url },
      {
        name: 'Archived country boundary • January 2021',
        url: 'https://www.openstreetmap.org/way/' + way + '/history/' + version,
      },
    ]
    return {
      ...road,
      drivingSides: regionalSides(road),
      attribution: sources,
      border: {
        ...identity,
        at,
        mode: 'historical',
        sources,
        snapshot: archive.date,
        notice:
          'Historical simulation of E105 from a January 2021 map. The scenery is illustrative. This is a conflict zone. Do not use this simulation for travel.',
      },
    }
  }
  let fallback
  for (const entry of catalog[key] || []) {
    const road = illustration(entry, a, b, a > b)
    const at = crossing(road, a, b)
    if (at === undefined) continue
    fallback ??= {
      ...road,
      border: {
        ...identity,
        at,
        mode: 'historical',
        sources: atlas,
        row: entry.row,
        notice:
          'Historical simulation on a generalized 2021 atlas road. Current access is unverified. Do not use for travel.',
      },
    }
    if (historicalOnly.has(key)) break
    let route
    try {
      route = await directions(road.from, road.to)
    } catch (error) {
      // Another road can resolve a disconnected pair, but never repeat a
      // request to a service that has timed out or reported an outage.
      if (error?.message?.startsWith('No connected road route')) continue
      break
    }
    const station = crossing(route, a, b)
    if (
      station === undefined ||
      route.distance > road.distance * 2.4 ||
      route.snaps?.some((s) => s.meters > 2500) ||
      metres(road.coordinates[0], route.coordinates[0]) > 2500 ||
      metres(road.coordinates.at(-1), route.coordinates.at(-1)) > 2500
    )
      continue
    const sources = [...route.attribution, ...atlas]
    // Preview pins must match the first and last driven vertices, even
    // when a coarse atlas endpoint landed beside the road.
    const snapped = (place, [lon, lat]) => ({ ...place, lon, lat })
    return {
      ...route,
      from: snapped(road.from, route.coordinates[0]),
      to: snapped(road.to, route.coordinates.at(-1)),
      attribution: sources,
      border: {
        ...identity,
        at: station,
        mode: 'mapped',
        sources,
        notice:
          'Virtual drive on mapped roads. Border position is approximate. Access and opening status are unverified.',
      },
    }
  }
  if (!fallback)
    throw new Error('No mapped land-border drive is available between ' + from + ' and ' + to + '.')
  fallback.drivingSides = regionalSides(fallback)
  return fallback
}
