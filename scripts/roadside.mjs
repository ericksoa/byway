import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { queryRoadside, extractRoadside } from '../server/roadside.mjs'

const raw = process.argv[2]
await mkdir('data/roadside', { recursive: true })
for (const stem of ['seattle-snoqualmie', 'seattle-rainier', 'sf-monterey', 'sf-oakland']) {
  for (const suffix of ['', '-reverse']) {
    const id = stem + suffix
    const route = JSON.parse(await readFile('data/routes/' + id + '.json', 'utf8'))
    const osm = raw
      ? JSON.parse(await readFile(join(raw, 'geo-' + id + '.json'), 'utf8'))
      : await queryRoadside(route)
    const rows = extractRoadside(route, osm)
    const record = {
      attribution: '© OpenStreetMap contributors',
      license: 'https://www.openstreetmap.org/copyright',
      snapshot: osm.osm3s.timestamp_osm_base,
      rows,
    }
    console.log(
      id,
      Object.fromEntries(
        Object.entries(Object.groupBy(rows, (x) => x.type)).map(([key, items]) => [key, items.length]),
      ),
    )
    await writeFile('data/roadside/' + id + '.json', JSON.stringify(record) + '\n')
    if (!raw) await wait(6000)
  }
}
