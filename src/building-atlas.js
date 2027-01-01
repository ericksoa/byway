// Spatially bounded public observations. The catalog carries only bounding
// boxes. No photo or geometry request is sent to an external service.
import { buildRelief, validRelief } from './photo-relief.js'
import clipping from 'polygon-clipping'
import { projector } from './storefronts.js'
import { Color } from 'three'
const root = '/geography/'
const active = new Map()
let index
const load = async (path) => {
  const response = await fetch(root + path, { signal: AbortSignal.timeout(5500) })
  if (!response.ok) throw Error('Building data unavailable')
  return response.json()
}
const absArea = (ring) =>
  Math.abs(
    ring.reduce((s, [x, y], i) => {
      const [u, v] = ring[(i + 1) % ring.length]
      return s + x * v - y * u
    }, 0) / 2,
  )
function intersecting(a, b) {
  try {
    return clipping.intersection([a], [b]).reduce((n, poly) => n + absArea(poly[0]), 0)
  } catch {
    return Infinity
  }
}
export function nearbyChunks(catalog, [lat, lon], r) {
  const dy = r / 111320,
    dx = dy / Math.max(0.01, Math.cos((lat * Math.PI) / 180))
  return catalog.chunks.filter(
    ({ bbox: [w, s, e, n], key }) =>
      /^16\/\d{1,5}\/\d{1,5}$/.test(key) &&
      e >= lon - dx &&
      w <= lon + dx &&
      s <= lat + dy &&
      n >= lat - dy,
  )
}
function packet(key) {
  if (!active.has(key)) {
    if (active.size >= 20) active.delete(active.keys().next().value)
    active.set(
      key,
      Promise.all([load(key + '/buildings.geojson'), load(key + '/sources.json')])
        .then(([geo, media]) => ({ key, media, features: geo.features }))
        .catch(() => {
          active.delete(key)
          return null
        }),
    )
  }
  return active.get(key)
}
export async function withBuildings(city) {
  try {
    const catalog = await (index ??= load('index.json').catch(() => {
      index = null
      return null
    }))
    if (catalog?.version !== 1) return city
    const matches = nearbyChunks(catalog, city.center, city.reach || 1500)
    const sites = nearbyChunks({ chunks: catalog.facilities || [] }, city.center, city.reach || 1500)
    for (const site of sites) {
      const data = await load(site.key + '/facilities.json').catch(() => null)
      if (data) city = installFacilities(city, data)
    }
    if (!matches.length) return city
    const data = await Promise.all(matches.map((m) => packet(m.key)))
    return installBuildings(city, data.filter(Boolean))
  } catch {
    return city
  }
}
export function installFacilities(city, { buildings, coveredWays, sources }) {
  const map = city.buildings.map((b) =>
    Object.hasOwn(buildings, b.id) ? { ...b, facility: buildings[b.id] } : b,
  )
  if (!map.some((b) => b.facility)) return city
  const media = Object.values(sources).map((m) => ({
    name: m.title,
    author: m.author,
    license: m.license,
    licenseUrl: m.licenseURL,
    url: m.sourceURL,
  }))
  return {
    ...city,
    buildings: map,
    sources: [...(city.sources || []), ...Object.values(buildings), ...media],
    coveredWays: new Set([...(city.coveredWays || []), ...coveredWays]),
  }
}

function photo(key, media, obs) {
  const m = media[obs.source]
  if (!m || !/^[a-z0-9-]+\.jpg$/.test(m.file)) return
  const [width, height] = m.size
  const uv = obs.quad?.map(([x, y]) => [x / width, y / height])
  return {
    ...obs,
    uv,
    source: {
      title: m.title,
      author: m.author,
      url: m.sourceURL,
      license: m.license,
      licenseUrl: m.licenseURL,
      date: m.date,
    },
    image: root + key + '/' + m.file,
  }
}
// A wall can consist of several nearly collinear OSM edges. Preserve the
// photographed left-to-right order, including on reversed winding rings.
export function wallSpans(outline, wall, bay = false) {
  const [[x, z], [u, v]] = wall,
    dx = u - x,
    dz = v - z,
    length = Math.hypot(dx, dz)
  if (length < 0.9) return []
  const start = outline.findIndex(([a, b]) => Math.hypot(a - x, b - z) < 0.15)
  if (start < 0) return []
  const count = outline.length
  for (const sign of [1, -1]) {
    const result = []
    let pos = start,
      last = 0
    for (let n = 0; n < count - 1; n++) {
      const i = (pos + sign + count) % count
      const [a, b] = outline[i]
      const t = ((a - x) * dx + (b - z) * dz) / (length * length)
      if (
        t <= last ||
        t > 1.01 ||
        Math.abs((a - x) * dz - (b - z) * dx) / length >
          (bay ? Math.min(1.2, 0.18 * length) : Math.min(1.1, 0.09 * length))
      )
        break
      result.push({
        edge: sign === 1 ? pos : i,
        start: sign === 1 ? last : t,
        end: sign === 1 ? t : last,
      })
      if (Math.hypot(a - u, b - v) < 0.15) return result
      pos = i
      last = t
    }
  }
  return []
}
export function installBuildings(city, packets) {
  const buildings = [...city.buildings],
    photoWindows = {},
    observedCurbs = [],
    observations = []
  const geo = (p) => city.project(p[1], p[0])
  for (const { key, media, features } of packets)
    for (const feature of features) {
      const p = feature.properties,
        id = feature.id
      if (p.placement === 'inferred') continue
      const outline = feature.geometry.coordinates[0].slice(0, -1).map(geo)
      if (!outline.length || !p.observations.length) continue
      const [x, z] = outline[0]
      const faces = p.observations.map((o) => photo(key, media, o)).filter(Boolean)
      if (!faces.length) continue
      // Use one stable crop per source image across every building in its
      // tile, even if a handoff clips out one of the neighboring façades.
      for (const f of faces) {
        if (f.use !== 'texture') continue
        const key = 'store:' + f.image
        photoWindows[key] = photoWindow(f, photoWindows[key])
      }
      const record = {
        id,
        key,
        name: p.name,
        address: p.address,
        osm: 'https://www.openstreetmap.org/way/' + p.way,
        height: p.height,
        heightSource: p.heightSource,
        levels: p.levels,
        location: feature.geometry.coordinates[0][0],
        photos: faces.map((f) => f.source),
      }
      if (city.models?.some((m) => m.id === id)) {
        const model = faces.find((o) => o.use === 'model')
        if (model) observations.push({ ...record, shape: model.shape })
        continue
      }
      const area = absArea(outline)
      if (area < 4 || area > 55000) continue
      const radius = Math.max(...outline.map(([u, v]) => Math.hypot(u - x, v - z)))
      const replace = []
      let ambiguous = false
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i]
        if (b.id === id && b.survey) {
          ambiguous = true
          break
        }
        if (
          !b.outline.length ||
          Math.abs(b.outline[0][0] - x) > radius + 420 ||
          Math.abs(b.outline[0][1] - z) > radius + 420
        )
          continue
        if (!b.outline.some(([u, v]) => Math.hypot(u - x, v - z) < radius + 180)) continue
        const overlap = intersecting(outline, b.outline)
        if (overlap < 0.4) continue
        const original = absArea(b.outline)
        // Tile outlines are sometimes clipped at a seam. Only replace pieces
        // belonging to this footprint. Leave detailed or ambiguous maps alone.
        const same = overlap >= Math.min(original, area) * 0.8 && overlap >= original * 0.74
        if (!Number.isFinite(overlap) || b.base > 0 || b.tapers || b.survey) {
          if (overlap > Math.min(original, area) * 0.16) {
            ambiguous = true
            break
          }
        } else if ((b.id === id || (p.relation && b.id === 'r' + p.relation) || city.tiled) && same)
          replace.push(i)
        else if (overlap > Math.min(original, area) * 0.13) {
          ambiguous = true
          break
        }
      }
      if (ambiguous) continue
      const walls = {}
      for (const o of faces) {
        if (o.use !== 'texture') continue
        const wall = o.wall.map(geo)
        const spans = wallSpans(outline, wall, o.shape === 'bay')
        for (const segment of spans) walls[segment.edge] = { ...o, ...segment, wall }
      }
      if (!Object.keys(walls).length && !faces.some((o) => o.use === 'reference')) continue
      const candidate = {
        id,
        outline,
        base: 0,
        height: p.height,
        color: p.wallColor,
        roofShape: 'flat',
        survey: { name: p.name, levels: p.levels, trim: p.trimColor, walls, shell: p.shell },
      }
      if (!city.tiled && replace.length > 1) continue
      if (replace.length) {
        // A verified multipolygon outer way may replace its parent in the
        // city catalog. Retain the exact original key for indexed tenants.
        if (!city.tiled) candidate.survey.catalogId = buildings[replace[0]].id
        buildings[replace[0]] = candidate
        for (const index of replace.slice(1).reverse()) buildings.splice(index, 1)
      } else buildings.push(candidate)
      for (const { curb, source, wall } of Object.values(walls)) {
        if (
          curb?.orientation !== 'parallel' ||
          curb.evidence !== 'photo' ||
          observedCurbs.some((c) => c.wall === wall)
        )
          continue
        observedCurbs.push({ way: curb.way, wall, building: id, source })
      }
      observations.push({
        ...record,
        walls: Object.keys(walls).length,
        facades: [
          ...new Set(
            Object.values(walls)
              .filter((f) => f.relief)
              .map((f) => f.id),
          ),
        ],
      })
    }
  return {
    ...city,
    buildings,
    observations,
    observedCurbs,
    photoWindows,
    baseBuildingCount: city.buildings.length,
  }
}

// For an equirectangular photograph, a straight line on a wall projects to
// a curve. Rectify in a local tangent plane, then project the mesh vertices
// back into the original panorama. No new pixels, letterforms or logos.
export function wallProjector({ uv, projection }) {
  if (projection !== 'panorama') return projector(uv)
  const tau = Math.PI * 2,
    mid = uv.reduce((s, [u]) => s + u / 4, 0)
  const plane = uv.map(([u, v]) => {
    const az = (u - mid) * tau
    return [Math.tan(az), Math.tan((v - 0.5) * Math.PI) / Math.cos(az)]
  })
  const project = projector(plane)
  return (u, v) => {
    const [x, y] = project(u, v)
    return [mid + Math.atan(x) / tau, 0.5 - Math.atan((1 - y) / Math.hypot(1, x)) / Math.PI]
  }
}

// In UV space the image origin is bottom left. A spherical projection's
// extrema can fall between corners, so trace each edge with a padded guard.
export function photoWindow(face, previous = [1, 1, 0, 0]) {
  const project = wallProjector(face)
  let [left, low, right, high] = previous
  const pad = 1 / 128
  const put = (u, v) => {
    const [x, y] = project(u, v)
    left = Math.min(left, x - pad)
    right = Math.max(right, x + pad)
    low = Math.min(low, y - pad)
    high = Math.max(high, y + pad)
  }
  const count = face.projection === 'panorama' ? 48 : 1
  for (let i = 0; i <= count; i++) {
    const t = i / count
    put(t, 0)
    put(t, 1)
    put(0, t)
    put(1, t)
  }
  return [Math.max(0, left), Math.max(0, low), Math.min(1, right), Math.min(1, high)]
}

const light = [1, 1, 1]
export function photographedWall({
  face,
  pt,
  width,
  y1,
  y2,
  bottom,
  top,
  shell,
  edges,
  realSurface,
  trim,
  tint,
}) {
  const mapping = wallProjector(face)
  const depth = face.shape === 'bay' ? 0.44 : face.shape === 'theatre' ? 0.3 : 0.115
  const batch = realSurface(face)
  if (validRelief(face.relief)) {
    buildRelief({ face, pt, width, y1, y2, bottom, top, shell, edges, trim, tint }, batch, mapping)
    return
  }
  const accent = new Color(trim).toArray()
  const ledge = (t, h, o) => pt(t, h, o)
  const at = (u, v) => {
    const t = face.start + (face.end - face.start) * u
    const foot = y1 + (y2 - y1) * u - 0.06
    const arch =
      face.shape === 'bay'
        ? Math.min(1, t * 6, (1 - t) * 6)
        : face.shape === 'theatre'
          ? Math.min(1, Math.max(0, Math.min(t - 0.2, 0.8 - t) * 25))
          : face.shape === 'hotel'
            ? Math.max(0, Math.min(1, (Math.abs(t - 0.5) - 0.26) * 20))
            : 0
    return pt(u, top + (foot - top) * v, 0.055 + depth * arch)
  }
  shell.quad(pt(0, bottom), pt(1, bottom), pt(1, top), pt(0, top), width / 4, (top - bottom) / 4, tint)
  const put = (u, v) =>
    batch.vertex(at(u, v), ...mapping(face.start + (face.end - face.start) * u, v), light)
  const nx = Math.min(42, Math.ceil(width * 1.1) + 6),
    ny = Math.min(32, Math.ceil((top - bottom) * 1.1) + 4)
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const l = i / nx,
        r = (i + 1) / nx,
        a = j / ny,
        b = (j + 1) / ny
      put(l, a)
      put(l, b)
      put(r, b)
      put(r, b)
      put(r, a)
      put(l, a)
    }
  // Recessed film edge, drip flashing and a thin raised coping. Keep these
  // details within the setback even when the footprint is narrow.
  const cornice = (h, rise, out) => {
    edges.quad(
      ledge(0, h, out),
      ledge(1, h, out),
      ledge(1, h + rise, out),
      ledge(0, h + rise, out),
      1,
      1,
      accent,
    )
    for (const y of [h, h + rise])
      edges.quad(
        ledge(0, y, 0.012),
        ledge(1, y, 0.012),
        ledge(1, y, out),
        ledge(0, y, out),
        1,
        1,
        accent,
      )
  }
  cornice(top - 0.14, 0.17, depth + 0.16)
  if (face.role === 'front' && face.shape !== 'theatre' && top - Math.max(y1, y2) > 6) {
    const canopy = face.shape === 'hotel' || face.shape === 'bay' || face.relief?.awning
    if (canopy) cornice(Math.max(y1, y2) + 3.24, 0.12, 0.81)
  }
}

// Only use measured data from a surviving part of the original wall. Joining
// a curved front or cutting a building can split an edge into small pieces.
export function retainedWall(original, b, i) {
  if (!original.survey) return
  if (b.outline === original.outline) return b.survey.walls[i]
  const a = b.outline[i],
    e = b.outline[(i + 1) % b.outline.length]
  for (const [index, f] of Object.entries(original.survey.walls)) {
    const n = Number(index),
      [x, z] = original.outline[n],
      [u, v] = original.outline[(n + 1) % original.outline.length]
    const length = Math.hypot(u - x, v - z),
      dx = (u - x) / length,
      dz = (v - z) / length
    const along = ([px, pz]) => ((px - x) * dx + (pz - z) * dz) / length
    const side = ([px, pz]) => (px - x) * dz - (pz - z) * dx
    const aT = along(a),
      bT = along(e)
    if (
      Math.min(aT, bT) < -0.006 ||
      Math.max(aT, bT) > 1.006 ||
      Math.max(Math.abs(side(a)), Math.abs(side(e))) > 0.32 ||
      Math.abs(side(a) - side(e)) > 0.08
    )
      continue
    const at = (t) => Math.max(0, Math.min(1, f.start + (f.end - f.start) * t))
    return { ...f, start: at(aT), end: at(bT) }
  }
}
let contextIndex
export async function localContext(city) {
  if (!city.tiled) return city
  try {
    const catalog = await (contextIndex ??= load('context.json').catch(() => {
      contextIndex = null
      return null
    }))
    if (catalog?.version !== 1) return city
    const chunks = nearbyChunks(catalog, city.center, 1350)
    if (!chunks.length) return city
    const layers = await Promise.all(
      chunks.map(({ key }) => {
        const name = key + '/context.geojson'
        if (!active.has(name)) {
          if (active.size >= 20) active.delete(active.keys().next().value)
          active.set(
            name,
            load(name).catch(() => {
              active.delete(name)
              return null
            }),
          )
        }
        return active.get(name)
      }),
    )
    return applyContext(city, layers.filter(Boolean))
  } catch {
    return city
  }
}
// Keep OSM place matching and footprint IDs intact. Require a strong
// *bidirectional* overlap to transfer height from a different survey.
// Do not substitute the tallest neighbor or guess across parcel lines.
export function applyContext(city, layers) {
  const grid = new Map(),
    trees = [...city.trees],
    objects = [],
    sources = new Map()
  const xy = ([x, y]) => city.project(y, x)
  function cells(ring, fn) {
    const x = ring.map((v) => v[0]),
      z = ring.map((v) => v[1])
    const lowX = Math.floor(Math.min(...x) / 26),
      highX = Math.floor(Math.max(...x) / 26)
    const lowZ = Math.floor(Math.min(...z) / 26),
      highZ = Math.floor(Math.max(...z) / 26)
    if (highX - lowX > 26 || highZ - lowZ > 26) return
    for (let i = lowX; i <= highX; i++) for (let j = lowZ; j <= highZ; j++) fn(i * 65536 + j)
  }
  for (const layer of layers)
    for (const { id, geometry, properties: p } of layer.features) {
      const point = geometry.type === 'Point'
      const [x, z] = xy(point ? geometry.coordinates : geometry.coordinates[0][0])
      if (Math.abs(x) > 1450 || Math.abs(z) > 1450) continue
      sources.set(p.source, layer.sources[p.source])
      if (point && p.kind) {
        const [lon, lat] = geometry.coordinates
        objects.push({ id, lat, lon, ...p })
        continue
      }
      if (point) {
        if (!trees.some((t) => Math.hypot(x - t.x, z - t.z) < 1.2))
          trees.push({ x, z, shape: 1, height: p.height || 7 + (Number(id.slice(1)) % 6), source: id })
        continue
      }
      const outline = geometry.coordinates[0].slice(0, -1).map(xy)
      const b = { id, outline, area: absArea(outline), ...p }
      cells(outline, (k) => {
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push(b)
      })
    }
  let matches = 0
  const buildings = city.buildings.map((b) => {
    if (b.base || b.survey || !String(b.id).startsWith('tile-')) return b
    const area = absArea(b.outline)
    if (area < 8) return b
    const candidates = new Set()
    cells(b.outline, (k) => {
      for (const candidate of grid.get(k) || []) candidates.add(candidate)
    })
    let chosen
    for (const c of candidates) {
      if (c.area < area * 0.6 || area < c.area * 0.6) continue
      const common = intersecting(c.outline, b.outline)
      if (!Number.isFinite(common) || common < 0.66 * Math.max(c.area, area)) continue
      if (chosen) return b
      chosen = c
    }
    if (!chosen) return b
    if (chosen.use || chosen.material || chosen.color) {
      b = {
        ...b,
        facadeTags: {
          use: chosen.use,
          material: chosen.material,
          color: chosen.color,
          sourceId: chosen.id,
        },
      }
    }
    if (!chosen.height && !chosen.levels) return b
    matches++
    const rise = chosen.rise && b.outline.length <= 10 ? Math.min(chosen.rise, chosen.height * 0.45) : 0
    const height = chosen.height || chosen.levels * 3.35
    return {
      ...b,
      height: height + rise,
      estimatedHeight: !chosen.height,
      rise,
      roofShape: rise ? 3 : undefined,
      roofColor: rise ? '#575968' : undefined,
      context: { id: chosen.id, levels: chosen.levels, source: chosen.source },
    }
  })
  return {
    ...city,
    trees,
    buildings,
    sources: [...(city.sources || []), ...sources.values()],
    streetObjects: objects,
    contextStats: { matches, trees: trees.length - city.trees.length, objects: objects.length },
  }
}
