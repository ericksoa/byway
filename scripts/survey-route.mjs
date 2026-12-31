// Offline candidate generation only. See docs/building-survey.md.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chunkOf } from './building-chunks.mjs'
import { trackFor } from '../src/trip.js'
import { projection } from '../src/geography.js'

const catalog = fileURLToPath(new URL('../public/geography/', import.meta.url))
const json = async (file) => JSON.parse(await readFile(file, 'utf8'))
const osmCredit = '© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright'
const num = (n) => Math.round(n * 10) / 10
const valid = (p) =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every(Number.isFinite) &&
  Math.abs(p[0]) < 180 &&
  Math.abs(p[1]) < 85
const midpoint = (a, b) => a.map((v, i) => (v + b[i]) / 2)
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
const compass = (a) => (((Math.round(a * 10) % 3600) + 3600) % 3600) / 10
const bearing = (p, q) => (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180) / Math.PI
const delta = (a, b) => Math.abs(((a - b + 540) % 360) - 180)
const osm = (type, id) => 'https://www.openstreetmap.org/' + type + '/' + id
function inside(p, ring) {
  let hit = false
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1],
      b = ring[i]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]))
      hit = !hit
  }
  return hit
}
function bounds(ring) {
  const xs = ring.map((p) => p[0]),
    ys = ring.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
function clear(p, q, blocks) {
  for (const {
    ring,
    box: [x, y, u, v],
  } of blocks) {
    if (
      Math.max(p[0], q[0]) < x ||
      Math.max(p[1], q[1]) < y ||
      Math.min(p[0], q[0]) > u ||
      Math.min(p[1], q[1]) > v
    )
      continue
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1],
        b = ring[i]
      if (cross(p, q, a) * cross(p, q, b) < -1e-6 && cross(a, b, p) * cross(a, b, q) < -1e-6)
        return false
    }
  }
  return true
}
function permitted(t) {
  return (
    !['private', 'no', 'permit'].includes(t.access) &&
    !t.residential &&
    !/apartments|residential|house|detached|dormitory|terrace|private|dwelling|bungalow|school|military|hospital|clinic|kindergarten/.test(
      [t.building, t['building:use'], t.amenity, t.landuse].join(';'),
    ) &&
    t.abandoned !== 'yes' &&
    t.disused !== 'yes'
  )
}
function purpose(t) {
  if (!permitted(t)) return
  if (
    /^(retail|commercial|hotel|public|government|office|civic|church|cathedral|museum|train_station|theatre|sports_centre|synagogue)$/.test(
      t.building,
    )
  )
    return t.building
  if (
    /^(theatre|public_building|townhall|post_office|restaurant|cafe|cinema|marketplace|place_of_worship|arts_centre|library|bank|fast_food|bar|pub|courthouse)$/.test(
      t.amenity,
    )
  )
    return t.amenity
  if (/^(hotel|museum|gallery|motel)$/.test(t.tourism)) return t.tourism
  if (t.shop && !['no', 'vacant', 'private'].includes(t.shop)) return 'retail'
}

export async function reviewedBuildings(root = catalog) {
  const cache = new Map()
  for (const { key } of (await json(join(root, 'index.json'))).chunks) {
    if (!/^16\/\d+\/\d+$/.test(key)) throw Error('Invalid asset tile')
    const { features } = await json(join(root, key, 'buildings.geojson'))
    for (const feature of features) {
      const p = feature.properties
      const need =
        p.placement === 'inferred'
          ? 'confirm-placement'
          : p.observations.some((o) => ['texture', 'model'].includes(o.use))
            ? 'covered'
            : 'verify-reference'
      cache.set(p.way, { need, feature })
    }
  }
  return cache
}

// Never copy the STAC assets, EXIF, original filename or account IDs.
function photoHint(shots, target, visible) {
  let best,
    score = 0
  for (const { shot, xy } of shots) {
    const m = shot.properties,
      dist = distance(xy, target)
    if (
      dist < 4 ||
      dist > 45 ||
      m['geovisio:visibility'] !== 'anyone' ||
      m['geovisio:status'] !== 'ready'
    )
      continue
    const fov = m['pers:interior_orientation']?.field_of_view
    const aim = bearing(xy, target),
      angle = m['view:azimuth']
    if (!Number.isFinite(fov) || !Number.isFinite(angle) || delta(aim, angle) > fov / 2) continue
    const relevance = visible(xy) / (dist + 10)
    if (relevance <= score) continue
    const licenseURL = shot.links?.find((l) => l.rel === 'license')?.href
    const record = shot.links?.find((l) => l.rel === 'self')?.href
    const author = shot.providers?.find((v) => v.roles?.includes('producer'))?.name
    if (
      !author ||
      !m.license ||
      !/^https:\/\//.test(licenseURL) ||
      !/^https:\/\/api\.panoramax\.xyz\/api\/collections\/[0-9a-f-]+\/items\/[0-9a-f-]+$/i.test(
        record,
      ) ||
      !record.endsWith('/' + shot.id) ||
      !m.datetime
    )
      continue
    score = relevance
    best = {
      status: 'unverified',
      source: 'Panoramax',
      author,
      date: m.datetime.slice(0, 10),
      license: m.license,
      licenseURL,
      record,
      url: 'https://panoramax.xyz/#focus=pic&pic=' + encodeURIComponent(shot.id),
      distanceM: num(dist),
      lookBearing: compass(aim),
    }
  }
  return best
}

export function surveyCorridor(
  { route, area, inputs, photos = [], start = 0, end = route.distance, limit = 20, include },
  reviewed = new Map(),
) {
  if (
    !area?.trim() ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end <= start ||
    end > route.distance ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    !Array.isArray(route.coordinates) ||
    route.coordinates.length < 2 ||
    !Number.isFinite(route.distance) ||
    !route.coordinates.every(valid)
  )
    throw Error('Invalid survey route, area, bounds or limit')
  const track = trackFor(route)
  const [lon, lat] = track.point((start + end) / 2),
    frame = projection(lat, lon)
  const project = ([x, y]) => frame.project(y, x)
  const ways = new Map(),
    pois = [],
    dates = new Set()
  for (const packet of inputs) {
    if (
      packet.remark ||
      !packet.osm3s?.timestamp_osm_base ||
      !/openstreetmap.org.*ODbL/i.test(packet.osm3s.copyright)
    )
      throw Error('Incomplete or unattributed OpenStreetMap extract')
    dates.add(packet.osm3s.timestamp_osm_base)
    for (const obj of packet.elements) {
      if (!Number.isSafeInteger(obj.id) || obj.id <= 0 || !obj.tags) continue
      if (obj.type === 'way' && obj.tags.building && obj.geometry)
        ways.set(obj.id, { tags: obj.tags, points: obj.geometry.map((p) => [p?.lon, p?.lat]) })
      if (
        obj.type === 'node' &&
        purpose(obj.tags) &&
        valid([obj.lon, obj.lat]) &&
        (!obj.tags.level || obj.tags.level === '0')
      )
        pois.push({ id: obj.id, category: purpose(obj.tags), xy: project([obj.lon, obj.lat]) })
    }
  }
  // Some references use an outer member of a building relation. Its source
  // way alone may have no building tag in a fresh Overpass extract.
  for (const [id, { feature, need }] of reviewed) {
    if (need === 'covered' || ways.has(id)) continue
    const points = feature.geometry.coordinates[0]
    ways.set(id, { tags: { building: 'yes' }, points })
  }
  const blocks = []
  for (const [id, { tags, points }] of ways) {
    if (points.length < 4 || !points.every(valid) || distance(points[0], points.at(-1)) > 1e-8) continue
    const ring = points.map(project)
    blocks.push({ id, tags, points, ring, box: bounds(ring) })
  }
  const shots = photos
    .filter((s) => s.geometry?.type === 'Point' && s.properties && valid(s.geometry.coordinates))
    .map((shot) => ({ shot, xy: project(shot.geometry.coordinates) }))
  const candidates = []
  // Index samples locally so an unrelated building on a long route never
  // needs to scan every metre. Only the road points selected as views leave.
  const cells = new Map()
  for (let at = start + 4; at < end - 3; at += 5) {
    const camera = track.point(at),
      xy = project(camera)
    const key = Math.floor(xy[0] / 90) + ',' + Math.floor(xy[1] / 90)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push({ at, xy, camera, heading: track.bearing(at) })
  }
  for (const b of blocks) {
    const { id, tags, ring, points } = b,
      known = reviewed.get(id)
    if (known?.need === 'covered' || !permitted(tags) || (include && !include.includes(id))) continue
    let category = purpose(tags),
      poi
    if (!category && tags.building === 'yes' && !known) {
      poi = pois.find((p) => inside(p.xy, ring))
      category = poi?.category
    }
    if (!category && !known) continue
    const need = known?.need || 'missing'
    const winding = Math.sign(ring.slice(1).reduce((s, p, i) => s + cross([0, 0], ring[i], p), 0))
    let best
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1],
        z = ring[i],
        span = distance(a, z),
        target = midpoint(a, z)
      if (span < 3 || span > 150) continue
      const x = Math.floor(target[0] / 90),
        y = Math.floor(target[1] / 90)
      const nearby = []
      for (let j = x - 1; j <= x + 1; j++)
        for (let k = y - 1; k <= y + 1; k++) nearby.push(...(cells.get(j + ',' + k) || []))
      const setback = Math.min(...nearby.map((c) => distance(c.xy, target)))
      if (setback > 48) continue
      const visible = (p) => {
        const cosine = (-winding * cross(a, z, p)) / (span * distance(p, target))
        if (!(cosine > 0.24) || !clear(p, target, blocks)) return 0
        let n = 1
        for (const end of [a, z]) if (clear(p, midpoint(target, end), blocks)) n++
        return (n / 3) * cosine
      }
      for (const { at, xy, camera, heading } of nearby) {
        const d = distance(xy, target)
        if (d < 4 || d > 85) continue
        const angle = bearing(xy, target)
        if (delta(heading, angle) > 56) continue
        const visibility = visible(xy)
        if (!visibility) continue
        const score =
          25 * Math.min(1, span / 30) +
          25 * (1 - setback / 48) +
          30 * visibility +
          (need === 'missing' ? 13 : 20)
        if (best && score <= best.score) continue
        best = {
          score,
          target,
          visible,
          geometry: { type: 'LineString', coordinates: [points[i - 1], points[i]] },
          view: {
            frontageM: num(span),
            setbackM: num(setback),
            visibility: num(visibility * 100),
            stationM: num(at),
            camera: camera.map((n) => +n.toFixed(7)),
            roadHeading: compass(heading),
            lookBearing: compass(angle),
          },
        }
      }
    }
    if (!best) continue
    const [w, s, e, n] = bounds(points),
      tile = chunkOf([(w + e) / 2, (s + n) / 2])
    const name = known?.feature.properties.name || (category ? tags.name : undefined)
    candidates.push({
      type: 'Feature',
      id: 'w' + id,
      geometry: best.geometry,
      properties: {
        way: id,
        tile,
        area,
        name,
        category: poi ? 'public-use-lead' : category || 'reference',
        useHint: poi?.category,
        need,
        score: num(best.score),
        ...best.view,
        source: osm('way', id),
        useEvidence: poi ? osm('node', poi.id) : undefined,
        candidate: photoHint(shots, best.target, best.visible),
      },
    })
  }
  return { area, snapshots: [...dates].sort(), rows: candidates.sort(order).slice(0, limit) }
}
const order = (a, b) => b.properties.score - a.properties.score || a.properties.way - b.properties.way
const write = (path, object) => writeFile(path, JSON.stringify(object, null, 2) + '\n')
export async function exportQueue(corridors, out) {
  const unique = new Map()
  for (const row of corridors.flatMap((c) => c.rows).sort(order))
    if (!unique.has(row.id)) unique.set(row.id, row)
  const rows = [...unique.values()]
  const queue = rows.map(({ id, properties: p }, i) => {
    p.rank = i + 1
    return { rank: p.rank, id, tile: p.tile }
  })
  const chunks = []
  for (const [tile, features] of Map.groupBy(rows, (r) => r.properties.tile)) {
    const path = tile + '.geojson'
    await mkdir(dirname(join(out, path)), { recursive: true })
    await write(join(out, path), { type: 'FeatureCollection', attribution: osmCredit, features })
    chunks.push({
      tile,
      path,
      buildings: features.length,
      candidates: features.filter((f) => f.properties.candidate).length,
    })
  }
  await mkdir(out, { recursive: true })
  await write(join(out, 'index.json'), {
    version: 1,
    attribution: osmCredit,
    routeSource: 'OSRM · https://project-osrm.org/',
    corridors: corridors.map(({ area, snapshots }) => ({ area, snapshots })),
    chunks,
    queue,
  })
  return queue
}
async function main() {
  const { values: v } = parseArgs({
    options: {
      manifest: { type: 'string' },
      route: { type: 'string' },
      osm: { type: 'string', multiple: true },
      panoramax: { type: 'string', multiple: true },
      area: { type: 'string' },
      out: { type: 'string' },
      start: { type: 'string' },
      end: { type: 'string' },
      limit: { type: 'string' },
    },
  })
  if (!v.out || (!v.manifest && (!v.route || !v.area || !v.osm)))
    throw Error('Use --manifest file --out dir or --route file --area label --osm file --out dir')
  const raw = v.manifest
    ? await json(v.manifest)
    : [{ ...v, start: Number(v.start ?? 0), end: v.end && Number(v.end), limit: Number(v.limit ?? 20) }]
  const base = v.manifest ? dirname(resolve(v.manifest)) : process.cwd()
  const read = (f) => json(resolve(base, f))
  const reviewed = await reviewedBuildings()
  const corridors = []
  for (const c of raw) {
    const route = await read(c.route),
      inputs = await Promise.all(c.osm.map(read)),
      photos = (await Promise.all((c.panoramax || []).map(read))).flatMap((f) => f.features ?? f)
    const corridor = surveyCorridor({ ...c, route, inputs, photos }, reviewed)
    corridors.push(corridor)
    console.log(
      c.area,
      corridor.rows.length,
      'walls,',
      corridor.rows.filter((r) => r.properties.candidate).length,
      'photo leads',
    )
  }
  const queue = await exportQueue(corridors, resolve(v.out))
  console.log(queue.length, 'unique buildings')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
