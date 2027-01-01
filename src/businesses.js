// Geometry and shop records are OpenCities / OpenStreetMap (ODbL).
// See /businesses/sources.html for the provenance and matching limitations.
const source = 'OpenCities / OpenStreetMap'
const root = '/businesses/'
const catalogs = new WeakMap()
let catalog
const osm = (id) =>
  /^[nwr]\d+$/.test(id)
    ? 'https://www.openstreetmap.org/' +
      { n: 'node', w: 'way', r: 'relation' }[id[0]] +
      '/' +
      id.slice(1)
    : ''
const norm = (value) =>
  (value || '').normalize('NFKC').toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim()
const street = (address) => norm(address).replace(/^(?:\d+[a-z]?(?:\s*[-/]\s*\d+[a-z]?)?\s+)+/, '')
const cell = (v) => Math.floor(v / 40)
export function streetAddress(text) {
  return norm(text)
    .replace(
      /\b(street|avenue|road|boulevard|drive|lane|place)\b/g,
      (s) =>
        ({
          street: 'st',
          avenue: 'ave',
          road: 'rd',
          boulevard: 'blvd',
          drive: 'dr',
          lane: 'ln',
          place: 'pl',
        })[s],
    )
    .replace(/[^\p{L}\p{N}]/gu, '')
}
export function sameTenant(a, b) {
  if (!a.name || !b.name || Math.hypot(a.x - b.x, a.z - b.z) > 50) return false
  if (a.address && b.address) return streetAddress(a.address) === streetAddress(b.address)
  const key = (name) =>
    norm(name)
      .replace(/^the /, '')
      .replace(/['’]s$/, '')
      .replace(/[^\p{L}\p{N}]/gu, '')
  return !!key(a.name) && key(a.name) === key(b.name)
}
function index() {
  const grid = new Map()
  function add(x, z, item) {
    const key = x + ':' + z
    if (!grid.has(key)) grid.set(key, [])
    grid.get(key).push(item)
  }
  function near(x, z) {
    const items = new Set()
    for (let i = cell(x) - 1; i <= cell(x) + 1; i++)
      for (let j = cell(z) - 1; j <= cell(z) + 1; j++)
        for (const row of grid.get(i + ':' + j) || []) items.add(row)
    return items
  }
  return { add, near }
}
function project(x, z, [a, b], [u, v]) {
  const dx = u - a,
    dz = v - b
  const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)))
  return [a + t * dx, b + t * dz]
}
function distanceTo(building, x, z) {
  const p = building.outline
  let inside = false,
    distance = Infinity
  for (let i = 0; i < p.length; i++) {
    const [a, b] = p[i],
      [u, v] = p[(i + 1) % p.length]
    if (b > z !== v > z && x < ((u - a) * (z - b)) / (v - b) + a) inside = !inside
    const [px, pz] = project(x, z, p[i], p[(i + 1) % p.length])
    distance = Math.min(distance, Math.hypot(px - x, pz - z))
  }
  return { building, inside, distance }
}
function buildingLocator(buildings) {
  const blocks = index(),
    ids = new Map()
  for (const b of buildings) {
    if (b.base > 0 || b.height < 2 || b.outline.length < 3) continue
    let left = Infinity,
      right = -Infinity,
      bottom = -Infinity,
      top = Infinity
    for (const [x, z] of b.outline) {
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, z)
      bottom = Math.max(bottom, z)
    }
    if (!Number.isFinite(left + right + top + bottom) || right - left > 1000 || bottom - top > 1000)
      continue
    for (let i = cell(left); i <= cell(right); i++)
      for (let j = cell(top); j <= cell(bottom); j++) blocks.add(i, j, b)
    if (b.id != null) {
      if (!ids.has(b.id)) ids.set(b.id, [])
      ids.get(b.id).push(b)
    }
  }
  return ({ buildingId, x, z, id }) => {
    const exact = ids.get(buildingId)
    const pool = exact || blocks.near(x, z)
    if (exact?.length === 1) return { building: exact[0], match: 'osm-id' }
    const candidates = []
    for (const b of pool) {
      const hit = distanceTo(b, x, z)
      if (hit.inside || hit.distance <= 1.7) candidates.push(hit)
    }
    // A quantized global point on a party wall does not identify either tenant.
    if (id?.startsWith('overture:') && candidates.some((c) => c.distance < 0.55)) return null
    const inside = candidates.filter((c) => c.inside)
    if (inside.length === 1) return { building: inside[0].building, match: exact ? 'osm-id' : 'inside' }
    if (!inside.length && candidates.length === 1)
      return { building: candidates[0].building, match: 'boundary' }
    // Shared walls and overlaps are ambiguous. Never snap a POI to whichever
    // building happened to be first in the tile.
    return null
  }
}
function roadLocator(roads) {
  const grid = index()
  for (const { line, width, name } of roads) {
    if (!line || width < 2) continue
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1],
        [u, v] = line[i]
      const length = Math.hypot(x - u, z - v)
      if (length < 1 || !Number.isFinite(length) || length > 25000) continue
      const segment = { name, a: line[i - 1], b: line[i], ux: (u - x) / length, uz: (v - z) / length }
      const n = Math.ceil(length / 30)
      for (let k = 0; k <= n; k++)
        grid.add(cell(x + ((u - x) * k) / n), cell(z + ((v - z) * k) / n), segment)
    }
  }
  return grid.near
}
function frontage(building, poi, roads, axes) {
  const outline = building.outline
  const winding = Math.sign(
    outline.reduce((sum, [x, z], i) => {
      const [u, v] = outline[(i + 1) % outline.length]
      return sum + x * v - u * z
    }, 0),
  )
  let best
  const addressStreet = street(poi.address)
  const lookFor = poi.id?.startsWith('overture:') || poi.point ? streetAddress(addressStreet) : ''
  const named = axes.get(addressStreet) || []
  for (let i = 0; i < outline.length; i++) {
    const [x, z] = outline[i],
      [u, v] = outline[(i + 1) % outline.length]
    const len = Math.hypot(u - x, v - z)
    if (len < 2.5) continue
    const dx = (u - x) / len,
      dz = (v - z) / len
    const [fx, fz] = project(poi.x, poi.z, [x + dx, z + dz], [u - dx, v - dz])
    // The exterior half-plane of this wall must contain the candidate road.
    const roadDistance = (a, b, ux, uz) => {
      const alignment = Math.abs(dx * ux + dz * uz)
      if (alignment < 0.76) return Infinity
      if (winding * ((a - fx) * dz - (b - fz) * dx) < 1.4) return Infinity
      const offset = Math.hypot(a - fx, b - fz)
      return offset < 42 ? offset + (1 - alignment) * 35 : Infinity
    }
    let distance = Infinity,
      sameStreet = false
    for (const r of roads(fx, fz)) {
      const [a, b] = project(fx, fz, r.a, r.b)
      const delta = roadDistance(a, b, r.ux, r.uz)
      if (delta <= 34 && lookFor && r.name && streetAddress(r.name) === lookFor) sameStreet = true
      distance = Math.min(distance, delta)
    }
    for (const { x: a, z: b, ux, uz } of named) {
      const along = (fx - a) * ux + (fz - b) * uz
      if (Math.abs(along) > 155) continue
      const delta = roadDistance(a + ux * along, b + uz * along, ux, uz)
      if (delta <= 34 && Math.abs(dx * ux + dz * uz) > 0.91) {
        sameStreet = true
        distance = Math.min(distance, delta)
      }
    }
    if (!Number.isFinite(distance)) continue
    const score =
      distance * 0.52 +
      Math.hypot(fx - poi.x, fz - poi.z) * (poi.center ? 0.23 : 1) -
      Math.min(len, 18) * 0.25 -
      (sameStreet ? 32 : 0)
    if (!best || score < best.score)
      best = { score, edge: i, frontX: fx, frontZ: fz, frontage: sameStreet ? 'street-axis' : 'road' }
  }
  if (!best) return
  const { score, ...location } = best
  return location
}

// A tile provider can pass POIs in the same local metric coordinate frame
// as its buildings. A tile feature ID alone is NOT a building identity.
function* batchMatch(city, pois, axes = new Map()) {
  const result = new Map()
  if (!pois?.length || !city?.buildings?.length) return result
  const locate = buildingLocator(city.buildings)
  const roads = roadLocator(city.roads || [])
  let count = 0
  for (const poi of pois) {
    if (++count % 400 === 0) yield
    if (!Number.isFinite(poi.x + poi.z) || (!poi.name && !poi.address)) continue
    if (
      poi.level != null &&
      !String(poi.level)
        .split(';')
        .some((s) => s.trim() === '0')
    )
      continue
    const hit = locate(poi)
    if (!hit) continue
    const { building, match } = hit
    const side = frontage(building, poi, roads, axes)
    if (!side) continue
    const { center, buildingId, ...details } = poi
    const record = {
      name: '',
      address: '',
      category: 'shop',
      ...details,
      ...side,
      match,
      buildingUrl: osm(building.id),
    }
    if (!result.has(building)) result.set(building, [])
    const items = result.get(building)
    if (!items.some((row) => norm(row.name) === norm(record.name))) items.push(record)
  }
  return result
}
function finish(generator) {
  let step
  do {
    step = generator.next()
  } while (!step.done)
  return step.value
}
export function matchBusinesses(city, pois) {
  return finish(batchMatch(city, pois))
}

function namedStreets(city, signs) {
  const axes = new Map()
  if (!signs?.corners?.length) return axes
  for (const [lat, lon, a, angA, b, angB] of signs.corners) {
    const [x, z] = city.project(lat, lon)
    for (const [id, angle] of [
      [a, angA],
      [b, angB],
    ]) {
      const name = norm(signs.names[id]?.[0])
      if (!name || !Number.isFinite(angle)) continue
      if (!axes.has(name)) axes.set(name, [])
      axes
        .get(name)
        .push({ x, z, ux: Math.sin((angle * Math.PI) / 180), uz: -Math.cos((angle * Math.PI) / 180) })
    }
  }
  return axes
}

function* derive(city, { street, about, facts, signs, materials = {} }) {
  const pois = []
  for (const s of street.shops || []) {
    if (!s.name || !s.at || !osm(s.id) || /^(vacant|disused|closed|abandoned|proposed)\b/i.test(s.kind))
      continue
    const [x, z] = city.project(...s.at)
    pois.push({
      id: s.id,
      x,
      z,
      name: s.name,
      address: s.address || '',
      category: s.kind === 'yes' ? 'shop' : s.kind,
      addressSource: s.address ? 'business' : null,
      source,
      sourceDate: street.read,
      buildingId: s.id,
      url: osm(s.id),
      hours: s.hours,
      checked: s.checked,
      level: s.level,
      addressDate: s.addressDate,
    })
  }
  const axes = namedStreets(city, signs)
  const records = yield* batchMatch(city, pois, axes)
  records.materials = new Map()
  const alreadyMapped = new Set()
  for (const entries of records.values()) for (const entry of entries) alreadyMapped.add(entry.id)
  // Explicit building records are distinct from tenant addresses. Never
  // assign a building's potentially multi-unit address to a particular shop.
  const candidates = new Map()
  for (const b of city.buildings) {
    if (b.base > 0 || !osm(b.id)) continue
    const info = about?.buildings?.[b.id]
    const fact = facts?.[b.id]
    const surface = materials[b.id] || (fact?.use ? { use: fact.use } : null)
    if (surface) records.materials.set(b, { sourceDate: street.read, url: osm(b.id), ...surface })
    if (info?.address) for (const entry of records.get(b) || []) entry.buildingAddress = info.address
    if (alreadyMapped.has(b.id)) continue
    const named =
      /^(hotel|motel|hostel|library|theatre|cinema|museum|bank|post_office|hospital|marketplace|music_venue)$/.test(
        fact?.use,
      )
    const name = (named && fact?.name) || ''
    if (!name && !info?.address) continue
    // A single OSM way may be split into several ground-level blocks. Keep
    // only the largest by area, avoiding duplicate signage on adjacent bays.
    const area = Math.abs(
      b.outline.reduce((sum, [u, v], i) => {
        const [a, c] = b.outline[(i + 1) % b.outline.length]
        return sum + u * c - v * a
      }, 0),
    )
    if (candidates.get(b.id)?.area >= area) continue
    const [x, z] = b.outline.reduce(
      ([a, c], [u, v]) => [a + u / b.outline.length, c + v / b.outline.length],
      [0, 0],
    )
    candidates.set(b.id, {
      area,
      poi: {
        id: b.id,
        buildingId: b.id,
        name,
        address: info?.address || '',
        x,
        z,
        center: true,
        source,
        sourceDate: info?.sourceDate || about?.read || street.read,
        addressSource: info?.address ? 'building' : null,
        category: name ? fact.use : 'address',
        url: osm(b.id),
        hours: info?.hours,
      },
    })
  }
  const byBuilding = yield* batchMatch(
    city,
    Array.from(candidates.values(), (v) => v.poi),
    axes,
  )
  for (const [building, entries] of byBuilding) {
    const tenants = records.get(building)
    if (!tenants) records.set(building, entries)
    else {
      for (const tenant of tenants) tenant.buildingAddress = entries[0].address
      if (entries[0].name && !tenants.some((t) => norm(t.name) === norm(entries[0].name)))
        tenants.push(entries[0])
    }
  }
  return records
}

export function fromOpenCities(city, source) {
  return finish(derive(city, source))
}
async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw Error('Business records unavailable.')
  if (!url.endsWith('.gz')) return response.json()
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes[0] !== 31) return JSON.parse(new TextDecoder().decode(bytes))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).json()
}
async function load(city) {
  if (city.pois) return matchBusinesses(city, city.pois)
  const { revision, places } = await (catalog ??= json('/cities/catalog.json'))
  if (!places.some((p) => p.id === city.id)) return new Map()
  if (city.local) {
    const path = root + city.id.replace('/', '-') + '.json.gz'
    const data = await json(path)
    const map = new Map()
    map.additionalBuildings = data.additionalBuildings || []
    map.materials = new Map()
    // The local file indexes the original catalog, followed by the
    // additional footprints. A surveyed wall may replace an extra but
    // must never shift unrelated addresses or leave duplicate geometry.
    const surveyed = new Map(city.buildings.filter((b) => b.survey).map((b) => [b.id, b]))
    const buildings = city.buildings
      .slice(0, city.baseBuildingCount ?? city.buildings.length)
      .concat(map.additionalBuildings.map((b) => surveyed.get(b.id) ?? b))
    map.additionalBuildings = map.additionalBuildings.filter((b) => !surveyed.has(b.id))
    for (const [index, id, material] of data.materials || []) {
      const b = buildings[index]
      if (b && (b.id === id || b.survey?.catalogId === id))
        map.materials.set(b, { ...material, url: osm(id) })
    }
    for (const [i, id, items] of data.rows) {
      const b = buildings[i]
      if (!b || (b.id !== id && b.survey?.catalogId !== id)) continue
      if (!b.survey) map.set(b, items)
      else {
        // Importing a photograph can split a long facade into shorter
        // edges and reverse the winding. Re-anchor by the original wall
        // position. Never let an obsolete index move a shop around a corner.
        const fitted = []
        for (const item of items) {
          let best,
            gap = 2.5
          for (let edge = 0; edge < b.outline.length; edge++) {
            const [frontX, frontZ] = project(
              item.frontX,
              item.frontZ,
              b.outline[edge],
              b.outline[(edge + 1) % b.outline.length],
            )
            const d = Math.hypot(frontX - item.frontX, frontZ - item.frontZ)
            if (d < gap) {
              best = { ...item, frontX, frontZ, edge }
              gap = d
            }
          }
          if (best) fitted.push(best)
        }
        if (fitted.length) map.set(b, fitted)
      }
    }
    return map
  }
  const base =
    'https://raw.githubusercontent.com/william-wei-zhu/opencities/' +
    revision +
    '/places/' +
    city.id +
    '/'
  const [street, about, facts] = await Promise.all(
    ['street', 'about', 'facts'].map((k) => json(base + k + '.json')),
  )
  // Yield regularly while matching large cities so a long drive keeps moving.
  city.buried = street.buried
  city.raised = street.raised
  const stepper = derive(city, { street, about, facts })
  for (let step; ;) {
    step = stepper.next()
    if (step.done) return step.value
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}
export function loadBusinesses(city) {
  if (!city) return Promise.resolve(new Map())
  if (!catalogs.has(city))
    catalogs.set(
      city,
      load(city).catch((error) => {
        catalogs.delete(city)
        throw error
      }),
    )
  return catalogs.get(city)
}
