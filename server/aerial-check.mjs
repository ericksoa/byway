import sharp from 'sharp'
import { distanceTo, tileKey } from '../src/street-data.js'
import { regionAt } from '../src/regions.js'

const mercator = (lat) => Math.asinh(Math.tan((lat * Math.PI) / 180))
// RGB alone cannot confirm height, species or legal access. Measure textured
// green cover across a metric disk, avoiding solid green lawns and dark roofs.
export async function photograph(bytes, [west, south, east, north]) {
  const {
    data,
    info: { width, height },
  } = await sharp(bytes, { limitInputPixels: 32e6 })
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true })
  const span = mercator(north) - mercator(south)
  const scale = ((east - west) * 111320 * Math.cos(((south + north) * Math.PI) / 360)) / width
  if (!(scale > 0 && scale <= 1.5 && span > 0))
    throw Error('Use georeferenced aerial photography at 1.5 m per pixel or finer.')
  return ([lon, lat], radius = 3.8) => {
    const x = Math.floor(((lon - west) / (east - west)) * width),
      y = Math.floor(((mercator(north) - mercator(lat)) / span) * height)
    const r = Math.min(55, Math.max(2, Math.round(radius / scale)))
    if (x - r < 0 || x + r >= width || y - r < 0 || y + r >= height) return null
    let green = 0,
      dark = 0,
      n = 0,
      sum = 0,
      sum2 = 0,
      paving = 0
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        if (i * i + j * j > r * r) continue
        const k = ((y + j) * width + x + i) * 3
        const a = data[k],
          b = data[k + 1],
          c = data[k + 2]
        if (!a && !b && !c) continue
        n++
        sum += b
        sum2 += b * b
        if (b > Math.max(a * 0.98, c * 1.06) && 2 * b - a - c > 13) {
          green++
          if (b < 119) dark++
        }
        if (Math.max(a, b, c) - Math.min(a, b, c) < 20 && b > 65 && b < 225) paving++
      }
    if (n < r * r * 2) return null
    const foliage = green / n,
      texture = Math.sqrt(Math.max(0, sum2 / n - (sum / n) ** 2))
    const canopy = foliage > 0.28 && (dark / n > 0.24 || (texture > 21 && dark / n > 0.09))
    return { canopy, green: Math.round(foliage * 100), paving: Math.round((100 * paving) / n) }
  }
}

export function treeSamples(points, spacing = 9) {
  const samples = []
  let remaining = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      length = distanceTo(a, b)
    if (!Number.isFinite(length) || length > 10000 || length < 0.01) continue
    for (; remaining < length; remaining += Math.max(3, spacing)) {
      samples.push(a.map((v, j) => +(v + ((b[j] - v) * remaining) / length).toFixed(7)))
    }
    remaining -= length
  }
  return samples
}

const server = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer'
function bounds(key) {
  const [, x, y] = key.split('/').map(Number)
  const lat = (v) => (Math.atan(Math.sinh(Math.PI * (1 - v / 32768))) * 180) / Math.PI
  return [(x / 65536) * 360 - 180, lat(y + 1), ((x + 1) / 65536) * 360 - 180, lat(y)]
}
const cache = new Map()
async function fetchPhoto(key) {
  const box = bounds(key).map((v) => +v.toFixed(7))
  const url = new URL(server + '/export')
  url.search = new URLSearchParams({
    bbox: box.join(','),
    bboxSR: 4326,
    imageSR: 3857,
    size: '1024,1024',
    format: 'jpg',
    f: 'image',
  })
  const res = await fetch(url.href.replaceAll('%2C', ','), {
    signal: AbortSignal.timeout(5500),
    redirect: 'error',
  })
  if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) throw Error('No imagery')
  return photograph(Buffer.from(await res.arrayBuffer()), box)
}

export async function aerialCheck(draft, { sampleTile = fetchPhoto } = {}) {
  if (!regionAt(...draft.center).startsWith('US-')) return null
  const tiles = new Map()
  for (const f of draft.features) {
    const coords = f.geometry.coordinates
    for (const p of treeSamples(coords, 6)) {
      const k = tileKey(p)
      if (!tiles.has(k) && tiles.size < 4) tiles.set(k, [])
      tiles.get(k)?.push({ id: f.id, point: p })
    }
  }
  const checks = {}
  await Promise.all(
    [...tiles].map(async ([k, points]) => {
      if (!cache.has(k)) {
        if (cache.size >= 8) cache.delete(cache.keys().next().value)
        cache.set(
          k,
          sampleTile(k).catch(() => {
            cache.delete(k)
            return null
          }),
        )
      }
      const photo = await cache.get(k)
      if (!photo) return
      for (const { id, point } of points) {
        const v = photo(point)
        if (v) {
          const row = (checks[id] ??= { samples: 0, canopy: 0, locations: [] })
          row.samples++
          row.canopy += Number(v.canopy)
          if (v.canopy) row.locations.push(point)
        }
      }
    }),
  )
  return Object.keys(checks).length ? { checks, source: 'USGS · The National Map', url: server } : null
}
