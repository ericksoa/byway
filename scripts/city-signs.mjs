// Run after scripts/cities.mjs. The two databases remain separate. Seattle's
// inventory describes signs. OpenCities describes named street intersections.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { setTimeout as sleep } from 'node:timers/promises'

const folder = new URL('../public/signs/cities/', import.meta.url)
await mkdir(folder, { recursive: true })
const catalog = JSON.parse(
  await readFile(new URL('../public/cities/catalog.json', import.meta.url), 'utf8'),
)
const repository = 'william-wei-zhu/opencities'
const inventory =
  'https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/SDOT_Street_Signs/FeatureServer/1'

async function read(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
      if (!response.ok) throw new Error(`HTTP ${response.status} while fetching ${url}`)
      const data = await response.json()
      if (data.error) throw new Error(data.error.message)
      return data
    } catch (e) {
      if (attempt >= 2) throw e
      await sleep(1200 * (attempt + 1))
    }
  }
}
const write = (name, data) =>
  writeFile(new URL(name, folder), gzipSync(JSON.stringify(data), { level: 9 }))

const { tree, truncated } = await read(
  `https://api.github.com/repos/${repository}/git/trees/${catalog.revision}?recursive=1`,
)
if (truncated) throw new Error('Incomplete OpenCities file list')
const paths = new Set(tree.map((t) => t.path))
const streets = catalog.places.filter((p) => paths.has(`places/${p.id}/signs.json`))
for (const place of streets.filter((p) => p.local)) {
  const raw = `https://raw.githubusercontent.com/${repository}/${catalog.revision}/places/${place.id}/signs.json`
  const { source, license, read: dateRead, style, nodes, names, corners } = await read(raw)
  if (nodes.length !== corners.length) throw new Error('Missing OSM IDs for ' + place.id)
  await write(place.id.replace('/', '-') + '.json.gz', {
    source,
    license,
    read: dateRead,
    style,
    nodes,
    names,
    corners,
  })
  console.log(place.id, nodes.length, 'street crossings')
}

const standard = {
  'R1-1': ['stop', 'STOP'],
  'R1-2': ['yield', 'YIELD'],
  'R5-1': ['no-entry', 'DO NOT [SYMBOL] ENTER'],
  'R5-1A': ['wrong-way', 'WRONG WAY'],
}
const types = [
  ...Object.keys(standard),
  'R2-20',
  'R2-25',
  'R2-30',
  'R2-35',
  'R2-40',
  'R2-45',
  'R2-50',
  'D3-103X',
  'D3-103AX',
  'D3-104X',
  'D3-104AX',
]
const compass = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 }

// Reject notes, contradictory labels, conditional restrictions and incomplete
// inventory entries. A posted speed is accepted only if the text and code agree.
function faces({ SIGNTYPE: code, TEXT, FACING }) {
  const label = TEXT?.trim()
  if (!label) return []
  if (code.startsWith('D3-')) {
    const plates = []
    for (const line of label.split(/[\n\r]+/)) {
      const side = /^([NSEW]{1,2}) SIDE:\s*(.+)$/i.exec(line.trim())
      if (!side) continue
      const bearing = compass[side[1].toUpperCase()]
      const name = side[2]
        .replace(/\(LT ARROW [NSEW]{1,2}\)/g, '←')
        .replace(/\(RT ARROW [NSEW]{1,2}\)/g, '→')
        .trim()
      if (
        bearing === undefined ||
        !/^[\p{L}0-9 .’'←→-]{2,42}$/u.test(name) ||
        /street name|unknown/i.test(name)
      )
        continue
      plates.push(['street', name, bearing])
    }
    return plates
  }
  const bearing = compass[FACING?.trim()]
  if (bearing === undefined) return []
  const [kind, expected] = standard[code] ?? ['speed', 'SPEED LIMIT ' + code.slice(3)]
  return label === expected ? [[kind, label, bearing]] : []
}

const params = new URLSearchParams({
  where: `CURRENT_STATUS='INSVC' AND SIGNTYPE IN ('${types.join("','")}')`,
  outFields: 'UNITID,SIGNTYPE,FACING,COLOR1,SIGNSZ,TEXT',
  geometry: '-122.42,47.5591,-122.2601,47.6668',
  geometryType: 'esriGeometryEnvelope',
  inSR: '4326',
  spatialRel: 'esriSpatialRelIntersects',
  returnGeometry: 'true',
  outSR: '4326',
  geometryPrecision: '7',
  f: 'json',
  orderByFields: 'OBJECTID',
  resultRecordCount: '2000',
})
const version = async () => (await read(inventory + '?f=json')).editingInfo.dataLastEditDate
const updated = await version()
const rows = []
const ids = new Set()
for (let offset = 0; ;) {
  params.set('resultOffset', String(offset))
  const page = await read(inventory + '/query?' + params)
  if (!page.features?.length) break
  for (const { geometry, attributes: a } of page.features) {
    if (!geometry || !/^SGN-\d+$/.test(a.UNITID)) continue
    if (ids.has(a.UNITID)) throw new Error('Repeated Seattle inventory record ' + a.UNITID)
    ids.add(a.UNITID)
    const plates = faces(a)
    if (plates.length) {
      rows.push([
        a.UNITID,
        geometry.y,
        geometry.x,
        a.SIGNTYPE,
        a.SIGNSZ?.trim() || null,
        a.COLOR1,
        plates,
      ])
    }
  }
  if (!page.exceededTransferLimit) break
  offset += page.features.length
}
if (!rows.length || updated !== (await version()))
  throw new Error('Seattle inventory empty or changed while paging')
const date = new Date(updated).toISOString()
await write('seattle-sdot.json.gz', {
  source: 'City of Seattle, Seattle Department of Transportation',
  inventory,
  date,
  rows,
})
await writeFile(
  new URL('catalog.json', folder),
  JSON.stringify({
    revision: catalog.revision,
    streets: streets.map((p) => p.id),
    inventory,
    date,
  }),
)
console.log(rows.length, 'Seattle signs from', date)
