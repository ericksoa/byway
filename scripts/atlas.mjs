// Refresh only the small road atlas excerpts needed by the three built-in drives.
// Run with node scripts/atlas.mjs from the project root.
import { gzipSync } from 'node:zlib'
import { mkdir, writeFile } from 'node:fs/promises'

const excerpts = [
  [11, 326, 713, 332, 717], // Seattle to Snoqualmie
  [8, 39, 88, 43, 91], // Puget Sound and Mount Rainier
  [8, 39, 98, 43, 100], // San Francisco to Monterey
]
const folder = 'public/atlas'
await mkdir(folder, { recursive: true })
const {
  tiles: [template],
  attribution,
} = await (await fetch('https://tiles.openfreemap.org/planet')).json()
for (const [z, x0, y0, x1, y1] of excerpts) {
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      const url = template.replace('{x}', x).replace('{y}', y).replace('{z}', z)
      const result = await fetch(url)
      if (!result.ok && result.status !== 404) throw Error(`${url} returned ${result.status}`)
      const bytes = result.ok ? new Uint8Array(await result.arrayBuffer()) : new Uint8Array()
      await writeFile(`${folder}/${z}-${x}-${y}.pbf.gz`, gzipSync(bytes))
    }
  }
}
await writeFile(`${folder}/index.json`, JSON.stringify({ excerpts, template, attribution }, null, 2))
