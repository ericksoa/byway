// Keep the offline geometry corrections aligned with the same city snapshots
// as the rest of Byway. Derived from OpenCities / OpenStreetMap, ODbL 1.0.
import { readFile, writeFile } from 'node:fs/promises'

const { revision, places } = JSON.parse(await readFile('public/cities/catalog.json', 'utf8'))
const root = 'https://raw.githubusercontent.com/william-wei-zhu/opencities/' + revision + '/places/'
const snapshot = { source: root, license: 'https://www.openstreetmap.org/copyright', cities: {} }
for (const { id } of places.filter((p) => p.local)) {
  const response = await fetch(root + id + '/street.json', { signal: AbortSignal.timeout(25000) })
  if (!response.ok) throw Error('Missing street metadata for ' + id)
  const { buried = [], raised = {}, read } = await response.json()
  snapshot.cities[id] = { buried, raised, read }
  console.log(id, buried.length, 'below ground,', Object.keys(raised).length, 'raised')
}
await writeFile('src/clearance-snapshot.json', JSON.stringify(snapshot, null, 2) + '\n')
