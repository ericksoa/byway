// Import a reviewed, local packet. Never publish, geocode or scrape at run time.
// Input, field meanings and the independent rights of each source are documented
// in public/geography/README.md. Run with no arguments to audit all stored tiles.
import { validRelief } from '../src/photo-relief.js'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, readdir, rename, copyFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import sharp from 'sharp'

const root = fileURLToPath(new URL('../public/geography/', import.meta.url))
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const color = /^#[a-fA-F0-9]{6}$/
const encode = (v) => JSON.stringify(v, null, 2) + '\n'
const source = '© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright'
const legal = new Set([
  'CC BY-SA 4.0',
  'CC BY-SA 3.0',
  'CC BY 4.0',
  'CC BY 3.0',
  'CC0',
  'Public domain',
  'etalab-2.0',
])
async function save(path, data) {
  const temp = path + '.new-' + process.pid
  await writeFile(temp, encode(data))
  await rename(temp, path)
}
export function chunkOf([x, y]) {
  const n = 2 ** 16
  return (
    '16/' +
    Math.floor((n * (x + 180)) / 360) +
    '/' +
    Math.floor((n * (1 - Math.asinh(Math.tan((y * Math.PI) / 180)) / Math.PI)) / 2)
  )
}
const finite = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
function bounds(pts) {
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
function tileFor(b) {
  const [a, c, u, v] = bounds(b.geometry.coordinates[0])
  return chunkOf([(a + u) / 2, (c + v) / 2])
}
function validate(b, media) {
  const pts = b.geometry.coordinates[0],
    p = b.properties
  assert.equal(b.id, 'w' + p.way)
  assert(Number.isSafeInteger(p.way) && p.way > 0)
  assert.equal(b.geometry.type, 'Polygon')
  assert(pts.length >= 4 && pts.every((v) => finite(v) && Math.abs(v[0]) < 180 && Math.abs(v[1]) < 85))
  assert.deepEqual(pts[0], pts.at(-1))
  assert(p.name && p.height > 1 && p.height < 1000 && p.levels >= 1 && p.levels <= 200)
  assert(color.test(p.wallColor) && color.test(p.trimColor))
  if (p.shell) {
    const { use, material, dome } = p.shell
    assert(['school', 'college', 'university', 'sports_hall'].includes(use))
    assert(['brick', 'concrete'].includes(material))
    if (dome) {
      assert(Number.isFinite(dome.radius) && dome.radius > 1 && dome.radius <= 120)
      assert(
        Number.isFinite(dome.rise) &&
          dome.rise > 0 &&
          dome.rise <= dome.radius &&
          dome.rise <= p.height - 2.5,
      )
      assert(color.test(dome.color) && /^https:\/\//.test(dome.evidence))
    }
  }
  assert(p.observations.length && p.asOf)
  for (const f of p.observations) {
    assert(['texture', 'model', 'reference'].includes(f.use))
    const m = media[f.source]
    assert(
      m?.author && m.title && m.date && legal.has(m.license),
      'Invalid or incomplete source ' + f.source,
    )
    for (const u of [m.sourceURL, m.photoURL, m.licenseURL, ...(f.evidence || [])])
      assert(/^https?:\/\//.test(u), u)
    assert(/^[a-z0-9][a-z0-9-]*\.jpg$/.test(m.file))
    if (f.relief !== undefined)
      assert(f.use === 'texture' && validRelief(f.relief), 'Invalid relief on ' + f.id)
    if (f.curb) {
      assert.equal(f.use, 'texture')
      assert.equal(f.curb.evidence, 'photo')
      assert.equal(f.curb.orientation, 'parallel')
      assert(Number.isSafeInteger(f.curb.way) && f.curb.way > 0)
    }
    if (f.use !== 'texture') continue
    assert(
      f.wall?.length === 2 &&
        f.wall.every(
          (pt) => finite(pt) && pts.some((v) => Math.hypot(pt[0] - v[0], pt[1] - v[1]) < 0.000001),
        ),
      f.id + ' endpoints',
    )
    assert(
      f.quad?.length === 4 &&
        f.quad.every((q) => finite(q) && q.every((v, i) => v >= 0 && v <= m.size[i])),
      f.id + ' image bounds',
    )
    const corners = f.quad
    for (let j = 0; j < 4; j++) {
      const [a, d] = corners[j],
        [e, g] = corners[(j + 1) % 4],
        [h, k] = corners[(j + 2) % 4]
      assert((e - a) * (k - d) - (g - d) * (h - a) > 1, 'Check clockwise quad ' + f.id)
    }
    if (f.projection === 'panorama') assert.equal(m.size[0], m.size[1] * 2)
  }
}
async function checkImage(folder, m) {
  const data = await readFile(join(folder, m.file))
  assert.equal(sha(data), m.sha256, m.file + ' changed')
  const { width, height, format } = await sharp(data).metadata()
  assert.deepEqual([width, height, format], [...m.size, 'jpeg'])
}
async function importArea(dir, area) {
  const { facades, sources } = await json(join(dir, 'facades.json'))
  const { osm3s, elements } = await json(join(dir, 'footprints.json'))
  const packets = new Map()
  for (const [way, obs] of Map.groupBy(facades, (f) => f.way)) {
    const main = obs.find((f) => f.role === 'front') || obs[0]
    const { name, levels, height, address, wallColor, trimColor } = main
    const w = elements.find((w) => w.id === way && w.type === 'way')
    const relation =
      main.relation && elements.find((m) => m.type === 'relation' && m.id === main.relation)
    const outer =
      relation?.tags?.building &&
      relation.members.some((m) => m.type === 'way' && m.role === 'outer' && m.ref === way)
    assert(
      (w?.tags?.building || outer) && w.nodes?.length >= 4 && w.nodes[0] === w.nodes.at(-1),
      'Unclosed or missing building ' + way,
    )
    const ring = w.geometry.map((v) => [v.lon, v.lat])
    // Subdivide only a recorded straight edge for a partial image. The
    // original end points stay present. Do not extend a photo to fill a block.
    const splits = new Map()
    for (const f of obs)
      if (f.fullWall) {
        const [a, b] = f.fullWall,
          ix = (p) => ring.findIndex(([x, y]) => x === p[0] && y === p[1])
        const i = ix(a),
          j = ix(b)
        assert(i >= 0 && j >= 0 && Array.isArray(f.wallFraction) && f.wallFraction.length === 2)
        const forward = (i + 1) % (ring.length - 1) === j
        assert(forward || (j + 1) % (ring.length - 1) === i)
        const edge = forward ? i : j
        if (!splits.has(edge)) splits.set(edge, new Map())
        for (const [k, t] of f.wallFraction.entries()) {
          assert(Number.isFinite(t) && t >= 0 && t <= 1)
          const local = a.map((x, l) => x + (b[l] - x) * t)
          assert(local.every((x, l) => Math.abs(x - f.wall[k][l]) < 0.00000001))
          if (t > 0 && t < 1) splits.get(edge).set(forward ? t : 1 - t, local)
        }
      }
    for (const [i, parts] of [...splits].sort(([a], [b]) => b - a))
      ring.splice(i + 1, 0, ...[...parts].sort(([a], [b]) => a - b).map(([, p]) => p))
    const b = {
      type: 'Feature',
      id: 'w' + way,
      geometry: { type: 'Polygon', coordinates: [ring] },
      properties: {
        way,
        relation: main.relation,
        placement: main.placement,
        shell: main.shell,
        area,
        name,
        address,
        levels,
        height,
        wallColor,
        trimColor,
        heightSource: Number((w.tags ?? relation.tags).height) === height ? 'OSM' : 'estimate',
        levelSource:
          Number((w.tags ?? relation.tags)['building:levels']) === levels
            ? 'OSM'
            : 'photo interpretation',
        asOf: osm3s.timestamp_osm_base,
        observations: obs.map(
          ({
            id,
            wall,
            quad,
            source,
            projection,
            use,
            role,
            cap,
            entry,
            notes,
            evidence,
            shape,
            curb,
            relief,
            placement,
            wallFraction,
          }) => ({
            id,
            source,
            use: placement === 'inferred' ? 'reference' : use,
            wall,
            wallFraction,
            projection,
            quad,
            role,
            cap,
            entry,
            notes,
            evidence,
            shape,
            curb,
            relief,
          }),
        ),
      },
    }
    validate(b, sources)
    const key = tileFor(b)
    if (!packets.has(key)) {
      const photoFile = join(root, key, 'sources.json')
      const read = async (path, fallback) =>
        json(path).catch((e) => {
          if (e.code === 'ENOENT') return fallback
          throw e
        })
      packets.set(key, {
        features: (await read(join(root, key, 'buildings.geojson'), { features: [] })).features,
        media: await read(photoFile, {}),
      })
    }
    const packet = packets.get(key)
    packet.features = packet.features.filter((f) => f.id !== b.id)
    packet.features.push(b)
    for (const f of obs) {
      const m = sources[f.source]
      await checkImage(dir, m)
      const existing = packet.media[f.source]
      if (existing && existing.sha256 !== m.sha256)
        throw Error('Version the replacement source ' + f.source)
      packet.media[f.source] = m
    }
  }
  for (const [key, { features, media }] of packets) {
    const folder = join(root, key)
    await mkdir(folder, { recursive: true })
    for (const [k, v] of Object.entries(media))
      if (sources[k]) await copyFile(join(dir, v.file), join(folder, v.file))
    await save(join(folder, 'sources.json'), media)
    await save(join(folder, 'buildings.geojson'), {
      type: 'FeatureCollection',
      attribution: source,
      features: features.sort((a, b) => a.id.localeCompare(b.id)),
    })
  }
}
async function audit(write) {
  const manifest = { version: 1, chunks: [], facilities: [] }
  const ids = new Set()
  for (const path of (await readdir(root, { recursive: true })).sort()) {
    if (/^16\/\d+\/\d+\/facilities\.json$/.test(path)) {
      const key = path.slice(0, path.lastIndexOf('/')),
        dir = join(root, key)
      const data = await readFile(join(root, path))
      const { area, bbox, buildings, sources, coveredWays, asOf } = JSON.parse(data)
      assert(asOf && area && bbox.length === 4 && bbox.every(Number.isFinite))
      assert.equal(key, chunkOf([(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2]))
      for (const [id, b] of Object.entries(buildings)) {
        assert(/^[wr]\d+$/.test(id) && b.name && ['terminal', 'parking'].includes(b.type))
        assert.equal(
          b.url,
          'https://www.openstreetmap.org/' + (id[0] === 'w' ? 'way' : 'relation') + '/' + id.slice(1),
        )
      }
      assert(coveredWays.every((id) => Number.isSafeInteger(id) && id > 0))
      for (const m of Object.values(sources)) {
        assert(m.title && m.date && m.author && legal.has(m.license) && /^[a-z0-9-]+\.jpg$/.test(m.file))
        for (const u of [m.sourceURL, m.licenseURL, m.photoURL]) assert(/^https:\/\//.test(u))
        await checkImage(dir, m)
      }
      manifest.facilities.push({
        key,
        area,
        bbox,
        buildings: Object.keys(buildings).length,
        photos: Object.keys(sources).length,
        sha256: sha(data),
      })
      continue
    }
    if (!/^16\/\d+\/\d+\/buildings\.geojson$/.test(path)) continue
    const key = path.slice(0, path.lastIndexOf('/')),
      dir = join(root, key)
    const media = await json(join(dir, 'sources.json'))
    const bytes = await readFile(join(root, path))
    const { features } = JSON.parse(bytes)
    for (const f of features) {
      validate(f, media)
      assert.equal(tileFor(f), key)
      assert(!ids.has(f.id), f.id)
      ids.add(f.id)
    }
    for (const [k, m] of Object.entries(media)) {
      assert(
        features.some((f) => f.properties.observations.some((o) => o.source === k)),
        key + ' unused ' + k,
      )
      await checkImage(dir, m)
    }
    manifest.chunks.push({
      key,
      area: features[0].properties.area,
      bbox: bounds(features.flatMap((f) => f.geometry.coordinates[0])),
      buildings: features.length,
      photos: Object.keys(media).length,
      sha256: sha(bytes),
    })
  }
  const path = join(root, 'index.json')
  if (write) await save(path, manifest)
  else assert.deepEqual(await json(path), manifest)
  console.log(
    manifest.chunks.length,
    'geographic chunks,',
    ids.size,
    'buildings,',
    manifest.chunks.reduce((n, b) => n + b.photos, 0),
    'photo entries,',
    manifest.facilities.length,
    'facility chunks',
  )
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , dir, area] = process.argv
  if (dir && area) await importArea(resolve(dir), area)
  else if (dir && dir !== '--index') throw Error('Expected bundle folder and region or --index')
  await audit(!!dir)
}
