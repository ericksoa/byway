// Restore the CC0 scans from Poly Haven. Caches are optional.
import { readFile, mkdir, writeFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
const cache = process.argv[2] || '.cache/photography'
await mkdir(cache, { recursive: true })
const assets = {
  asphalt_02: ['asphalt', '4k'],
  concrete_pavement_02: ['concrete_pavement_02', '2k'],
  clean_asphalt: ['fine-asphalt', '2k'],
  kloofendal_38d_partly_cloudy_puresky: ['kloofendal_38d_partly_cloudy_puresky'],
  belfast_sunset_puresky: ['sky'],
  qwantani_night_puresky: ['qwantani_night_puresky'],
}
async function get(name, url) {
  const path = join(cache, name)
  if (await stat(path).catch(() => false)) return readFile(path)
  const r = await fetch(url)
  if (!r.ok) throw Error(name + ' ' + r.status)
  const bytes = Buffer.from(await r.arrayBuffer())
  await writeFile(path, bytes)
  return bytes
}
for (const [name, [file, size]] of Object.entries(assets)) {
  const manifest = JSON.parse(await get(name + '.json', 'https://api.polyhaven.com/files/' + name))
  const surface = size && name !== 'clean_asphalt'
  for (const channel of surface ? ['Diffuse', 'nor_gl', 'arm'] : [size ? 'Diffuse' : 'tonemapped']) {
    const map = ['Diffuse', 'tonemapped'].includes(channel)
    const res = map ? size : '2k'
    const src = res ? manifest[channel][res].jpg : manifest.tonemapped
    const source = name + (map ? '' : '-' + channel) + '.jpg'
    const bytes = await get(source, src.url)
    if (createHash('md5').update(bytes).digest('hex') !== src.md5) throw Error('Recheck ' + source)
    const target = 'public/surface/' + (map ? file : name + '_' + channel) + '.webp'
    execFileSync('cwebp', [
      '-quiet',
      '-mt',
      '-q',
      map ? '95' : '93',
      ...(!res ? ['-resize', '5120', '2560'] : []),
      join(cache, source),
      '-o',
      target,
    ])
    console.log(target, (await stat(target)).size)
  }
}
