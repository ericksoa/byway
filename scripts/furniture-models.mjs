// Rebuild the street furniture from pinned Poly Haven CC0 glTF assets.
// Usage: node scripts/furniture-models.mjs [optional directory of cached downloads]
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import sharp from 'sharp'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js'
import sources from './furniture-models.json' with { type: 'json' }

const out = 'public/furniture/'
const cache = process.argv[2]
async function read(name) {
  const [url, hash] = sources[name]
  const data = cache
    ? await readFile(cache + '/' + name)
    : Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(30000) })).arrayBuffer())
  if (createHash('sha256').update(data).digest('hex') !== hash)
    throw Error('Incomplete or changed Poly Haven file ' + url)
  return data
}

const seating = 'modular_street_seating'
const tiles = [
  seating + '_timber',
  seating + '_armrests',
  seating + '_supports',
  'fire_hydrant',
  'metal_trash_can',
  'planter_box_03',
]
const side = 512,
  pad = 8,
  inner = side - 2 * pad
for (const channel of ['diff', 'nor_gl', 'arm']) {
  const parts = []
  for (const [i, name] of tiles.entries()) {
    let image = sharp(await read(name + '_' + channel + '_1k.jpg'))
    if (name === 'fire_hydrant' && channel === 'diff') {
      // Neutralize the red enamel for local paint colours. Preserve wear,
      // shadows, and the bare metal's low albedo under chipped areas.
      const rgb = await image.raw().toBuffer()
      for (let j = 0; j < rgb.length; j += 3) {
        const r = rgb[j],
          g = rgb[j + 1],
          b = rgb[j + 2]
        const v = Math.min(255, r + Math.max(0, r - Math.max(g, b)) * 0.78)
        rgb[j] = rgb[j + 1] = rgb[j + 2] = v
      }
      image = sharp(rgb, { raw: { width: 1024, height: 1024, channels: 3 } })
    }
    const input = await image
      .resize(inner, inner)
      .extend({ top: pad, bottom: pad, left: pad, right: pad, extendWith: 'copy' })
      .png()
      .toBuffer()
    parts.push({ input, left: (i % 3) * side, top: Math.floor(i / 3) * side })
  }
  await sharp({ create: { width: side * 3, height: side * 2, channels: 3, background: '#000' } })
    .composite(parts)
    .webp({ quality: 91, smartSubsample: true })
    .toFile(out + 'street-' + channel + '.webp')
}

// Each pinned file uses indexed triangles in one buffer of tightly packed
// float attributes and 16-bit indices. Collapse transforms and atlas seams
// once during the build, keeping a single draw per model on the road.
async function model(id) {
  const source = JSON.parse(await read(id + '.gltf'))
  const bytes = await read(id + '.bin')
  function view(key, size) {
    const a = source.accessors[key],
      v = source.bufferViews[a.bufferView]
    const array = size === 1 ? Uint16Array : Float32Array
    if (v.byteStride || a.componentType !== (size === 1 ? 5123 : 5126))
      throw Error('Unexpected glTF layout')
    const from = bytes.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0)
    return new T.BufferAttribute(new array(bytes.buffer, from, a.count * size).slice(), size)
  }
  return (names) => {
    const parts = []
    for (const name of names) {
      const n = source.nodes.find((n) => n.name === name)
      const transform = new T.Matrix4().compose(
        new T.Vector3(...(n.translation || [])),
        new T.Quaternion(...(n.rotation || [])),
        new T.Vector3(...(n.scale || [1, 1, 1])),
      )
      for (const p of source.meshes[n.mesh].primitives) {
        const g = new T.BufferGeometry(),
          a = p.attributes
        g.setIndex(view(p.indices, 1))
        g.setAttribute('position', view(a.POSITION, 3))
        g.setAttribute('normal', view(a.NORMAL, 3))
        const uv = view(a.TEXCOORD_0, 2)
        const i = tiles.indexOf(source.materials[p.material].name)
        if (i < 0) throw Error('Unknown swatch')
        for (let v = 0; v < uv.count; v++)
          uv.setXY(
            v,
            (side * (i % 3) + pad + inner * uv.getX(v)) / (3 * side),
            (side * Math.floor(i / 3) + pad + inner * uv.getY(v)) / (2 * side),
          )
        g.setAttribute('uv', uv)
        parts.push(g.applyMatrix4(transform))
      }
    }
    return mergeGeometries(parts)
  }
}

await MeshoptSimplifier.ready
const pack = {}
function store(kind, g, triangles) {
  const { position, uv } = g.attributes
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    g.index.array,
    position.array,
    3,
    uv.array,
    2,
    [0.15, 0.15],
    null,
    triangles * 3,
    0.005,
  )
  const [remap, count] = MeshoptSimplifier.compactMesh(index)
  g.setIndex(new T.BufferAttribute(index, 1))
  for (const [name, a] of Object.entries(g.attributes)) {
    const k = a.itemSize,
      values = new Float32Array(count * k)
    for (let j = 0; j < remap.length; j++)
      if (remap[j] < count) values.set(a.array.subarray(j * k, j * k + k), remap[j] * k)
    g.setAttribute(name, new T.BufferAttribute(values, k))
  }
  g.computeBoundingBox()
  const center = g.boundingBox.getCenter(new T.Vector3())
  g.translate(-center.x, -g.boundingBox.min.y, -center.z)
  const data = g.toJSON()
  delete data.uuid
  for (const a of Object.values(data.data.attributes)) a.array = a.array.map((x) => +x.toFixed(5))
  pack[kind] = data
  console.log(kind, index.length / 3, 'triangles', count, 'vertices')
}
const bench = await model(seating)
// The source is an exploded construction kit. Fit both matching leg
// brackets under the timber, mount their arms and join the stretcher to
// the central hanger. Local front is +Z for the map bearing convention.
function seatingModule(back) {
  const leg = bench(['legs_single']).translate(0.18, 0, 0)
  const arm = bench(['arm_rest_01']).translate(0.18, -0.102, 0)
  const right = (part) => part.clone().rotateY(Math.PI).translate(-2.32, 0, 0)
  const span = (name, width, y = 0) =>
    bench([name]).translate(1.16, 0, 0).scale(width, 1, 1).translate(-1.16, y, 0)
  const parts = [
    leg,
    right(leg),
    span('seat', 1.026),
    span('crossbar', 1.055, 0.103),
    span('suspended_support_01', 1, 0.103),
  ]
  if (back)
    parts.push(arm, right(arm), bench(['back_support_r', 'back_support_l']), span('seat_back', 1.071))
  return mergeGeometries(parts).scale(0.83, 1, 0.91)
}
store('seat', seatingModule(false), 2200)
store('bench', seatingModule(true), 3100)
const hydrant = await model('fire_hydrant')
store(
  'hydrant',
  hydrant([
    'fire_hydrant',
    'fire_hydrant_cap_01',
    'fire_hydrant_cap_02',
    'fire_hydrant_cap_03',
    'fire_hydrant_chain',
  ]),
  4800,
)
const bin = await model('metal_trash_can')
// Use the open receptacle. The source's detached lid leans on the sidewalk.
store(
  'bin',
  bin(['metal_trash_can', 'metal_trash_can_handle_left', 'metal_trash_can_handle_right']),
  2200,
)
const planter = await model('planter_box_03')
store('planter', planter(['planter_box_03']), 2800)
await writeFile(out + 'street.json.gz', gzipSync(JSON.stringify(pack), { level: 9 }))
