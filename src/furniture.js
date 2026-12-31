import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const root = '/furniture/'
const cache = new WeakMap()
let catalog, loadingArt, art
// A single immutable pack is shared by all streamed districts. The three
// atlases are local same-origin images so native export preserves the WebPs.
async function loadArt() {
  const loader = new T.TextureLoader()
  const [data, map, normalMap, arm] = await Promise.all([
    get(root + 'street.json.gz'),
    ...['diff', 'nor_gl', 'arm'].map((key) => loader.loadAsync(root + 'street-' + key + '.webp')),
  ])
  const meshes = {}
  const parser = new T.BufferGeometryLoader()
  for (const [kind, mesh] of Object.entries(data)) meshes[kind] = parser.parse(mesh)
  for (const t of [map, normalMap, arm]) {
    t.flipY = false
    t.anisotropy = 4
  }
  map.colorSpace = T.SRGBColorSpace
  art = {
    meshes,
    material: new T.MeshStandardMaterial({
      name: 'Poly Haven · Street furniture',
      map,
      normalMap,
      aoMap: arm,
      aoMapIntensity: 0.73,
      roughnessMap: arm,
      metalnessMap: arm,
      metalness: 1,
      side: T.DoubleSide,
    }),
  }
}

async function get(path) {
  const r = await fetch(path, { signal: AbortSignal.timeout(13000) })
  if (!r.ok) throw Error('Street furniture unavailable.')
  if (!path.endsWith('.gz')) return r.json()
  const bytes = new Uint8Array(await r.arrayBuffer())
  if (bytes[0] !== 31) return JSON.parse(new TextDecoder().decode(bytes))
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
}

// Keep the catalog coordinates when a live OSM node also exists in the local
// snapshot. Re-project each live item whenever the road projection changes.
const accepted = new Set(['bench', 'hydrant', 'planter', 'bin', 'bollard', 'rack', 'post_hoop'])
export function combineFurniture(city, local, live) {
  if (!live?.length) return local
  const rows = [...local],
    seen = new Set(local.map((r) => r.id))
  for (const row of live) {
    if (!/^n[1-9]\d*$/.test(row.id) || !accepted.has(row.kind) || seen.has(row.id)) continue
    const { lat, lon } = row
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85.05 || Math.abs(lon) > 180)
      continue
    const [x, z] = city.project(lat, lon)
    if (!(Math.max(Math.abs(x), Math.abs(z)) <= (city.reach || 1450) + 1)) continue
    rows.push({ ...row, x, z, url: 'https://www.openstreetmap.org/node/' + row.id.slice(1) })
    seen.add(row.id)
  }
  return rows
}
async function load(city) {
  if (city.tiled) {
    const items = combineFurniture(city, [], city.streetObjects)
    if (items.length && typeof document !== 'undefined')
      await (loadingArt ??= loadArt().catch(() => {
        loadingArt = undefined
      }))
    return items
  }
  const { revision, places } = await (catalog ??= get(root + 'catalog.json'))
  if (!places[city.id]) return []
  const base =
    'https://raw.githubusercontent.com/william-wei-zhu/opencities/' +
    revision +
    '/places/' +
    city.id +
    '/'
  const artwork =
    places[city.id].includes('furniture') && typeof document !== 'undefined'
      ? (loadingArt ??= loadArt().catch(() => {
          loadingArt = undefined
        }))
      : null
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
  await artwork
  return rows
}
export function loadFurniture(city) {
  if (!city) return Promise.resolve([])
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
  } else if (kind === 'rack' || kind === 'post_hoop') {
    // A map point can denote a rack for several bikes. Model one stand
    // at that exact point. Capacity alone does not establish its footprint.
    const steel = 0x565f62
    if (kind === 'post_hoop') {
      tube(0.044, 0.95, steel, 0, 0.438, 0)
      tube(0.108, 0.04, iron, 0, 0.025, 0)
      dome(0.049, steel, 0, 0.912, 0)
      part(new T.TorusGeometry(0.284, 0.021, 7, 24), steel, 0, 0.54, 0)
    } else {
      for (const side of [-1, 1]) {
        const x = side * 0.36
        tube(0.026, 0.732, steel, x, 0.351, 0)
        tube(0.068, 0.03, iron, x, 0.022, 0)
        part(
          new T.TorusGeometry(0.12, 0.026, 7, 7, Math.PI / 2),
          steel,
          side * 0.24,
          0.712,
          0,
          0,
          side < 0 ? Math.PI : 0,
        )
      }
      part(new T.CylinderGeometry(0.026, 0.026, 0.48, 10).rotateZ(Math.PI / 2), steel, 0, 0.832, 0)
    }
  } else if (kind === 'bollard') {
    tube(0.075, 0.89, iron, 0, 0.435, 0)
    tube(0.099, 0.08, black, 0, 0.043, 0)
    tube(0.076, 0.051, 0xd4d3be, 0, 0.751, 0)
    dome(0.075, iron, 0, 0.875, 0)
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
  }
}
// Locate the actual triangle below each footprint. Concrete and asphalt are
// independent triangle batches. The district terrain is a regular indexed
// grid with nonuniform spacing, so only one cell needs to be sampled.
function surface(mesh) {
  const geometry = mesh?.geometry
  if (!geometry) return () => undefined
  const a = geometry.attributes.position.array,
    index = geometry.index?.array
  const n = Math.sqrt(a.length / 3)
  function cell(v, offset, step) {
    let lo = 0,
      hi = n - 1
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1
      if (a[offset + m * step] < v) lo = m
      else hi = m
    }
    return lo
  }
  return (x, z) => {
    const start = index ? (cell(x, 0, 3) + (n - 1) * cell(z, 2, n * 3)) * 6 : 0
    const end = index ? start + 6 : a.length / 3
    for (let i = start; i < end; i += 3) {
      const u = (index ? index[i] : i) * 3,
        v = (index ? index[i + 1] : i + 1) * 3,
        w = (index ? index[i + 2] : i + 2) * 3
      const dx = x - a[u],
        dz = z - a[u + 2]
      if (!index && (Math.abs(dx) > 50 || Math.abs(dz) > 50)) continue
      const vx = a[v] - a[u],
        vz = a[v + 2] - a[u + 2],
        wx = a[w] - a[u],
        wz = a[w + 2] - a[u + 2]
      const det = vx * wz - vz * wx
      if (Math.abs(det) < 1e-8) continue
      const j = (dx * wz - dz * wx) / det,
        k = (vx * dz - vz * dx) / det
      if (j >= -1e-6 && k >= -1e-6 && j + k <= 1.000001)
        return (1 - j - k) * a[u + 1] + j * a[v + 1] + k * a[w + 1]
    }
  }
}

// Reject a location, never nudge its mapped coordinates. Check supports on
// the same surface and fit the base to the grade, including dropped curbs.
function supports(group, { road, concrete, asphalt }) {
  const batch = group.children.find((o) => o.userData.ground)
  const land = surface(batch?.userData.ground)
  const walk = surface(road?.children.find((o) => o.material === concrete && !o.castShadow))
  const lane = surface(road?.children.find((o) => o.material === asphalt))
  const side = surface(batch?.children.find((o) => o.material === asphalt))
  return (row, kind, yaw, ground) => {
    const { x, z } = row
    const size =
      kind === 'bench' || kind === 'seat'
        ? [0.83, 0.29]
        : kind === 'planter'
          ? [0.54, 0.41]
          : kind === 'rack' || kind === 'post_hoop'
            ? [0.44, 0.11]
            : kind === 'bollard'
              ? [0.105, 0.105]
              : kind === 'hydrant'
                ? [0.16, 0.17]
                : [0.3, 0.3]
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw)
    const isWalk = walk(x, z) != null
    const corners = []
    for (const [a, b] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      const u = x + a * size[0] * cos + b * size[1] * sin,
        v = z - a * size[0] * sin + b * size[1] * cos
      const top = walk(u, v)
      if ((top != null) !== isWalk) return
      const h = top ?? land(u, v) ?? ground - 0.32
      if (!Number.isFinite(h) || Math.abs(h - ground) > 2.1) return
      if (
        Math.abs((lane(u, v) ?? Infinity) - h) < 1.7 ||
        (!isWalk && Math.abs((side(u, v) ?? Infinity) - h) < 1.7)
      )
        return
      corners.push(h)
    }
    const [a, b, c, d] = corners
    const riseX = (c + d - a - b) / (4 * size[0]),
      riseZ = (b + d - a - c) / (4 * size[1])
    if (Math.hypot(riseX, riseZ) > 0.3 || Math.abs(a + d - b - c) > 0.1) return
    const y = (a + b + c + d) * 0.25 - Math.abs(a + d - b - c) * 0.25 - 0.008
    const up = new T.Vector3(0, 1, 0),
      normal = new T.Vector3(-riseX, 1, -riseZ).normalize()
    return new T.Matrix4()
      .makeRotationY(yaw)
      .multiply(
        new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(up, normal)),
      )
      .setPosition(x, y, z)
  }
}

function obstacles(city, records, p) {
  const near = (x, z, r) => Math.abs(x - p.x) < r && Math.abs(z - p.z) < r
  const dots = (city.trees || []).filter((t) => near(t.x, t.z, 268)).map((t) => [t.x, t.z, 0.3])
  const walls = []
  for (const list of [city.buildings, records?.additionalBuildings])
    for (const b of list || [])
      if (!(b.base > 1.6) && b.outline?.length && near(...b.outline[0], 520)) walls.push(b.outline)
  return ({ x, z }, radius) => {
    if (dots.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < (r + radius) ** 2)) return true
    for (const ring of walls) {
      let inside = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = ring[j],
          [c, d] = ring[i]
        const dx = c - a,
          dz = d - b
        const f = Math.min(1, Math.max(0, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)))
        if ((a + dx * f - x) ** 2 + (b + dz * f - z) ** 2 < (radius + 0.12) ** 2) return true
        if (b > z !== d > z && x < a + ((z - b) * dx) / dz) inside = !inside
      }
      if (inside) return true
    }
    dots.push([x, z, radius])
    return false
  }
}
const furnitureMaterials = new WeakMap()
export function addFurniture(group, city, rows, p, roadPoints, context = {}) {
  const release = (reuse = false) => {
    if (!reuse) {
      if (art && furnitureMaterials.has(group)) {
        for (const geometry of Object.values(art.meshes)) geometry.dispose()
        const { map, normalMap, roughnessMap } = art.material
        for (const texture of [map, normalMap, roughnessMap]) texture.dispose()
        art.material.dispose()
      }
      furnitureMaterials.get(group)?.dispose()
      furnitureMaterials.delete(group)
    }
  }
  if (!city || !rows?.length) return release
  const support = supports(group, context)
  const blocked = obstacles(city, context.records, p)
  const batches = new Map(),
    country = city.id.split('/')[0]
  for (const row of rows) {
    if ((row.x - p.x) ** 2 + (row.z - p.z) ** 2 > 265 ** 2) continue
    const nearest = closestSegment(row, roadPoints)
    const radius =
      row.kind === 'bench'
        ? 0.92
        : row.kind === 'planter'
          ? 0.73
          : row.kind === 'bollard'
            ? 0.17
            : row.kind === 'rack'
              ? 0.47
              : 0.43
    if (!nearest || nearest.gap < radius || nearest.gap > 48) continue
    const ground = city.ground(row.x, row.z)
    if (!Number.isFinite(ground)) continue
    let kind = row.kind
    if (kind === 'bench' && !row.back) kind = 'seat'
    if (kind === 'mail') {
      if (['wall', 'lamp'].includes(row.shape)) continue
      if (country === 'gb' || country === 'ie' || (row.shape === 'pillar' && country !== 'us'))
        kind = 'pillar'
    }
    const yaw = row.bearing == null ? nearest.angle : Math.PI - (row.bearing * Math.PI) / 180
    const transform = support(row, kind, yaw, ground)
    if (
      !transform ||
      context.clearance?.point(row.x, row.z, transform.elements[13], radius, 1.45) ||
      blocked(row, radius)
    )
      continue
    const tint =
      paint[row.paint] ??
      (/^#[a-f0-9]{6}$/i.test(row.paint)
        ? row.paint
        : row.kind === 'hydrant'
          ? 0xab392d
          : (postColors[country] ?? 0x5a5962))
    const key = kind + '/' + tint
    if (!batches.has(key)) batches.set(key, { kind, tint, items: [] })
    batches.get(key).items.push({ transform, id: row.id })
  }
  const material =
    furnitureMaterials.get(group) ??
    new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.22, roughness: 0.58 })
  furnitureMaterials.set(group, material)
  const objects = []
  for (const { kind, tint, items } of batches.values()) {
    const model = art?.meshes[kind]
    const mesh = new T.InstancedMesh(
      model ?? geometry(kind, tint),
      model ? art.material : material,
      items.length,
    )
    mesh.userData.osmIds = items.map((item) => item.id)
    items.forEach(({ transform: matrix }, i) => {
      mesh.setMatrixAt(i, matrix)
      if (model && kind === 'hydrant') mesh.setColorAt(i, new T.Color(tint))
    })
    mesh.name = 'OSM · ' + kind
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    objects.push(mesh)
  }
  return (reuse = false) => {
    for (const mesh of objects) {
      mesh.removeFromParent()
      mesh.dispose()
      if (mesh.material === material) mesh.geometry.dispose()
    }
    release(reuse)
  }
}
