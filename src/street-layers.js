import { nearbyChunks } from './building-atlas.js'
import { toStreetscape } from './street-data.js'

const cache = new Map()
function read(path) {
  if (!cache.has(path)) {
    if (cache.size >= 56) cache.delete(cache.keys().next().value)
    cache.set(
      path,
      fetch('/geography/' + path, { signal: AbortSignal.timeout(3500) })
        .then((r) => {
          if (!r.ok) throw Error()
          return r.json()
        })
        .catch(() => {
          cache.delete(path)
          return null
        }),
    )
  }
  return cache.get(path)
}

export async function streetLayers(lat, lon) {
  const local = fetch('/api/streets/window', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ point: [+lon.toFixed(3), +lat.toFixed(3)] }),
    signal: AbortSignal.timeout(3000),
  })
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => [])
  const index = await read('streets.json')
  const rows = index?.version === 1 ? nearbyChunks(index, [lat, lon], 1350) : []
  const layers = await Promise.all(rows.map(({ key }) => read(key + '/streets.geojson')))
  const records = layers.filter(Boolean)
  const edits = await local
  return {
    publicFeatures: records.flatMap((layer) => layer.features),
    edits: Array.isArray(edits) ? edits : [],
    sources: [
      ...new Map(
        records.flatMap((layer) => Object.values(layer.sources)).map((s) => [s.url, s]),
      ).values(),
    ],
  }
}
export function streetMap(city, layers, draft) {
  // Local observations are reversible. Never write them into the public
  // catalog or mutate a shared OpenCities map.
  const items = [draft, ...layers.edits].filter(Boolean)
  return toStreetscape(
    [...items.flatMap((item) => item.features), ...layers.publicFeatures],
    city.project,
  )
}
