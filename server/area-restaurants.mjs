import { districtDining } from './district-roads.mjs'
import { retiredTenant } from '../src/retired-tenants.js'
import { overtureWindow } from './overture.mjs'
import { gap } from './tour-places.mjs'
import { safeEvidence } from './evidence.mjs'
import { streetAddress } from '../src/businesses.js'

const nearbyM = 800
// A block-sized buffer lets a moving car reuse the same area. Round only
// the outbound query; measure every displayed distance from the car.
const radiusM = 900
const limit = 750
const food = 'restaurant|fast_food|cafe|ice_cream|food_court|pub'
const categories = new Set([...food.split('|'), 'bakery', 'deli'])
const valid = ({ lat, lon }) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90
const location = ({ point: [lon, lat] }) => ({ lat, lon })
const distance = (a, b) => gap(location(a), location(b))
const stamp = (value) => {
  if (typeof value !== 'string') return
  const day = value.slice(0, 10)
  if (
    /^20\d\d-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().startsWith(day)
  )
    return day
}
function clean(s, len = 120) {
  if (
    typeof s !== 'string' ||
    s.length > len ||
    /[\p{Cc}\p{Cf}]/u.test(s) ||
    !safeEvidence({ title: s, text: '' })
  )
    return
  return s.trim() || undefined
}
const normalize = (s) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
// Directory entries often abbreviate street directions and include the
// business type. Neither shared branding nor an identical address alone is
// sufficient evidence that two map points refer to the same establishment.
const placeKey = (s) => normalize(s.replace(/^restaurant\s+|\s+restaurant$/gi, '')) || normalize(s)
const addressKey = (s) =>
  streetAddress(
    s
      .toLowerCase()
      .replace(/\b(north|south)?(east|west)\b|\b(north|south)\b/g, (_, a, b, c) =>
        [a, b, c]
          .filter(Boolean)
          .map((word) => word[0])
          .join(''),
      )
      .replace(
        /\b(highway|parkway|court)\b/g,
        (w) => ({ highway: 'hwy', parkway: 'pkwy', court: 'ct' })[w],
      ),
  )
const sameAddress = (a, b) => a.address && b.address && addressKey(a.address) === addressKey(b.address)
// A missing compass point is common in highway addresses. Require an
// identical name, a numbered street and an almost coincident map position.
// Never treat different specified directions (or different units) as equal.
const withoutDirection = (s) =>
  s.replace(
    /^(\d+[a-z]?)\s+(?:[nsew]\.?|[ns][ew]\.?|(?:north|south)?(?:east|west)|north|south)\s+/i,
    '$1 ',
  )
function samePlace(a, b) {
  if (placeKey(a.name) !== placeKey(b.name)) return false
  const d = distance(a, b)
  if (!a.address || !b.address) return d <= 25
  if (sameAddress(a, b)) return d <= 55
  if (d > 12 || a.source === b.source) return false
  return (
    addressKey(withoutDirection(a.address)) === addressKey(b.address) ||
    addressKey(withoutDirection(b.address)) === addressKey(a.address)
  )
}

// Cross-directory aliases only. Use a unique, physically close match.
// Short generic names and tenants sharing an address stay separate.
function aliasKey(place) {
  const words = place.name.split(/\s+/).map(normalize).filter(Boolean)
  if (place.category === 'cafe') {
    const core = words.filter((w) => !['roasters', 'roastery', 'roasting'].includes(w))
    return core.length >= 2 && core.join('').length >= 9 ? 'cafe:' + core.sort().join(' ') : null
  }
  if (!place.address || words.length < 3 || !['restaurant', 'fast_food'].includes(place.category))
    return null
  const prefix = words.slice(0, 3).join(' ')
  return prefix.length >= 15 ? addressKey(place.address) + ':' + prefix : null
}
function aliasMatch(a, b) {
  if (a.source !== 'OpenStreetMap' || b.source !== 'Overture Maps') return false
  if (a.address && b.address && !sameAddress(a, b)) return false
  if (a.category === 'cafe') return distance(a, b) <= 10
  const [short, long] = [a, b]
    .map((p) => p.name.split(/\s+/).map(normalize).join(' '))
    .sort((u, v) => u.length - v.length)
  return (
    distance(a, b) <= 25 &&
    long.startsWith(short + ' ') &&
    /^(?:de|del|of|da|di) [^0-9]+$/.test(long.slice(short.length + 1))
  )
}

async function openMap(query, request, env, signal) {
  const url = new URL(env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter')
  const area = '(around:' + radiusM + ',' + query.lat.toFixed(3) + ',' + query.lon.toFixed(3) + ');'
  // Keep lifecycle tags for resolving stale overlaps. Never request editor
  // identities, reviews or contact details.
  url.searchParams.set(
    'data',
    '[out:json][timeout:8];(nwr["amenity"~"^(' +
      food +
      ')$"]["name"]' +
      area +
      'nwr["shop"~"^(bakery|deli)$"]["name"]' +
      area +
      'nwr["disused:amenity"~"^(' +
      food +
      ')$"]' +
      area +
      ');out center tags ' +
      limit +
      ';',
  )
  const r = await request(url, {
    headers: { 'User-Agent': env.ROUTING_USER_AGENT || 'Byway-local/1.0 (virtual drive)' },
    signal,
    redirect: 'error',
  })
  if (!r.ok) throw Error('Place lookup unavailable')
  const data = await r.json()
  if (!Array.isArray(data.elements) || !stamp(data.osm3s?.timestamp_osm_base))
    throw Error('Missing map snapshot')
  return data
}

function merged(osm, other, checkedAt, partial) {
  const osmDate = stamp(osm?.osm3s?.timestamp_osm_base)
  const release = other?.release
  const rows = [],
    closed = []
  for (const e of osm?.elements?.slice(0, limit) || []) {
    if (!e) continue
    const t = e.tags,
      p = e.center || e
    const name = clean(t?.name || t?.['disused:name'])
    if (
      !name ||
      !normalize(name) ||
      !valid(p) ||
      !['node', 'way', 'relation'].includes(e.type) ||
      !Number.isSafeInteger(e.id) ||
      e.id <= 0
    )
      continue
    const point = [p.lon, p.lat]
    const number = clean(t['addr:housenumber'], 14),
      street = clean(t['addr:street'])
    const address = clean(t['addr:full']) || (number && street ? number + ' ' + street : undefined)
    const row = { name, point, address }
    if (
      /^(private|no|employees|members|permit|restricted)$/i.test(t.access) ||
      /^(closed|permanently[_ ]closed|temporarily[_ ]closed|defunct)$/i.test(
        t.operating_status || t.status,
      ) ||
      /^(closed|off)$/i.test(t.opening_hours) ||
      /\b(closed|vacant|disused|abandoned|unnamed|unknown)\b/i.test(name) ||
      [
        'disused',
        'abandoned',
        'demolished',
        'closed',
        'permanently_closed',
        'temporarily_closed',
        'vacant',
        'construction',
        'proposed',
        'removed',
      ].some((k) => [t[k], t[k + ':amenity'], t[k + ':shop']].some((v) => v && v !== 'no')) ||
      (stamp(t.end_date) && stamp(t.end_date) <= checkedAt.slice(0, 10)) ||
      (stamp(t.opening_date) && stamp(t.opening_date) > checkedAt.slice(0, 10))
    ) {
      closed.push(row)
      continue
    }
    const category = categories.has(t.amenity) ? t.amenity : t.shop
    if (!categories.has(category)) continue
    const url = 'https://www.openstreetmap.org/' + e.type + '/' + e.id
    const check = stamp(t.check_date)
    const verifiedDate = check && check <= osmDate ? check : undefined
    const source = 'OpenStreetMap'
    rows.push({
      ...row,
      category,
      url,
      source,
      sourceDate: osmDate,
      verifiedDate,
      cuisine: clean(t.cuisine)?.replaceAll('_', ' ').replaceAll(';', ', '),
      hours: clean(t.opening_hours, 240),
      sources: [{ name: source, url, sourceDate: osmDate, verifiedDate, license: 'ODbL-1.0' }],
    })
  }
  if (stamp(release) && Array.isArray(other.places))
    for (const v of other.places) {
      if (
        !v ||
        !categories.has(v.category) ||
        !(v.confidence >= 0.9 && v.confidence <= 1) ||
        v.operatingStatus !== 'open' ||
        !clean(v.name) ||
        !clean(v.address) ||
        !Array.isArray(v.point) ||
        !valid(location(v)) ||
        typeof v.url !== 'string' ||
        !v.url.startsWith('https://explore.overturemaps.org/?')
      )
        continue
      const source = 'Overture Maps'
      rows.push({
        name: v.name,
        point: v.point,
        category: v.category,
        address: v.address,
        source,
        url: v.url,
        release,
        sourceDate: stamp(release),
        confidence: v.confidence,
        sources: [
          {
            name: source,
            url: v.url,
            dataset: v.source,
            license: v.license,
            sourceDate: stamp(release),
            release,
          },
        ],
      })
    }
  const groups = new Map(),
    aliases = new Map()
  for (const item of rows) {
    if (retiredTenant(item) || closed.some((e) => samePlace(e, item))) continue
    const key = placeKey(item.name)
    if (!groups.has(key)) groups.set(key, [])
    const matches = groups.get(key)
    const possible = matches.filter((m) => samePlace(m, item))
    let previous = possible.length <= 1 ? possible[0] : possible.find((m) => sameAddress(m, item))
    const alias = aliasKey(item)
    if (!previous && alias && item.source === 'Overture Maps') {
      const candidates = aliases.get(alias)?.filter((m) => aliasMatch(m, item))
      if (candidates?.length === 1) previous = candidates[0]
    }
    if (!previous) {
      matches.push(item)
      if (alias && item.source === 'OpenStreetMap') {
        if (!aliases.has(alias)) aliases.set(alias, [])
        aliases.get(alias).push(item)
      }
      continue
    }
    if (previous.sources.some((s) => s.name === item.source)) continue
    if (placeKey(previous.name) !== key) {
      previous.sources[0].listedAs = previous.name
      item.sources[0].listedAs = item.name
      if (!previous.address && item.address) previous.name = item.name
    }
    previous.sources.push(...item.sources)
    previous.source = 'OpenStreetMap + Overture Maps'
    previous.release = item.release
    previous.confidence = item.confidence
    if (
      previous.address &&
      item.address &&
      withoutDirection(item.address) !== item.address &&
      withoutDirection(previous.address) === previous.address
    )
      previous.address = item.address
    previous.address ??= item.address
  }
  return { places: [...groups.values()].flat(), partial, checkedAt, osmDate, release }
}

export function createRestaurants({
  request = fetch,
  env = process.env,
  now = Date.now,
  overture = overtureWindow,
} = {}) {
  const cache = []
  let next = 0
  async function load(center) {
    const signal = AbortSignal.timeout(9000)
    const enabled = env.BYWAY_OVERTURE !== 'false'
    const [osm, other] = await Promise.all([
      openMap(center, request, env, signal).catch(() => districtDining(center)),
      enabled ? overture({ point: [center.lon, center.lat], radiusM, signal }).catch(() => null) : null,
    ])
    const partial =
      !osm ||
      !!osm.remark ||
      !!osm.offline ||
      osm.elements.length >= limit ||
      (enabled && (!stamp(other?.release) || !Array.isArray(other?.places) || other.partial === true))
    return merged(osm, other, new Date(now()).toISOString(), partial)
  }
  return async function restaurants({ lat, lon, signal }) {
    signal?.throwIfAborted()
    const time = now()
    const empty = () => ({ places: [], partial: true, checkedAt: new Date(time).toISOString() })
    if (!valid({ lat, lon })) return empty()
    // Share identical or adjacent requests. A seek cancels its own wait only.
    const car = { lat, lon }
    const center = { lat: +lat.toFixed(3), lon: +lon.toFixed(3) }
    let entry = cache.find((e) => time < e.until && gap(car, e.center) <= radiusM - nearbyM)
    let reused = false
    if (!entry && time < next) {
      entry = cache.find((e) => time < e.until && gap(car, e.center) < radiusM)
      if (!entry) return empty()
      reused = true
    }
    if (!entry) {
      next = time + 4000
      entry = { center, until: Infinity }
      const fresh = entry
      fresh.task = load(center)
        .catch(empty)
        .then((data) => {
          fresh.until = now() + (data.partial ? 60000 : 600000)
          return data
        })
      cache.unshift(fresh)
      if (cache.length > 24) cache.pop()
    }
    let abort
    try {
      const result = signal
        ? await Promise.race([
            entry.task,
            new Promise((_, reject) => {
              abort = () => reject(signal.reason)
              signal.addEventListener('abort', abort, { once: true })
            }),
          ])
        : await entry.task
      const places = result.places
        .flatMap((r) => {
          const d = gap(car, location(r))
          return d > nearbyM ? [] : [{ ...r, distanceM: Math.round(d) }]
        })
        .sort((a, b) => a.distanceM - b.distanceM || a.name.localeCompare(b.name))
        .slice(0, 12)
      return { ...result, places, partial: reused || result.partial }
    } finally {
      if (abort) signal.removeEventListener('abort', abort)
    }
  }
}
export const restaurants = createRestaurants()
