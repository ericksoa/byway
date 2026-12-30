// Bake the high-detail CC0 tree meshes into three disjoint layers plus a
// distant silhouette. Source geometry remains in temporary storage.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
const cache = process.env.TREE_CACHE || join(tmpdir(), 'byway-trees')
await mkdir(cache, { recursive: true })
const size = 1024
const atlas = Buffer.alloc(size * size * 4 * 16)
const frac = (t) => t - Math.floor(t)
async function fetchAsset(asset, name) {
  const path = join(cache, name)
  const old = await readFile(path).catch(() => null)
  if (old?.length === asset.size) return old
  const r = await fetch(asset.url)
  if (!r.ok) throw Error(asset.url)
  const b = Buffer.from(await r.arrayBuffer())
  if (b.length !== asset.size) throw Error('incomplete ' + name)
  await writeFile(path, b)
  return b
}
async function project(id, models) {
  const ph = await (await fetch('https://api.polyhaven.com/files/' + id)).json()
  const gltf = ph.gltf['1k'].gltf
  const data = JSON.parse(await fetchAsset(gltf, id + '.gltf'))
  const raw = await fetchAsset(gltf.include[id + '.bin'], id + '.bin')
  function vector(i) {
    const a = data.accessors[i],
      v = data.bufferViews[a.bufferView]
    const Type = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType]
    return new Type(raw.buffer, raw.byteOffset + v.byteOffset, v.byteLength / Type.BYTES_PER_ELEMENT)
  }
  async function texture(name) {
    const src = await fetchAsset(ph[name]['1k'].jpg, id + name + '.jpg')
    return sharp(src).resize(size, size).toColourspace('srgb').raw().toBuffer()
  }
  for (const [model, col] of models) {
    const parts = data.meshes[model].primitives
    const dims = parts.map((p) => data.accessors[p.attributes.POSITION])
    const radius = Math.max(...dims.flatMap((d) => [d.max[0], -d.min[0], d.max[2], -d.min[2]])) * 1.012
    const height = Math.max(...dims.map((d) => d.max[1])) * 1.012
    console.log(id, model, radius, height)
    const zbuffer = new Float32Array(size * size * 3).fill(-Infinity)
    for (const p of parts) {
      const uv = vector(p.attributes.TEXCOORD_0),
        xyz = vector(p.attributes.POSITION),
        normal = vector(p.attributes.NORMAL),
        idx = vector(p.indices)
      const group = data.materials[p.material].name.slice(id.length + 1).replace('dead_branches', 'bark')
      const [tex, mask] = await Promise.all([
        texture(group + '_diff'),
        ph[group + '_alpha'] && texture(group + '_alpha'),
      ])
      // Each texel receives its nearest model sample within its own depth layer.
      const w = ((size - 12) / radius) * 0.5,
        h = -(size - 12) / height
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i],
          b = idx[i + 1],
          c = idx[i + 2]
        const x = xyz[3 * a] * w + size * 0.5,
          y = xyz[3 * a + 1] * h + size - 6
        const bx = xyz[3 * b] * w + size * 0.5,
          by = xyz[3 * b + 1] * h + size - 6
        const cx = xyz[3 * c] * w + size * 0.5,
          cy = xyz[3 * c + 1] * h + size - 6
        const l = Math.ceil(Math.min(x, bx, cx)),
          r = Math.max(x, bx, cx),
          t = Math.ceil(Math.min(y, by, cy)),
          bot = Math.min(size - 2, Math.max(y, by, cy))
        if (l > r || t > bot) continue
        const det = (by - cy) * (x - cx) + (cx - bx) * (y - cy)
        if (Math.abs(det) < 1e-8) continue
        for (let v = t; v <= bot; v++)
          for (let u = l; u <= r; u++) {
            const da = ((by - cy) * (u - cx) + (cx - bx) * (v - cy)) / det
            const db = ((cy - y) * (u - cx) + (x - cx) * (v - cy)) / det
            const dc = 1 - da - db
            if (da < 0 || db < 0 || dc < 0) continue
            const z = (xyz[3 * a + 2] * da + xyz[3 * b + 2] * db + xyz[3 * c + 2] * dc) / radius
            const layer = z < -0.22 ? 0 : z > 0.22 ? 2 : 1
            const k = (layer * size + v) * size + u
            if (z <= zbuffer[k]) continue
            const tx = Math.floor(size * frac(uv[2 * a] * da + uv[2 * b] * db + uv[2 * c] * dc))
            const ty = Math.floor(
              size * frac(uv[2 * a + 1] * da + uv[2 * b + 1] * db + uv[2 * c + 1] * dc),
            )
            const src = 3 * (ty * size + tx)
            if (mask && mask[src] < 107) continue
            const p = 4 * ((layer * size + v) * size * 4 + col * size + u)
            const edge = Math.min(1, Math.hypot((2 * u) / size - 1, z))
            const sky = Math.max(
              -0.5,
              normal[3 * a + 1] * 0.84 - normal[3 * a] * 0.38 + normal[3 * a + 2] * 0.22,
            )
            const light = 0.59 + 0.44 * edge + 0.35 * (1 - v / size) + 0.23 * sky
            for (let j = 0; j < 3; j++) atlas[p + j] = Math.min(255, tex[src + j] * light)
            atlas[p + 3] = 255
            zbuffer[k] = z
          }
      }
    }
    for (let k = 0; k < size * size; k++) {
      const p = 4 * (Math.floor(k / size) * size * 4 + col * size + (k % size))
      for (let s = 2; s >= 0; s--) {
        const q = p + 16 * size * size * s
        if (!atlas[q + 3]) continue
        atlas.copy(atlas, p + 48 * size * size, q, q + 4)
        break
      }
    }
  }
}
await project('fir_tree_01', [
  [0, 0],
  [1, 1],
])
await project('pine_tree_01', [[1, 2]])
await project('jacaranda_tree', [[0, 3]])
await sharp(atlas, { raw: { width: size * 4, height: size * 4, channels: 4 } })
  .webp({ quality: 94, alphaQuality: 100 })
  .toFile('public/vegetation/canopies.webp')
