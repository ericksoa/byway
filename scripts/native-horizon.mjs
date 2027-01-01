// A Terrarium mosaic with the camera near its centre. Keep the native loader
// independent of network access. Existing scene exports without it still load.
import { coastalRelief, reliefPath } from '../src/regional-relief.js'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const degrees = Math.PI / 180
const wrap = (i, n) => ((i % n) + n) % n
// A 300 m section almost always shares its nine source tiles with the
// following one. Cache validated RGB only. Each section still recomputes
// its camera-relative coordinates and water mask.
const terrain = new Map()
async function tile(path, sharp) {
  const cached = terrain.get(path)
  if (cached) {
    terrain.delete(path)
    terrain.set(path, cached)
    return Buffer.from(cached)
  }
  let bytes
  if (path.startsWith('geography/')) {
    bytes = await readFile(new URL('../public/' + path, import.meta.url))
  } else {
    const response = await fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + path, {
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
    })
    if (!response.ok) throw Error('Terrain tile ' + path + ' returned ' + response.status)
    bytes = Buffer.from(await response.arrayBuffer())
  }
  if (bytes.length > 1024 * 1024) throw Error('Unexpected terrain tile size')
  const { data, info } = await sharp(bytes, { limitInputPixels: 256 * 256 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  if (info.width !== 256 || info.height !== 256 || info.channels !== 3)
    throw Error('Unexpected Terrarium image')
  if (terrain.size >= 18) terrain.delete(terrain.keys().next().value)
  terrain.set(path, data)
  return Buffer.from(data)
}

export async function exportHorizon(centerLat, centerLon, folder, position = [0, 0, 0]) {
  if (![centerLat, centerLon, ...position].every(Number.isFinite) || Math.abs(centerLat) > 84)
    return null
  try {
    const sharp = (await import('sharp')).default
    const degreesX = 111320 * Math.cos(centerLat * degrees)
    const latitude = centerLat - position[2] / 111320
    const longitude = centerLon + position[0] / degreesX
    const n = 2 ** Math.floor(Math.log2((40075016.7 * Math.cos(latitude * degrees)) / 23500))
    const zoom = Math.log2(n)
    const xt = ((longitude + 180) / 360) * n
    const yt = (1 - Math.asinh(Math.tan(latitude * degrees)) / Math.PI) * 0.5 * n
    const west = Math.floor(xt) - 1,
      north = Math.floor(yt) - 1
    if (n < 4 || north < 0 || north + 2 >= n) return null
    const regional = coastalRelief(latitude, longitude)
    const layers = []
    let water = false
    const queue = Array.from({ length: 9 }, (_, i) => i)
    async function load() {
      while (queue.length) {
        const i = queue.shift(),
          dx = i % 3,
          dy = Math.floor(i / 3)
        const path =
          (regional && reliefPath(zoom, west + dx, north + dy)) ||
          zoom + '/' + wrap(west + dx, n) + '/' + (north + dy) + '.png'
        const data = await tile(path, sharp)
        for (let j = 0; j < data.length; j += 3) {
          const h = data[j] * 256 + data[j + 1] + data[j + 2] / 256 - 32768
          if (
            h < -1.5 &&
            Math.abs(xt - west - dx - ((j / 3) % 256) / 256) < 0.4 &&
            Math.abs(yt - north - dy - Math.floor(j / 768) / 256) < 0.4
          )
            water = true
          const encoded = Math.max(0, Math.min(65535, Math.round(h * 4) + 2048))
          data[j] = encoded >> 8
          data[j + 1] = encoded & 255
          data[j + 2] = 0
        }
        layers[i] = {
          input: data,
          raw: { width: 256, height: 256, channels: 3 },
          left: dx * 256,
          top: dy * 256,
        }
      }
    }
    await Promise.all([load(), load(), load()])
    const png = await sharp({ create: { width: 768, height: 768, channels: 3, background: 'black' } })
      .composite(layers)
      .png()
      .toBuffer()
    await writeFile(join(folder, 'horizon.png'), png)
    return {
      format: 'byway.horizon.v1',
      zoom,
      water,
      source: regional ? 'USGS 3DEP · bare earth' : 'Mapzen Terrain Tiles',
      url: regional
        ? 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer'
        : 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md',
      origin: [position[0], position[2]],
      tile: [xt - west, yt - north],
      tileMetres: (40075016.7 * Math.cos(latitude * degrees)) / n,
    }
  } catch (error) {
    console.warn('Distant relief unavailable:', error.message)
    return null
  }
}
