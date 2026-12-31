import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import catalog from '../public/architecture/interiors.json' with { type: 'json' }

// Each cell has a 32-pixel wrapped border on the left/right and 16-pixel
// top/bottom gutters. Derivatives in both renderers use the unwrapped ray.
async function download(id) {
  const get = async (url) => {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(60000),
      headers: { 'User-Agent': 'Byway (github.com/ericksoa/byway)' },
    })
    if (!r.ok) throw Error(id + ' unavailable (' + r.status + ')')
    return r
  }
  const { tonemapped } = await (await get('https://api.polyhaven.com/files/' + id)).json()
  return Buffer.from(await (await get(tonemapped.url)).arrayBuffer())
}
export async function compileInteriors(cache) {
  const layers = []
  for (const [i, { id, sha256 }] of catalog.assets.entries()) {
    const bytes = cache ? await readFile(join(cache, id + '.jpg')) : await download(id)
    if (createHash('sha256').update(bytes).digest('hex') !== sha256)
      throw Error('Review changed panorama ' + id)
    const src = await sharp(bytes).resize(1280, 640, { fit: 'fill' }).png().toBuffer()
    const input = await sharp(src).extend({ left: 32, right: 32, extendWith: 'repeat' }).png().toBuffer()
    layers.push({
      input: await sharp(input).extend({ top: 16, bottom: 16, extendWith: 'copy' }).png().toBuffer(),
      left: (i % 3) * 1344,
      top: (5 - Math.floor(i / 3)) * 672,
    })
  }
  await sharp({ create: { width: 4032, height: 4032, channels: 3, background: 'black' } })
    .composite(layers)
    .webp({ quality: 92, effort: 4 })
    .toFile('public/architecture/rooms.webp')
}
if (import.meta.main) await compileInteriors(process.argv[2])
