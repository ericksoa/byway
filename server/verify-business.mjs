// One explicit question can verify one mapped storefront. Send only the
// object ID to Overpass. The camera position and the question stay local.
import { projection } from '../src/geography.js'

const types = { n: 'node', w: 'way', r: 'relation' }
const categories = {
  amenity: new Set(
    'restaurant fast_food cafe ice_cream food_court pub bar bank pharmacy cinema theatre fuel car_rental car_wash nightclub'.split(
      ' ',
    ),
  ),
  shop: new Set(
    (
      'bakery pastry coffee confectionery deli convenience supermarket grocery greengrocer butcher seafood ' +
      'clothes shoes fashion_accessories cosmetics hairdresser beauty laundry dry_cleaning tailor optician ' +
      'books stationery art gift florist music toys video_games electronics computer mobile_phone hardware ' +
      'department_store general variety_store mall jewelry furniture bicycle outdoor sports car car_repair ' +
      'car_parts travel_agency wine alcohol chemist pet antiques tattoo'
    ).split(' '),
  ),
  tourism: new Set(['hotel', 'motel', 'hostel']),
}

function coordinates(point) {
  return (
    Array.isArray(point) &&
    point.length === 2 &&
    Number.isFinite(point[0]) &&
    Math.abs(point[0]) <= 180 &&
    Number.isFinite(point[1]) &&
    Math.abs(point[1]) <= 90
  )
}

// Keep a short plain name and optionally a structured street address.
// Descriptions, inscriptions, contact details, full addresses and URLs
// from editable map tags must never become dialogue or links.
function label(value) {
  if (typeof value !== 'string') return
  const text = value.normalize('NFKC').trim()
  if (
    /^[\p{L}\p{M}\p{N} &'’.,()+-]{1,80}$/u.test(text) &&
    /\p{L}/u.test(text) &&
    !/\.[\p{L}]{2}|\bwww\b/iu.test(text)
  )
    return text
}

function business(key, type, osm) {
  if (
    osm?.remark ||
    !osm?.osm3s?.timestamp_osm_base ||
    !/openstreetmap\.org.*ODbL/i.test(osm.osm3s.copyright) ||
    !Array.isArray(osm.elements) ||
    osm.elements.length !== 1
  )
    return null
  const [feature] = osm.elements
  if (feature?.type !== type || feature.id !== Number(key.slice(1))) return null
  const location = type === 'node' ? feature : feature.center
  const point = [location?.lon, location?.lat]
  const tags = feature.tags
  const title = label(tags?.name)
  if (
    !coordinates(point) ||
    !title ||
    (tags.access && !['yes', 'public', 'permissive', 'customers'].includes(tags.access)) ||
    ['disused', 'abandoned', 'demolished', 'construction', 'noname'].some((k) => tags[k] === 'yes') ||
    ['house', 'residential', 'apartments', 'detached', 'bungalow', 'terrace', 'dormitory'].includes(
      tags.building,
    )
  )
    return null
  const field = Object.keys(categories).find((k) => categories[k].has(tags[k]))
  if (!field) return null
  const category = tags[field]
  const number = tags['addr:housenumber']
  const street = label(tags['addr:street'])
  const address =
    street && typeof number === 'string' && /^\d{1,6}[a-z]?(?:[-/]\d{1,6}[a-z]?)?$/i.test(number)
      ? number + ' ' + street
      : null
  if (
    title.toLowerCase() === category.replaceAll('_', ' ') ||
    /^(?:unknown|unnamed|shop|store|vacant|address)$/i.test(title) ||
    title.toLowerCase() === address?.toLowerCase()
  )
    return null
  return {
    key,
    title,
    point,
    kind: 'business',
    category,
    ...(address && { address }),
    sources: ['https://www.openstreetmap.org/' + type + '/' + feature.id],
  }
}

const cache = new Map()
let nextLookup = 0

export async function verifyBusiness(hint, signal) {
  const { key, point } = hint ?? {}
  if (
    signal?.aborted ||
    typeof key !== 'string' ||
    !/^[nwr][1-9]\d{0,13}$/.test(key) ||
    !coordinates(point)
  )
    return null
  const type = types[key[0]]
  const now = Date.now()
  const entry = cache.get(key)
  let record = entry?.expires > now ? entry.record : null
  if (!record) {
    if (now < nextLookup) return null
    nextLookup = now + 4000
    const deadline = AbortSignal.timeout(3800)
    const guard = signal ? AbortSignal.any([signal, deadline]) : deadline
    // Omit way node lists and relation members, even for large objects.
    const fields = type === 'node' ? 'body' : 'tags center'
    const data = `[out:json][timeout:3];${type}(${key.slice(1)});out ${fields} 1;`
    try {
      const response = await fetch(
        process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter',
        {
          method: 'POST',
          body: new URLSearchParams({ data }),
          signal: guard,
          redirect: 'error',
          headers: {
            'User-Agent': process.env.ROUTING_USER_AGENT || 'Byway-local/1.0 (personal route planner)',
          },
        },
      )
      if (!response.ok) return null
      record = business(key, type, await response.json())
      if (!record || guard.aborted) return null
    } catch {
      return null
    }
  }
  // A valid prior lookup never attests to a new camera position. The
  // centroid of a mapped area can differ from its storefront entrance.
  const [lon, lat] = record.point
  const distance = Math.hypot(...projection(lat, lon).project(point[1], point[0]))
  if (distance > (type === 'node' ? 15 : 45)) return null
  if (record !== entry?.record) {
    cache.delete(key)
    if (cache.size >= 128) cache.delete(cache.keys().next().value)
    cache.set(key, { record, expires: now + 10 * 60_000 })
  }
  return structuredClone(record)
}
