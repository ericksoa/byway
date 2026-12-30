// Bake the high-detail CC0 tree meshes into three disjoint layers plus a
// distant silhouette. Source geometry remains in temporary storage.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
const cache = process.env.TREE_CACHE || join(tmpdir(), 'byway-trees')
await mkdir(cache, { recursive: true })
const broadleaf = process.argv.includes('--broadleaf')
const verge = process.argv.includes('--verge')
const size = verge || broadleaf ? 512 : 1024
const axes = broadleaf ? 2 : 1
const atlas = Buffer.alloc(size * size * 4 * 16 * axes)
const trunks = []
// The offline build needs the simplifier only when rebuilding the broadleaf meshes.
async function trunk(xyz, idx, radius, height) {
  const { MeshoptSimplifier } = await import(process.env.MESHOPT_MODULE || 'meshoptimizer/simplifier')
  await MeshoptSimplifier.ready
  const [faces] = MeshoptSimplifier.simplify(new Uint32Array(idx), xyz, 3, 360 * 3, 0.08, [
    'Permissive',
    'Prune',
  ])
  const [remap, count] = MeshoptSimplifier.compactMesh(faces)
  const vertices = Array(count * 3)
  for (let i = 0; i < remap.length; i++) {
    if (remap[i] >= count) continue
    for (let j = 0; j < 3; j++)
      vertices[remap[i] * 3 + j] = Math.round((10000 * xyz[i * 3 + j]) / (j === 1 ? height : radius))
  }
  trunks.push({ vertices, faces: Array.from(faces) })
}

// Fit the nearby leaf sheets to the projected branch depth. The first
// grid row is pinned for a stable world-space trunk centre on the ground.
function leafDepth(buffer, layer) {
  const sums = new Float64Array(16)
  const weights = new Float64Array(16)
  for (let k = 0; k < size * size; k++) {
    const depth = buffer[layer * size * size + k]
    if (!Number.isFinite(depth)) continue
    const x = (3 * (k % size)) / size,
      y = 3 * (1 - Math.floor(k / size) / size)
    for (let i = Math.floor(x); i <= Math.ceil(x); i++)
      for (let j = Math.floor(y); j <= Math.ceil(y); j++) {
        const weight = (1 - Math.abs(x - i)) * (1 - Math.abs(y - j))
        sums[4 * j + i] += depth * weight
        weights[4 * j + i] += weight
      }
  }
  return Array.from(sums, (sum, i) =>
    Math.round(1000 * (weights[i] && i >= 4 ? sum / weights[i] : ((layer % 4) - 1) * 0.42)),
  )
}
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
  for (const [model, col, dry] of models) {
    const parts = data.meshes[model].primitives
    const dims = parts.map((p) => data.accessors[p.attributes.POSITION])
    const radius = Math.max(...dims.flatMap((d) => [d.max[0], -d.min[0], d.max[2], -d.min[2]])) * 1.012
    const height = Math.max(...dims.map((d) => d.max[1])) * 1.012
    console.log(id, model, radius, height)
    const zbuffer = new Float32Array(size * size * 4 * axes).fill(-Infinity)
    for (const p of parts) {
      const mat = data.materials[p.material]
      const map = mat.pbrMetallicRoughness.baseColorTexture
      const transform = map.extensions?.KHR_texture_transform
      const uv = vector(p.attributes['TEXCOORD_' + (map.texCoord ?? 0)]),
        xyz = vector(p.attributes.POSITION),
        normal = vector(p.attributes.NORMAL),
        idx = vector(p.indices)
      const group = mat.name.slice(id.length + 1).replace('dead_branches', 'bark')
      const woody = broadleaf && (group === '' || group === 'trunk')
      if (woody) await trunk(xyz, idx, radius, height)
      const diffuse = dry
        ? 'dry_diff'
        : group === 'branches' && ph.branch_diff
          ? 'branch_diff'
          : ph[group + '_diff']
            ? group + '_diff'
            : 'Diffuse'
      const alpha = ph[group + '_alpha'] ? group + '_alpha' : 'Alpha'
      const [tex, mask] = await Promise.all([texture(diffuse), ph[alpha] && texture(alpha)])
      // Blender exports tiled branch material transforms separately from UVs.
      if (transform && broadleaf) {
        for (let j = 0; j < uv.length; j++)
          uv[j] = uv[j] * (transform.scale?.[j % 2] ?? 1) + (transform.offset?.[j % 2] ?? 0)
      }
      // Each texel receives its nearest model sample within its own depth layer.
      const w = ((size - 12) / radius) * 0.5,
        h = -(size - 12) / height
      for (let axis = 0; axis < axes; axis++) {
        const axisX = axis ? 2 : 0,
          axisZ = axis ? 0 : 2
        for (let i = 0; i < idx.length; i += 3) {
          const a = idx[i],
            b = idx[i + 1],
            c = idx[i + 2]
          const x = xyz[3 * a + axisX] * w + size * 0.5,
            y = xyz[3 * a + 1] * h + size - 6
          const bx = xyz[3 * b + axisX] * w + size * 0.5,
            by = xyz[3 * b + 1] * h + size - 6
          const cx = xyz[3 * c + axisX] * w + size * 0.5,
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
              const z =
                ((xyz[3 * a + axisZ] * da + xyz[3 * b + axisZ] * db + xyz[3 * c + axisZ] * dc) /
                  radius) *
                (axis ? -1 : 1)
              // Keep woody geometry out of the nearby layers. Bake it into the
              // remaining silhouette row for the distant view.
              const layer = axis * 4 + (woody ? 3 : z < -0.22 ? 0 : z > 0.22 ? 2 : 1)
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
    }
    if (broadleaf) trunks[col].depth = [0, 1, 2, 4, 5, 6].map((layer) => leafDepth(zbuffer, layer))
    for (let axis = 0; axis < axes; axis++) {
      for (let k = 0; k < size * size; k++) {
        const p =
          axis * 64 * size * size + 4 * (Math.floor(k / size) * size * 4 + col * size + (k % size))
        for (let s = 2; s >= 0; s--) {
          const q = p + 16 * size * size * s
          if (!atlas[q + 3]) continue
          const first = axis * 4 * size * size + k
          if (zbuffer[first + 3 * size * size] >= zbuffer[first + s * size * size]) break
          atlas.copy(atlas, p + 48 * size * size, q, q + 4)
          break
        }
      }
    }
  }
}
if (verge) {
  await project('grass_medium_02', [
    [2, 0],
    [4, 1, true],
    [3, 2],
  ])
  await project('shrub_03', [[0, 3]])
} else if (broadleaf) {
  for (const [i, id] of [
    'island_tree_01',
    'island_tree_02',
    'island_tree_03',
    'tree_small_02',
  ].entries())
    await project(id, [[0, i]])
  await writeFile('src/broadleaf.json', JSON.stringify(trunks))
} else {
  await project('fir_tree_01', [
    [0, 0],
    [1, 1],
  ])
  await project('pine_tree_01', [[1, 2]])
  await project('jacaranda_tree', [[0, 3]])
}
const output = verge ? 'verge' : broadleaf ? 'broadleaf' : 'canopies'
const rendered = sharp(atlas, { raw: { width: size * 4, height: size * 4 * axes, channels: 4 } })
if (verge) rendered.extract({ left: 0, top: size * 3, width: size * 4, height: size })
await rendered.webp({ quality: 94, alphaQuality: 100 }).toFile('public/vegetation/' + output + '.webp')
