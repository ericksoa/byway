// Offline wall-review jobs. Only mapped road geometry and existing public
// simulation stations are used. No route, address or picture is copied.
// node scripts/district-queue.mjs --area troutdale --out /tmp/first
// Add --previous /tmp/first and choose a fresh --out for the next pass.
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { reviewedBuildings, surveyCorridor } from './survey-route.mjs'
import { nearbyChunks } from '../src/building-atlas.js'
import { matchBusinesses } from '../src/businesses.js'
import { projection } from '../src/geography.js'
import { distanceTo } from '../src/street-data.js'
import { retiredTenant } from '../src/retired-tenants.js'
import closures from '../data/districts/retired.json' with { type: 'json' }

const repo = fileURLToPath(new URL('../', import.meta.url))
const catalog = join(repo, 'public/geography')
const read = async (file) => JSON.parse(await readFile(file, 'utf8'))
const credit = '© OpenStreetMap contributors · https://www.openstreetmap.org/copyright · ODbL 1.0'
const use =
  /^(commercial|retail|public|civic|government|church|museum|office|hotel|theatre|train_station|synagogue|cathedral|sports_centre)$/
const civic =
  /^(library|fire_station|townhall|community_centre|place_of_worship|post_office|courthouse)$/
const shop =
  /^(restaurant|cafe|pub|bank|cinema|bar|theatre|fast_food|marketplace|arts_centre|gallery|bakery|convenience|supermarket|ice_cream|clothes|hairdresser|pharmacy|books|laundry|dry_cleaning|hardware|florist|confectionery|jewelry|deli|gift|bicycle|furniture|variety_store|optician|butcher|electronics|coffee)$/
const normalize = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// Keep every surrounding footprint, including homes, as a possible occluder.
// An address match or a directory point alone cannot establish use. A point
// inside a footprint can suggest a use but never identifies a particular door.
export function prepareDistrict(tiles, reviewed, retired = closures) {
  const [west, south] = tiles[0].bbox
  const { project } = projection(south, west)
  const xy = ([x, y]) => project(y, x)
  const buildings = tiles.flatMap((t) =>
    t.buildings.map(([id, ring, a]) => ({
      id,
      outline: ring.map(xy),
      height: a.height || 5,
      ring,
      use: a.use,
      tile: t.key,
      asOf: t.sources.osm.buildings.slice(0, 10),
    })),
  )
  const roads = new Map(
    tiles.flatMap((t) =>
      t.roads.map(([id, line, name]) => [id, { name, line: line.map(xy), width: 5, coordinates: line }]),
    ),
  )
  const places = tiles.flatMap((t) =>
    t.places.map((p) => {
      const [x, z] = xy(p.point)
      return {
        ...p,
        x,
        z,
        sourceDate: p.id.startsWith('overture:')
          ? t.sources.overture?.slice(0, 10)
          : t.sources.osm.places?.slice(0, 10),
      }
    }),
  )
  const matches = matchBusinesses({ buildings, roads: [...roads.values()] }, places)
  const banned = new Set(retired.map((r) => r.id))
  const targets = new Map(),
    occluders = new Map()
  const skipped = { alreadyReviewed: 0, conflicts: 0, withoutEligibleUse: 0 }
  for (const b of buildings) {
    const id = Number(b.id.slice(1)),
      rows = (matches.get(b) || []).filter((r) => ['inside', 'osm-id'].includes(r.match))
    const tags = { building: 'yes' }
    const obj = {
      type: 'way',
      id,
      tags,
      geometry: [...b.ring, b.ring[0]].map(([lon, lat]) => ({ lon, lat })),
    }
    if (!occluders.has(b.tile)) occluders.set(b.tile, [])
    occluders.get(b.tile).push(obj)
    if (reviewed.has(id)) {
      skipped.alreadyReviewed++
      continue
    }
    if (
      banned.has(b.id) ||
      rows.some(retiredTenant) ||
      new Set(rows.map((r) => normalize(r.name))).size > 1
    ) {
      skipped.conflicts++
      continue
    }
    const lead = rows.find((r) => /^[nw]\d+$/.test(r.id))
    const kind = b.use || lead?.category
    if (use.test(kind)) tags.building = kind
    else if (civic.test(kind)) tags.building = 'civic'
    else if (!b.use && shop.test(kind)) tags.building = 'retail'
    else {
      skipped.withoutEligibleUse++
      continue
    }
    targets.set(id, {
      districtTile: b.tile,
      useHint: kind,
      evidence: b.use
        ? 'mapped building use'
        : lead.match === 'osm-id'
          ? 'mapped building record'
          : 'possible public use from an interior map point',
      evidenceId: b.use ? b.id : lead.id,
      evidenceDate: b.use ? b.asOf : lead.sourceDate,
      useEvidence:
        !b.use && lead.id.startsWith('n')
          ? 'https://www.openstreetmap.org/node/' + lead.id.slice(1)
          : undefined,
    })
  }
  const chunks = tiles.map((t) => ({
    key: t.key,
    bbox: t.bbox,
    osm3s: { timestamp_osm_base: t.sources.osm.buildings, copyright: credit },
    elements: occluders.get(t.key) || [],
  }))
  return { chunks, targets, roads, xy, skipped, total: buildings.length }
}

// Project a recorded camera station back onto its source road. The survey's
// single five-metre step samples that station, with the real road heading.
function station(road, reverse, point, xy) {
  const coordinates = reverse ? road.coordinates.toReversed() : road.coordinates
  const line = reverse ? road.line.toReversed() : road.line
  let distance = 0,
    best = 3,
    at
  const [x, y] = xy(point)
  for (let i = 1; i < line.length; i++) {
    const [a, b] = line[i - 1],
      [u, v] = line[i],
      dx = u - a,
      dy = v - b
    const length = distanceTo(coordinates[i - 1], coordinates[i])
    if (!length) continue
    const t = Math.min(1, Math.max(0, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy)))
    const off = Math.hypot(x - a - dx * t, y - b - dy * t)
    if (off < best) {
      best = off
      at = distance + length * t
    }
    distance += length
  }
  if (!Number.isFinite(at) || at < 4 || at + 3 >= distance) return
  return { route: { coordinates, distance }, start: at - 4, end: Math.min(distance, at + 4) }
}

export function districtJobs(area, model, views) {
  const best = new Map(),
    seen = new Map()
  let checked = 0
  for (const { point, way, reverse, drive, file, at } of views) {
    const road = model.roads.get('w' + way)
    if (!road) continue
    const sample = station(road, reverse, point, model.xy)
    if (!sample) continue
    checked++
    const inputs = nearbyChunks(model, [point[1], point[0]], 100)
    if (!inputs.some((t) => t.elements.some((b) => model.targets.has(b.id)))) continue
    const result = surveyCorridor({ ...sample, area, inputs, limit: Math.max(1, model.targets.size) })
    for (const row of result.rows) {
      const p = row.properties
      if (
        !model.targets.has(p.way) ||
        Math.abs(((p.lookBearing - p.roadHeading + 540) % 360) - 180) > 44
      )
        continue
      seen.set(row.id, (seen.get(row.id) || 0) + 1)
      const prev = best.get(row.id)?.properties
      if (prev && (prev.score > p.score || (prev.score === p.score && prev.view <= file))) continue
      Object.assign(p, model.targets.get(p.way), {
        drive,
        stationM: at,
        view: file,
        road: road.name,
        roadWay: way,
      })
      if (p.evidenceId.startsWith('n')) p.category = 'public-use-lead'
      best.set(row.id, row)
    }
  }
  const queue = [...best.values()].sort(
    (a, b) =>
      b.properties.score - a.properties.score ||
      seen.get(b.id) - seen.get(a.id) ||
      a.properties.way - b.properties.way,
  )
  for (const [i, f] of queue.entries())
    Object.assign(f.properties, { rank: i + 1, viewCount: seen.get(f.id) })
  return { queue, checked }
}

async function* driveViews(area, folder) {
  const plan = await read(join(folder, 'plan.json'))
  const report = await read(join(folder, 'coverage.json'))
  if (
    plan.area !== area ||
    report.area !== area ||
    report.options?.serviceAudit ||
    report.uncertain?.count ||
    !report.eligible?.count
  )
    throw Error('Use a public network review for the selected area.')
  for (const d of plan.drives) {
    if (!Number.isSafeInteger(d.i) || d.i < 0) throw Error('Invalid drive')
    const key = String(d.i).padStart(4, '0')
    const data = await read(join(folder, 'drives', key + '.json'))
    if (data.id !== d.i) throw Error('Drive ID mismatch')
    for (const s of data.shots) {
      const segment = d.segments.find((q) => q.key === s.key && s.at >= q.at && s.at <= q.until)
      if (
        !segment ||
        !Number.isSafeInteger(segment.way) ||
        !Number.isFinite(s.at) ||
        !s.point?.every(Number.isFinite) ||
        !s.file?.startsWith('shots/' + key + '-') ||
        !/^shots\/\d+-\d+\.jpg$/.test(s.file) ||
        !data.frames.some(
          (f) => f.key === s.key && f.at === s.at && distanceTo(f.point, s.point) < 0.1,
        ) ||
        !(await stat(join(folder, s.file))).size
      )
        throw Error('Invalid reviewed shot for drive ' + key)
      yield {
        drive: d.i,
        way: segment.way,
        reverse: segment.reverse,
        at: s.at,
        file: s.file,
        point: s.point,
      }
    }
  }
}

// Keep a removal separate from confirmed coverage. A changed camera, a
// conflicting map row or a stale observation can also drop a prior lead.
export function comparePass(prior, current, reviewed) {
  const previous = new Set(prior.jobs.flatMap((job) => job.ways))
  const now = new Set(current.flatMap((job) => job.ways))
  const dropped = [...previous].filter((way) => !now.has(way))
  return {
    added: [...now].filter((way) => !previous.has(way)),
    remaining: [...now].filter((way) => previous.has(way)).length,
    covered: dropped.filter((way) => reviewed.get(way)?.need === 'covered'),
    otherRemovals: dropped.filter((way) => reviewed.get(way)?.need !== 'covered'),
  }
}
export async function buildQueue({ area, review, out, previous }) {
  if (!area || !out || !/^[a-z0-9-]+$/.test(area))
    throw Error('Use --area NAME --out DIR [--review DIR] [--previous DIR]')
  const entries = (await read(join(catalog, 'districts.json'))).chunks.filter((t) => t.area === area)
  if (!entries.length) throw Error('No public district data for this area.')
  const tiles = []
  for (const t of entries) {
    if (!/^16\/\d+\/\d+$/.test(t.key)) throw Error('Invalid district tile')
    const bytes = await readFile(join(catalog, t.key, 'district.json'))
    if (createHash('sha256').update(bytes).digest('hex') !== t.sha256)
      throw Error('District hash mismatch: ' + t.key)
    const tile = JSON.parse(bytes)
    if (tile.key !== t.key || tile.area !== area || tile.version !== 1)
      throw Error('Mismatched district')
    tiles.push({ ...tile, bbox: t.bbox })
  }
  const reviewed = await reviewedBuildings()
  const model = prepareDistrict(tiles, reviewed)
  const views = await Array.fromAsync(
    driveViews(area, review || join(repo, 'previews/District-review', area)),
  )
  const { queue, checked } = districtJobs(area, model, views)
  const prior = previous && (await read(join(previous, 'index.json')))
  if (
    prior &&
    (prior.area !== area ||
      prior.version !== 1 ||
      !prior.jobs?.every((job) => job.ways?.every(Number.isSafeInteger)))
  )
    throw Error('Previous queue must be for this area.')
  const local = relative(repo, resolve(out))
  if (local !== '..' && !local.startsWith('..' + sep) && !local.startsWith('previews' + sep))
    throw Error('Keep review output outside the repository or in previews.')
  await mkdir(out, { recursive: true, mode: 0o700 })
  const target = relative(repo, await realpath(out))
  if (!target.startsWith('..' + sep) && !target.startsWith('previews' + sep))
    throw Error('Choose a private output directory.')
  if ((await readdir(out)).length) throw Error('Choose an empty output directory for a new review.')
  const save = async (file, data) => {
    const dest = join(out, file)
    await mkdir(dirname(dest), { recursive: true, mode: 0o700 })
    await writeFile(dest, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
  }
  const jobs = []
  for (const [tile, features] of Map.groupBy(queue, (f) => f.properties.tile)) {
    const path = tile + '.geojson',
      result = 'returns/' + tile + '.json',
      first = features[0].properties
    jobs.push({
      tile,
      path,
      result,
      count: features.length,
      firstRank: first.rank,
      topScore: first.score,
      ways: features.map((f) => f.properties.way),
    })
    await save(path, {
      type: 'FeatureCollection',
      tile,
      area,
      result,
      attribution: credit,
      task: 'Review only these walls. Compare each simulated view with dated public photography. In the local result file, report the OSM way, wall alignment, capture date, author, source, license and any conflicts or missing evidence. Do not infer a current tenant or edit shared indexes.',
      features,
    })
  }
  const summary = {
    tiles: tiles.length,
    buildings: model.total,
    ...model.skipped,
    eligible: model.targets.size,
    shots: views.length,
    checked,
    queued: queue.length,
    withoutView: model.targets.size - queue.length,
    jobs: jobs.length,
  }
  await save('index.json', {
    version: 1,
    area,
    attribution: credit,
    summary,
    changes: prior ? comparePass(prior, jobs, reviewed) : undefined,
    jobs,
  })
  return summary
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      area: { type: 'string' },
      review: { type: 'string' },
      out: { type: 'string' },
      previous: { type: 'string' },
    },
  })
  console.log(await buildQueue(values))
}
