// Cache only the small, geographic lookup table. The mesh and texture files
// remain at MLIT's origin and are requested while visiting a matching area.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
const source = 'https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets'
const input = process.argv.slice(2).find((arg) => arg !== '--resume')
const catalog = input ? JSON.parse(await readFile(input, 'utf8')) : await (await fetch(source)).json()
const pending = catalog.datasets.filter(
  (d) => d.type_en === 'bldg' && d.format === '3D Tiles' && d.texture && +d.lod === 2,
)
const count = pending.length
const items = process.argv.includes('--resume')
  ? JSON.parse(await readFile('public/survey/index.json', 'utf8')).items
  : []
const old = new Set(items.map((item) => item.id))
async function rangeURL(url, bytes) {
  if (!url.startsWith('https://assets.cms.plateau.reearth.io/')) throw Error('unexpected origin')
  const response = await fetch(url, {
    headers: { Range: 'bytes=0-' + (bytes - 1) },
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw Error(String(response.status))
  const reader = response.body.getReader()
  let text = ''
  try {
    while (text.length < bytes) {
      const { value, done } = await reader.read()
      if (done) break
      text += new TextDecoder().decode(value)
    }
  } finally {
    await reader.cancel()
  }
  const match = text.match(/"root"\s*:\s*\{\s*"boundingVolume"\s*:\s*\{\s*"region"\s*:\s*(\[[^\]]+\])/)
  if (!match) throw Error('no region in header')
  const [w, s, e, n] = JSON.parse(match[1])
    .slice(0, 4)
    .map((a) => +((a * 180) / Math.PI).toFixed(6))
  if (!(w < e && s < n && w > 120 && e < 158 && s > 15 && n < 49)) throw Error('invalid bounds')
  return [w, s, e, n]
}
async function run() {
  while (pending.length) {
    const d = pending.shift()
    if (old.has(d.id)) continue
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const bounds = await rangeURL(d.url, [12288, 32768, 65536][attempt])
        items.push({ id: d.id, name: d.ward || d.city, year: d.year, bounds, url: d.url })
        if (items.length % 25 === 0) console.log('Checked', items.length)
        break
      } catch (e) {
        if (attempt === 2) console.warn('Skipped', d.id, e.message)
        else await wait(700 * (attempt + 1))
      }
    }
    await wait(110)
  }
}
await Promise.all(Array.from({ length: 5 }, run))
items.sort((a, b) => a.id.localeCompare(b.id))
if (items.length < count * 0.92) throw Error('Too many unavailable datasets')
await mkdir('public/survey', { recursive: true })
await writeFile('public/survey/index.json', JSON.stringify({ source, items }) + '\n')
console.log(items.length, 'of', count, 'datasets checked')
