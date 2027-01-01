// Run from the project root. Optionally supply a directory with source files
// in <city>/{street,about,facts,signs}.json and oakland/addresses.json.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { fromOpenCities } from '../src/businesses.js'
import { loadCity } from '../src/cities.js'

const output = 'public/businesses/'
const only = process.env.BYWAY_CITY
const cache = process.argv[2]
await mkdir(output, { recursive: true })
const { revision, places } = JSON.parse(await readFile('public/cities/catalog.json', 'utf8'))
const request = globalThis.fetch
globalThis.fetch = async (url, options) =>
  String(url).startsWith('/cities/')
    ? new Response(await readFile('public' + url))
    : request(url, options)

async function read(city, key) {
  if (cache)
    return JSON.parse(await readFile(cache + '/' + city.split('/')[1] + '/' + key + '.json', 'utf8'))
  const res = await request(
    'https://raw.githubusercontent.com/william-wei-zhu/opencities/' +
      revision +
      '/places/' +
      city +
      '/' +
      key +
      '.json',
  )
  if (!res.ok) throw Error('Missing ' + key + ' for ' + city)
  return res.json()
}

// Oakland's pinned street.json snapshot lacks shop addresses. Request the
// original IDs and accept only matching names with complete OSM street tags.
async function oakland(street) {
  const clauses = ['node', 'way', 'relation'].map((type) => {
    const ids = street.shops
      .filter((s) => s.id[0] === type[0] && /^[nwr]\d+$/.test(s.id))
      .map((s) => s.id.slice(1))
    return ids.length ? type + '(id:' + ids.join(',') + ');' : ''
  })
  const data = '[out:json][timeout:45];(' + clauses.join('') + ');out tags;'
  const osm = cache
    ? await read('us/oakland', 'addresses')
    : await (
        await request(process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter', {
          method: 'POST',
          body: new URLSearchParams({ data }),
          headers: { 'User-Agent': 'Byway map build/1.0 (https://github.com/ericksoa/byway)' },
          signal: AbortSignal.timeout(70000),
        })
      ).json()
  if (osm.remark || !osm.osm3s?.copyright.includes('ODbL')) throw Error('Invalid OSM response')
  const byId = new Map(osm.elements.map(({ type, id, tags }) => [type[0] + id, tags]))
  for (const s of street.shops) {
    const tags = byId.get(s.id)
    if (!tags || tags.name !== s.name || s.address || !tags['addr:street'] || !tags['addr:housenumber'])
      continue
    s.address = tags['addr:housenumber'] + ' ' + tags['addr:street']
    s.level = tags.level ?? s.level
    s.addressDate = osm.osm3s.timestamp_osm_base.slice(0, 10)
  }
}
// Historic downtowns where the OpenCities map omits some smaller buildings.
// Use OpenStreetMap's measured footprint and tags, never create a rectangle
// around a guessed address or synthesize a brand for an empty parcel.
const areas = {
  'us/san-francisco': [37.766, -122.418, 37.798, -122.386],
  'us/seattle': [47.588, -122.35, 47.617, -122.319],
  'us/oakland': [37.796, -122.293, 37.833, -122.264],
}
async function infill(city, about, facts) {
  const bbox = areas[city.id],
    additionalBuildings = [],
    materials = {}
  if (!bbox) return { additionalBuildings, materials }
  const data = '[out:json][timeout:45];way["building"](' + bbox.join(',') + ');out geom;'
  const osm = cache
    ? await read(city.id, 'buildings')
    : await (
        await request(process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter', {
          method: 'POST',
          body: new URLSearchParams({ data }),
          headers: { 'User-Agent': 'Byway map build/1.0 (https://github.com/ericksoa/byway)' },
          signal: AbortSignal.timeout(70000),
        })
      ).json()
  if (osm.remark || !osm.osm3s?.copyright.includes('ODbL')) throw Error('Invalid OSM building extract')
  const sourceDate = osm.osm3s.timestamp_osm_base.slice(0, 10)
  const known = new Set(city.buildings.map((b) => b.id))
  const occupied = new Map()
  function add(outline) {
    const xs = outline.map(([x]) => Math.floor(x / 50)),
      zs = outline.map(([, z]) => Math.floor(z / 50))
    for (let i = Math.min(...xs); i <= Math.max(...xs); i++)
      for (let j = Math.min(...zs); j <= Math.max(...zs); j++) {
        const key = i + ',' + j
        if (!occupied.has(key)) occupied.set(key, [])
        occupied.get(key).push(outline)
      }
  }
  function conflicts(x, z) {
    const adjacent = occupied.get(Math.floor(x / 50) + ',' + Math.floor(z / 50)) || []
    return adjacent.some((outline) => {
      let inside = false
      for (let i = 0; i < outline.length; i++) {
        const [a, b] = outline[i],
          [u, v] = outline[(i + 1) % outline.length]
        if (b > z !== v > z && x < ((u - a) * (z - b)) / (v - b) + a) inside = !inside
      }
      return inside
    })
  }
  for (const b of city.buildings) if (!b.base) add(b.outline)
  for (const way of osm.elements) {
    const t = way.tags || {},
      id = 'w' + way.id
    const levels = Number(t['building:levels'])
    const use = t.building === 'yes' ? facts[id]?.use : t.building
    if (use || t['building:material'] || t['building:colour'] || levels > 0) {
      materials[id] = {
        sourceDate,
        use,
        material: t['building:material'],
        color: t['building:colour'],
        levels: levels > 0 ? levels : undefined,
      }
    }
    if (!about.buildings[id]?.address && t['addr:housenumber'] && t['addr:street']) {
      about.buildings[id] = {
        ...about.buildings[id],
        address: t['addr:housenumber'] + ' ' + t['addr:street'],
        sourceDate,
      }
    }
    if (known.has(id) || !way.geometry || way.nodes[0] !== way.nodes.at(-1) || way.geometry.length < 4)
      continue
    if (
      /^(bridge|roof|carport|shed|houseboat|no|construction|ruins|elevator|service)$/.test(t.building) ||
      t.min_height ||
      t['building:min_level'] ||
      t.location === 'underground'
    )
      continue
    const outline = way.geometry.slice(0, -1).map((p) => city.project(p.lat, p.lon))
    const [x, z] = outline.reduce(
      ([a, b], [u, v]) => [a + u / outline.length, b + v / outline.length],
      [0, 0],
    )
    if (Math.max(Math.abs(x), Math.abs(z)) > city.reach) continue
    const area =
      Math.abs(
        outline.reduce((sum, [u, v], i) => {
          const [a, b] = outline[(i + 1) % outline.length]
          return sum + u * b - v * a
        }, 0),
      ) / 2
    if (area < 16 || area > 20000 || conflicts(x, z)) continue
    // Check points slightly inside each edge so shared walls don't reject
    // neighboring buildings, and refuse to stack on preexisting ground mass.
    if (
      outline.some(([a, b], i) => {
        const [u, v] = outline[(i + 1) % outline.length]
        return conflicts((a + u) * 0.47 + x * 0.06, (b + v) * 0.47 + z * 0.06)
      })
    )
      continue
    const value = /^(\d+(?:\.\d+)?)\s*(?:m|meters?)?$/.exec(t.height || '')
    const mappedHeight = Number(value?.[1])
    const height = mappedHeight || levels * 3.2 || 6.4
    if (!Number.isFinite(height) || height < 2 || height > 400) continue
    additionalBuildings.push({ id, height, base: 0, outline, estimatedHeight: !mappedHeight })
    add(outline)
  }
  return { additionalBuildings, materials }
}

for (const p of places.filter((p) => p.local && (!only || p.id === only))) {
  const city = await loadCity(...p.center)
  if (city?.id !== p.id) throw Error('City center mismatch for ' + p.id)
  const [street, about, facts, signs] = await Promise.all(
    ['street', 'about', 'facts', 'signs'].map((k) =>
      k === 'signs' && city.id === 'us/santa-cruz' ? null : read(city.id, k),
    ),
  )
  if (!street.license.includes('ODbL') || !about.license.includes('ODbL'))
    throw Error('Unexpected license for ' + p.id)
  if (city.id === 'us/oakland') await oakland(street)
  const { additionalBuildings, materials } = await infill(city, about, facts)
  city.buildings.push(...additionalBuildings)
  const map = fromOpenCities(city, { street, about, facts, signs, materials })
  const rows = city.buildings.flatMap((b, i) => (map.has(b) ? [[i, b.id, map.get(b)]] : []))
  const surfaces = city.buildings.flatMap((b, i) => {
    const material = map.materials.get(b)
    if (!material) return []
    const { url, ...data } = material
    return [[i, b.id, data]]
  })
  const payload = JSON.stringify(
    { revision, license: 'ODbL-1.0', rows, additionalBuildings, materials: surfaces },
    (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v),
  )
  const data = gzipSync(payload, { level: 9 })
  await writeFile(output + city.id.replace('/', '-') + '.json.gz', data)
  const items = rows.flatMap((r) => r[2])
  console.log(city.name, {
    extra: additionalBuildings.length,
    surfaces: surfaces.length,
    source: street.shops.length,
    buildings: rows.length,
    shops: items.filter((x) => x.name).length,
    addresses: items.filter((x) => x.address).length,
    bytes: data.length,
  })
}
