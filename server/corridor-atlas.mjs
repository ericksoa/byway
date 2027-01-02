import breezewoodArea from '../data/corridors/breezewood-area.json' with { type: 'json' }
import redwoodArea from '../data/corridors/redwood-area.json' with { type: 'json' }
import coastArea from '../data/corridors/central-coast-area.json' with { type: 'json' }
// A point inside the tiles' bounding box may be kilometres from the survey.
// Index a narrower band than the collected strip to retain nearby ramps.
import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import catalog from '../data/corridors/index.json' with { type: 'json' }

const base = new URL('../data/corridors/', import.meta.url)
export const corridors = catalog.routes.map((corridor) => ({
  ...JSON.parse(readFileSync(new URL(corridor + '.json', base), 'utf8')),
  corridor,
}))
const grid = new Map()
const scale = 1000
const key = (x, y) => Math.floor(x) * 200000 + Math.floor(y)
for (const { coordinates } of corridors) {
  for (let i = 1; i < coordinates.length; i++) {
    const x = coordinates[i - 1][0] * scale,
      y = coordinates[i - 1][1] * scale,
      dx = coordinates[i][0] * scale - x,
      dy = coordinates[i][1] * scale - y
    const len = dx * dx + dy * dy
    const segment = { x, y, dx, dy, len }
    for (let a = Math.floor(x + Math.min(0, dx) - 1); a <= x + Math.max(0, dx) + 1; a++)
      for (let b = Math.floor(y + Math.min(0, dy) - 1); b <= y + Math.max(0, dy) + 1; b++) {
        const k = key(a, b)
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push(segment)
      }
  }
}
// Full-area coverage was collected for every road inside whole
// cells. Other corridors retain the narrower route-centered coverage.
const surveyed = new Set()
for (const [y, first, last] of [...coastArea.bands, ...breezewoodArea.bands, ...redwoodArea.bands])
  for (let x = first; x <= last; x++) surveyed.add(y * 65536 + x)
function near(lon, lat) {
  const tx = Math.floor(((lon + 180) * 65536) / 360)
  const ty = Math.floor((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 32768)
  if (surveyed.has(ty * 65536 + tx)) return true
  const u = lon * scale,
    v = lat * scale
  return grid.get(key(u, v))?.some(({ x, y, dx, dy, len }) => {
    const a = u - x,
      b = v - y,
      t = Math.max(0, Math.min(1, (a * dx + b * dy) / (len || 1)))
    return (a - t * dx) ** 2 + (b - t * dy) ** 2 <= 0.75 ** 2
  })
}
const cache = new Map()
function packet({ key, count }) {
  if (!cache.has(key)) {
    if (cache.size >= 40) cache.delete(cache.keys().next().value)
    cache.set(
      key,
      readFile(new URL(key + '/roads.json.gz', base))
        .then((bytes) => {
          const row = JSON.parse(gunzipSync(bytes))
          if (row.key !== key || row.elements.length !== count) throw Error('Incomplete road file')
          return row.elements
        })
        .catch(() => {
          cache.delete(key)
          return null
        }),
    )
  }
  return cache.get(key)
}
export async function corridorAtlas(coordinates, [w, s, e, n]) {
  const chunks = catalog.chunks.filter(({ bbox: [a, b, c, d] }) => a <= e && c >= w && b <= n && d >= s)
  if (!chunks.length) return null
  let hits = 0,
    complete = true
  for (let i = 0; i < coordinates.length; i++) {
    const [x, y] = coordinates[i]
    if (!near(x, y)) {
      complete = false
      continue
    }
    hits++
    if (!i || !complete) continue
    const [u, v] = coordinates[i - 1]
    // Check between vertices too. Two points can be on different freeways.
    const steps = Math.ceil(Math.hypot(x - u, y - v) * scale * 2)
    for (let j = 1; j < steps; j++)
      if (!near(u + ((x - u) * j) / steps, v + ((y - v) * j) / steps)) {
        complete = false
        break
      }
  }
  if (!hits) return null
  const parts = await Promise.all(chunks.map(packet))
  if (parts.some((p) => !p)) return null
  const elements = parts
    .flat()
    .filter((r) => r.type === 'way' || (r.lon >= w && r.lon <= e && r.lat >= s && r.lat <= n))
  return { complete, osm: { osm3s: catalog.osm3s, elements } }
}
