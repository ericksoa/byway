// Compile a reviewed GeoJSON survey. Images are input evidence only, never
// copied into the public tile set. A feature has one owner, but its full
// bounding box is indexed so neighboring tiles can see it as well.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { photograph, treeSamples } from '../server/aerial-check.mjs'
import { tileKey, streetBounds, kindLabel } from '../src/street-data.js'
const [surveyPath, imagePath, out = 'public/geography'] = process.argv.slice(2)
if (!surveyPath || !imagePath)
  throw Error('Provide the survey GeoJSON, aerial JPEG and optional output root.')
const { area, sources, imagery, features } = JSON.parse(await readFile(surveyPath))
const bytes = await readFile(imagePath)
if (!imagery.sha256 || createHash('sha256').update(bytes).digest('hex') !== imagery.sha256)
  throw Error('Photo digest differs from the reviewed source.')
const sample = await photograph(bytes, imagery.bounds)
const catalog = join(out, 'streets.json')
const prior = await readFile(catalog, 'utf8')
  .then(JSON.parse)
  .catch((e) => {
    if (e.code !== 'ENOENT') throw e
    return { version: 1, chunks: [] }
  })
const groups = new Map(),
  seen = new Set()
function add(f) {
  const { geometry: g, properties: p } = f
  if (!sources[p.source] || !Object.hasOwn(kindLabel, p.kind) || !f.id || seen.has(f.id))
    throw Error('Review evidence and IDs for ' + f.id)
  seen.add(f.id)
  const points = g.type === 'Point' ? [g.coordinates] : g.coordinates
  for (const point of points) tileKey(point)
  const key = tileKey(points[Math.floor(points.length / 2)])
  if (!groups.has(key)) groups.set(key, [])
  groups.get(key).push(f)
}
let scanned = 0,
  kept = 0
for (const f of features) {
  const p = f.properties
  if (p.kind !== 'trees' || p.evidence !== 'canopy estimate') {
    add(f)
    continue
  }
  const points = treeSamples(f.geometry.coordinates, p.spacing)
  for (const [i, point] of points.entries()) {
    const evidence = sample(point)
    if (!evidence) continue
    scanned++
    if (!evidence.canopy) continue
    kept++
    add({
      ...f,
      id: f.id + '-' + i,
      geometry: { type: 'Point', coordinates: point },
      properties: { ...p, greenPercent: evidence.green },
    })
  }
}
if (!groups.size) throw Error('Empty survey.')
for (const { key, area: other } of prior.chunks)
  if (groups.has(key) && other !== area) throw Error('Review overlapping surveys at ' + key)
const chunks = prior.chunks.filter((c) => c.area !== area)
for (const [key, rows] of groups) {
  const folder = resolve(out, key)
  await mkdir(folder, { recursive: true })
  const file = join(folder, 'streets.geojson')
  const data = {
    type: 'FeatureCollection',
    area,
    sources,
    features: rows.sort((a, b) => a.id.localeCompare(b.id)),
  }
  await writeFile(file, JSON.stringify(data) + '\n')
  chunks.push({ key, area, bbox: streetBounds(rows), count: rows.length })
}
chunks.sort((a, b) => a.key.localeCompare(b.key))
await writeFile(catalog, JSON.stringify({ version: 1, chunks }, null, 2) + '\n')
console.log({ area, chunks: groups.size, features: seen.size, scanned, kept })
