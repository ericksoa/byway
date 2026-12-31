import { mkdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { cladding } from '../src/cladding.js'
const target = 'public/architecture/'
await mkdir(target, { recursive: true })
async function make([name, size]) {
  const response = await fetch('https://api.polyhaven.com/files/' + name)
  if (!response.ok) throw Error('missing ' + name)
  const list = await response.json()
  for (const [type, kind] of [
    ['Diffuse', 'albedo'],
    ['nor_gl', 'normal'],
    ['arm', 'arm'],
  ]) {
    const asset = list[type]['2k'].jpg
    const r = await fetch(asset.url)
    const bytes = Buffer.from(await r.arrayBuffer())
    if (!r.ok || bytes.length !== asset.size) throw Error('incomplete ' + name)
    // Reserve full 2K colour for the largest scans. Half resolution for
    // lighting detail caps GPU residency even where every material is visible.
    const width = kind === 'albedo' && size >= 2 ? 2048 : 1024
    const texture = await sharp(bytes).resize(width, width).webp({ quality: 91, effort: 3 }).toBuffer()
    await writeFile(target + name + '-' + kind + '.webp', texture)
    console.log(name, kind, texture.length)
  }
}
const queue = Object.values(cladding)
async function run() {
  while (queue.length) await make(queue.shift())
}
await Promise.all([run(), run(), run(), run()])

await (await import('./interiors.mjs')).compileInteriors()
