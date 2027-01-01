import { regionAt } from '../src/regions.js'

// Census tract estimates describe an area, never a particular resident or
// household. Only request totals, medians, and their published 90% margins.
const item = 'e6a8c068ebf248b185b221ebb350b1b4'
const metadata = 'https://www.arcgis.com/sharing/rest/content/items/' + item + '?f=json'
const endpoint =
  'https://services.arcgis.com/P3ePLMYs2RVChkJx/ArcGIS/rest/services/ACS_Population_and_Housing_Basics_View_Boundaries/FeatureServer/2/query'
const measures = {
  population: 'B01001_001',
  under18: 'B01001_calc_numLT18', // Residents, not percentages of the population
  age65plus: 'B01001_calc_numGE65',
  medianAge: 'B01002_001',
  medianIncome: 'B19049_001', // Household income in dollars of the final survey year
  households: 'B25002_002', // Occupied housing units
  ownerOccupied: 'B25003_002',
  renterOccupied: 'B25003_003',
  medianRent: 'B25058_001', // Monthly contract rent for units paying cash rent
  medianHomeValue: 'B25077_001', // Owner-occupied units
}
const fields = [
  'GEOID',
  'NAME',
  'State',
  'County',
  ...Object.values(measures).flatMap((k) => [k + 'E', k + 'M']),
].join(',')

function estimate(data, vintage) {
  const range = vintage?.accessInformation?.match(/\b(20\d\d)\s*[-–]\s*(20\d\d)\s+5-year\b/i)
  if (!range || Number(range[2]) - Number(range[1]) !== 4) return null
  if (data?.exceededTransferLimit || data?.features?.length !== 1) return null
  const row = data.features[0].attributes
  if (
    !/^\d{11}$/.test(row?.GEOID) ||
    ![row.NAME, row.County, row.State].every(
      (s) => typeof s === 'string' && s.trim() && s.length <= 120 && !/[<>\p{Cc}]/u.test(s),
    )
  )
    return null
  const result = {
    name: [row.NAME, row.County, row.State].join(', '),
    geography: 'Census tract',
    geoid: row.GEOID,
    source: 'U.S. Census Bureau · ACS 5-year estimates via Esri',
    url: 'https://www.arcgis.com/home/item.html?id=' + item,
    year: Number(range[2]),
    period: range[1] + '–' + range[2],
    marginOfError: {},
  }
  for (const [name, key] of Object.entries(measures)) {
    const value = row[key + 'E'],
      margin = row[key + 'M']
    // Suppressed or unavailable ACS values can be negative placeholders.
    if (!Number.isFinite(value) || value < 0) continue
    if (name === 'medianAge' ? value > 120 : !Number.isSafeInteger(value)) continue
    result[name] = value
    if (Number.isFinite(margin) && margin >= 0) result.marginOfError[name] = margin
  }
  return result.population == null ? null : result
}

// Seeking away cancels only that listener. An independently timed fetch can
// continue to serve another drive in the same small map cell.
function listen(task, signal) {
  if (!signal) return task
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason)
    signal.addEventListener('abort', stop, { once: true })
    task.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

export function createDemographics({ request = fetch, now = Date.now } = {}) {
  const cache = new Map()
  let vintage,
    busy = 0
  async function read(url) {
    const r = await request(url, { signal: AbortSignal.timeout(5500), redirect: 'error' })
    if (!r.ok) return null
    return r.json()
  }
  async function lookup(point) {
    // Esri rolls its latest layer forward. Read the survey period from the
    // item itself so a service refresh cannot leave an old year on the HUD.
    const params = new URLSearchParams({
      f: 'json',
      geometryType: 'esriGeometryPoint',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: fields,
      returnGeometry: 'false',
      geometry: point,
    })
    if (!vintage || now() >= vintage.until) {
      cache.clear()
      vintage = { until: now() + 3600_000, task: read(metadata).catch(() => null) }
    }
    const current = vintage
    const [data, info] = await Promise.all([read(endpoint + '?' + params), current.task])
    if (!info?.accessInformation) current.until = now() + 30000
    return estimate(data, info)
  }
  return async function demographics({ lat, lon, signal }) {
    signal?.throwIfAborted()
    if (!/^(?:US-|PR\b)/.test(regionAt(lon, lat))) return null
    // About one street block. Round before both caching and transmission.
    const point = lon.toFixed(3) + ',' + lat.toFixed(3)
    const hit = cache.get(point)
    if (hit && now() < hit.until) return listen(hit.task, signal)
    if (busy >= 4) return null
    busy++
    const entry = { until: Infinity }
    entry.task = lookup(point)
      .catch(() => null)
      .then((result) => {
        busy--
        entry.until = now() + (result ? 3600_000 : 30000)
        return result
      })
    cache.set(point, entry)
    if (cache.size > 256) cache.delete(cache.keys().next().value)
    return listen(entry.task, signal)
  }
}

export const demographics = createDemographics()
