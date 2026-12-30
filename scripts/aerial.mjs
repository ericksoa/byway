import { readFile, writeFile, mkdir } from 'node:fs/promises'
const { revision, places } = JSON.parse(await readFile('public/cities/catalog.json'))
const sources = JSON.parse(await readFile('public/cities/sources.json'))
await mkdir('public/aerial', { recursive: true })
const index = {}
for (const place of places.filter((p) => p.local)) {
  if (!sources[place.id]?.some((s) => s.name.includes('NAIP'))) continue
  const base =
    'https://raw.githubusercontent.com/william-wei-zhu/opencities/' +
    revision +
    '/places/' +
    place.id +
    '/'
  const { photos } = await (await fetch(base + 'place.json')).json()
  if (!photos?.length) continue
  const file = place.id.replace('/', '-') + '.webp'
  const resp = await fetch(base + 'far.webp')
  if (!resp.ok) continue
  await writeFile('public/aerial/' + file, new Uint8Array(await resp.arrayBuffer()))
  index[place.id] = { file, radius: photos.at(-1) }
}
await writeFile('public/aerial/catalog.json', JSON.stringify(index, null, 2) + '\n')
console.log(index)
