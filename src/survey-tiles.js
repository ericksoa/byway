// Textured building survey data from MLIT Project PLATEAU.
// The terms, source catalog and transformations are documented in
// /survey/sources.html. Terrain, road, signs and water are left to Byway.
import * as T from 'three'
import clip from 'polygon-clipping'

const rad = Math.PI / 180
const origin = 'https://assets.cms.plateau.reearth.io/'
const maxRadius = 245,
  budget = 8
let catalog
const loadIndex = () =>
  (catalog ??= fetch('/survey/index.json')
    .then((r) => r.json())
    .then((r) => r.items)
    .catch(() => {
      catalog = null
      return []
    }))

function distance([w, s, e, n], lon, lat) {
  const x = Math.max(w - lon, 0, lon - e) * Math.cos(lat * rad)
  return Math.hypot(x, Math.max(s - lat, 0, lat - n)) * 111320
}

// Some municipal rectangles overlap. Only fetch the closest actual leaves,
// regardless of which municipality the selected start point belongs to.
export function leaves(dataset, root, lon, lat) {
  const candidates = []
  function visit(node) {
    if (!node.boundingVolume?.region || node.transform) return
    const bounds = node.boundingVolume.region.slice(0, 4).map((v) => v / rad)
    const gap = distance(bounds, lon, lat)
    if (gap > maxRadius) return
    if (node.children?.length) {
      for (const child of node.children) visit(child)
      return
    }
    const uri = node.content?.uri || node.content?.url
    if (!uri?.endsWith('.b3dm')) return
    const url = new URL(uri, dataset.url).href
    if (!url.startsWith(origin)) return
    candidates.push({ dataset, url, gap, bounds })
  }
  visit(root)
  return candidates.sort((a, b) => a.gap - b.gap)
}

// The glTF's RTC center is in ECEF meters. The embedded vertex offsets
// are glTF Y-up; undo that convention before rotating into east, up, south.
// Curvature over a single leaf is negligible; the center itself uses WGS84.
export function localMatrix(city, center) {
  const [x, y, z] = center,
    a = 6378137,
    e2 = 0.0066943799901413165
  const lon = Math.atan2(y, x),
    radius = Math.hypot(x, y)
  let lat = Math.atan2(z, radius * (1 - e2))
  for (let i = 0; i < 5; i++) {
    const N = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2)
    lat = Math.atan2(z + e2 * N * Math.sin(lat), radius)
  }
  const sin = Math.sin(lat),
    cos = Math.cos(lat),
    u = Math.sin(lon),
    v = Math.cos(lon)
  const [cx, cz] = city.project(lat / rad, lon / rad)
  const northRadius = (a * (1 - e2)) / (1 - e2 * sin * sin) ** 1.5
  const east = (city.project(lat / rad, lon / rad + 0.0001)[0] - cx) / (0.0001 * rad * radius)
  const north = (city.project(lat / rad - 0.0001, lon / rad)[1] - cz) / (0.0001 * rad * northRadius)
  return new T.Matrix4().set(
    -u * east,
    0,
    -v * east,
    cx,
    cos * v,
    sin,
    -cos * u,
    0,
    sin * v * north,
    -cos * north,
    -sin * u * north,
    cz,
    0,
    0,
    0,
    1,
  )
}

export function unwrapTile(buffer) {
  const bytes = new DataView(buffer)
  const at = (offset) => bytes.getUint32(offset, true)
  if (buffer.byteLength < 48 || at(0) !== 0x6d643362 || at(4) !== 1 || at(8) !== buffer.byteLength)
    throw Error('Invalid B3DM')
  const start = 28 + at(12) + at(16),
    g = start + at(20) + at(24)
  if (
    g + 20 > buffer.byteLength ||
    at(g) !== 0x46546c67 ||
    at(g + 4) !== 2 ||
    g + at(g + 8) !== buffer.byteLength
  )
    throw Error('Invalid GLB')
  function json(i, n) {
    if (i + n > buffer.byteLength) throw Error('Invalid tile metadata')
    return JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, i, n)).replace(/\0+$/, ''))
  }
  const meta = json(start, at(20)),
    manifest = json(g + 20, at(g + 12))
  const center = manifest.extensions?.CESIUM_RTC?.center
  if (center?.length !== 3 || !center.every(Number.isFinite) || !Array.isArray(meta.gml_id))
    throw Error('Missing RTC or feature IDs')
  if ([...manifest.buffers, ...(manifest.images || [])].some((entry) => entry.uri))
    throw Error('External tile dependency')
  return { meta, center, glb: buffer.slice(g) }
}

function hull(ring) {
  const pts = ring.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  function half(list) {
    const chain = []
    for (const p of list) {
      while (chain.length >= 2) {
        const a = chain.at(-2),
          b = chain.at(-1)
        if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break
        chain.pop()
      }
      chain.push(p)
    }
    chain.pop()
    return chain
  }
  return half(pts).concat(half(pts.reverse()))
}
const area = (ring) => Math.abs(T.ShapeUtils.area(ring.map((p) => new T.Vector2(...p))))

// Suppress a fallback footprint only where a matching physical building is
// present. Never remove the entire city tile or every anonymous building.
function associate(item, buildings) {
  const box = item.box,
    shape = hull(item.points)
  const size = area(shape)
  if (shape.length < 3 || size < 5) return false
  for (const b of buildings) {
    if (b.right < box.min.x || b.left > box.max.x || b.north > box.max.z || b.south < box.min.z) continue
    let common = 0
    try {
      for (const [ring] of clip.intersection([shape], [b.outline])) common += area(ring)
    } catch {
      return false
    }
    if (common < Math.max(1.5, 0.035 * Math.min(b.area, size))) continue
    if (!b.id || common / b.area < 0.39) return false
    item.group.userData.skip.add(b.id)
  }
  return true
}
function nearby(city, lon, lat) {
  const [x, z] = city.project(lat, lon)
  const items = []
  for (const b of city.buildings) {
    const ring = b.outline
    if (!ring?.length || Math.hypot(x - ring[0][0], z - ring[0][1]) > 700) continue
    const xs = ring.map((p) => p[0]),
      zs = ring.map((p) => p[1])
    items.push({
      id: b.id,
      outline: ring,
      area: area(ring),
      left: Math.min(...xs),
      right: Math.max(...xs),
      north: Math.min(...zs),
      south: Math.max(...zs),
    })
  }
  return items
}

async function decode(buffer, city, loader, record, candidates) {
  const { meta, center, glb } = unwrapTile(buffer)
  const toScene = localMatrix(city, center)
  const { scene } = await loader.parseAsync(glb, '')
  const groups = new Map(),
    materials = new Set(),
    textures = new Set()
  scene.updateMatrixWorld(true)
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return
    const { geometry: g, material } = mesh
    materials.add(material)
    if (material.map) textures.add(material.map)
    const { position, uv, _batchid } = g.attributes
    if (!_batchid || !position) {
      g.dispose()
      return
    }
    const index = g.index
    const matrix = toScene.clone().multiply(mesh.matrixWorld)
    const p = new T.Vector3()
    const batches = new Map()
    for (let j = 0; j < (index?.count || position.count); j += 3) {
      const batch = _batchid.getX(index ? index.getX(j) : j)
      const id = meta.gml_id[batch]
      if (!id) continue
      if (!groups.has(id)) {
        const group = new T.Group()
        group.name = meta['gml:name']?.[batch] || id
        group.userData = { skip: new Set(), feature: id, source: record.url }
        groups.set(id, { group, box: new T.Box3(), points: [], textured: false })
      }
      const item = groups.get(id)
      if (!batches.has(id)) batches.set(id, { positions: [], uv: [], colors: [] })
      const attrs = batches.get(id)
      for (let k = 0; k < 3; k++) {
        const i = index ? index.getX(j + k) : j + k
        p.fromBufferAttribute(position, i).applyMatrix4(matrix)
        item.box.expandByPoint(p)
        item.points.push([p.x, p.z])
        attrs.positions.push(p.x, p.y, p.z)
        if (uv) attrs.uv.push(uv.getX(i), uv.getY(i))
        const c = g.attributes.color
        if (c) attrs.colors.push(c.getX(i), c.getY(i), c.getZ(i))
      }
      if (uv && material.map) item.textured = true
    }
    g.dispose()
    material.side = T.DoubleSide
    // Most surveys already include ambient occlusion and baked shadows.
    material.metalness = 0.03
    material.roughness = 0.84
    if (material.map) {
      material.map.anisotropy = 8
      material.emissiveMap = material.map
      material.emissive.set(0xffffff)
      material.emissiveIntensity = 0.055
    }
    for (const [id, attrs] of batches) {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(attrs.positions, 3))
      if (attrs.uv.length) geo.setAttribute('uv', new T.Float32BufferAttribute(attrs.uv, 2))
      if (attrs.colors.length) geo.setAttribute('color', new T.Float32BufferAttribute(attrs.colors, 3))
      geo.computeVertexNormals()
      const piece = new T.Mesh(geo, material)
      piece.castShadow = piece.receiveShadow = true
      groups.get(id).group.add(piece)
    }
  })
  const models = []
  for (const item of groups.values()) {
    const center = item.box.getCenter(new T.Vector3()),
      span = item.box.getSize(new T.Vector3())
    if (
      !item.textured ||
      span.y < 2 ||
      span.y > 650 ||
      Math.max(span.x, span.z) > 450 ||
      !associate(item, candidates)
    ) {
      for (const m of item.group.children) m.geometry.dispose()
      continue
    }
    // Anchor the lowest survey vertex to the local terrain, retaining
    // relative heights. MLIT ellipsoid and road DEM datums differ.
    item.group.position.y = city.ground(center.x, center.z) - item.box.min.y - 0.24
    item.group.userData.center = [center.x, center.z]
    models.push(item.group)
  }
  for (const t of textures) {
    const src = t.image
    // Keep close-up street imagery sharper, without uploading the raw 4K
    // atlas for every neighboring block. Far buildings retain source UVs.
    const edge = record.gap < 40 ? 2048 : 1280
    const scale = Math.min(1, edge / Math.max(src.width, src.height))
    if (scale < 1) {
      const copy = await createImageBitmap(src, {
        resizeWidth: Math.round(src.width * scale),
        resizeHeight: Math.round(src.height * scale),
        resizeQuality: 'high',
      })
      src.close?.()
      t.image = copy
      t.needsUpdate = true
    }
  }
  return {
    models,
    dispose() {
      for (const g of models) {
        g.removeFromParent()
        for (const m of g.children) m.geometry.dispose()
      }
      for (const m of materials) m.dispose()
      for (const t of textures) {
        t.dispose()
        t.image.close?.()
      }
    },
  }
}

export function surveyTiles(city, { lat, lon, changed = () => {} }) {
  const group = new T.Group(),
    skip = new Set(),
    credits = []
  group.name = 'MLIT PLATEAU'
  const loaded = new Map(),
    roots = new Map(),
    failed = new Set()
  const controller = new AbortController()
  let stopped = false,
    index,
    loader,
    draco,
    last,
    clearance,
    pending,
    loading = false
  async function request(url) {
    if (!url.startsWith(origin)) throw Error('Unrecognized survey origin')
    const res = await fetch(url, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(16000)]),
    })
    if (!res.ok) throw Error('Survey data unavailable')
    return res
  }
  function applyClearance(next) {
    clearance = next
    const nextSkip = new Set(),
      ids = new Set()
    for (const model of group.children) {
      const key = model.userData.feature
      model.visible =
        ids.size < 80 && !ids.has(key) && !model.children.some((mesh) => clearance?.landmark(mesh))
      if (!model.visible) continue
      ids.add(key)
      for (const id of model.userData.skip) nextSkip.add(id)
    }
    const different = nextSkip.size !== skip.size || [...nextSkip].some((id) => !skip.has(id))
    skip.clear()
    for (const id of nextSkip) skip.add(id)
    return different
  }
  async function refresh(x, y) {
    if (stopped) return
    const matches = index.filter((d) => distance(d.bounds, x, y) < maxRadius)
    const near = []
    await Promise.all(
      matches.map(async (d) => {
        if (!roots.has(d.id))
          roots.set(
            d.id,
            request(d.url)
              .then((r) => r.json())
              .catch(() => null),
          )
        const doc = await roots.get(d.id)
        if (doc?.root) near.push(...leaves(d, doc.root, x, y))
      }),
    )
    if (stopped) return
    const candidates = near.sort((a, b) => a.gap - b.gap).slice(0, budget)
    const desired = new Set(candidates.map((t) => t.url))
    const staged = new Map()
    let altered = false
    const queue = candidates.filter((t) => !loaded.has(t.url) && !failed.has(t.url))
    const footprints = queue.length ? nearby(city, x, y) : []
    async function download() {
      while (queue.length && !stopped && !pending) {
        const entry = queue.shift()
        try {
          const res = await request(entry.url)
          if (Number(res.headers.get('Content-Length')) > 9000000) throw Error('Oversized survey tile')
          const buffer = await res.arrayBuffer()
          if (buffer.byteLength > 9000000 || stopped) continue
          const tile = await decode(buffer, city, loader, entry, footprints)
          if (stopped) {
            tile.dispose()
            continue
          }
          staged.set(entry.url, tile)
        } catch {
          failed.add(entry.url)
        }
      }
    }
    await Promise.all([download(), download()])
    if (stopped || pending) {
      for (const tile of staged.values()) tile.dispose()
      return
    }
    // Commit a complete neighborhood at once. Keep the previous one
    // available until its replacement has decoded.
    for (const [url, tile] of loaded) {
      if (desired.has(url)) continue
      tile.dispose()
      loaded.delete(url)
      altered = true
    }
    credits.length = 0
    for (const entry of candidates) {
      const tile = staged.get(entry.url)
      if (tile) {
        loaded.set(entry.url, tile)
        for (const model of tile.models) group.add(model)
        altered = true
      }
      if (loaded.get(entry.url)?.models.length) {
        const credit = 'MLIT PLATEAU · ' + entry.dataset.name + ' ' + entry.dataset.year + ' · adapted'
        if (!credits.includes(credit)) credits.push(credit)
      }
    }
    if (altered) {
      group.children.sort((a, b) => {
        const offset = (m) => Math.hypot(m.userData.center[0] - last[0], m.userData.center[1] - last[1])
        return offset(a) - offset(b)
      })
      applyClearance(clearance)
      changed()
    }
  }
  async function queue(x, y) {
    pending = [x, y]
    if (loading) return
    loading = true
    try {
      while (pending && !stopped) {
        const point = pending
        pending = null
        await refresh(...point)
      }
    } finally {
      loading = false
    }
  }
  return {
    group,
    skip,
    credits,
    applyClearance,
    async load() {
      if (lon < 120 || lon > 158 || lat < 15 || lat > 49 || stopped) return group
      index = await loadIndex()
      if (stopped || !index.some((d) => distance(d.bounds, lon, lat) < maxRadius)) return group
      const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/loaders/DRACOLoader.js'),
      ])
      if (stopped) return group
      draco = new DRACOLoader().setDecoderPath('/draco/').setWorkerLimit(2)
      loader = new GLTFLoader().setDRACOLoader(draco)
      loader.register(() => ({ name: 'CESIUM_RTC' }))
      last = city.project(lat, lon)
      await queue(lon, lat)
      return group
    },
    update(x, y) {
      if (stopped || !loader) return
      const next = city.project(y, x)
      if (Math.hypot(next[0] - last[0], next[1] - last[1]) < 105) return
      last = next
      queue(x, y).catch(() => {})
    },
    dispose() {
      stopped = true
      controller.abort()
      for (const tile of loaded.values()) tile.dispose()
      loaded.clear()
      roots.clear()
      skip.clear()
      group.removeFromParent()
      draco?.dispose()
    },
  }
}
