import { richardsonGrove } from './richardson-grove.js'
import { canopyLimit } from './coastal-plants.js'
import roofs from '../public/geography/roofs.json' with { type: 'json' }
import { corridorSurvey } from './corridor-survey.js'
import { surveyedBridges } from './offline-roads.js'
import { retiredTenant } from './retired-tenants.js'
// Public, spatially indexed field surveys. Load only the driver’s vicinity,
// even when the underlying catalog contains the whole city.
import { nearbyChunks } from './building-atlas.js'
import { matchBusinesses, sameTenant } from './businesses.js'
import { streetObject } from '../server/street-objects.mjs'
import { metrics } from './neighborhood.js'
import clip from 'polygon-clipping'

const packets = new Map()
let index
async function read(path) {
  const r = await fetch('/geography/' + path, { signal: AbortSignal.timeout(4500) })
  if (!r.ok) throw Error('Missing district data')
  return r.json()
}
export async function districtSurvey(lat, lon) {
  const [local, regional] = await Promise.all([localSurvey(lat, lon), corridorSurvey(lat, lon)])
  if (!local.length) return regional
  const cells = new Map(local.map((t) => [t.key, t]))
  for (const tile of regional) {
    const district = cells.get(tile.key)
    if (!district) cells.set(tile.key, tile)
    // Roads-only edge cells still have a district key. Keep their local
    // features, but avoid falling through to coarse base terrain under the
    // road when a matching corridor survey has the missing surface.
    else if (!district.ground)
      cells.set(tile.key, {
        ...tile,
        ...district,
        ground: tile.ground,
        cover: district.cover ?? tile.cover,
        trees: district.trees.length ? district.trees : tile.trees,
        buildings: district.buildings.length ? district.buildings : tile.buildings,
        barriers: district.barriers.length ? district.barriers : tile.barriers,
        sources: { ...district.sources, terrain: tile.sources.terrain },
      })
  }
  return [...cells.values()]
}

async function localSurvey(lat, lon) {
  const catalog = await (index ??= read('districts.json').catch(() => {
    index = null
    return null
  }))
  if (catalog?.version !== 1) return []
  const nearby = nearbyChunks(catalog, [lat, lon], 1240)
  return (
    await Promise.all(
      nearby.map(({ key, gateway: hasGateway }) => {
        if (!packets.has(key)) {
          if (packets.size >= 96) packets.delete(packets.keys().next().value)
          packets.set(
            key,
            Promise.all([
              read(key + '/district.json'),
              hasGateway ? read(key + '/gateway.json').catch(() => null) : null,
              roofs.tiles[key] ? read(key + '/roofs.json').catch(() => null) : null,
            ])
              .then(([row, gateway, homes]) => ({ ...row, gateway, homes }))
              .then((row) => {
                if (row.key !== key || row.version !== 1) throw Error('Invalid district')
                return row
              })
              .catch(() => {
                packets.delete(key)
                return null
              }),
          )
        }
        return packets.get(key)
      }),
    )
  ).filter(Boolean)
}

// Resample shared tile edges in the same metre frame as the road profile.
// A missing neighbor falls back to the base terrain rather than sea level.
const side = 64
const scale = 65536 / 360
function elevations(city, layers, cx, cz) {
  const grids = new Map(),
    covers = new Map(),
    habitats = new Map(),
    heights = new Map()
  for (const { key, ground, cover, habitat, canopyGrid } of layers) {
    if (ground?.length !== (side + 1) ** 2) continue
    const [, x, y] = key.split('/').map(Number)
    if (canopyGrid) heights.set(x * 65536 + y, atob(canopyGrid))
    if (habitat) habitats.set(x * 65536 + y, atob(habitat))
    if (cover) covers.set(x * 65536 + y, atob(cover))
    let sum = 0
    grids.set(
      x * 65536 + y,
      Int16Array.from(ground, (d) => (sum += d)),
    )
  }
  if (!grids.size) return
  const size = 401,
    step = 5,
    offset = ((size - 1) * step) / 2
  const x0 = Math.floor(cx / step) * step - offset,
    z0 = Math.floor(cz / step) * step - offset
  const data = new Float32Array(size * size),
    cover = new Uint8Array(size * size)
  // 16 × 16 community samples per survey cell. 255 marks areas where
  // only the normal climate and land-use fallback is available.
  const habitat = habitats.size ? new Uint8Array(size * size).fill(255) : undefined
  const canopy = heights.size ? new Uint8Array(size * size) : undefined
  const first = (city.unproject(x0, z0)[1] + 180) * scale
  const stride = (city.unproject(x0 + step, z0)[1] + 180) * scale - first
  for (let j = 0; j < size; j++) {
    const z = z0 + j * step
    const lat = city.unproject(x0, z)[0]
    const v = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 32768
    const y = Math.floor(v),
      row = (v - y) * side,
      b = Math.floor(row),
      fz = row - b
    for (let i = 0; i < size; i++) {
      const x = x0 + i * step
      const u = first + i * stride,
        a = Math.floor(u),
        col = (u - a) * side,
        q = Math.floor(col),
        fx = col - q
      const grid = grids.get(a * 65536 + y)
      if (habitat) {
        const h = habitats.get(a * 65536 + y)
        if (h) habitat[j * size + i] = h.charCodeAt((q >> 2) + 16 * (b >> 2))
      }
      if (canopy) canopy[j * size + i] = heights.get(a * 65536 + y)?.charCodeAt(b * 64 + q) ?? 0
      const c = covers.get(a * 65536 + y)
      if (c) {
        const pixel = Math.floor(row * 2) * side * 2 + Math.floor(col * 2)
        cover[j * size + i] = (c.charCodeAt(pixel >> 2) >> ((pixel % 4) * 2)) & 3
      }
      const height = pixelHeight(grid, q, b, fx, fz)
      const weight = height == null ? 0 : Math.min(1, Math.min(i, j, size - 1 - i, size - 1 - j) / 24)
      const base = weight < 1 ? city.ground(x, z) : 0
      data[j * size + i] = weight * (height ?? 0) + (1 - weight) * base
    }
  }
  const terrain = { size, step, x0, z0, data, cover, habitat, canopy }
  const ground = districtGround(terrain, city.ground)
  // Bridge abutments can lie beyond the view's 1 km render grid. Use the
  // same source pixels in every camera frame, including at its fading rim.
  // Keep the extra lookup on the main thread, outside the worker payload.
  ground.survey = (lat, lon) => {
    const u = (lon + 180) * scale,
      v = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 32768
    const i = Math.floor(u),
      j = Math.floor(v),
      x = (u - i) * side,
      z = (v - j) * side
    return pixelHeight(grids.get(i * 65536 + j), Math.floor(x), Math.floor(z), x % 1, z % 1)
  }
  return { terrain, ground }
}
function pixelHeight(grid, q, b, fx, fz) {
  const k = b * (side + 1) + q
  if (
    !grid ||
    grid[k] === -9999 ||
    grid[k + 1] === -9999 ||
    grid[k + side + 1] === -9999 ||
    grid[k + side + 2] === -9999
  )
    return
  const sample = (k) => grid[k] * (1 - fx) + grid[k + 1] * fx
  return (sample(k) * (1 - fz) + sample(k + side + 1) * fz) * 0.1
}
export function districtGround(grid, base) {
  if (!grid) return base
  const { size, step, x0, z0, data } = grid
  return (x, z) => {
    const u = (x - x0) / step,
      v = (z - z0) / step
    if (u < 0 || v < 0 || u >= size - 1 || v >= size - 1) return base(x, z)
    const i = Math.floor(u),
      j = Math.floor(v),
      k = j * size + i,
      dx = u - i,
      dz = v - j
    return (
      (data[k] * (1 - dx) + data[k + 1] * dx) * (1 - dz) +
      (data[k + size] * (1 - dx) + data[k + size + 1] * dx) * dz
    )
  }
}

function tilesFor(ring, fn) {
  const xs = ring.map((p) => p[0]),
    zs = ring.map((p) => p[1])
  const endX = Math.floor(Math.max(...xs) / 28),
    endZ = Math.floor(Math.max(...zs) / 28)
  for (let i = Math.floor(Math.min(...xs) / 28); i <= endX; i++)
    for (let j = Math.floor(Math.min(...zs) / 28); j <= endZ; j++) fn(i * 65536 + j)
}
function replaceGeneralized(city, mapped) {
  // Preserve all reviewed photo surfaces and multi-part structures. A
  // cartographic tile can merge a whole row of homes into one block. Use
  // detailed footprints when they cover it, including clipped tile fragments.
  const cells = new Map()
  for (const b of mapped) {
    tilesFor(b.outline, (k) => {
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push(b)
    })
  }
  const omit = new Set(),
    replaced = new Map()
  for (const old of city.buildings) {
    const candidates = new Set()
    tilesFor(old.outline, (k) => cells.get(k)?.forEach((b) => candidates.add(b)))
    if (!candidates.size) continue
    const area = metrics(old.outline)?.area
    if (!area) continue
    let overlap = 0
    const hits = []
    for (const b of candidates) {
      const other = metrics(b.outline)?.area
      if (!other) continue
      let common
      try {
        common = clip
          .intersection([old.outline], [b.outline])
          .reduce((s, p) => s + (metrics(p[0])?.area || 0), 0)
      } catch {
        omit.add(b)
        continue
      }
      if (common < Math.min(area, other) * 0.09) continue
      overlap += common
      hits.push(b)
    }
    if (!hits.length) continue
    if (
      !old.survey &&
      !old.tapers &&
      !old.facility &&
      !old.base &&
      String(old.id).startsWith('tile-') &&
      overlap > area * 0.56
    )
      replaced.set(old, hits)
    else for (const b of hits) omit.add(b)
  }
  // Don't remove a fallback if another winner has blocked its replacement.
  return city.buildings
    .filter((b) => !replaced.has(b) || replaced.get(b).every((v) => omit.has(v)))
    .concat(mapped.filter((b) => !omit.has(b)))
}

function addTrees(city, points, project) {
  const grid = new Map(),
    out = [...city.trees]
  const key = (x, z) => Math.floor(x / 5) * 65536 + Math.floor(z / 5)
  const add = (t) => {
    const k = key(t.x, t.z)
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(t)
  }
  for (const t of out) add(t)
  // Public tree inventories and existing mapped trunks precede canopy peaks.
  for (const [lon, lat, height, shape, id, plant] of points.sort(
    (a, b) => Number(!!b[4]) - Number(!!a[4]) || b[2] - a[2],
  )) {
    const [x, z] = project([lon, lat]),
      k = key(x, z)
    let near = false
    for (let i = -1; i <= 1 && !near; i++)
      for (let j = -1; j <= 1 && !near; j++)
        near = grid.get(k + i * 65536 + j)?.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (id ? 5 : 23))
    if (!near) {
      const t = {
        x,
        z,
        shape,
        height: Math.max(2.5, Math.min(canopyLimit(plant), height)),
        ...(plant == null ? {} : { canopy: true, community: plant }),
        inferred: !id,
        source: id || 'surface',
      }
      add(t)
      out.push(t)
    }
  }
  return out
}
const canonical = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]/gu, '')
export function installSurvey(city, shops, layers, lat, lon, streets) {
  if (!layers.length) return { city, shops }
  const [cx, cz] = city.project(lat, lon)
  const project = ([x, y]) => city.project(y, x)
  const close = ([x, z], r = 870) => Math.max(Math.abs(x - cx), Math.abs(z - cz)) < r
  const surface = elevations(city, layers, cx, cz)
  const atlas = new Map(),
    places = [],
    axes = [],
    trees = [],
    parks = [],
    woods = [],
    parkItems = [],
    overpasses = [],
    parallel = [],
    lamps = [],
    objects = []
  const sources = new Set()
  for (const row of layers) {
    sources.add(row.sources.terrain)
    if (row.homes) sources.add('OSIP 2024 · Oregon DOGAMI')
    if (row.habitat)
      sources.add(
        row.northCoast === 3196
          ? 'WRI / Meta CHM · LANDFIRE EVT · CDFW ds3196 · Save the Redwoods League'
          : row.vegcamp === false
            ? 'WRI / Meta CHM · LANDFIRE EVT'
            : 'WRI / Meta CHM · CDFW VegCAMP · LANDFIRE EVT',
      )
    for (const span of row.spans || []) overpasses.push({ ...span, line: span.line.map(project) })
    for (const [id, pt, kind] of row.parkItems || []) {
      const [x, z] = project(pt)
      if (!close([x, z])) continue
      if (kind === 'bench' || kind === 'waste_basket')
        objects.push({ id, lon: pt[0], lat: pt[1], kind: kind === 'bench' ? 'bench' : 'bin' })
      else if (kind === 'picnic_table' || kind === 'drinking_water') parkItems.push({ id, x, z, kind })
    }
    for (const [, line] of row.woods || []) woods.push(line.map(project))
    for (const [, line] of row.parks || []) parks.push(line.map(project))
    for (const [id, line, p] of row.buildings) {
      if (!close(project(line[0]), 980)) continue
      const outline = line.map(project)
      if (!metrics(outline)) continue
      const candidate = p.roofSurvey ?? row.homes?.[id]
      const fitted =
        candidate?.vertices === line.length && candidate.anchor?.every((v, i) => v === line[0][i])
          ? candidate
          : undefined
      const height = p.height || fitted?.height || p.levels * 3.35 || p.surfaceHeight
      atlas.set(id, {
        id,
        outline,
        base: 0,
        height: height || 5,
        estimatedHeight: !p.height,
        defaultExtrusion: !height,
        levels: p.levels,
        use: p.use,
        ...(p.osmRelation && { osmRelation: p.osmRelation }),
        roofColor: fitted?.tone || p.roofColor,
        ...(fitted && { roofSurvey: fitted, ...(fitted.flat && { roofShape: 'flat' }) }),
        district: row.area,
        zone: p.zone,
      })
    }
    for (const p of row.places) {
      const [x, z] = project(p.point)
      if (!close([x, z], 730)) continue
      const ov = p.id.startsWith('overture:')
      const kind = p.id[0] === 'w' ? 'way' : 'node'
      places.push({
        ...p,
        x,
        z,
        source: ov ? 'Overture Maps · ' + p.source : 'OpenStreetMap',
        sourceDate: ov ? row.sources.overture.slice(0, 10) : row.sources.osm.places.slice(0, 10),
        url: p.url || 'https://www.openstreetmap.org/' + kind + '/' + p.id.slice(1),
        addressSource: p.address ? 'business' : null,
      })
    }
    for (const [id, line, name] of row.roads) axes.push({ id, name, line: line.map(project), width: 5 })
    for (const [id, line, properties] of row.barriers)
      streets.publicFeatures.push({
        id,
        properties,
        geometry: { type: 'LineString', coordinates: line },
      })
    for (const t of row.trees) {
      if (!close(project(t))) continue
      // For canopy peaks only, the fourth field is the plant community.
      // Explicit OSM trees retain their existing shape and source ID.
      trees.push(row.habitat && !t[4] ? [t[0], t[1], t[2], 0, null, t[3]] : t)
    }
    for (const [way, a, b] of row.parallel || []) parallel.push({ way, a: project(a), b: project(b) })
    for (const [id, pt, height] of row.lamps || []) {
      const [x, z] = project(pt)
      if (close([x, z])) lamps.push({ id, x, z, height })
    }
    for (const [id, [lon, lat], tags] of row.objects) {
      const item = streetObject({ type: 'node', id: Number(id.slice(1)), tags, lat, lon })
      if (item) objects.push({ id, lon, lat, ...item })
    }
  }
  let records = new Map(shops)
  records.materials = new Map(shops?.materials)
  const extra = shops?.additionalBuildings || []
  let buildings
  if (city.tiled) {
    buildings = replaceGeneralized(city, [...atlas.values()])
    records = matchBusinesses(
      { ...city, buildings },
      (city.pois || []).filter(
        (r) => !r.name || !retiredTenant({ name: r.name, point: city.unproject(r.x, r.z).reverse() }),
      ),
    )
    records.materials = new Map()
    records.additionalBuildings = []
  } else {
    const upgrade = (b) => {
      const m = atlas.get(b.id)
      if (!m || b.base || b.survey || b.tapers || b.facility) return b
      const model = {
        ...b,
        district: m.district,
        zone: m.zone,
        use: m.use || b.use,
        ...(m.osmRelation && { osmRelation: m.osmRelation }),
        roofColor: b.roofColor || m.roofColor,
      }
      if (shops?.has(b)) {
        records.delete(b)
        records.set(model, shops.get(b))
      }
      if (records.materials.has(b)) {
        const old = records.materials.get(b)
        records.materials.delete(b)
        records.materials.set(model, old)
      }
      return model
    }
    buildings = city.buildings.map(upgrade)
    records.additionalBuildings = extra.map(upgrade)
  }
  const near = [...buildings, ...records.additionalBuildings].filter(
    (b) => b.outline.length && close(b.outline[0], 1020),
  )
  const fresh = matchBusinesses(
    { ...city, buildings: near, roads: axes.length ? axes : city.roads },
    places,
  )
  let matches = 0
  for (const [building, rows] of fresh) {
    const list = [...(records.get(building) || [])]
    for (const r of rows) {
      if (r.id.startsWith('overture:') && r.match !== 'inside') continue
      const index = list.findIndex(
        (o) =>
          o.id === r.id || (o.name && (canonical(o.name) === canonical(r.name) || sameTenant(o, r))),
      )
      if (index >= 0) {
        if (list[index].photo || list[index].logo || (r.id.startsWith('overture:') && list[index].id))
          continue
        list[index] = { ...list[index], ...r }
      } else list.push(r)
      matches++
    }
    if (list.length) records.set(building, list)
  }
  const combined = addTrees(city, trees, project)
  if (
    lat > 40.006 &&
    lat < 40.032 &&
    lon > -123.806 &&
    lon < -123.778 &&
    richardsonGrove(layers, project, combined)
  )
    sources.add('Caltrans · Richardson Grove tree study (2013)')
  const gateway = layers.find((l) => l.gateway)?.gateway
  return {
    city: {
      ...city,
      buildings,
      trees: combined,
      parks: [...(city.parks || []), ...parks],
      woods: [...(city.woods || []), ...woods],
      parkItems,
      streetObjects: [...(city.streetObjects || []), ...objects],
      gateway: gateway && { ...gateway, supports: gateway.supports.map(project) },
      districtGrid: surface?.terrain,
      overpasses,
      bridgeWays: overpasses.length ? surveyedBridges(city, layers) : undefined,
      districtLamps: lamps,
      parallel,
      ground: surface?.ground ?? city.ground,
      sources: [
        ...(city.sources || []),
        ...[...sources].map((name) => ({ name })),
        { name: 'USGS imagery' },
        ...(gateway
          ? [{ name: 'OSIP 2024 · Gateway reference by Another Believer · CC BY-SA 4.0' }]
          : []),
      ],
      districtStats: {
        layers: layers.length,
        buildings: near.filter((b) => b.district).length,
        trees: combined.length - city.trees.length,
        places: matches,
      },
    },
    shops: records,
  }
}
