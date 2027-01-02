// A short local drive and a long freeway drive share the same terrain.
// Fetch the surrounding z12 bundles and expose just the nearby z16 cells.
import catalog from '../public/geography/corridors.json' with { type: 'json' }

const cache = new Map()
function decodeRelief(key, data) {
  if (!data) return
  const [, x, y] = key.split('/').map(Number)
  const bytes = atob(data)
  if (bytes.length !== 131072) throw Error('Invalid 3DEP cell dimensions')
  const h = new Float32Array(256 * 256)
  let n = 0
  for (let j = 0; j < h.length; j++) {
    const raw = bytes.charCodeAt(j * 2) | (bytes.charCodeAt(j * 2 + 1) << 8)
    n += (raw << 16) >> 16
    h[j] = n / 10
  }
  return { x, y, h }
}
async function decode(key) {
  const res = await fetch('/geography/' + key + '/landscape.json.gz', {
    signal: AbortSignal.timeout(7000),
  })
  if (!res.ok) throw Error('Missing landscape')
  let data = new Uint8Array(await res.arrayBuffer())
  if (data[0] === 31 && data[1] === 139) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
    data = new Uint8Array(await new Response(stream).arrayBuffer())
  }
  const packet = JSON.parse(new TextDecoder().decode(data))
  if (packet.key !== key || !packet.cells?.length) throw Error('Incomplete landscape')
  const relief = decodeRelief(key, packet.relief)
  return packet.cells.map((c) => {
    const [, x, y] = c.key.split('/').map(Number)
    return {
      x,
      y,
      layer: {
        ...c,
        area: 'corridor',
        vegcamp: !!packet.vegetation?.vegcamp?.length,
        northCoast: packet.vegetation?.northernCoast,
        relief,
        offlineWater: packet.water,
        sources: {
          terrain: packet.terrain || 'USGS 3DEP · 1/3 arc-second',
          osm: { places: packet.osm3s.timestamp_osm_base },
        },
        roads: [],
        places: c.businesses ?? [],
        objects: [],
      },
    }
  })
}
function load(key) {
  if (!cache.has(key)) {
    if (cache.size >= 8) cache.delete(cache.keys().next().value)
    cache.set(
      key,
      decode(key).catch(() => {
        cache.delete(key)
        return []
      }),
    )
  }
  return cache.get(key)
}
export async function corridorSurvey(lat, lon) {
  const dy = 1300 / 111320,
    dx = dy / Math.max(0.01, Math.cos((lat * Math.PI) / 180))
  const chunks = catalog.chunks.filter(
    ({ bbox: [w, s, e, n] }) => w <= lon + dx && e >= lon - dx && s <= lat + dy && n >= lat - dy,
  )
  if (!chunks.length) return []
  const u = ((lon + 180) * 65536) / 360,
    v = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 32768
  const r = (dx * 65536) / 360 + 0.6
  const packets = await Promise.all(chunks.map((c) => load(c.key)))
  return packets
    .flat()
    .filter(({ x, y }) => Math.abs(x + 0.5 - u) <= r && Math.abs(y + 0.5 - v) <= r)
    .map((c) => c.layer)
}
