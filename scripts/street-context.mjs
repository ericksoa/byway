// Build small independent height / streetscape layers from public data.
// All network reads are opt-in. No address, parcel or occupant fields are copied.
import { objectFilters, streetObject } from '../server/street-objects.mjs'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chunkOf } from './building-chunks.mjs'

const folder = 'public/geography'
const corridors = {
  calgary: [-114.121, 51.089, -114.11, 51.096],
  alfredton: [143.813, -37.559, 143.824, -37.551],
  leicester: [-1.125, 52.611, -1.113, 52.619],
  hamilton: [175.261, -37.759, 175.272, -37.752],
  ballarat: [143.8557, -37.5655, 143.8603, -37.5574],
  chartres: [1.4801, 48.4413, 1.49, 48.4487],
  puebla: [-98.199, 19.041, -98.191, 19.047],
  leadville: [-106.2937, 39.244, -106.2892, 39.2523],
}
const [, , area, dir] = process.argv
if (!Object.hasOwn(corridors, area)) throw Error('Choose ' + Object.keys(corridors).join(', '))
const [w, s, e, n] = corridors[area]
const bounds = (points) => [
  Math.min(...points.map((p) => p[0])),
  Math.min(...points.map((p) => p[1])),
  Math.max(...points.map((p) => p[0])),
  Math.max(...points.map((p) => p[1])),
]
async function load(name, url, init) {
  if (dir) return JSON.parse(await readFile(join(dir, area + '-' + name + '.json'), 'utf8'))
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(90000),
    headers: { 'User-Agent': 'Byway public road atlas (github.com/ericksoa/byway)' },
  })
  if (!res.ok) throw Error('Source unavailable ' + res.status)
  return res.json()
}
const result = new Map()
function add(id, geometry, properties) {
  const coords = geometry.type === 'Point' ? [geometry.coordinates] : geometry.coordinates[0]
  const [a, b, c, d] = bounds(coords)
  const key = chunkOf([(a + c) * 0.5, (b + d) * 0.5])
  if (!result.has(key)) result.set(key, [])
  result.get(key).push({ type: 'Feature', id, geometry, properties })
}
const sources = {}
if (area === 'chartres') {
  const params = new URLSearchParams({
    service: 'WFS',
    version: '2.0.0',
    request: 'GetFeature',
    typeNames: 'BDTOPO_V3:batiment',
    srsName: 'CRS:84',
    outputFormat: 'application/json',
    count: 4000,
    bbox: [w, s, e, n, 'CRS:84'].join(','),
  })
  const r = await load('ign', 'https://data.geopf.fr/wfs/ows?' + params)
  if (!r.features?.length || r.numberMatched !== r.numberReturned) throw Error('Incomplete IGN coverage')
  sources.ign = {
    name: 'IGN BD TOPO® · buildings',
    license: 'Licence Ouverte 2.0',
    licenseUrl: 'https://alliance.numerique.gouv.fr/licence-ouverte-open-licence/',
    url: 'https://www.data.gouv.fr/datasets/bd-topo-r/',
    retrieved: r.timeStamp,
  }
  for (const { geometry: g, properties: p } of r.features) {
    if (
      p.etat_de_l_objet !== 'En service' ||
      p.construction_legere ||
      p.hauteur < 2.5 ||
      p.hauteur > 220 ||
      g.type !== 'MultiPolygon' ||
      g.coordinates.length !== 1 ||
      g.coordinates[0].length !== 1
    )
      continue
    const ring = g.coordinates[0][0].map(([x, y]) => [x, y])
    const rise = p.altitude_maximale_toit - p.altitude_minimale_toit
    add(
      p.cleabs,
      { type: 'Polygon', coordinates: [ring] },
      {
        source: 'ign',
        method: p.methode_d_acquisition_altimetrique,
        height: p.hauteur,
        levels: p.nombre_d_etages || undefined,
        rise: rise >= 0.8 && rise < 9 ? +rise.toFixed(1) : undefined,
      },
    )
  }
}
const query =
  '[out:json][timeout:42][bbox:' +
  [s, w, n, e].join(',') +
  '];(node[natural=tree];way[building];' +
  objectFilters.map((t) => 'node' + t + ';').join('') +
  ');out geom;'
const osm = await load('build', process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter', {
  method: 'POST',
  body: new URLSearchParams({ data: query }),
})
if (osm.remark || !osm.osm3s?.timestamp_osm_base) throw Error('Incomplete OSM coverage')
sources.osm = {
  name: '© OpenStreetMap contributors',
  license: 'ODbL 1.0',
  url: 'https://www.openstreetmap.org/copyright',
  retrieved: osm.osm3s.timestamp_osm_base,
}
for (const obj of osm.elements) {
  const t = obj.tags
  const item = streetObject(obj)
  if (item) {
    add('n' + obj.id, { type: 'Point', coordinates: [obj.lon, obj.lat] }, { source: 'osm', ...item })
    continue
  }
  if (t.natural === 'tree' && obj.type === 'node')
    add(
      'n' + obj.id,
      { type: 'Point', coordinates: [obj.lon, obj.lat] },
      { source: 'osm', height: +t.height || undefined },
    )
  if (!t.building || obj.type !== 'way' || !obj.nodes?.length || obj.nodes.at(-1) !== obj.nodes[0])
    continue
  const levels = Number(t['building:levels']),
    height = Number(t.height)
  const use =
    /^(retail|commercial|office|mosque|place_of_worship|semidetached_house|bungalow|public|civic|apartments|house|hotel|garage|school|church|detached|terrace|residential|industrial|warehouse|train_station)$/.test(
      t.building,
    )
      ? t.building
      : undefined
  const color = /^#[a-fA-F0-9]{6}$|^(tan|grey|lightgrey|black|white|yellow|red|brown|beige)$/.test(
    t['building:colour'],
  )
    ? t['building:colour']
    : undefined
  const material = /^(concrete|glass|brick|wood|stone|plaster|steel|sandstone|metal)$/.test(
    t['building:material'],
  )
    ? t['building:material']
    : undefined
  if (
    area === 'chartres' ||
    !(use || material || color || (height >= 2 && height <= 500) || (levels >= 1 && levels <= 120))
  )
    continue
  add(
    'w' + obj.id,
    { type: 'Polygon', coordinates: [obj.geometry.map((p) => [p.lon, p.lat])] },
    {
      source: 'osm',
      use,
      color,
      material,
      height: height >= 2 && height <= 500 ? height : undefined,
      levels: levels >= 1 && levels <= 120 ? levels : undefined,
    },
  )
}
for (const [key, features] of result) {
  const dir = join(folder, key)
  await mkdir(dir, { recursive: true })
  const previous = await readFile(join(dir, 'context.geojson'), 'utf8').catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (previous && JSON.parse(previous).area !== area)
    throw Error('Overlapping context tile ' + key + ' needs a merged source list')
  const data = {
    type: 'FeatureCollection',
    area,
    sources,
    features: features.sort((a, b) => a.id.localeCompare(b.id)),
  }
  await writeFile(join(dir, 'context.geojson'), JSON.stringify(data) + '\n')
}
const chunks = []
for (const file of (await readdir(folder, { recursive: true })).sort()) {
  if (!/^16\/\d+\/\d+\/context\.geojson$/.test(file)) continue
  const { area, features } = JSON.parse(await readFile(join(folder, file), 'utf8'))
  const points = features.flatMap((f) =>
    f.geometry.type === 'Point' ? [f.geometry.coordinates] : f.geometry.coordinates[0],
  )
  const objects = features.filter((f) => f.properties.kind).length
  const buildings = features.filter((f) => f.geometry.type === 'Polygon').length
  chunks.push({
    key: file.split('/').slice(0, 3).join('/'),
    area,
    bbox: bounds(points),
    buildings,
    trees: features.length - buildings - objects,
    objects,
  })
}
await writeFile(join(folder, 'context.json'), JSON.stringify({ version: 1, chunks }, null, 2) + '\n')
console.log(
  area,
  result.size,
  'chunks;',
  ...['buildings', 'trees', 'objects'].map(
    (field) =>
      chunks.filter((e) => e.area === area).reduce((n, t) => n + (t[field] || 0), 0) + ' ' + field,
  ),
)
