// Beck et al. (2023), 1991–2020 Köppen–Geiger climate at 0.1°.
// Class codes are observed climatology. The ratios below are visual estimates
// for the available CC0 plants, not ecological surveys or current weather.
import climate from './climate-grid.json' with { type: 'json' }
import { regionAt } from './regions.js'

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const cache = new Map()
const clamp = (x) => Math.min(1, Math.max(0, x))
function row(y) {
  const key = Math.max(0, Math.min(1799, y))
  if (!cache.has(key)) {
    const code = climate[key],
      data = new Uint8Array(3600)
    let offset = 0
    for (let i = 0; i < code.length; i += 2) {
      const n = 64 * alphabet.indexOf(code[i]) + alphabet.indexOf(code[i + 1])
      const end = offset + (n & 127) + 1
      data.fill(n >> 7, offset, end)
      offset = end
    }
    if (cache.size >= 12) cache.delete(cache.keys().next().value)
    cache.set(key, data)
  }
  return cache.get(key)
}

export function climateClass(lon, lat) {
  const x = Math.floor((lon + 180) * 10),
    y = Math.floor((90 - lat) * 10)
  return row(y)[((x % 3600) + 3600) % 3600]
}

// [dry grass fraction, conifer fraction, woodland occupancy, mature height]
// A high occupancy still requires an explicit woodland polygon.
const temperate = [0.31, 0.25, 0.74, 18]
function palette(code, region, lon, lat) {
  if (code === 1 || code === 2) return [0.07, 0.01, 0.97, 26] // tropical forest, monsoon
  if (code === 3) return [0.58, 0.02, 0.54, 15] // savannah
  if (code === 4 || code === 5) return [0.98, 0.04, 0.22, 8] // desert
  if (code === 6 || code === 7) return [0.86, 0.12, 0.43, 11] // steppe
  if (code >= 29) return [0.63, 0.52, 0, 4] // no guessed trees on polar ground
  if ([19, 20, 23, 24, 27, 28].includes(code)) return [0.28, 0.91, 0.63, 14]
  // Cool summer California and the western Cascades can share a climate
  // class. Use Pacific geography only inside the matching temperate zones.
  if (['US-WA', 'US-OR', 'CA-BC'].includes(region) && lon < -120.7) return [0.13, 0.87, 0.93, 27]
  if (region === 'US-CA' && lat > 37.9 && lon < -122.45) return [0.37, 0.59, 0.77, 24]
  if (code === 8 || code === 17) return [0.82, 0.17, 0.51, 13] // hot dry summer
  if (code === 9 || code === 10 || code === 18) return [0.64, 0.26, 0.61, 16]
  if (code >= 11 && code <= 13) return [0.47, 0.19, 0.75, 19]
  if (code === 14) return [0.21, 0.12, 0.87, 22]
  if (code === 15 || code === 16) return [0.2, 0.34, 0.83, 20]
  if (code >= 21) return [0.25, 0.41, 0.81, 19]
  return temperate
}

// Bilinear blending of the visual parameters (never of the class numbers)
// avoids banding at grid edges. Ignore marine pixels along coastlines.
export function landscapeAt(lon, lat, elevation = 0, region = regionAt(lon, lat)) {
  const cx = (lon + 180) * 10 - 0.5,
    cy = (90 - lat) * 10 - 0.5
  const x = Math.floor(cx),
    y = Math.floor(cy)
  let total = 0,
    dry = 0,
    pine = 0,
    occupancy = 0,
    height = 0
  for (let j = 0; j <= 1; j++) {
    const cells = row(y + j)
    for (let i = 0; i <= 1; i++) {
      const code = cells[(((x + i) % 3600) + 3600) % 3600]
      if (!code) continue
      const amount = (i ? cx - x : 1 - cx + x) * (j ? cy - y : 1 - cy + y)
      const p = palette(code, region, lon, lat)
      dry += amount * p[0]
      pine += amount * p[1]
      occupancy += amount * p[2]
      height += amount * p[3]
      total += amount
    }
  }
  if (total > 0) {
    dry /= total
    pine /= total
    occupancy /= total
    height /= total
  } else [dry, pine, occupancy, height] = temperate
  // Cooler upland stands give way to shorter, more open growth at altitude.
  const temperateLatitude = clamp((Math.abs(lat) - 19) / 14)
  const upland = temperateLatitude * clamp((elevation - 600) / 1150)
  const exposed = clamp((elevation - (3500 - temperateLatitude * 1100)) / 900)
  return {
    region,
    dry: dry * (1 - 0.23 * upland),
    pine: pine + (0.93 - pine) * upland,
    density: occupancy * (1 - 0.85 * exposed),
    height: height * (1 - 0.46 * exposed),
  }
}

export function landscapePatch(city, x, z) {
  const [lat, lon] = city.unproject?.(x, z) ?? [0, 0]
  const center = landscapeAt(lon, lat, city.ground?.(x, z) ?? 0)
  // Tree choice uses the fixed world location. A new district centre must
  // not reroll an individual tree's type or height.
  return {
    ...center,
    at(u, v, elevation) {
      if (!city.unproject) return center
      const [y, x] = city.unproject(u, v)
      // Resolve sub-centimetre projection roundoff before comparing a
      // geographic seed against the interpolated species threshold.
      return landscapeAt(Math.round(x * 1e7) / 1e7, Math.round(y * 1e7) / 1e7, elevation, center.region)
    },
  }
}
