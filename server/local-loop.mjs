import { mapService } from './routes.mjs'
import { gap } from './tour-places.mjs'
import { localStories } from './local-stories.mjs'
import { paceLoop } from './local-timing.mjs'
import { spokenText } from './spoken-location.mjs'
import { circuit } from './local-roads.mjs'
import { trackFor, formatTime } from '../src/trip.js'

const osm = mapService('Neighborhood map', 8, 22000)
async function loadMap(query) {
  const url = new URL(process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter')
  url.searchParams.set('data', query)
  const data = await osm(url)
  if (data.remark || !data.osm3s?.timestamp_osm_base || !Array.isArray(data.elements))
    throw Error('The neighborhood map was incomplete. Please preview again.')
  return data
}

const canonical = (s) =>
  spokenText(s.trim().toUpperCase())
    .toLowerCase()
    .replace(/[^\p{L}\d]/gu, '')
const location = (p) => p.lat.toFixed(3) + ',' + p.lon.toFixed(3)
const near = (a, b) => gap(a, b) < 12000

// Some streets have several disconnected sections with the same name.
// Look up the public street, then match the number inside those blocks on
// this machine. Never send the number or personal introduction to Overpass.
async function startingPoint(request, search, map, signal) {
  const { from, locale } = request
  if (!from) return
  const street = from.match(/^(\d+[a-z]?(?:[-/]\d+)?)\s+([^,]+)(?:,\s*(.*))?$/i)
  const city = locale || street?.[3] || (street ? request.area : '')
  const query = [street?.[2] || from, city && (street || !from.includes(city)) ? city : '']
    .filter(Boolean)
    .join(', ')
  const results = await search(query, { source: true })
  signal?.throwIfAborted()
  if (!results.length) throw Error('I couldn’t find the starting street. Include a city and region.')
  if (!street) return results[0]
  const points = [...new Set(results.slice(0, 4).map(location))]
  const blocks = await map(
    '[out:json][timeout:15];(' +
      points.map((p) => 'nwr["addr:housenumber"]["addr:street"](around:370,' + p + ');').join('') +
      ');out center;',
  )
  const matches = []
  for (const { tags: t, center, lat, lon } of blocks.elements) {
    if (
      t?.['addr:housenumber']?.toLowerCase() !== street[1].toLowerCase() ||
      canonical(t['addr:street'] || '') !== canonical(street[2])
    )
      continue
    const p = center || { lat, lon }
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue
    if (!matches.some((q) => gap(q, p) < 25))
      matches.push({ ...p, street: t['addr:street'], name: 'Starting point' })
  }
  if (matches.length !== 1)
    throw Error(
      'I couldn’t verify a single building on that street. Add the town and state, or give a nearby intersection instead.',
    )
  return matches[0]
}

async function district(request, start, search) {
  if (!request.area) return start
  const area = request.area.replace(/\s+in\s+/i, ', ')
  const names = [
    ...new Set([
      request.locale && !area.toLowerCase().includes(request.locale.toLowerCase())
        ? area + ', ' + request.locale
        : area,
      area,
    ]),
  ]
  // Some map labels omit the word District. A shop with the district
  // in its name is not a reliable center for the requested neighborhood.
  for (const name of [...names])
    if (/ district(?=,|$)/i.test(name)) names.push(name.replace(/ district(?=,|$)/i, ''))
  for (const name of names) {
    const rows = await search(name, { source: true, boundary: true })
    const label = canonical(name.split(',')[0])
    const pick = rows
      .filter(
        (p) =>
          (!start || near(p, start)) &&
          (canonical(p.name.split(',')[0]) === label ||
            p.boundary ||
            canonical(p.name.split(',')[0].replace(/^the /i, '')) === label),
      )
      .sort((a, b) => (start ? gap(a, start) - gap(b, start) : 0))[0]
    if (pick) return pick
  }
  throw Error(
    'I couldn’t match that neighborhood near the requested start. Include its city or choose a nearby park.',
  )
}

function roadQuery(center, radius) {
  const circle = '(around:' + radius + ',' + location(center) + ');'
  return (
    '[out:json][timeout:18];(' +
    [
      'way[highway~"^(residential|living_street|unclassified|tertiary|secondary|primary)$"]',
      'node[highway~"^(turning_circle|turning_loop|stop|give_way|traffic_signals|crossing)$"]',
      'node[barrier~"^(gate|lift_gate|bollard|block|bus_trap)$"]',
      'nwr[amenity=school][name]',
      'nwr[leisure=park][name]',
      'nwr[tourism~"^(museum|attraction)$"][name]',
    ]
      .map((s) => s + circle)
      .join('') +
    ');out geom;'
  )
}

function verify(road, choice) {
  const { turn, inside, pins } = choice
  const track = trackFor(road)
  const turnAt = turn && road.snaps?.[1]?.at
  if (
    !road.snaps ||
    road.snaps.length !== pins.length + 2 ||
    road.roads.some((r) => r.freeway || r.ferry) ||
    road.snaps.some((s, i) => s.meters > (i === 0 || i === pins.length + 1 ? 80 : 18))
  )
    return
  if (
    turn &&
    (!(turnAt >= 17) || road.snaps[1].meters > 3 || turnAt > gap(choice.start, turn) * 1.8 + 35)
  )
    return
  const reversals = []
  for (let i = 1; i < road.coordinates.length - 1; i++) {
    const at = track.vertexAt(i)
    if (Math.abs(((track.bearing(at - 3, 3) - track.bearing(at + 3, 3) + 540) % 360) - 180) > 145)
      reversals.push(at)
  }
  if (turn && !reversals.some((d) => Math.abs(d - turnAt) < 3)) return
  if (reversals.some((d) => !turn || Math.abs(d - turnAt) > 4)) return
  const samples = track.stations(0, road.distance, 18)
  const share =
    samples.filter((d) => {
      const [lon, lat] = track.point(d)
      return inside({ lon, lat })
    }).length / samples.length
  if (share < 0.8) return
  if (turn) {
    const diameter = Number.parseFloat(turn.tag.diameter)
    road.turnarounds = [
      {
        at: turnAt,
        radius: diameter >= 15 && diameter <= 40 ? diameter / 2 : 11,
        source: pins[0].source,
      },
    ]
  }
  return { share, turnAt }
}

function itinerary(road, turnAt, center) {
  const stops = []
  function add(name, at, source) {
    const [lon, lat] = track.point(at)
    stops.push({ name, at, lon, lat, ...(source && { source }) })
  }
  const track = trackFor(road)
  add('Start', 0)
  if (turnAt) add('Turn around in the cul-de-sac', turnAt, road.turnarounds[0].source)
  const step = road.distance / 5
  for (let i = 1; i < 5; i++) {
    const street = road.roads.find(
      (r) =>
        r.at >= step * (i - 0.25) &&
        r.at <= step * (i + 0.75) &&
        r.at > stops.at(-1).at + 140 &&
        r.name !== 'Local road' &&
        !stops.some((p) => p.name === r.name),
    )
    if (street) add(street.name, street.at)
  }
  add('Return to start', road.distance, center.source)
  return stops
}

export async function localLoop(request, { search, route, signal, map = loadMap }) {
  const seconds = request.seconds || 900
  const origin = await startingPoint(request, search, map, signal)
  signal?.throwIfAborted()
  const center = await district(request, origin, search)
  if (!center) throw Error('Name a neighborhood or give a starting place for the loop.')
  if (origin && gap(center, origin) > 2400)
    throw Error(
      'The starting point is outside this neighborhood. Try a closer landmark or an explicit trip between the two places.',
    )
  const radius = Math.min(2550, Math.max(900, seconds * 1.25, origin ? gap(origin, center) + 300 : 0))
  signal?.throwIfAborted()
  const data = await map(roadQuery(center, Math.round(radius + 180)))
  let best
  for (const factor of [1, 0.8, 1.22]) {
    signal?.throwIfAborted()
    const choice = circuit(data.elements, center, origin, {
      ...request,
      radius,
      seconds: seconds * factor,
    })
    if (!choice.pins.length) continue
    let road
    try {
      road = await route(choice.start, choice.start, choice.pins, { localLoop: true })
    } catch (error) {
      if (!/No connected road|did not reach every|different places/.test(error.message)) throw error
      continue
    }
    signal?.throwIfAborted()
    const check = verify(road, choice)
    if (!check) continue
    const timed = paceLoop(road, data, seconds)
    const delta = Math.abs(timed.duration - seconds)
    if (!best || best.delta > delta) best = { road: timed, check, delta }
    if (delta < 1) break
  }
  if (!best)
    throw Error(
      'I couldn’t verify a continuous loop on these streets. Try a different starting point or duration.',
    )
  const { road, check, delta } = best
  const localChapters = localStories(road, {
    topic: request.topic,
    focus: request.focus,
    signal,
    elements: data.elements,
  })
  const name = request.area ? center.name.split(',')[0] : 'Neighborhood'
  const count = new Set(road.roads.map((s) => s.name).filter((n) => n !== 'Local road')).size
  const summary = [
    check.turnAt ? 'Turn around in the cul-de-sac first.' : '',
    count > 1
      ? 'Explore ' + count + ' streets and return to the start.'
      : 'Follow the local roads back to the start.',
    delta > 15 ? 'Closest available loop is ' + formatTime(road.duration) + ' at 1×.' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return {
    route: road,
    title: name + ' · ' + formatTime(road.duration) + ' loop',
    topic: request.topic,
    localChapters,
    stops: itinerary(road, check.turnAt, center),
    note: summary,
    loop: {
      seconds,
      streets: count,
      turnaround: !!check.turnAt,
      boundary: !!center.boundary,
      inside: check.share,
    },
  }
}
