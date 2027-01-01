import { setTimeout as wait } from 'node:timers/promises'
import cities from '../data/route-cities.json' with { type: 'json' }
import { regionAt } from '../src/regions.js'
import { gap } from './tour-places.mjs'

// GeoNames cities15000 (CC BY 4.0) supplies only candidate IDs, names and
// locations. Never display its undated population or send the driver's pin.
function nearby(point, country) {
  const matches = []
  for (const [id, name, lon, lat] of cities) {
    if (Math.abs(point.lat - lat) > 0.09) continue
    const distance = gap(point, { lat, lon })
    if (distance < 10000 && regionAt(lon, lat).slice(0, 2) === country)
      matches.push({ id, name, lon, lat, distance })
  }
  return matches.sort((a, b) => a.distance - b.distance).slice(0, 3)
}

// Require a city, town or municipality, a dated population statement with
// a publication or URL reference, and no part-only or deprecated values.
const types = ['Q515', 'Q3957', 'Q15284']
function query(ids) {
  const url = new URL('https://query.wikidata.org/sparql')
  url.searchParams.set('format', 'json')
  url.searchParams.set(
    'query',
    `SELECT DISTINCT ?id ?item ?loc ?country ?n ?date ?type WHERE {
  VALUES ?id { ${ids.map((id) => '"' + id + '"').join(' ')} }
  ?item wdt:P1566 ?id; wdt:P625 ?loc; wdt:P17/wdt:P297 ?country; p:P1082 ?statement.
  ?statement ps:P1082 ?n; pq:P585 ?date; wikibase:rank ?rank.
  FILTER(?rank != wikibase:DeprecatedRank)
  FILTER NOT EXISTS { ?statement pq:P518 ?part }
  FILTER EXISTS { ?statement prov:wasDerivedFrom ?ref. ?ref (pr:P248|pr:P854) ?source }
  VALUES ?type { ${types.map((type) => 'wd:' + type).join(' ')} }
  ?item wdt:P31/wdt:P279* ?type.
} ORDER BY DESC(?date) LIMIT 250`,
  )
  return url
}

function match(rows, candidates, country, point) {
  if (!Array.isArray(rows)) return null
  const entity = /^https?:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/
  for (const city of candidates) {
    let latest
    for (const row of rows) {
      if (row?.id?.value !== String(city.id) || row.country?.value !== country) continue
      const id = entity.exec(row.item?.value)?.[1]
      const type = entity.exec(row.type?.value)?.[1]
      const coords = /^Point\((-?[\d.]+) (-?[\d.]+)\)$/.exec(row.loc?.value)
      const date = row.date?.value
      const population = Number(row.n?.value)
      if (
        !id ||
        !types.includes(type) ||
        !coords ||
        !/^\d{4}-\d\d-\d\dT/.test(date) ||
        !(Date.parse(date) <= Date.now()) ||
        Number(date.slice(0, 4)) < 2000 ||
        !Number.isSafeInteger(population) ||
        population <= 0
      )
        continue
      const center = { lon: +coords[1], lat: +coords[2] }
      if (regionAt(center.lon, center.lat).slice(0, 2) !== country || gap(city, center) > 6000) continue
      const distanceM = Math.round(gap(point, center))
      if (distanceM > 10000) continue
      if (latest && (id !== latest.id || (date === latest.date && population !== latest.population)))
        return null
      if (!latest || date > latest.date) latest = { id, date, population, distanceM }
    }
    if (latest) {
      const period = latest.date.slice(0, 4)
      return {
        name: city.name,
        geography: 'Nearby city',
        population: latest.population,
        year: Number(period),
        period,
        source: 'Wikidata · GeoNames',
        url: 'https://www.wikidata.org/wiki/' + latest.id + '#P1082',
        distanceM: latest.distanceM,
      }
    }
  }
  return null
}

export function createCityPopulation({ request = fetch, now = Date.now } = {}) {
  const cache = new Map()
  let next = 0
  async function read(ids) {
    try {
      const r = await request(query(ids), {
        headers: {
          'User-Agent': 'Byway/1.0 (https://github.com/ericksoa/byway)',
          Accept: 'application/sparql-results+json',
        },
        signal: AbortSignal.timeout(5500),
        redirect: 'error',
      })
      if (!r.ok) return null
      return (await r.json()).results?.bindings
    } catch {
      return null
    }
  }
  return async function cityPopulation({ lat, lon, signal }) {
    signal?.throwIfAborted()
    const country = regionAt(lon, lat).slice(0, 2)
    if (!country || country === 'US' || country === 'PR') return null
    const point = { lat, lon }
    const candidates = nearby(point, country)
    if (!candidates.length) return null
    const ids = candidates.map((c) => c.id).sort((a, b) => a - b)
    const key = ids.join(',')
    let entry = cache.get(key)
    if (!entry || now() >= entry.until) {
      const delay = Math.max(0, next - now())
      if (delay > 3300) return null
      next = now() + delay + 1100
      entry = { until: Infinity }
      entry.task = wait(delay)
        .then(() => read(ids))
        .then((rows) => {
          entry.until = now() + (rows?.length ? 3600000 : 60000)
          return rows
        })
      cache.set(key, entry)
      if (cache.size > 128) cache.delete(cache.keys().next().value)
    }
    // Cancelling one listener must not cancel a lookup shared by another drive.
    let cancel
    const aborted =
      signal &&
      new Promise((_, reject) => {
        cancel = () => reject(signal.reason)
        signal.addEventListener('abort', cancel, { once: true })
      })
    try {
      const rows = await (aborted ? Promise.race([entry.task, aborted]) : entry.task)
      return match(rows, candidates, country, point)
    } finally {
      if (cancel) signal.removeEventListener('abort', cancel)
    }
  }
}
export const cityPopulation = createCityPopulation()
