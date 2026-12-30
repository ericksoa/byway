// Regenerate the street style lookup from OpenCities' OSM municipal borders.
// The rectangles used for streaming 3D scenes are not municipal boundaries.
import { readFile, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { setTimeout as wait } from 'node:timers/promises'
const { revision, places } = JSON.parse(await readFile('public/cities/catalog.json'))
const tree = process.argv[2]
  ? JSON.parse(await readFile(process.argv[2]))
  : await (
      await fetch(
        'https://api.github.com/repos/william-wei-zhu/opencities/git/trees/' + revision + '?recursive=1',
      )
    ).json()
if (tree.truncated || tree.sha !== revision) throw Error('Expected complete pinned city catalog.')
const wanted = tree.tree.filter((t) => /^places\/[^/]+\/[^/]+\/border\.json$/.test(t.path))
const rows = []
async function collect() {
  while (wanted.length) {
    const { path } = wanted.shift()
    const id = path.split('/').slice(1, 3).join('/')
    const place = places.find((p) => p.id === id)
    if (!place) continue
    let body
    for (let i = 0; i < 3; i++) {
      const r = await fetch(
        'https://raw.githubusercontent.com/william-wei-zhu/opencities/' + revision + '/' + path,
        { signal: AbortSignal.timeout(20000) },
      ).catch(() => null)
      if (r?.ok) {
        body = await r.json()
        break
      }
      await wait(1000 * (i + 1))
    }
    if (!body?.rings?.length) throw Error('No boundary for ' + id)
    const { rings, source, checked } = body
    rows.push({ id, region: place.region, source, checked, rings })
    await wait(85)
  }
}
await Promise.all(Array.from({ length: 5 }, collect))
rows.sort((a, b) => a.id.localeCompare(b.id))
console.log(rows.length, 'boundaries')
await writeFile('public/signs/cities/boundaries.json.gz', gzipSync(JSON.stringify({ revision, rows })))
