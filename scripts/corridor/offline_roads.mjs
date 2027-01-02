// Index public car routes by every nearby landscape cell, independent of the
// packet that stores a way. A single long way can cross several z12 borders.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clipLine } from '../../src/visible-roads.js'

const base = fileURLToPath(new URL('../../', import.meta.url))
const roads = join(base, 'data/corridors')
const landscape = join(base, 'public/geography')
const read = async (path) => JSON.parse(await readFile(path, 'utf8'))
const packet = async (path) => JSON.parse(gunzipSync(await readFile(path)))
const tile = ([lon, lat]) => [
  ((lon + 180) * 65536) / 360,
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 32768,
]
const width = {
  motorway: 9,
  trunk: 9,
  primary: 8,
  secondary: 7,
  tertiary: 6,
  residential: 6,
  unclassified: 5,
  living_street: 4,
  service: 3,
  road: 5,
  motorway_link: 5,
  trunk_link: 5,
  primary_link: 4,
  secondary_link: 4,
  tertiary_link: 4,
}
const active = (v) => !!v && !['no', '0', 'false'].includes(v)
function properties(t) {
  const kind = t.highway
  if (!Object.hasOwn(width, kind) || t.area === 'yes') return
  const access = t.motorcar ?? t.motor_vehicle ?? t.vehicle ?? t.access
  if (['private', 'no', 'agricultural', 'forestry'].includes(access)) return
  const p = { class: kind }
  const value = Number(t.width)
  p.width = value >= 0.5 && value <= 42 ? value : width[kind]
  if (t.oneway || kind === 'motorway' || t.junction === 'roundabout')
    p.oneway = t.oneway ? active(t.oneway) : true
  if (active(t.tunnel)) p.brunnel = 'tunnel'
  else if (active(t.bridge)) p.brunnel = 'bridge'
  if (p.brunnel) p[p.brunnel] = true
  if (Number.isInteger(Number(t.layer))) p.layer = Number(t.layer)
  if (/^[1-9]\d?$/.test(t.lanes)) p.lanes = +t.lanes
  for (const k of ['name', 'ref', 'surface', 'service']) if (t[k]) p[k] = t[k]
  return p
}

// Retain whole original edges with their source indices. The buffer gives
// side streets about another 100 m of context at this latitude. Rejoining
// overlapping runs at load time avoids both gaps and double pavement.
export function indexRoads(keys, elements) {
  const cells = new Map([...keys].map((k) => [k, []]))
  const seen = new Set()
  const margin = 0.22
  for (const way of elements) {
    if (way.type !== 'way' || seen.has(way.id) || !(way.geometry?.length >= 2)) continue
    const props = properties(way.tags)
    if (!props) continue
    seen.add(way.id)
    const line = way.geometry.map(({ lon, lat }) => [lon, lat])
    if (way.tags.oneway === '-1') line.reverse()
    const coords = line.map(tile)
    for (let i = 0; i < coords.length - 1; i++) {
      const start = coords[i],
        end = coords[i + 1]
      const x0 = Math.floor(Math.min(start[0], end[0]) - margin),
        x1 = Math.floor(Math.max(start[0], end[0]) + margin)
      const y0 = Math.floor(Math.min(start[1], end[1]) - margin),
        y1 = Math.floor(Math.max(start[1], end[1]) + margin)
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const list = cells.get('16/' + x + '/' + y)
          if (!list || !clipLine(start, end, x + 0.5, y + 0.5, 0.5 + margin)) continue
          const last = list.at(-1)
          if (last?.[0] === way.id && last[1] + last[2].length - 1 === i) last[2].push(line[i + 1])
          else list.push([way.id, i, [line[i], line[i + 1]], props])
        }
    }
  }
  return cells
}

async function areaKeys(file) {
  const grid = await read(file)
  if (grid.zoom !== 16) throw Error('Expected z16 cells')
  const keys = new Map()
  for (const [y, a, b] of grid.bands)
    for (let x = a; x <= b; x++) {
      const key = '12/' + (x >> 4) + '/' + (y >> 4)
      if (!keys.has(key)) keys.set(key, [])
      keys.get(key).push('16/' + x + '/' + y)
    }
  return keys
}
async function compile(output, ids) {
  if (!output) throw Error('Provide an output directory and optionally corridor IDs')
  const area = ids[0] === '--area' ? ids[1] : null
  const root = area ? join(ids[2], 'data/corridors') : roads
  const catalog = await read(join(root, 'index.json'))
  if (area) ids = []
  const points = []
  for (const id of ids) {
    if (!catalog.routes.includes(id)) throw Error('Unknown public corridor ' + id)
    points.push(...(await read(join(roads, id + '.json'))).coordinates)
  }
  const x = points.map((c) => c[0]),
    y = points.map((c) => c[1])
  const w = Math.min(...x) - 0.003,
    e = Math.max(...x) + 0.003,
    s = Math.min(...y) - 0.003,
    n = Math.max(...y) + 0.003
  const near = ({ bbox: [left, bottom, right, top] }) =>
    area || (left <= e && right >= w && bottom <= n && top >= s)
  const input = catalog.chunks.filter(near)
  const targets = area ? [] : (await read(join(landscape, 'corridors.json'))).chunks.filter(near)
  const keys = area ? await areaKeys(area) : new Map()
  for (const { key } of targets) {
    const data = await packet(join(landscape, key, 'landscape.json.gz'))
    keys.set(
      key,
      data.cells.map((cell) => cell.key),
    )
  }
  const elements = []
  for (const { key } of input) {
    const data = await packet(join(root, key, 'roads.json.gz'))
    elements.push(...data.elements)
  }
  const cells = indexRoads([...keys.values()].flat(), elements)
  for (const [key, group] of keys) {
    const dir = join(output, key)
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, 'roads.json'),
      JSON.stringify(Object.fromEntries(group.map((k) => [k, cells.get(k)]))) + '\n',
    )
  }
  const count = [...cells.values()].flat()
  console.log(
    input.length,
    'input packets,',
    keys.size,
    'landscape packets,',
    cells.size,
    'cells,',
    new Set(count.map((r) => r[0])).size,
    'ways,',
    count.length,
    'runs',
  )
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await compile(
    process.argv[2],
    process.argv.length > 3 ? process.argv.slice(3) : ['pebble-beach', 'carmel', 'highway-1-south'],
  )
