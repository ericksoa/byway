import { retiredTenant } from './retired-tenants.js'
import clip from 'polygon-clipping'
import { roadAt } from './trip.js'
import { matchBusinesses, streetAddress, sameTenant } from './businesses.js'

// One street-scale view of the data, in the same local metres as the
// current city. The cached map may also be in use by a different section.
const norm = (text) =>
  (text || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]/gu, '')
function bounds(outline) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity
  for (const [x, z] of outline) {
    l = Math.min(x, l)
    r = Math.max(x, r)
    t = Math.min(z, t)
    b = Math.max(z, b)
  }
  return { l, r, t, b }
}
function overlap(a, b) {
  // Collinear edges and containment must count, but a shared wall is fine.
  try {
    return clip.intersection([a], [b]).length > 0
  } catch {
    return true
  }
}
function blocksAround(city, base, point) {
  const [cx, cz] = city.project(point[1], point[0])
  const buildings = [],
    grid = new Map(),
    ids = new Map()
  function cells(box, visit) {
    const left = Math.floor(Math.max(cx - 950, box.l) / 40)
    const right = Math.floor(Math.min(cx + 950, box.r) / 40)
    const top = Math.floor(Math.max(cz - 950, box.t) / 40)
    const bottom = Math.floor(Math.min(cz + 950, box.b) / 40)
    for (let i = left; i <= right; i++) for (let j = top; j <= bottom; j++) visit(i * 65536 + j)
  }
  function add(building) {
    if (!building.outline?.length) return
    const [x, z] = building.outline[0]
    if (Math.abs(cx - x) > 1200 || Math.abs(cz - z) > 1200) return
    const box = bounds(building.outline)
    if (box.r < cx - 880 || box.l > cx + 880 || box.b < cz - 880 || box.t > cz + 880) return
    buildings.push(building)
    if (building.id) ids.set(building.id, ids.has(building.id) ? null : building)
    const item = { building, box }
    cells(box, (key) => {
      if (!grid.has(key)) grid.set(key, [])
      grid.get(key).push(item)
    })
  }
  for (const b of city.buildings) add(b)
  for (const b of base?.additionalBuildings || []) add(b)
  function matches(box) {
    const hits = new Set()
    cells(box, (key) => {
      for (const { building, box: q } of grid.get(key) || []) {
        if (q.r > box.l && q.l < box.r && q.b > box.t && q.t < box.b) hits.add(building)
      }
    })
    return [...hits]
  }
  return { buildings, ids, add, matches }
}

function footprint(row, city) {
  const outline = row.outline.map(([lon, lat]) => city.project(lat, lon))
  const box = bounds(outline)
  const area = Math.abs(
    outline.reduce((sum, [x, z], i) => {
      const [u, v] = outline[(i + 1) % outline.length]
      return sum + x * v - u * z
    }, 0) / 2,
  )
  if (!(area >= 12 && area < 30000 && box.r - box.l < 300 && box.b - box.t < 300)) return
  return { box, outline }
}

function supplementBuildings(city, result, blocks, rows, report) {
  for (const row of rows) {
    const shape = footprint(row, city)
    if (!shape || row.base || row.hasParts) continue
    const { box, outline } = shape
    let b = blocks.ids.get(row.osmId)
    const height = row.height ?? (row.levels ? row.levels * 3.3 : undefined)
    if (row.osmId && blocks.ids.has(row.osmId)) {
      // Keep a city's modeled multipart structure intact.
      if (!b || b.base || b.tapers) continue
    } else {
      const candidates = blocks.matches(box)
      const same = candidates.find((other) => {
        if (
          !city.tiled ||
          !String(other.id).startsWith('tile-') ||
          other.base ||
          other.outline.length !== outline.length
        )
          return false
        return outline.every(([x, z]) => other.outline.some(([u, v]) => Math.hypot(u - x, v - z) < 0.85))
      })
      if (same) b = same
      else {
        // Never replace buildings in surveyed or hand-built districts with
        // lower detail geometry. Only fill clear holes in the general map.
        if (!city.tiled || candidates.some((other) => overlap(outline, other.outline))) continue
        b = {
          id: 'overture:' + row.id,
          outline,
          base: 0,
          height: height || 6,
          color: row.facadeColor,
          roofColor: row.roofColor,
        }
        blocks.add(b)
        result.additionalBuildings.push(b)
        report.buildings++
      }
    }
    const prior = result.materials.get(b)
    const meta = {}
    if (!prior?.material && row.facadeMaterial) meta.material = row.facadeMaterial
    if (!prior?.color && row.facadeColor) meta.color = row.facadeColor
    if (!prior?.levels && row.levels) meta.levels = row.levels
    const use = row.buildingClass && row.buildingClass !== 'unknown' ? row.buildingClass : row.subtype
    if (!prior?.use && !b.facadeTags?.use && use && use !== 'unknown') meta.use = use
    if (row.roofShape && prior?.roofShape == null) meta.roofShape = row.roofShape
    if (row.roofColor && !prior?.roofColor) meta.roofColor = row.roofColor
    if (b.estimatedHeight && height) meta.height = height
    if (Object.keys(meta).length) {
      result.materials.set(b, { ...prior, ...meta })
      report.details++
    }
  }
}

// Route names from the same directed polyline help identify the correct
// side of a corner building even when vector roads have no street labels.
function namedRoads(city, window, route, track) {
  if (!track || !route) return city.roads
  const roads = []
  for (
    let start = Math.max(0, window.at - 400);
    start < Math.min(window.at + 700, track.distance);
    start += 12
  ) {
    const name = roadAt(route, start + 6)
    if (!name || name === 'Local road') continue
    const line = [start, start + 12].map((d) => city.project(...track.point(d).slice().reverse()))
    roads.push({ line, name, width: 4 })
  }
  return city.roads.concat(roads)
}
export function mergeDetail(city, base, window, route, track) {
  const result = new Map(base)
  result.additionalBuildings = [...(base?.additionalBuildings || [])]
  result.materials = new Map(base?.materials || [])
  const report = {
    buildings: 0,
    details: 0,
    shops: 0,
    trees: window.trees.length,
    release: window.release,
    partial: window.partial,
    facades: 0,
  }
  if (!window.buildings.length && !window.places.length) return { records: base || result, report }
  const blocks = blocksAround(city, base, window.point)
  supplementBuildings(city, result, blocks, window.buildings, report)
  const pois = window.places
    .filter((row) => !retiredTenant({ ...row, sourceDate: window.release?.slice(0, 10) }))
    .map((row) => {
      const [x, z] = city.project(row.point[1], row.point[0])
      return {
        id: 'overture:' + row.id,
        x,
        z,
        name: row.name,
        address: row.address,
        addressSource: 'business',
        category: row.category,
        source: 'Overture Maps · ' + row.source,
        sourceDate: window.release?.split('.')[0],
        license: row.license,
        url: row.url,
      }
    })
  const dataset = matchBusinesses(
    { ...city, buildings: blocks.buildings, roads: namedRoads(city, window, route, track) },
    pois,
  )
  const seen = new Set()
  for (const b of blocks.buildings)
    for (const entry of base?.get(b) || []) {
      if (entry.name && entry.address) seen.add(streetAddress(entry.address))
    }
  for (const [building, items] of dataset) {
    const rows = [...(base?.get(building) || [])]
    for (const entry of items) {
      // Only a unique interior match can add a storefront. A duplicate tile
      // point may acquire provenance but an existing tenant always wins.
      if (entry.match !== 'inside') continue
      const address = streetAddress(entry.address)
      if (seen.has(address)) continue
      const duplicate = rows.findIndex((r) => norm(r.name) === norm(entry.name) || sameTenant(r, entry))
      if (duplicate >= 0) {
        const old = rows[duplicate]
        if (old.id || old.photo || old.logo || Math.hypot(old.x - entry.x, old.z - entry.z) > 6) continue
        rows[duplicate] = entry
      } else {
        if (
          rows.some(
            (r) =>
              r.name &&
              (Math.hypot(r.frontX - entry.frontX, r.frontZ - entry.frontZ) < 3.6 ||
                (r.edge === entry.edge && r.address && streetAddress(r.address) === address)),
          )
        )
          continue
        rows.push(entry)
      }
      seen.add(address)
      report.shops++
    }
    if (rows.length) result.set(building, rows)
  }
  return { records: result, report }
}

// Each window follows distance along the road rather than a straight line
// between endpoints. A drive owns these requests. A shared export session can retain a longer lead.
export function sceneWindows(track, capacity = 3) {
  const controller = new AbortController(),
    pending = new Map()
  const request = async (at, trees, local) => {
    const point = track.point(Math.min(track.distance, at + Math.min(150, (track.distance - at) / 2)))
    const signal = AbortSignal.any([controller.signal, local.signal, AbortSignal.timeout(9700)])
    try {
      const r = await fetch('/api/scenery', {
        method: 'POST',
        redirect: 'error',
        mode: 'same-origin',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ point, trees }),
      })
      if (!r.ok) throw Error('Scenery unavailable')
      const data = await r.json()
      return { ...data, point, at }
    } catch {
      return { point, at, places: [], buildings: [], trees: [], sources: [], partial: true }
    }
  }
  function load(d, trees, speculative = false) {
    const at = Math.max(0, Math.floor(Math.min(track.distance - 0.01, d) / 300) * 300)
    const key = at + '/' + trees
    const previous = pending.get(key)
    if (previous && !(previous.partial && !speculative)) {
      pending.delete(key)
      pending.set(key, previous)
      return previous.task
    }
    if (previous) pending.delete(key)
    if (pending.size >= capacity) {
      const oldest = pending.keys().next().value
      pending.get(oldest).local.abort()
      pending.delete(oldest)
    }
    const local = new AbortController()
    const task = request(at, trees, local)
    const slot = { task, local }
    if (speculative)
      task.then((data) => {
        slot.partial =
          !!data.partial && !data.buildings?.length && !data.places?.length && !data.trees?.length
      })
    pending.set(key, slot)
    return task
  }
  return {
    load,
    signal: controller.signal,
    dispose() {
      controller.abort()
      pending.clear()
    },
  }
}
