// Tileable CC0 scans. Bake the photographed occlusion into base colour to
// avoid sampling three more textures for every axis on the GPU.
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
const root = 'public/vegetation/'
await mkdir(root, { recursive: true })
for (const id of ['rocky_terrain_02', 'marble_cliff_05', 'rock_face_03']) {
  const files = await (await fetch('https://api.polyhaven.com/files/' + id)).json()
  async function get(kind) {
    const item = files[kind]['2k'].jpg
    const response = await fetch(item.url)
    const bytes = Buffer.from(await response.arrayBuffer())
    if (!response.ok || bytes.length !== item.size) throw Error('Incomplete ' + item.url)
    return sharp(bytes)
  }
  const [color, arm, normal] = await Promise.all(['Diffuse', 'arm', 'nor_gl'].map(get))
  const rgb = await color.raw().toBuffer()
  const ao = await arm.extractChannel(0).raw().toBuffer()
  for (let i = 0; i < rgb.length; i++) rgb[i] *= 0.41 + (0.59 * ao[Math.floor(i / 3)]) / 255
  const size = id === 'rock_face_03' ? 1024 : 2048
  await sharp(rgb, { raw: { width: 2048, height: 2048, channels: 3 } })
    .resize(size)
    .webp({ quality: 90 })
    .toFile(root + id + '.webp')
  await normal
    .resize(1024)
    .webp({ quality: 90 })
    .toFile(root + id + '-normal.webp')
}
