// Read the pinned OpenCities catalogs. Discard procedural fill instructions,
// municipal bins without OSM IDs, and all unrelated properties.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

const { revision, places } = JSON.parse(await readFile('public/cities/catalog.json', 'utf8'))
const base = 'https://raw.githubusercontent.com/william-wei-zhu/opencities/' + revision + '/places/'
const folder = 'public/furniture'
await mkdir(folder, { recursive: true })
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw Error('Missing OpenCities source at ' + url)
  return response.json()
}
const paths = process.argv[2]
  ? JSON.parse(await readFile(process.argv[2], 'utf8'))
  : await get(
      'https://api.github.com/repos/william-wei-zhu/opencities/git/trees/' + revision + '?recursive=1',
    )
if (paths.truncated || paths.sha !== revision)
  throw Error('Incomplete or mismatched OpenCities snapshot')
const tree = new Set(paths.tree.map((r) => r.path))
const catalog = {}
for (const { id, local } of places) {
  const layers = ['furniture', 'postboxes'].filter((name) =>
    tree.has('places/' + id + '/' + name + '.json'),
  )
  if (!layers.length) continue
  catalog[id] = layers
  if (!local || (process.env.BYWAY_CITY && id !== process.env.BYWAY_CITY)) continue
  const bundle = { source: 'OpenStreetMap contributors via OpenCities', license: 'ODbL', dates: {} }
  const real = (rows) =>
    rows.filter(
      ([id, lat, lon]) => /^[nwr][1-9]\d*$/.test(id) && Number.isFinite(lat) && Number.isFinite(lon),
    )
  let count = 0
  for (const name of layers) {
    const file = await get(base + id + '/' + name + '.json')
    if (!file.license?.includes('ODbL')) throw Error('Check source license for ' + id)
    bundle.dates[name] = file.read
    if (name === 'furniture') {
      bundle.paint = file.paint
      bundle.spots = {}
      for (const kind of ['hydrant', 'bench', 'bin', 'planter']) {
        const items = real(file.spots[kind] || [])
        count += items.length
        bundle.spots[kind] = items
      }
    } else {
      bundle.boxes = real(file.boxes)
      count += bundle.boxes.length
    }
  }
  await writeFile(
    folder + '/' + id.replace('/', '-') + '.json.gz',
    gzipSync(JSON.stringify(bundle), { level: 9 }),
  )
  console.log(id, count)
}
await writeFile(folder + '/catalog.json', JSON.stringify({ revision, places: catalog }) + '\n')
console.log('Indexed', Object.keys(catalog).length, 'places')
