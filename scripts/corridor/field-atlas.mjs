// Create a compact, local coverage map. The old layer comes from the
// published pre-expansion revision, not a guessed strip around a polyline.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { gunzipSync } from 'node:zlib'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { stopId } from '../../src/overlooks.js'

const repo = fileURLToPath(new URL('../../', import.meta.url))
const base = '5f62278150506de4ebc0264a9d4955ee9f52ae96'
const read = (path) => JSON.parse(fs.readFileSync(resolve(repo, path)))
const old = (path) =>
  execFileSync('git', ['show', base + ':' + path], { cwd: repo, maxBuffer: 16 * 1024 ** 2 })
const region = read('data/corridors/central-coast-area.json')
const comparisons = read('docs/field/carmel-district/cameras.json').sites.map(
  ({ site, photo, license, width, height, heldOutRmsPx, controls }) => ({
    site,
    photo,
    license,
    width,
    height,
    heldOutRmsPx,
    heldOut: controls?.filter((c) => c.kind === 'held out').length,
  }),
)
const output = resolve(repo, 'public/survey/coast')
fs.mkdirSync(output, { recursive: true })
const keys = new Set()
for (const [y, left, right] of region.bands)
  for (let i = left; i <= right; i++) keys.add('16/' + i + '/' + y)
const tiles = new Set(
  [...keys].map((k) => {
    const [, i, j] = k.split('/').map(Number)
    return '12/' + (i >> 4) + '/' + (j >> 4)
  }),
)
const before = new Map()
for (const { key } of JSON.parse(old('public/geography/corridors.json')).chunks)
  if (tiles.has(key)) {
    const data = JSON.parse(gunzipSync(old('public/geography/' + key + '/landscape.json.gz')))
    for (const c of data.cells) before.set(c.key, [c.buildings.length, c.trees.length])
  }
const project = ([lon, lat]) => [
  +(((lon + 180) * 65536) / 360).toFixed(4),
  +((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 32768).toFixed(4),
]
const fits = []
const cells = [],
  checks = []
let trees = 0,
  buildings = 0,
  colors = 0,
  holds = 0,
  paths = new Set()
for (const key of [...tiles].sort()) {
  const data = JSON.parse(
    gunzipSync(fs.readFileSync(resolve(repo, 'public/geography/' + key + '/landscape.json.gz'))),
  )
  for (const c of data.cells) {
    if (!keys.has(c.key)) continue
    const [, x, y] = c.key.split('/').map(Number)
    let roofCount = 0
    for (const [id, ring, p] of c.buildings) {
      if (p.roofColor || p.roofSurvey?.tone) colors++
      if (p.roofSurvey) {
        const { height, errorCm, rise, flat, tone } = p.roofSurvey
        fits.push({
          id,
          ring: ring.map(project),
          height,
          errorCm,
          checks: p.roofSurvey.checks,
          rise,
          flat,
          tone,
        })
        roofCount++
        checks.push(p.roofSurvey.errorCm)
        holds += p.roofSurvey.checks
      }
    }
    buildings += c.buildings.length
    trees += c.trees.length
    for (const [id] of c.trails ?? []) paths.add(id)
    cells.push([
      x,
      y,
      +before.has(c.key),
      c.buildings.length,
      c.trees.length,
      roofCount,
      c.businesses?.length ?? 0,
      c.parkItems?.length ?? 0,
      ...(before.get(c.key) ?? []),
    ])
  }
}
checks.sort((a, b) => a - b)
if (cells.length !== keys.size) throw Error('Missing landscape cell')
const routes = []
for (const id of ['pebble-beach', 'carmel', 'carmel-valley', 'point-lobos', 'highway-1-south']) {
  const r = read('data/corridors/' + id + '.json')
  const stops = r.overlooks.map((s) => ({
    name: s.name,
    at: s.at,
    point: project(s.point),
    slug: stopId(s),
  }))
  routes.push({ id, stops, line: r.coordinates.map(project) })
}
const summary = {
  cells: cells.length,
  before: before.size,
  buildings,
  colors,
  trees,
  roofs: checks.length,
  checks: holds,
  median: checks[Math.floor(checks.length / 2)],
  trails: paths.size,
}
console.log(summary)
const source = read('public/geography/12/coast-photos.json')
const photos = Object.keys(source.tiles)
const small = []
for (const [i, key] of photos.entries()) {
  const [x, y] = key.split('/').map(Number)
  const input = resolve(
    repo,
    'public/geography/12/' + (x >> 1) + '/' + (y >> 1) + '/ground-' + (x % 2) + (y % 2) + '.webp',
  )
  small.push({
    input: await sharp(input).resize(160, 160).png().toBuffer(),
    left: (i % 16) * 160,
    top: Math.floor(i / 16) * 160,
  })
}
await sharp({
  create: {
    width: 2560,
    height: Math.ceil(small.length / 16) * 160,
    channels: 3,
    background: '#172727',
  },
})
  .composite(small)
  .webp({ quality: 72 })
  .toFile(resolve(output, 'terrain.webp'))
fs.writeFileSync(
  resolve(output, 'atlas.json'),
  JSON.stringify({ summary, photos, cells, routes, comparisons }) + '\n',
)

fs.writeFileSync(resolve(output, 'fits.json'), JSON.stringify(fits) + '\n')
