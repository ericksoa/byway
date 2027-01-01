import { coastalRelief, reliefPath } from './regional-relief.js'
import { coastPhoto } from './coast-photo.js'
import { additionalRoads } from './visible-roads.js'
import { zoneType } from './neighborhood.js'
import { withBuildings, localContext } from './building-atlas.js'
// Fetch just the neighborhood around the car, including locations outside the
// OpenCities catalog. These public sources use Web Mercator tile coordinates.
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'

const rad = Math.PI / 180
const vectorCache = new Map(),
  heightCache = new Map()
const xTile = (lon, n) => ((lon + 180) / 360) * n
const yTile = (lat, n) => ((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2) * n
const wrap = (x, n) => ((x % n) + n) % n
let planet
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10500) })
  if (!response.ok) throw Error('Map tile unavailable')
  return response
}
function cached(cache, key, load) {
  if (!cache.has(key)) {
    if (cache.size > 25) cache.delete(cache.keys().next().value)
    cache.set(
      key,
      load().catch((err) => {
        cache.delete(key)
        throw err
      }),
    )
  }
  return cache.get(key)
}
export function projection(lat, lon) {
  const unit = 111320 * Math.cos(lat * rad)
  return {
    project: (y, x) => [(wrap(x - lon + 180, 360) - 180) * unit, (lat - y) * 111320],
    unproject: (x, z) => [lat - z / 111320, lon + x / unit],
  }
}
async function grid(lat, lon, zoom, reach, loader) {
  const n = 2 ** zoom,
    dx = reach / (111320 * Math.cos(lat * rad)),
    dy = reach / 111320
  const pending = []
  for (let i = Math.floor(xTile(lon - dx, n)); i <= Math.floor(xTile(lon + dx, n)); i++)
    for (let j = Math.floor(yTile(lat + dy, n)); j <= Math.floor(yTile(lat - dy, n)); j++)
      if (j >= 0 && j < n) pending.push(loader(zoom, wrap(i, n), j))
  return (await Promise.allSettled(pending)).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
}

function elevation(z, x, y, local = false) {
  const regional = local && reliefPath(z, x, y)
  return cached(heightCache, regional || [z, x, y].join('/'), async () => {
    const r = await get(
      regional
        ? '/' + regional
        : 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + z + '/' + x + '/' + y + '.png',
    )
    const img = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' })
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const g = canvas.getContext('2d')
    g.drawImage(img, 0, 0)
    img.close()
    const { data } = g.getImageData(0, 0, 256, 256)
    const h = new Float32Array(256 * 256)
    for (let i = 0; i < h.length; i++)
      h[i] = data[i * 4] * 256 + data[i * 4 + 1] + data[i * 4 + 2] / 256 - 32768
    return { x, y, h }
  })
}

export async function loadHeights(lat, lon) {
  const z = Math.max(9, Math.round(12 + Math.log2(Math.max(0.1, Math.cos(lat * rad)))))
  const tiles = await grid(lat, lon, z, 3200, elevation),
    n = 2 ** z
  if (!tiles.length) return null
  return heightSampler(tiles, n)
}
export function heightSampler(tiles, n) {
  function height(y, x) {
    const u = xTile(x, n),
      v = yTile(y, n)
    let tile = tiles.find((t) => t.x === wrap(Math.floor(u), n) && t.y === Math.floor(v))
    if (!tile)
      tile = tiles.reduce((best, next) =>
        Math.abs(next.x - u + 0.5) + Math.abs(next.y - v + 0.5) <
        Math.abs(best.x - u + 0.5) + Math.abs(best.y - v + 0.5)
          ? next
          : best,
      )
    const col = Math.max(0, Math.min(255, (u - tile.x) * 256 - 0.5))
    const row = Math.max(0, Math.min(255, (v - tile.y) * 256 - 0.5))
    const a = Math.min(254, Math.floor(col)),
      b = Math.min(254, Math.floor(row)),
      i = b * 256 + a
    const sample = (k) => tile.h[k] * (1 - col + a) + tile.h[k + 1] * (col - a)
    return sample(i) * (1 - row + b) + sample(i + 256) * (row - b)
  }
  return Object.assign(height, { grid: { tiles, n } })
}

async function vector(z, x, y) {
  return cached(vectorCache, [z, x, y].join('/'), async () => {
    planet ??= get('https://tiles.openfreemap.org/planet')
      .then((r) => r.json())
      .then((p) => p.tiles[0])
      .catch((e) => {
        planet = null
        throw e
      })
    const r = await get((await planet).replace('{z}', z).replace('{x}', x).replace('{y}', y))
    let bytes = new Uint8Array(await r.arrayBuffer())
    if (bytes[0] === 31 && bytes[1] === 139)
      bytes = new Uint8Array(
        await new Response(
          new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer(),
      )
    return { z, x, y, layers: new VectorTile(new PbfReader(bytes)).layers }
  })
}

const classes = {
  motorway: 9,
  trunk: 9,
  primary: 8,
  secondary: 7,
  tertiary: 6,
  minor: 6,
  service: 3,
  track: 3,
  unclassified: 5,
  residential: 6,
  living_street: 4,
  road: 5,
  busway: 6,
  bus_guideway: 5,
  motorway_link: 5,
  trunk_link: 5,
  primary_link: 4,
  secondary_link: 4,
  tertiary_link: 4,
  path: 1.6,
  pedestrian: 3.8,
  footway: 1.6,
  cycleway: 2.2,
  bridleway: 1.9,
}
function lineRoads(properties, type, coordinates, xy) {
  const p = properties,
    kind = p.class
  if (!Object.hasOwn(classes, kind) || !type.endsWith('LineString')) return []
  const path = ['path', 'footway', 'cycleway', 'pedestrian', 'bridleway'].includes(kind)
  if (['crossing', 'steps'].includes(p.subclass) || p.footway === 'crossing') return []
  const w = Number(p.width)
  const width = w >= 0.5 && w <= 42 ? w : path && p.subclass === 'cycleway' ? 2.2 : classes[kind]
  return (type === 'LineString' ? [coordinates] : coordinates).map((a) => ({
    ...p,
    line: a.map(xy),
    width,
    path,
  }))
}
export async function supplementCityRoads(city, lat, lon) {
  const tiles = await grid(lat, lon, Math.abs(lat) > 65 ? 13 : 14, 1350, vector)
  const near = [],
    xy = ([a, b]) => city.project(b, a)
  for (const { layers, x, y, z } of tiles) {
    const l = layers.transportation
    if (!l) continue
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i)
      if (f.type !== 2 || !Object.hasOwn(classes, f.properties.class)) continue
      const { type, coordinates } = f.toGeoJSON(x, y, z).geometry
      near.push(...lineRoads(f.properties, type, coordinates, xy))
    }
  }
  const [cx, cz] = city.project(lat, lon)
  const additions = additionalRoads(city.roads, near, cx, cz, 1300)
  return { ...city, roads: city.roads.concat(additions), roadCenter: [cx, cz] }
}
const facilities = new Set([
  'shop',
  'restaurant',
  'bar',
  'cafe',
  'fast_food',
  'bank',
  'bakery',
  'pharmacy',
  'food',
  'lodging',
  'grocery',
  'clothing',
  'store',
  'supermarket',
  'hotel',
  'mall',
  'post',
  'library',
  'bakery',
  'ice_cream',
  'theatre',
  'cinema',
  'fuel',
  'convenience',
  'doctors',
  'pub',
  'beauty',
  'hairdresser',
  'books',
  'laundry',
  'dentist',
  'museum',
  'alcohol',
  'florist',
  'sports',
  'clothes',
  'car_repair',
  'electronics',
])
const mapPoint = ([lon, lat]) =>
  'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=19/' + lat + '/' + lon

function junctionText(value) {
  if (Number.isFinite(value)) return String(value)
  if (typeof value !== 'string') return
  const fields = value
    .split(';')
    .map((s) => s.replace(/[\s\p{Cc}]+/gu, ' ').trim())
    .filter((s) => s && !/^(?:none|yes|no|unknown)$/i.test(s))
  if (fields.length) return [...new Set(fields)].join(';')
}

// Warm the raw tiles without duplicating building meshes or changing the
// projection of the active section. The normal loader shares these requests.
export function warmNeighborhood(lat, lon) {
  return Promise.all([grid(lat, lon, Math.abs(lat) > 65 ? 13 : 14, 870, vector), loadHeights(lat, lon)])
}
export async function loadNeighborhood(lat, lon, localSurvey) {
  const frame = projection(lat, lon)
  const nearby = grid(lat, lon, Math.abs(lat) > 65 ? 13 : 14, 870, vector)
  const relief = localSurvey
    ? [...new Set((await localSurvey).map((cell) => cell.relief).filter(Boolean))]
    : []
  // A network outage shouldn't discard the survey. Use local surveyed
  // relief instead of a flat base and allow cached vectors to enrich it.
  const dem = relief.length ? heightSampler(relief, 4096) : await loadHeights(lat, lon)
  const tiles =
    dem && relief.length
      ? await Promise.race([nearby, new Promise((resolve) => setTimeout(() => resolve([]), 1300))])
      : await nearby
  if (!tiles.length && !dem) throw Error('No map data')
  const city = {
    ...frame,
    name: 'OpenStreetMap',
    id: 'tiles/' + lat + '/' + lon,
    tiled: true,
    center: [lat, lon],
    buildings: [],
    roads: [],
    trees: [],
    models: [],
    bridges: [],
    parks: [],
    parkingLots: [],
    landUses: [],
    usePoints: [],
    water: [],
    seas: new Set(),
    land: [],
    islands: [],
    piers: [],
    woods: [],
    pois: [],
    exitNodes: [],
    ground: (x, z) => dem?.(...frame.unproject(x, z)) ?? 0,
    elevated: !!dem,
    dem: dem?.grid,
    sources: [
      ...(tiles.length ? [{ name: 'OpenFreeMap · OpenMapTiles' }] : []),
      ...(dem
        ? [{ name: relief.length ? 'USGS 3DEP · regional terrain' : 'Terrain Tiles · Mapzen' }]
        : []),
    ],
  }
  let sliceStart = performance.now()
  const seen = new Set()
  for (const { x, y, z, layers } of tiles) {
    for (const name of [
      'building',
      'transportation',
      'transportation_name',
      'water',
      'landcover',
      'landuse',
      'park',
      'poi',
      'housenumber',
    ]) {
      const layer = layers[name]
      if (!layer) continue
      for (let i = 0; i < layer.length; i++) {
        // Dense vector tiles can contain tens of thousands of objects.
        // Yield between batches so replacing map coverage does not freeze input.
        if ((i & 127) === 0 && performance.now() - sliceStart > 4) {
          if (globalThis.scheduler?.yield) await scheduler.yield()
          else await new Promise((r) => setTimeout(r, 0))
          sliceStart = performance.now()
        }
        const f = layer.feature(i),
          p = f.properties
        if (
          name === 'landuse' &&
          (f.type !== 3 || !zoneType(p) || p.parking === 'underground' || p.parking === 'multi-storey')
        )
          continue
        if (name === 'poi' && f.type === 1) {
          const type = zoneType(p)
          if (type) {
            const [x1, y1] = f.toGeoJSON(x, y, z).geometry.coordinates
            const [px, pz] = frame.project(y1, x1)
            if (Math.hypot(px, pz) < 1050) city.usePoints.push({ type, x: px, z: pz })
          }
        }
        if (name === 'transportation_name') {
          // A junction point's ref is an exit identifier. Ignore the route
          // numbers carried by line features in this same vector layer.
          if (
            f.type !== 1 ||
            p.subclass !== 'junction' ||
            (p.class !== 'motorway' && p.class !== 'trunk')
          )
            continue
          const exit = junctionText(p.ref)
          const label = junctionText(p.name)
          if (!exit && !label) continue
          const { type, coordinates } = f.toGeoJSON(x, y, z).geometry
          if (type !== 'Point') continue
          const point = [wrap(coordinates[0] + 180, 360) - 180, coordinates[1]]
          const key = JSON.stringify(['exit', point[0].toFixed(6), point[1].toFixed(6), exit, label])
          if (seen.has(key)) continue
          seen.add(key)
          city.exitNodes.push({ point, exit, name: label, sources: [mapPoint(point)] })
          continue
        }
        if (name === 'transportation' && !Object.hasOwn(classes, p.class)) continue
        if (name === 'poi' && (!p.name || (!facilities.has(p.class) && !facilities.has(p.subclass))))
          continue
        const { type, coordinates } = f.toGeoJSON(x, y, z).geometry
        const xy = ([lng, lat]) => frame.project(lat, lng)
        if (type === 'Point' && (name === 'poi' || name === 'housenumber')) {
          const [u, v] = xy(coordinates)
          if (Math.hypot(u, v) > 1000) continue
          const label = (p.name || p.housenumber) + ':' + Math.round(u) + ':' + Math.round(v)
          if (seen.has(label)) continue
          seen.add(label)
          city.pois.push({
            x: u,
            z: v,
            name: p.name || '',
            address: p.housenumber || '',
            addressSource: p.housenumber ? 'number' : null,
            category: name === 'housenumber' ? 'address' : p.subclass || p.class,
            source: 'OpenFreeMap · OpenStreetMap',
            url: mapPoint(coordinates),
          })
        }
        if (type.endsWith('LineString') && name === 'transportation') {
          city.roads.push(...lineRoads(p, type, coordinates, xy))
        }
        if (!type.endsWith('Polygon')) continue
        for (const shape of type === 'MultiPolygon' ? coordinates : [coordinates]) {
          const outline = shape[0].slice(0, -1).map(xy)
          if (outline.length < 3) continue
          const [u, v] = outline[0]
          if (name === 'building') {
            if (Math.hypot(u, v) > 1450) continue
            // Local meters change when the tile center moves. Geographic
            // coordinates keep architecture and palette stable across seams.
            const [lng, latitude] = shape[0][0]
            const key = [lng.toFixed(6), latitude.toFixed(6), p.render_height, p.render_min_height].join(
              ':',
            )
            if (seen.has(key)) continue
            seen.add(key)
            const base = +p.render_min_height || 0
            city.buildings.push({
              id: 'tile-' + key,
              outline,
              base,
              use: p.building ?? p.class,
              color: p.colour ?? p.color,
              levels: Number(p['building:levels']) || undefined,
              // OpenMapTiles also uses 5 m for untagged buildings. Keep
              // this rendering hint distinct from an explicit measurement.
              defaultExtrusion: p.render_height === 5 && p.height == null,
              estimatedHeight: !Number.isFinite(p.render_height),
              height: Math.max(1, (+p.render_height || 6) - base),
            })
          } else if (name === 'landuse') {
            if ([p.class, p.subclass, p.amenity].includes('parking')) city.parkingLots.push(outline)
            city.landUses.push({
              type: zoneType(p),
              use: p.amenity || p.subclass || p.class,
              rings: [outline, ...shape.slice(1).map((h) => h.slice(0, -1).map(xy))],
            })
          } else if (name === 'water') {
            if (p.class === 'ocean' || p.class === 'sea') {
              city.ocean = true
              city.seas.add(outline)
              for (const hole of shape.slice(1))
                if (hole.length > 3) city.islands.push(hole.slice(0, -1).map(xy))
            }
            city.water.push(outline)
          } else if (p.class === 'wood' || p.subclass === 'forest') city.woods.push(outline)
          else if (name === 'park' || ['grass', 'grassland', 'farmland'].includes(p.class))
            city.parks.push(outline)
        }
      }
    }
  }
  return localContext(await withBuildings(city))
}

// Ground cover is sampled in its real geographic position. The US base layer
// has finer aerial photography. Elsewhere use the CC BY 4.0 Copernicus mosaic.
// Cache only the small working set around the driver's current neighborhood.
const images = new Map()
export async function aerialPatch(lat, lon, city) {
  const local = await coastPhoto(city, lat, lon)
  if (local) return local
  const usa =
    city.id.startsWith('us/') || (city.tiled && lat >= 24.5 && lat < 49 && lon >= -124.9 && lon <= -66.9)
  const radius = city.tiled ? 1650 : 3100
  const z = Math.max(8, Math.floor((usa ? 14 : 13) + Math.log2(Math.cos(lat * rad))))
  const n = 2 ** z
  const tiles = await grid(lat, lon, z, radius, async (z, x, y) => {
    const id = [usa, z, x, y].join('/')
    // Both services use zoom / row / column. The EOX WMTS also returns
    // successful JPEGs for transposed indices, often of a different ocean.
    // https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml
    const path = [z, y, x].join('/')
    const url = usa
      ? 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/' + path
      : 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/' + path + '.jpg'
    const image = await cached(images, id, async () => createImageBitmap(await (await get(url)).blob()))
    return { x, y, image }
  })
  if (!tiles.length) return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#868476'
  ctx.fillRect(0, 0, 1024, 1024)
  const u = xTile(lon, n),
    v = yTile(lat, n)
  const scale = (1024 * 40075016.7 * Math.cos(lat * rad)) / (n * 2 * radius)
  for (const t of tiles) {
    const column = wrap(t.x - u + n / 2, n) - n / 2
    ctx.drawImage(t.image, 512 + column * scale, 512 + (t.y - v) * scale, scale + 0.5, scale + 0.5)
  }
  const [x, z0] = city.project(lat, lon)
  const source = usa
    ? 'USDA / USGS The National Map'
    : 'EOxCloudless · EOX IT Services GmbH · modified Copernicus Sentinel data 2016 · CC BY 4.0'
  return {
    canvas,
    radius,
    x,
    z: z0,
    source,
    attribution: usa
      ? {
          name: source,
          url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer',
        }
      : {
          name: source + ' · resampled for terrain',
          url: 'https://cloudless.eox.at/',
          license: 'CC BY 4.0',
          licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
  }
}

// One low-resolution patch for the distant skyline. Use the four quadrants
// of the closest tile corner. Even the smallest tile spans 52 km, leaving
// space to reload well before the 22 km horizon reaches the edge.
export async function horizonHeights(lat, lon) {
  const circumference = 40075016.7
  const n = 2 ** Math.floor(Math.log2((circumference * Math.cos(lat * rad)) / 52000))
  const x0 = Math.round(xTile(lon, n)) - 1,
    y0 = Math.round(yTile(lat, n)) - 1
  if (n < 2 || y0 < 0 || y0 + 1 >= n) return null
  const tiles = await Promise.all(
    [0, 1, 2, 3].map((i) =>
      elevation(Math.log2(n), wrap(x0 + (i % 2), n), y0 + (i >> 1), coastalRelief(lat, lon)),
    ),
  )
  return {
    tiles,
    // Coordinates are in tile units, wrapped at the date line. 'out' is
    // reused by the renderer. z is the current width of a tile in meters.
    locate(lat, lon, out) {
      out.x = wrap(xTile(lon, n) - x0 + n / 2, n) - n / 2
      out.y = yTile(lat, n) - y0
      out.z = (circumference * Math.cos(lat * rad)) / n
    },
  }
}
