// The field survey stores each Web Mercator z13 quadrant inside its z12
// geography folder. Only the local server is contacted by this module.
const ROOT = '/geography/12/'
const TILES = 8192
const WORLD = 2 * Math.PI * 6378137
const catalogs = new Map()
const compressed = new Map()

async function request(path) {
  const res = await fetch(ROOT + path, { signal: AbortSignal.timeout(3500) })
  if (!res.ok) throw Error('Local aerial unavailable')
  return res
}

function catalog(name) {
  if (!catalogs.has(name))
    catalogs.set(
      name,
      request(name + '-photos.json')
        .then((res) => res.json())
        .catch(() => {
          catalogs.delete(name)
          return null
        }),
    )
  return catalogs.get(name)
}

// Keep a bounded cache of compressed files. Each composition owns its
// decoded bitmaps, so a seek can release them without invalidating another.
async function tile(x, y, size) {
  const path = Math.floor(x / 2) + '/' + Math.floor(y / 2) + '/ground-' + (x % 2) + (y % 2) + '.webp'
  if (!compressed.has(path)) {
    if (compressed.size >= 12) compressed.delete(compressed.keys().next().value)
    compressed.set(
      path,
      request(path).then((res) => res.blob()),
    )
  }
  try {
    const image = await createImageBitmap(await compressed.get(path))
    if (image.width === size && image.height === size) return { x, y, image }
    image.close()
  } catch {
    compressed.delete(path)
  }
  return null
}

export async function coastPhoto(city, lat, lon) {
  const phi = (lat * Math.PI) / 180
  const u = (TILES * (lon + 180)) / 360
  const v = (TILES * (1 - Math.asinh(Math.tan(phi)) / Math.PI)) / 2
  const region =
    u >= 1268 && u < 1312 && v >= 3075 && v < 3168
      ? 'redwood'
      : u >= 2314 && u < 2317 && v >= 3100 && v < 3103
        ? 'breezewood'
        : u >= 1320 && u < 1351 && v >= 3197 && v < 3240
          ? 'coast'
          : null
  if (!region) return null
  const data = await catalog(region)
  const cx = Math.floor(u),
    cy = Math.floor(v)
  if (data?.version !== 1 || data.zoom !== 13 || !data.tiles?.[cx + '/' + cy]) return null

  const radius = city.tiled ? 1650 : 3100
  const span = (WORLD * Math.cos(phi)) / TILES
  const reach = radius / span
  const requests = []
  for (let x = Math.floor(u - reach); x <= Math.floor(u + reach); x++) {
    for (let y = Math.floor(v - reach); y <= Math.floor(v + reach); y++) {
      if (data.tiles[x + '/' + y]) requests.push(tile(x, y, data.size))
    }
  }
  const parts = (await Promise.all(requests)).filter(Boolean)
  try {
    if (!parts.some((t) => t.x === cx && t.y === cy)) return null
    const canvas = document.createElement('canvas')
    const width = city.tiled ? 1152 : 2176
    canvas.width = canvas.height = width
    const g = canvas.getContext('2d')
    if (!g) return null
    g.fillStyle = '#868476'
    g.fillRect(0, 0, width, width)
    // Round the common *edges*, never the width of each quadrant. This
    // avoids one-pixel cracks at tile seams, including z12 boundaries.
    const scale = (span * width) / (radius * 2)
    const pixel = (d) => Math.round(width / 2 + d * scale)
    for (const t of parts) {
      const left = pixel(t.x - u),
        top = pixel(t.y - v)
      g.drawImage(t.image, left, top, pixel(t.x + 1 - u) - left, pixel(t.y + 1 - v) - top)
    }
    const [x, z] = city.project(lat, lon)
    return {
      canvas,
      radius,
      x,
      z,
      source: 'USDA / USGS The National Map',
      attribution: {
        name: data.source + ' · ' + data.modifications,
        url: data.url,
        license: data.license,
      },
    }
  } finally {
    for (const t of parts) t.image.close()
  }
}
