// Rebuild CC0 masonry maps. These images are measured surface samples from
// Poly Haven, not imagery of a particular address. Requires cwebp on PATH.
import { spawnSync } from 'node:child_process'
import { writeFile, mkdtemp, unlink, rmdir } from 'node:fs/promises'
const names = ['concrete_tile_facade', 'grey_plaster_03', 'dark_brick_wall']
for (const name of names) {
  const catalog = await (await fetch('https://api.polyhaven.com/files/' + name)).json()
  console.log(name, Object.keys(catalog))
  for (const [kind, key] of [
    ['Diffuse', 'albedo'],
    ['nor_gl', 'normal'],
    ['arm', 'arm'],
  ]) {
    const url = catalog[kind]?.['1k']?.jpg?.url
    if (!url) throw Error('Missing ' + name + ' ' + key)
    const r = await fetch(url)
    if (!r.ok) throw Error(url)
    const tmp = await mkdtemp((await import('node:os')).tmpdir() + '/byway-')
    const src = tmp + '/source.jpg'
    await writeFile(src, Buffer.from(await r.arrayBuffer()))
    const img = spawnSync('cwebp', ['-quiet', '-q', '93', '-resize', '768', '768', src, '-o', '-'], {
      maxBuffer: 4000000,
    })
    await unlink(src)
    await rmdir(tmp)
    if (img.status !== 0) throw Error(img.stderr.toString())
    await writeFile('public/surface/' + name + '-' + key + '.webp', img.stdout)
  }
}
