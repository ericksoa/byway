import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const root = '/furniture/'
const cache = new WeakMap()
let catalog
async function get(path) {
  const r = await fetch(path, { signal: AbortSignal.timeout(13000) })
  if (!r.ok) throw Error('Street furniture unavailable.')
  if (!path.endsWith('.gz')) return r.json()
  const bytes = new Uint8Array(await r.arrayBuffer())
  if (bytes[0] !== 31) return JSON.parse(new TextDecoder().decode(bytes))
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
}

async function load(city) {
  const { revision, places } = await (catalog ??= get(root + 'catalog.json'))
  if (!places[city.id]) return []
  const base =
    'https://raw.githubusercontent.com/william-wei-zhu/opencities/' +
    revision +
    '/places/' +
    city.id +
    '/'
  const layers = city.local
    ? [await get(root + city.id.replace('/', '-') + '.json.gz')]
    : await Promise.all(places[city.id].map((key) => get(base + key + '.json').catch(() => null)))
  const found = new Set(),
    rows = []
  const kindOf = { n: 'node', w: 'way', r: 'relation' }
  for (const data of layers) {
    if (!data?.license?.includes('ODbL')) continue
    for (const kind of ['hydrant', 'bench', 'bin', 'planter', 'mail']) {
      const items = kind === 'mail' ? data.boxes : data.spots?.[kind]
      for (const [id, lat, lon, detail, extra] of items || []) {
        if (
          !/^[nwr][1-9]\d*$/.test(id) ||
          found.has(id) ||
          !Number.isFinite(lat) ||
          !Number.isFinite(lon)
        )
          continue
        const [x, z] = city.project(lat, lon)
        if (Math.max(Math.abs(x), Math.abs(z)) > city.reach + 1) continue
        found.add(id)
        const row = {
          kind,
          id,
          lat,
          lon,
          x,
          z,
          url: 'https://www.openstreetmap.org/' + kindOf[id[0]] + '/' + id.slice(1),
        }
        if (kind === 'bench') {
          if (Number.isFinite(detail)) row.bearing = detail
          row.back = extra !== 0
        }
        if (kind === 'hydrant') row.paint = data.paint
        if (kind === 'mail') {
          row.shape = detail
          row.paint = extra
        }
        rows.push(row)
      }
    }
  }
  return rows
}
export function loadFurniture(city) {
  if (!city || city.tiled) return Promise.resolve([])
  if (!cache.has(city))
    cache.set(
      city,
      load(city).catch(() => {
        cache.delete(city)
        return []
      }),
    )
  return cache.get(city)
}

const postColors = {
  us: 0x1d4271,
  gb: 0xa61e1c,
  ie: 0x137f4e,
  au: 0xc03932,
  jp: 0xd6422a,
  fr: 0xe8b92d,
  de: 0xf4c22e,
  it: 0xad3a37,
  es: 0xebcc34,
  ca: 0xbb2f23,
}
const paint = {
  white: 0xe8e4d4,
  yellow: 0xe8ae2b,
  black: 0x25282a,
  red: 0xbc3426,
  silver: 0x999c9e,
  green: 0x306448,
  orange: 0xd66523,
  blue: 0x31597f,
  brown: 0x835238,
}
const iron = 0x353d3d,
  black = 0x191e20,
  zinc = 0xa9aaa0,
  wood = 0x995f32
const tau = 2 * Math.PI
// One batched geometry per real-world type. Shape and finish are approximations
// except when the map explicitly records a backrest, orientation or paint.
function geometry(kind, color) {
  const pieces = []
  function part(geo, c, x, y, z, ax = 0, ay = 0) {
    if (ax) geo.rotateX(ax)
    if (ay) geo.rotateY(ay)
    geo.translate(x, y, z)
    const rgb = new T.Color(c)
    const count = geo.attributes.position.count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) rgb.toArray(colors, 3 * i)
    geo.setAttribute('color', new T.BufferAttribute(colors, 3))
    pieces.push(geo)
  }
  const box = (w, h, d, ...args) => part(new T.BoxGeometry(w, h, d), ...args)
  const tube = (r, h, c, x, y, z, ax = 0, ay = 0, n = 12) =>
    part(new T.CylinderGeometry(r, r, h, n), c, x, y, z, ax, ay)
  const dome = (r, c, x, y, z) =>
    part(new T.SphereGeometry(r, 12, 5, 0, tau, 0, Math.PI / 2), c, x, y, z)
  if (kind === 'hydrant') {
    tube(0.14, 0.93, color, 0, 0.35, 0)
    for (const h of [0.04, 0.21, 0.67, 0.78]) tube(0.17, 0.046, h === 0.04 ? iron : color, 0, h, 0)
    dome(0.155, color, 0, 0.8, 0)
    tube(0.044, 0.06, iron, 0, 0.961, 0, 0, 0, 6)
    for (let i = 0; i < 8; i++)
      tube(
        0.013,
        0.022,
        iron,
        0.15 * Math.sin((i * tau) / 8),
        0.816,
        0.15 * Math.cos((i * tau) / 8),
        0,
        0,
        6,
      )
    for (const angle of [-Math.PI / 2, 0, Math.PI / 2]) {
      const x = Math.sin(angle),
        z = Math.cos(angle)
      for (const [r, length, tint, depth] of [
        [0.08, 0.16, color, 0.16],
        [0.096, 0.036, z === 1 ? iron : color, 0.239],
        [0.042, 0.038, zinc, 0.27],
      ])
        tube(r, length, tint, x * depth, 0.46, z * depth, Math.PI / 2, angle, depth > 0.25 ? 6 : 12)
    }
  } else if (kind === 'bench' || kind === 'seat') {
    for (const side of [-1, 1]) {
      const x = side * 0.65
      box(0.073, 0.53, 0.088, iron, x, 0.139, 0)
      box(0.14, 0.045, 0.46, iron, x, 0.03, 0)
      box(0.077, 0.075, 0.54, iron, x, 0.395, 0)
      if (kind === 'bench') box(0.053, 0.51, 0.042, iron, x, 0.62, -0.224, -0.13)
      box(0.046, 0.219, 0.052, iron, x, 0.547, 0.147)
      box(0.056, 0.042, 0.41, iron, x, 0.654, -0.027)
    }
    for (let i = -2; i <= 2; i++) box(1.72, 0.046, 0.094, wood, 0, 0.452, i * 0.103)
    if (kind === 'bench')
      for (let i = 0; i < 3; i++)
        box(1.72, 0.103, 0.046, wood, 0, 0.618 + i * 0.115, -0.18 - i * 0.014, -0.13)
  } else if (kind === 'planter') {
    box(1.08, 0.61, 0.82, 0x817363, 0, 0.23, 0)
    box(1.12, 0.083, 0.86, 0xaea498, 0, 0.544, 0)
    box(1, 0.045, 0.75, 0x473727, 0, 0.572, 0)
    for (const x of [-0.28, 0, 0.28]) dome(0.314, 0x3e6335, x, 0.59, 0)
  } else if (kind === 'bin') {
    tube(0.284, 0.82, black, 0, 0.361, 0)
    for (const y of [0.09, 0.771, 0.89]) tube(0.322, 0.071, iron, 0, y, 0)
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12
      box(0.108, 0.69, 0.035, 0x385049, 0.294 * Math.sin(a), 0.432, 0.294 * Math.cos(a), 0, a)
    }
    tube(0.226, 0.061, black, 0, 0.922, 0)
  } else if (kind === 'pillar') {
    tube(0.267, 1.08, color, 0, 0.45, 0)
    tube(0.304, 0.205, black, 0, 0.087, 0)
    tube(0.297, 0.06, color, 0, 1.02, 0)
    dome(0.227, color, 0, 1.038, 0)
    box(0.366, 0.062, 0.056, black, 0, 0.851, 0.247)
    box(0.21, 0.19, 0.017, 0xe6e4d8, 0, 0.677, 0.268)
  } else {
    for (const x of [-0.246, 0.246])
      for (const z of [-0.221, 0.221]) box(0.058, 0.444, 0.064, iron, x, 0.117, z)
    box(0.596, 0.646, 0.567, color, 0, 0.6, 0)
    tube(0.282, 0.594, color, 0, 0.92, 0, Math.PI / 2, Math.PI / 2, 20)
    box(0.48, 0.088, 0.086, black, 0, 1.007, 0.26)
    box(0.48, 0.053, 0.086, color, 0, 1.06, 0.283)
    box(0.243, 0.14, 0.009, 0xe5e4de, 0, 0.714, 0.285)
    for (let i = 0; i < 4; i++) box(0.188, 0.006, 0.003, iron, 0, 0.746 - i * 0.02, 0.292)
    box(0.232, 0.034, 0.056, zinc, 0, 0.946, 0.308)
  }
  const result = mergeGeometries(pieces)
  for (const g of pieces) g.dispose()
  return result
}

function closestSegment(row, points) {
  let distance = Infinity,
    bestIndex = -1,
    along = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    const dx = b.x - a.x,
      dz = b.z - a.z
    const l2 = dx * dx + dz * dz
    if (!l2) continue
    const t = Math.max(0, Math.min(1, ((row.x - a.x) * dx + (row.z - a.z) * dz) / l2))
    const u = a.x + t * dx - row.x,
      v = a.z + t * dz - row.z
    const d2 = u * u + v * v
    if (d2 >= distance) continue
    distance = d2
    bestIndex = i
    along = t
  }
  if (bestIndex < 0) return null
  const a = points[bestIndex - 1],
    b = points[bestIndex]
  const x = a.x + along * (b.x - a.x),
    z = a.z + along * (b.z - a.z)
  return {
    gap: Math.sqrt(distance) - a.half - along * (b.half - a.half),
    angle: Math.atan2(x - row.x, z - row.z),
    y: a.y + (b.y - a.y) * along,
    raised: a.bay || a.row?.bridge || a.row?.tunnel,
    freeway: a.freeway,
  }
}
const furnitureMaterials = new WeakMap()
export function addFurniture(group, city, rows, p, roadPoints) {
  const release = (reuse = false) => {
    if (!reuse) {
      furnitureMaterials.get(group)?.dispose()
      furnitureMaterials.delete(group)
    }
  }
  if (!city || !rows?.length) return release
  const batches = new Map(),
    country = city.id.split('/')[0]
  for (const row of rows) {
    if ((row.x - p.x) ** 2 + (row.z - p.z) ** 2 > 265 ** 2) continue
    const nearest = closestSegment(row, roadPoints)
    const radius = row.kind === 'bench' ? 0.92 : row.kind === 'planter' ? 0.73 : 0.43
    if (!nearest || nearest.gap < radius || nearest.gap > 48) continue
    const ground = city.ground(row.x, row.z)
    if (!Number.isFinite(ground)) continue
    // Match the rendered curb on graded streets, never the bridge above.
    const curb =
      !nearest.freeway && !nearest.raised && nearest.gap < 2.79 && Math.abs(ground - nearest.y) < 1.9
    const y = curb
      ? nearest.y + 0.128
      : Math.min(ground - 0.305, nearest.raised || nearest.gap > 5 ? Infinity : nearest.y - 0.21)
    let kind = row.kind
    if (kind === 'bench' && !row.back) kind = 'seat'
    if (kind === 'mail') {
      if (['wall', 'lamp'].includes(row.shape)) continue
      if (country === 'gb' || country === 'ie' || (row.shape === 'pillar' && country !== 'us'))
        kind = 'pillar'
    }
    const tint =
      paint[row.paint] ??
      (/^#[a-f0-9]{6}$/i.test(row.paint)
        ? row.paint
        : row.kind === 'hydrant'
          ? 0xab392d
          : (postColors[country] ?? 0x5a5962))
    const key = kind + '/' + tint
    if (!batches.has(key)) batches.set(key, { kind, tint, items: [] })
    batches.get(key).items.push({
      x: row.x,
      y,
      z: row.z,
      yaw: row.bearing == null ? nearest.angle : Math.PI - (row.bearing * Math.PI) / 180,
    })
  }
  const material =
    furnitureMaterials.get(group) ??
    new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.22, roughness: 0.58 })
  furnitureMaterials.set(group, material)
  const objects = []
  for (const { kind, tint, items } of batches.values()) {
    const mesh = new T.InstancedMesh(geometry(kind, tint), material, items.length)
    const matrix = new T.Matrix4()
    items.forEach(({ x, y, z, yaw }, i) =>
      mesh.setMatrixAt(i, matrix.makeRotationY(yaw).setPosition(x, y, z)),
    )
    mesh.name = 'OSM · ' + kind
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    objects.push(mesh)
  }
  return (reuse = false) => {
    for (const mesh of objects) {
      mesh.removeFromParent()
      mesh.dispose()
      mesh.geometry.dispose()
    }
    release(reuse)
  }
}
