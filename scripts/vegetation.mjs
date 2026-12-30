// Bake CC0 Poly Haven leaf/twig cutouts into a GPU atlas. Each original map
// has a matching opacity photograph. sharp is installed with the project.
import { mkdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
const root = 'public/vegetation/'
await mkdir(root, { recursive: true })
const catalog = new Map()
async function texture(id, key) {
  if (!catalog.has(id))
    catalog.set(
      id,
      fetch('https://api.polyhaven.com/files/' + id).then((r) => r.json()),
    )
  const item = (await catalog.get(id))[key]['1k'].jpg
  const r = await fetch(item.url)
  if (!r.ok) throw Error(item.url)
  const bytes = Buffer.from(await r.arrayBuffer())
  if (bytes.length !== item.size) throw Error('Incomplete ' + id)
  return bytes
}
async function masked(id, prefix) {
  const [diff, alpha] = await Promise.all([
    texture(id, prefix ? prefix + '_diff' : 'Diffuse'),
    texture(id, prefix ? prefix + '_alpha' : 'Alpha'),
  ])
  const [d, a] = await Promise.all(
    [diff, alpha].map((bytes) => sharp(bytes).toColourspace('srgb').raw().toBuffer()),
  )
  const rgba = Buffer.alloc(1024 * 1024 * 4)
  for (let i = 0; i < 1024 * 1024; i++) {
    for (let j = 0; j < 3; j++) rgba[i * 4 + j] = d[3 * i + j]
    rgba[i * 4 + 3] = a[i * 3] < 35 ? 0 : a[i * 3]
  }
  return sharp(rgba, { raw: { width: 1024, height: 1024, channels: 4 } })
    .png()
    .toBuffer()
}
const [pine, leaf, grass, fern] = await Promise.all([
  masked('fir_tree_01', 'twig'),
  masked('jacaranda_tree', 'leaves'),
  masked('grass_medium_01', ''),
  masked('fern_02', ''),
])
const crop = (img, left, top, width, height, angle = 0) =>
  sharp(img).extract({ left, top, width, height }).rotate(angle).png().toBuffer()
const fir = await crop(pine, 161, 21, 308, 314)
const acacia = await crop(leaf, 480, 12, 530, 486, 270)
const clump = await crop(grass, 189, 760, 333, 142)
const bracken = await crop(fern, 73, 30, 188, 945)
const size = 640
const empty = (width, height) =>
  sharp({ create: { width, height, channels: 4, background: '#00000000' } })
let seed = 13013
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
async function bunch(leaf, stamps) {
  const layers = []
  for (const [x, y, w, h, angle, brightness] of stamps) {
    const scaled = await sharp(leaf)
      .resize(Math.round(w * size), Math.round(h * size), { fit: 'fill' })
      .modulate({ brightness })
      .png()
      .toBuffer()
    const { data, info } = await sharp(scaled)
      .rotate(angle, { background: '#00000000' })
      .png()
      .toBuffer({ resolveWithObject: true })
    const left = Math.round(size * (0.5 + x) - info.width / 2),
      top = Math.round(size * (0.5 + y) - info.height / 2)
    layers.push({ input: data, left, top })
  }
  const big = await empty(size * 2, size * 2)
    .composite(layers)
    .png()
    .toBuffer()
  return sharp(big)
    .extract({ left: size / 2, top: size / 2, width: size, height: size })
    .png()
    .toBuffer()
}
const firs = [],
  branches = [],
  grassland = [],
  fronds = []
for (let i = 0; i < 8; i++) {
  const t = i / 7
  for (const side of [-1, 1]) {
    firs.push([
      0.5 + side * (0.077 + 0.135 * (1 - t)),
      0.69 - 0.46 * t,
      0.32 - 0.1 * t,
      0.5 - 0.18 * t,
      side * (56 - 26 * t + rand() * 8),
      0.74 + 0.48 * t + rand() * 0.14,
    ])
    branches.push([
      0.5 + side * (0.1 + 0.093 * Math.sin(t * Math.PI)),
      0.735 - 0.46 * t,
      0.36 + rand() * 0.14,
      0.42 + rand() * 0.1,
      side * (70 - 48 * t),
      0.73 + rand() * 0.22 + 0.32 * t,
    ])
  }
  grassland.push([
    0.3 + 0.4 * rand(),
    0.61 + t * 0.17,
    0.44 + rand() * 0.22,
    0.44 + rand() * 0.34,
    (rand() - 0.5) * 20,
    0.88 + rand() * 0.32,
  ])
  fronds.push([
    0.5 + Math.sin(i * 2.39) * 0.18,
    0.51 + rand() * 0.14,
    0.086 + rand() * 0.08,
    0.6 + rand() * 0.25,
    (rand() - 0.5) * 54,
    0.91 + rand() * 0.25,
  ])
}
for (let i = 0; i < 5; i++) {
  firs.push([0.495 + rand() * 0.01, 0.21 + 0.137 * i, 0.28, 0.38, rand() * 16 - 8, 1.21 - 0.07 * i])
  branches.push([0.47 + rand() * 0.06, 0.217 + 0.133 * i, 0.47, 0.39, rand() * 40 - 20, 1.15 - 0.04 * i])
}
const layers = await Promise.all(
  [
    [fir, firs],
    [acacia, branches],
    [clump, grassland],
    [bracken, fronds],
  ].map(async ([image, stamps], i) => {
    const cluster = await bunch(image, stamps)
    const box = await sharp(cluster)
      .trim({ threshold: 20 })
      .resize(size - 16, size - 16, { fit: 'fill' })
      .png()
      .toBuffer()
    return { input: box, left: 8 + (i % 2) * size, top: 8 + (i >> 1) * size }
  }),
)
await empty(2 * size, 2 * size)
  .composite(layers)
  .webp({ quality: 94, alphaQuality: 91 })
  .toFile(root + 'branches.webp')
for (const [name, id, key] of [
  ['bark', 'bark_brown_02', 'Diffuse'],
  ['bark-normal', 'bark_brown_02', 'nor_gl'],
  ['meadow', 'leafy_grass', 'Diffuse'],
]) {
  const t = await texture(id, key)
  await writeFile(
    root + name + '.webp',
    await sharp(t)
      .resize(name === 'meadow' ? 1024 : 512)
      .webp({ quality: 88 })
      .toBuffer(),
  )
}
