// Refresh only the active, approach-facing SDOT warning and keep-side
// inventory. A code alone cannot override a conflicting text description.
import { readFile, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { warningKind } from '../src/road-warnings.js'

const folder = new URL('../public/signs/cities/', import.meta.url)
const { inventory } = JSON.parse(await readFile(new URL('catalog.json', folder)))
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const labels = new Map([
  ['W1-7', ['[RT LT ARROW]']],
  ['W3-1', ['[STOP AHEAD]']],
  ['W3-2', ['[YIELD AHEAD]']],
  ['W3-3', ['[SIGNAL AHEAD]']],
  ['W5-1', ['ROAD NARROWS']],
  ['W5-3', ['ONE LANE BRIDGE']],
  ['W6-3', ['[DW UP ARROW]']],
  ['W7-1', ['[TRUCK GOING DOWNHILL]']],
  ['W10-1', ['[RAILROAD]', '[R LARGE X R]', '[RAILROAD CROSSING]']],
  ['R4-1', ['DO NOT PASS']],
  ['R4-3', ['SLOWER TRAFFIC KEEP RIGHT']],
  ['R4-7', ['[KEEP RIGHT] [SYMBOL]', '[BARRIER SYMBOL] [RIGHT S ARROW]']],
  ['R4-8', ['[KEEP LEFT] [SYMBOL]', '[LEFT S ARROW] [BARRIER SYMBOL]']],
])
for (const side of ['LEFT', 'RIGHT']) {
  const s = side[0]
  const short = s + 'T'
  labels.set('W1-1' + s, ['[90' + s + ' CRV ARROW]'])
  labels.set('W1-2' + s, ['[45' + s + ' CRV ARROW]'])
  labels.set('W1-3' + s, ['[' + short + ' RV TRN ARROW]'])
  labels.set('W1-4' + s, ['[' + short + ' RV CRV ARROW]'])
  labels.set('W1-5' + s, ['[' + short + ' WINDING ARROW]'])
  labels.set('W1-6' + s, ['[' + short + ' ARROW]'])
  labels.set('W1-8' + s, ['[' + short + ' CHEVRON]'])
  labels.set('W4-1' + s, ['[' + short + ' MERGE]'])
  labels.set('W4-2' + s, ['[' + short + ' LANE ENDS]', short + ' LANE ENDS', side + ' LANE ENDS'])
  labels.set('W9-1' + s, [side + ' LANE ENDS'])
}

function record({ geometry, attributes: a }) {
  if (!geometry || a.CURRENT_STATUS !== 'INSVC' || !/^SGN-\d+$/.test(a.UNITID)) return
  const { x, y } = geometry
  const code = a.SIGNTYPE
  const direction = compass.indexOf(a.FACING?.trim())
  if (!Number.isFinite(x) || !Number.isFinite(y) || direction < 0 || !warningKind('US:' + code)) return
  const text = a.TEXT?.trim() || ''
  const grade = code === 'W7-1' && /^\[TRUCK GOING DOWNHILL\]\s*([1-9]\d?)%$/.exec(text)
  if (!grade && !labels.get(code)?.includes(text)) return
  const color = a.COLOR1?.trim()
  const colors = code.startsWith('W') ? ['K/Y', 'BLACK/YELW', 'YELLOW'] : ['K/W', 'BLACK/WHIT']
  if (!colors.includes(color)) return
  const size = a.SIGNSZ?.trim() || null
  const face = ['warning', text, direction * 45]
  if (grade) face.push(+grade[1])
  return [a.UNITID, y, x, code, size, color, [face]]
}

async function read(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw Error('Seattle inventory HTTP ' + response.status)
  const data = await response.json()
  if (data.error) throw Error(data.error.message)
  return data
}
const version = async () => (await read(inventory + '?f=json')).editingInfo.dataLastEditDate
const updated = await version()
const rows = []
const ids = new Set()
const params = new URLSearchParams({
  where: `CURRENT_STATUS='INSVC' AND SIGNTYPE IN ('${[...labels.keys()].join("','")}')`,
  outFields: 'UNITID,SIGNTYPE,FACING,TEXT,SIGNSZ,COLOR1,CURRENT_STATUS',
  geometry: '-122.42,47.5591,-122.2601,47.6668',
  geometryType: 'esriGeometryEnvelope',
  inSR: '4326',
  spatialRel: 'esriSpatialRelIntersects',
  outSR: '4326',
  geometryPrecision: '7',
  f: 'json',
  orderByFields: 'OBJECTID',
  resultRecordCount: '2000',
})
for (let offset = 0; ;) {
  params.set('resultOffset', String(offset))
  const page = await read(inventory + '/query?' + params)
  if (!page.features?.length) throw Error('Missing Seattle warning inventory page')
  for (const feature of page.features) {
    const row = record(feature)
    if (!row) continue
    if (ids.has(row[0])) throw Error('Duplicate Seattle sign ID ' + row[0])
    ids.add(row[0])
    rows.push(row)
  }
  if (!page.exceededTransferLimit) break
  offset += page.features.length
}
if (!rows.length || updated !== (await version()))
  throw Error('Seattle warning inventory empty or changed during read')
const date = new Date(updated).toISOString()
const data = { source: 'City of Seattle, Seattle Department of Transportation', inventory, date, rows }
await writeFile(
  new URL('seattle-warnings.json.gz', folder),
  gzipSync(JSON.stringify(data), { level: 9 }),
)
console.log(rows.length, 'Seattle warning and regulatory signs from', date)
