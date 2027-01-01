// Run with Node 22+. The bundled maps are derived data under the ODbL.
// Only --catalog rebuilds the worldwide index (one small request per place).
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { ShapeUtils, Vector2 } from 'three'
import { setTimeout as sleep } from 'node:timers/promises'

const revision = 'ff94e7d4a9fc7b6e3d74c744cf20e0ba331206af'
const bundled = [
  'us/seattle',
  'us/san-francisco',
  'us/bellevue',
  'us/daly-city',
  'us/san-mateo',
  'us/redwood-city',
  'us/santa-cruz',
  'us/oakland',
]
const repository = 'william-wei-zhu/opencities'
const raw = `https://raw.githubusercontent.com/${repository}/${revision}`
const folder = new URL('../public/cities/', import.meta.url)
const file = (name) => new URL(name, folder)
await mkdir(folder, { recursive: true })

async function get(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await fetch(url, { signal: AbortSignal.timeout(30000) })
      if (result.ok) return result
      throw new Error(`${url} returned ${result.status}`)
    } catch (error) {
      if (attempt >= 2) throw error
      await sleep(1000 * (attempt + 1))
    }
  }
}

async function buildCatalog() {
  const url = `https://api.github.com/repos/${repository}/git/trees/${revision}?recursive=1`
  const { tree, truncated } = await (await get(url)).json()
  if (truncated) throw new Error('GitHub returned an incomplete file list')
  const paths = new Set(tree.map((item) => item.path))
  const queue = [...paths].filter((p) => /^places\/[^/]+\/[^/]+\/place\.json$/.test(p))
  const places = []
  async function collect() {
    while (queue.length) {
      const path = queue.shift()
      const { id, name, center, reach, country, region, sources } = await (
        await get(`${raw}/${path}`)
      ).json()
      if (!paths.has(`places/${id}/scene.json`) || !center || !reach) {
        throw new Error('Missing map or coordinates for ' + path)
      }
      places.push({
        id,
        name,
        center,
        reach,
        country,
        region,
        local: bundled.includes(id),
        trees: paths.has(`places/${id}/trees.bin`),
        sources,
      })
      await sleep(150)
    }
  }
  await Promise.all([collect(), collect(), collect()])
  places.sort((a, b) => a.id.localeCompare(b.id, 'en'))
  // Keep the index tiny. The full set of credits is served on its own page.
  const index = places.map(({ sources, ...place }) => place)
  await writeFile(file('catalog.json'), JSON.stringify({ revision, places: index }))
  await writeFile(
    file('sources.json'),
    JSON.stringify(Object.fromEntries(places.map((p) => [p.id, p.sources]))),
  )
  console.log('Indexed', places.length, 'places.')
}

// OpenCities publishes some landmarks as sets of raised outlines. Prepare
// their triangles once, in the same compact format as its other models.
function makeModel({ name, id, by, sections }, [lat0, lon0]) {
  const east = 111320 * Math.cos((lat0 * Math.PI) / 180)
  const corners = [],
    faces = []
  const previous = [0, 0, 0]
  function vertex([x, north], y) {
    const position = [x, y, north]
    for (let axis = 0; axis < 3; axis++) {
      const value = Math.round(position[axis] * 10)
      corners.push(value - previous[axis])
      previous[axis] = value
    }
  }
  const ringOf = (outline) => outline.map(([lat, lon]) => [(lon - lon0) * east, (lat - lat0) * 111320])
  for (const [index, section] of sections.entries()) {
    const { outline, wall, roofColor, roof, roofHeight, base = 0, top } = section
    const ring = ringOf(outline)
    const start = corners.length / 3,
      n = ring.length
    const pointed = roof === 'pointed'
    const side = [wall, 'plain'],
      cap = [roofColor || wall, 'plain']
    for (const point of ring) vertex(point, base)
    // The Needle's legs and saucer are sliced horizontally. Join aligned
    // sections so the edges remain continuous even at street level.
    const next = sections[index + 1]
    const taper = id === 'w12903132' && next?.base === top && next.outline.length === n
    for (const point of taper ? ringOf(next.outline) : ring)
      vertex(point, pointed ? top - roofHeight : top)
    if (pointed) {
      const center = ring.reduce(([x, y], [a, b]) => [x + a / n, y + b / n], [0, 0])
      vertex(center, top)
    }
    for (let i = 0; i < n; i++) {
      const a = start + i,
        b = start + ((i + 1) % n)
      side.push(a, b, b + n, a, b + n, a + n)
      if (pointed) cap.push(a + n, b + n, start + 2 * n)
    }
    for (const triangle of ShapeUtils.triangulateShape(
      ring.map((p) => new Vector2(...p)),
      [],
    )) {
      side.push(...triangle.map((i) => start + i).reverse())
      if (!pointed) cap.push(...triangle.map((i) => start + n + i))
    }
    faces.push(side, cap)
  }
  return { name, id, by, foot: 0, corners, faces }
}

if (process.argv.includes('--catalog')) await buildCatalog()
const catalog = JSON.parse(await readFile(file('catalog.json'), 'utf8'))
if (catalog.revision !== revision) throw new Error('Run node scripts/cities.mjs --catalog first')

for (const name of ['DATA-LICENSE.md', 'LICENSE', 'ATTRIBUTION.md']) {
  await writeFile(file(name), await (await get(`${raw}/${name}`)).text())
}
for (const id of bundled) {
  if (process.argv.includes('--only') && id !== process.argv[process.argv.indexOf('--only') + 1])
    continue
  const base = `${raw}/places/${id}`
  const scene = await (await get(`${base}/scene.json`)).json()
  const trees = await (await get(`${base}/trees.bin`)).arrayBuffer()
  const { buildings, parts, tapers, roads, green, land, water, islands, piers, hills, decks, inland } =
    scene
  const models = scene.models || []
  if (id === 'us/seattle') {
    const { center } = catalog.places.find((place) => place.id === id)
    // Space Needle, Smith Tower, Columbia Center, Rainier Tower, Central Library
    for (const key of ['w12903132', 'w52781661', 'w107124288', 'w35824879', 'w37056442']) {
      const building = await (await get(`${base}/buildings/${key}.json`)).json()
      models.push(makeModel(building, center))
    }
  }
  const subset = {
    buildings,
    models,
    parts,
    tapers,
    roads,
    green,
    land,
    water,
    islands,
    piers,
    hills,
    decks,
    inland,
    trees: Array.from(new Int16Array(trees)),
  }
  const compressed = gzipSync(JSON.stringify(subset), { level: 9 })
  await writeFile(file(id.replace('/', '-') + '.json.gz'), compressed)
  console.log(id, compressed.length, 'bytes')
}
