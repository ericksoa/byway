import { corridorAtlas } from './corridor-atlas.mjs'
import { readFile } from 'node:fs/promises'
import { tileKey } from '../src/street-data.js'
import catalog from '../public/geography/traffic.json' with { type: 'json' }

// A single road can cross tile edges. The index uses the complete way
// extent so every adjacent approach can see the same node sequence.
const cache = new Map()
function packet(key) {
  if (!cache.has(key)) {
    if (cache.size >= 160) cache.delete(cache.keys().next().value)
    const task = readFile(
      new URL('../public/geography/' + key + '/traffic.json', import.meta.url),
      'utf8',
    )
      .then(JSON.parse)
      .then((data) => {
        if (data.key !== key || !data.elements?.length) throw Error('Missing road records')
        return data
      })
      .catch(() => {
        cache.delete(key)
        return null
      })
    cache.set(key, task)
  }
  return cache.get(key)
}
const regions = catalog.areas.map((a) => ({ ...a, tiles: new Set(a.tiles) }))
const intersects = ([w, s, e, n], [a, b, c, d]) => w <= c && a <= e && s <= d && b <= n

export async function districtRoads({ coordinates }) {
  const xs = coordinates.map((p) => p[0]),
    ys = coordinates.map((p) => p[1])
  const box = [
    Math.min(...xs) - 0.0015,
    Math.min(...ys) - 0.001,
    Math.max(...xs) + 0.0015,
    Math.max(...ys) + 0.001,
  ]
  const areas = regions.filter((a) => intersects(a.bounds, box))
  if (!areas.length) return corridorAtlas(coordinates, box)
  let covered = 0
  for (const point of coordinates) {
    const [lon, lat] = point
    if (
      areas.some(
        ({ bounds: [w, s, e, n], tiles }) =>
          lon >= w && lon <= e && lat >= s && lat <= n && tiles.has(tileKey(point)),
      )
    )
      covered++
  }
  if (!covered) return corridorAtlas(coordinates, box)
  const chunks = areas.flatMap((a) => a.chunks.filter((c) => intersects(c.bbox, box)))
  const packets = await Promise.all(chunks.map((c) => packet(c.key)))
  if (!packets.length || packets.some((p) => !p)) return null
  const rows = packets.flatMap((p) =>
    p.elements.filter((e) => {
      const [w, s, b, n] = box
      return e.type !== 'node' || (e.lon >= w && e.lon <= b && e.lat >= s && e.lat <= n)
    }),
  )
  if (covered < coordinates.length) {
    const extra = await corridorAtlas(coordinates, box)
    // A complete corridor is one coherent snapshot. At the edge of a
    // district do not downgrade a fully covered drive to a remote request.
    if (extra?.complete) return extra
    if (extra) {
      const known = new Set(rows.map((r) => r.type + r.id))
      rows.push(...extra.osm.elements.filter((r) => !known.has(r.type + r.id)))
    }
  }
  return {
    complete: covered === coordinates.length,
    osm: { osm3s: packets[0].osm3s, placesDate: packets[0].dates.places, elements: rows },
  }
}

// The directory's own snapshot date is independent of the road layer.
export async function districtDining({ lat, lon }) {
  const point = [lon, lat]
  if (Math.abs(lat) > 85) return null
  const region = regions.find((a) => a.tiles.has(tileKey(point)))
  if (!region) return null
  const dx = 0.00825 / Math.cos((lat * Math.PI) / 180)
  const box = [lon - dx, lat - 0.00825, lon + dx, lat + 0.00825]
  const chunks = region.chunks.filter((c) => intersects(c.bbox, box))
  const packets = await Promise.all(chunks.map((c) => packet(c.key)))
  if (!packets.length || packets.some((p) => !p)) return null
  const elements = packets.flatMap((p) =>
    p.elements.filter((e) => e.type === 'node' && e.tags.name && (e.tags.amenity || e.tags.shop)),
  )
  return {
    osm3s: { ...packets[0].osm3s, timestamp_osm_base: region.dates.places },
    elements,
    offline: true,
  }
}
