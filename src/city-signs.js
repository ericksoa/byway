import { municipalIndex } from './placards.js'
// The OpenCities and SDOT sources have distinct meanings and licenses.
// See /signs/cities/sources.html for credits, downloads and limitations.
const root = '/signs/cities/'
let index, borders, sfInventory
const signs = new WeakMap()
const controls = new WeakMap()

export async function loadSignData(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`Sign data unavailable (${response.status})`)
  if (!url.endsWith('.gz')) return response.json()
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes[0] !== 0x1f) return JSON.parse(new TextDecoder().decode(bytes))
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
}

function cached(cache, city, load) {
  if (!city) return Promise.resolve([])
  if (!cache.has(city)) {
    cache.set(
      city,
      load().catch((error) => {
        cache.delete(city)
        throw error
      }),
    )
  }
  return cache.get(city)
}

export function cityBorders() {
  return (borders ??= loadSignData(root + 'boundaries.json.gz')
    .then(({ rows }) => municipalIndex(rows))
    .catch(() => {
      borders = null
      return null
    }))
}

// OpenCities crossings use street axes clockwise from north. These are road
// names at a mapped crossing. Plate position, size and design are simulated.
export function citySigns(city) {
  return cached(signs, city, async () => {
    const catalog = await (index ??= loadSignData(root + 'catalog.json'))
    if (!catalog.streets.includes(city.id)) return []
    const path = city.local
      ? root + city.id.replace('/', '-') + '.json.gz'
      : `https://raw.githubusercontent.com/william-wei-zhu/opencities/${catalog.revision}/places/${city.id}/signs.json`
    const { names, nodes, corners, style, read } = await loadSignData(path)
    // Adjacent streaming sections share OSM node IDs. Join the inventory
    // by intersection rather than losing its block range at a tile change.
    const inventory =
      city.region === 'California' || city.id === 'us/san-francisco'
        ? await (sfInventory ??= loadSignData(root + 'sf-blades.json.gz').catch(() => {
            sfInventory = null
            return null
          }))
        : null
    return corners.flatMap(([lat, lon, a, bearingA, b, bearingB, generic], i) => {
      const nodeId = nodes?.[i]
      if (!nodeId || !names[a]?.[0] || !names[b]?.[0]) return []
      const [x, z] = city.project(lat, lon)
      return [
        {
          x,
          z,
          lat,
          lon,
          nodeId,
          style: generic ? 'generic' : style,
          sourceUrl: 'https://www.openstreetmap.org/node/' + nodeId,
          sourceDate: read,
          sf: inventory?.result[nodeId],
          streets: [
            { name: names[a][0], alternative: names[a][1], bearing: bearingA },
            { name: names[b][0], alternative: names[b][1], bearing: bearingB },
          ],
        },
      ]
    })
  })
}

// One row per recorded face, so two-sided street blades may share an ID.
// The bearing points outward from the face, clockwise from north. Coordinates
// are mapped sign points. Unrecorded dimensions are null, speed is mph.
export function cityControls(city) {
  return cached(controls, city, async () => {
    if (city.id !== 'us/seattle') return []
    const inventories = await Promise.all([
      loadSignData(root + 'seattle-sdot.json.gz'),
      loadSignData(root + 'seattle-warnings.json.gz').catch(() => null),
    ])
    return inventories.filter(Boolean).flatMap(({ inventory, rows, date }) => {
      return rows.flatMap(([id, lat, lon, code, size, color, faces]) => {
        const [x, z] = city.project(lat, lon)
        const dimensions = /^(\d+|Varies)"?\s*x\s*(\d+)"?$/i.exec(size)
        const width = Number(dimensions?.[1]) * 0.0254 || null
        const height = Number(dimensions?.[2]) * 0.0254 || null
        const sourceUrl =
          inventory +
          '/query?where=UNITID%3D%27' +
          id +
          '%27&outFields=UNITID,SIGNTYPE,FACING,TEXT,SIGNSZ,COLOR1,CURRENT_STATUS&outSR=4326&f=pjson'
        return faces.map(([kind, text, bearing, grade]) => ({
          id,
          code,
          x,
          z,
          lat,
          lon,
          kind,
          text,
          bearing,
          grade,
          width,
          height,
          color,
          sourceUrl,
          sourceDate: date,
          speed: kind === 'speed' ? Number(code.slice(3)) : null,
        }))
      })
    })
  })
}
