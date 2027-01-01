// Fetch only street-scale windows. No user input becomes a remote URL and no
// lookup transmits the route, address, question, or exact camera coordinates.
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { Compression, PMTiles, SharedPromiseCache } from 'pmtiles'
import { promisify } from 'node:util'
import { setImmediate as yieldCPU } from 'node:timers/promises'
import { gunzip } from 'node:zlib'
import { projection } from '../src/geography.js'

const unzip = promisify(gunzip)
const catalog = 'https://stac.overturemaps.org/catalog.json'
// Use a known-compatible release while the STAC endpoint is unavailable.
// Archive URLs include the release, so a catalog refresh never mixes editions.
const fallbackRelease = '2026-12-16.0'
const version = /^20\d\d-\d\d-\d\d\.\d{1,3}$/
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/
const zoom = 14
const size = 2 ** zoom
const rad = Math.PI / 180
const sources = [
  {
    name: 'Overture Maps Buildings',
    url: 'https://docs.overturemaps.org/guides/buildings/',
    license: 'ODbL-1.0',
  },
  {
    name: 'OpenStreetMap contributors',
    url: 'https://www.openstreetmap.org/copyright',
    license: 'ODbL-1.0',
  },
  {
    name: 'Overture Maps Places',
    url: 'https://docs.overturemaps.org/guides/places/',
    license: 'CDLA-Permissive-2.0, Apache-2.0, CC0-1.0',
  },
]

async function unpack(buf, codec, limit) {
  if (codec === Compression.None && buf.byteLength <= limit) return new Uint8Array(buf)
  if (codec !== Compression.Gzip) throw Error('Unsupported map compression')
  return unzip(buf, { maxOutputLength: limit })
}

// PMTiles has separate decompressors for archive directories and tile data.
// Bound the declared index count before the library allocates its entries.
async function directory(buf, codec) {
  const data = await unpack(buf, codec, 512 * 1024)
  const count = new PbfReader(data).readVarint()
  if (!count || count > 16384 || count * 4 > data.length) throw Error('Invalid map directory')
  return data
}

async function readCatalog(request) {
  const r = await request(catalog, { redirect: 'error', signal: AbortSignal.timeout(2200) })
  const limit = 128 * 1024
  if (!r.ok || Number(r.headers.get('content-length')) > limit) {
    await r.body?.cancel()
    throw Error('Invalid release catalog')
  }
  const chunks = []
  let total = 0
  for await (const chunk of r.body) {
    total += chunk.length
    if (total > limit) throw Error('Release catalog too large')
    chunks.push(chunk)
  }
  const value = JSON.parse(Buffer.concat(chunks)).latest
  if (typeof value !== 'string' || !version.test(value)) throw Error('Invalid release')
  return value
}

function archive(request, release, theme) {
  // Dense commercial tiles can exceed 9 MiB compressed and 50 MiB
  // decoded. Keep the smaller limits for geometry and bound concurrent work.
  const places = theme === 'places'
  const url = 'https://tiles.overturemaps.org/' + release + '/' + theme + '.pmtiles'
  const source = {
    getKey: () => url,
    async getBytes(offset, length, signal, etag) {
      if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset >= 2 ** 42 ||
        !Number.isInteger(length) ||
        length < 1 ||
        length > (places ? 12 : 4) * 1024 * 1024
      )
        throw Error('Invalid map byte range')
      const range = offset + '-' + (offset + length - 1)
      const deadline = AbortSignal.timeout(4200)
      const response = await request(url, {
        headers: { Range: 'bytes=' + range, 'Accept-Encoding': 'identity' },
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      })
      const h = response.headers
      const tag = h.get('etag') || undefined
      const interval = h.get('content-range')?.match(/^bytes (\d+-\d+)\/(\d+)$/)
      // A full-object 200 is a multi-gigabyte archive. Never read its body.
      if (
        response.status !== 206 ||
        Number(h.get('content-length')) !== length ||
        interval?.[1] !== range ||
        Number(interval[2]) < offset + length ||
        ![null, 'identity'].includes(h.get('content-encoding')) ||
        (etag && tag !== etag)
      ) {
        await response.body?.cancel()
        throw Error('Map server did not honor the range')
      }
      const data = new Uint8Array(length)
      let read = 0
      for await (const chunk of response.body) {
        data.set(chunk, read)
        read += chunk.byteLength
      }
      if (read !== length) throw Error('Incomplete map data')
      if (
        !offset &&
        (Buffer.from(data.subarray(0, 7)).toString() !== 'PMTiles' ||
          data[7] !== 3 ||
          data[99] !== 1 ||
          data[101] !== zoom)
      )
        throw Error('Unexpected PMTiles edition')
      return { data: data.buffer, etag: tag }
    },
  }
  return new PMTiles(source, new SharedPromiseCache(24, true, directory), (bytes, codec) =>
    unpack(bytes, codec, (places ? 64 : 24) * 1024 * 1024),
  )
}

function cells([lon, lat], radius) {
  const dx = radius / (111320 * Math.cos(lat * rad)),
    dy = radius / 111320
  const tileX = (x) => ((x + 180) / 360) * size
  const tileY = (y) => ((1 - Math.asinh(Math.tan(y * rad)) / Math.PI) * size) / 2
  const centerX = tileX(lon),
    centerY = tileY(lat)
  const rows = []
  for (let i = Math.floor(tileX(lon - dx)); i <= Math.floor(tileX(lon + dx)); i++)
    for (
      let j = Math.max(0, Math.floor(tileY(lat + dy)));
      j <= Math.min(size - 1, Math.floor(tileY(lat - dy)));
      j++
    )
      rows.push({ x: (i + size) % size, y: j, d: Math.hypot(i + 0.5 - centerX, j + 0.5 - centerY) })
  // At high latitudes the same radius could otherwise fan out to dozens of tiles.
  return rows.sort((a, b) => a.d - b.d)
}

function parse(s) {
  if (typeof s === 'string' && s.length <= 8192) {
    try {
      return JSON.parse(s)
    } catch {}
  }
}
function label(s) {
  if (typeof s !== 'string') return
  const value = s.normalize('NFKC').trim()
  if (
    /^[\p{L}\p{M}\p{N} &'’.,()+-]{1,110}$/u.test(value) &&
    /\p{L}/u.test(value) &&
    !/\.[\p{L}]{2}|\bwww\b|\b(?:ignore|disregard) .*instructions\b/iu.test(value)
  )
    return value
}

const categories = {
  restaurant: 'restaurant',
  casual_eatery: 'restaurant',
  fast_food_restaurant: 'fast_food',
  coffee_shop: 'cafe',
  cafe: 'cafe',
  bakery: 'bakery',
  ice_cream_shop: 'ice_cream',
  bar: 'bar',
  pub: 'pub',
  hotel: 'hotel',
  pharmacy: 'pharmacy',
  pharmacy_and_drug_store: 'pharmacy',
  grocery_store: 'grocery',
  supermarket: 'supermarket',
  convenience_store: 'convenience',
  department_store: 'department_store',
  clothing_store: 'clothes',
  fashion_and_apparel_store: 'clothes',
  shoe_store: 'shoes',
  jewelry_store: 'jewelry',
  eyewear_store: 'optician',
  electronics_store: 'electronics',
  mobile_phone_store: 'mobile_phone',
  bookstore: 'books',
  toy_store: 'toys',
  video_game_store: 'video_games',
  hardware_store: 'hardware',
  furniture_store: 'furniture',
  sporting_goods_store: 'sports',
  bank_or_credit_union: 'bank',
  art_gallery: 'art',
  florist: 'florist',
}
const category = (type) =>
  typeof type === 'string' && Object.hasOwn(categories, type) ? categories[type] : undefined
function place(p, point) {
  if (
    p.operating_status !== 'open' ||
    !Number.isFinite(p.confidence) ||
    p.confidence < 0.8 ||
    p.confidence > 1
  )
    return
  const primary = parse(p.taxonomy)?.primary
  const kind = category(primary) || category(p.basic_category)
  const name = label(p['@name'])
  if (
    !kind ||
    !name ||
    /^(?:unknown|unnamed|vacant|closed|shop|store)$/i.test(name) ||
    /\b(?:llc|ltd|inc|corp|sarl|investment group|dba|permanently closed)\.?$/i.test(name) ||
    name.toLowerCase() === kind.replaceAll('_', ' ')
  )
    return
  const addresses = parse(p.addresses)
  if (!Array.isArray(addresses) || addresses.length !== 1) return
  const address = label(addresses[0]?.freeform)
  // Unit/floor and mail-only addresses do not identify a street frontage.
  if (
    !address ||
    !/\p{N}/u.test(address) ||
    /\b(?:p\.?o\.? box|floor|suite|unit|apt|apartment|ste)\b/i.test(address) ||
    address.toLowerCase() === name.toLowerCase()
  )
    return
  const records = parse(p.sources)
  const record = Array.isArray(records) && records.find((r) => r?.property === '')
  const source = label(record?.dataset),
    license = record?.license
  if (!source || !['CDLA-Permissive-2.0', 'Apache-2.0', 'CC0-1.0'].includes(license)) return
  const brand = label(parse(p.brand)?.names?.primary)
  const url =
    'https://explore.overturemaps.org/?feature=places.place.' +
    p.id +
    '#18/' +
    point[1].toFixed(6) +
    '/' +
    point[0].toFixed(6)
  return {
    id: p.id,
    name,
    point,
    category: kind,
    address,
    confidence: p.confidence,
    operatingStatus: 'open',
    source,
    license,
    url,
    ...(brand && { brand }),
  }
}

function building(p, outline) {
  if (p.is_underground || (p.min_height != null && (!Number.isFinite(p.min_height) || p.min_height < 0)))
    return
  const result = {
    id: p.id,
    outline,
    source: label(p['@geometry_source']) || 'Overture Maps',
    license: 'ODbL-1.0',
  }
  const records = parse(p.sources)
  const osm = Array.isArray(records) && records.find((r) => r?.provider === 'osm' && r.property === '')
  const osmId = /^([wr][1-9]\d{0,14})(?:@\d+)?$/.exec(osm?.record_id)?.[1]
  if (osmId) result.osmId = osmId
  if (p.has_parts === true) result.hasParts = true
  if (Number.isFinite(p.height) && p.height > 0 && p.height <= 1050) result.height = p.height
  if (p.min_height > 0) {
    if (!result.height || p.min_height >= result.height) return
    result.base = p.min_height
  }
  if (Number.isInteger(p.num_floors) && p.num_floors > 0 && p.num_floors <= 250)
    result.levels = p.num_floors
  for (const [key, value] of [
    ['roofShape', p.roof_shape],
    ['facadeMaterial', p.facade_material],
    ['subtype', p.subtype],
    ['buildingClass', p.class],
  ])
    if (typeof value === 'string' && /^[a-z_]{2,48}$/.test(value)) result[key] = value
  for (const [key, value] of [
    ['roofColor', p.roof_color],
    ['facadeColor', p.facade_color],
  ])
    if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) result[key] = value
  return result
}

function wrapLongitude(point) {
  if (point[0] < -180) point[0] += 360
  else if (point[0] > 180) point[0] -= 360
  return point
}

async function decode(bytes, theme, x, y, signal) {
  const layers = new VectorTile(new PbfReader(bytes)).layers
  // Only use whole building outlines. A part and its parent must not be
  // extruded over one another. Leave complex courtyards to the existing map.
  const shops = theme === 'places'
  const layer = layers[shops ? 'place' : 'building']
  if (!layer) return []
  if (layer.length > (shops ? 75000 : 40000) || layer.extent !== 4096)
    throw Error('Unexpected map layer')
  const rows = []
  let vertices = 0
  for (let i = 0; i < layer.length; i++) {
    if (i % 1024 === 0) {
      await yieldCPU()
      signal.throwIfAborted()
    }
    const feature = layer.feature(i)
    const p = feature.properties
    if (!uuid.test(p.id) || feature.type !== (shops ? 1 : 3)) continue
    if (shops && p.operating_status !== 'open') continue
    const [l, t, r, b] = feature.bbox()
    // Buffered tiles clip polygons at -64 and 4160. Prefer a complete
    // outline from an adjacent tile over inventing a wall along the seam.
    if (l <= -64 || t <= -64 || r >= 4160 || b >= 4160) continue
    const { type, coordinates } = feature.toGeoJSON(x, y, zoom).geometry
    if (shops && type === 'Point') {
      const row = place(p, wrapLongitude(coordinates))
      if (row) rows.push(row)
    } else if (!shops && type === 'Polygon' && coordinates.length === 1) {
      const ring = coordinates[0]
      if (ring.length < 4 || ring.length > 256) continue
      const last = ring.pop()
      if (last[0] !== ring[0][0] || last[1] !== ring[0][1]) continue
      const row = building(p, ring.map(wrapLongitude))
      if (!row) continue
      vertices += ring.length
      if (vertices > 175000) throw Error('Excessive map geometry')
      rows.push(row)
    }
  }
  return rows
}

const streets = new Map([
  ['avenue', 'ave'],
  ['street', 'st'],
  ['road', 'rd'],
  ['drive', 'dr'],
  ['boulevard', 'blvd'],
  ['plaza', 'plz'],
  ['lane', 'ln'],
  ['highway', 'hwy'],
  ['square', 'sq'],
])
const normalize = (s) =>
  s
    .toLowerCase()
    .replace(/['’.,]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
const locationKey = (s) => normalize(s).replace(/\b[a-z]+$/, (w) => streets.get(w) || w)

// Closest point on the actual outline, including long walls whose two
// corners are both outside a tight search.
function distanceSquared(row, project) {
  if (row.point) {
    const [x, z] = project(row.point[1], row.point[0])
    return x * x + z * z
  }
  const last = row.outline.at(-1)
  let [u, v] = project(last[1], last[0])
  let best = Infinity
  for (const [lon, lat] of row.outline) {
    const [x, z] = project(lat, lon)
    const dx = x - u,
      dz = z - v
    const t = Math.min(1, Math.max(0, -(dx * u + dz * v) / (dx * dx + dz * dz || 1)))
    best = Math.min(best, (u + t * dx) ** 2 + (v + t * dz) ** 2)
    u = x
    v = z
  }
  return best
}

function select(tiles, point, radius) {
  const { project } = projection(point[1], point[0])
  const buildings = new Map(),
    places = new Map(),
    addresses = new Map()
  for (const { theme, rows } of tiles) {
    const map = theme === 'places' ? places : buildings
    for (const row of rows) {
      if (map.has(row.id)) continue
      const d = distanceSquared(row, project)
      if (d > (radius + 50) ** 2) continue
      if (row.point) {
        // Competing listings at one address often include former tenants.
        // A higher score alone is insufficient to place a particular sign.
        const key = locationKey(row.address),
          old = addresses.get(key)
        if (old === null) continue
        if (old) {
          if (normalize(old.name) !== normalize(row.name)) {
            addresses.set(key, null)
            places.delete(old.id)
            continue
          }
          if (old.confidence > row.confidence || (old.confidence === row.confidence && old.id < row.id))
            continue
          places.delete(old.id)
        }
        addresses.set(key, row)
      }
      if (d <= radius * radius) map.set(row.id, { d, row })
    }
  }
  let truncated = false
  function nearest(map, limit) {
    let budget = 36000
    const output = []
    for (const { row } of [...map.values()].sort((a, b) => a.d - b.d)) {
      budget -= row.outline?.length || 0
      if (budget < 0 || output.length >= limit) {
        truncated = true
        break
      }
      output.push(row)
    }
    return structuredClone(output)
  }
  return { buildings: nearest(buildings, 2500), places: nearest(places, 750), truncated }
}

// All callers share the bounded transfer. A seek can stop waiting immediately
// without aborting another car's fetch or duplicating a large download.
async function wait(task, signal) {
  if (!signal) return task
  signal.throwIfAborted()
  let abort
  const stopped = new Promise((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    return await Promise.race([task, stopped])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

export function createOverture({ request = fetch, release, now = Date.now } = {}) {
  let current,
    expires = 0,
    refresh,
    active = 0,
    weight = 0
  const archives = new Map(),
    pending = new Map(),
    cache = new Map(),
    queue = []
  async function latest() {
    if (release) return typeof release === 'string' && version.test(release) ? release : null
    if (now() < expires) return current
    if (!refresh)
      refresh = (async () => {
        try {
          const value = await readCatalog(request)
          if (current !== value) archives.clear()
          current = value
          expires = now() + 6 * 3600_000
        } catch {
          current ??= fallbackRelease
          expires = now() + 5 * 60_000
        }
        return current
      })().finally(() => {
        refresh = null
      })
    return refresh
  }
  function pump() {
    if (active >= 2 || !queue.length) return
    active++
    const run = queue.shift()
    run().finally(() => {
      active--
      pump()
    })
  }
  function tile(v, theme, { x, y }) {
    const archiveKey = v + '/' + theme
    const key = archiveKey + '/' + x + '/' + y
    const hit = cache.get(key)
    if (hit) {
      cache.delete(key)
      if (hit.until > now()) {
        cache.set(key, hit)
        return Promise.resolve(hit.rows)
      }
      weight -= hit.weight
    }
    if (pending.has(key)) return pending.get(key)
    if (pending.size >= 16) return Promise.resolve(null)
    const { promise, resolve } = Promise.withResolvers()
    pending.set(key, promise)
    const deadline = AbortSignal.timeout(9000)
    queue.push(async () => {
      let pm = archives.get(archiveKey)
      let rows = null
      try {
        deadline.throwIfAborted()
        if (!pm) {
          pm = archive(request, v, theme)
          archives.set(archiveKey, pm)
        }
        const result = await pm.getZxy(zoom, x, y, deadline)
        rows = result ? await decode(result.data, theme, x, y, deadline) : []
      } catch {
        // SharedPromiseCache retains rejected index promises. Drop the
        // failed reader so a temporary network outage cannot poison it.
        if (archives.get(archiveKey) === pm) archives.delete(archiveKey)
      }
      pending.delete(key)
      const cost = rows?.reduce((n, r) => n + (r.outline?.length || 8), 0) || 0
      weight += cost
      cache.set(key, { rows, weight: cost, until: now() + (rows ? 3600_000 : 15_000) })
      while (cache.size > 16 || weight > 450000) {
        const oldest = cache.keys().next().value
        weight -= cache.get(oldest).weight
        cache.delete(oldest)
      }
      resolve(rows)
    })
    pump()
    return promise
  }
  return async function window({ point, radiusM = 550, signal } = {}) {
    if (
      !Array.isArray(point) ||
      point.length !== 2 ||
      !point.every(Number.isFinite) ||
      Math.abs(point[0]) > 180 ||
      Math.abs(point[1]) > 90 ||
      !Number.isFinite(radiusM) ||
      radiusM < 1 ||
      radiusM > 900
    )
      throw Error('Invalid Overture window.')
    signal?.throwIfAborted()
    const empty = { buildings: [], places: [], sources, release: null, partial: true }
    if (Math.abs(point[1]) > 85.05) return empty
    const v = await wait(latest(), signal)
    if (!v) return empty
    const list = cells(point, radiusM)
    const tasks = list
      .slice(0, 4)
      .flatMap((c) =>
        ['buildings', 'places'].map(async (theme) => ({ theme, rows: await tile(v, theme, c) })),
      )
    const all = await wait(Promise.all(tasks), signal)
    const { buildings, places, truncated } = select(
      all.filter((t) => t.rows),
      point,
      radiusM,
    )
    return {
      release: v,
      buildings,
      places,
      sources,
      partial: list.length > 4 || truncated || all.some((t) => !t.rows),
    }
  }
}

let service
export function overtureWindow(options) {
  service ??= createOverture({ release: process.env.BYWAY_OVERTURE_RELEASE })
  return service(options)
}
