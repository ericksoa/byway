// Local QA only. Inputs are a public Overpass road extract with node IDs
// and geometry, an optional node/barrier extract and a GeoJSON boundary.
// node scripts/network-review.mjs --input DIR --area troutdale --output DIR
// Inputs: NAME-roads.json, NAME-boundary.json and optional NAME-features.json.
// --plan checks coverage offline. --ids 0,7 --motion 7:950 adds a silent
// six-second clip to drive 7 starting at 950 m, encoded with local ffmpeg.
// Browser frames sample the simulator at stations, not a navigation replay.
// --uncertain checks only unnamed service lanes. Access is unconfirmed.
import { parseArgs } from 'node:util'
import { readFile, writeFile, mkdir, readdir, stat, mkdtemp, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { corridorRoads } from '../server/corridor-roads.mjs'
import { atlas } from './network-review/atlas.mjs'
import { network, traversals, routeFor, serviceAudit } from './network-review/graph.mjs'
const { values: v } = parseArgs({
  options: {
    input: { type: 'string' },
    area: { type: 'string' },
    output: { type: 'string' },
    root: { type: 'string' },
    start: { type: 'string' },
    limit: { type: 'string' },
    offset: { type: 'string' },
    plan: { type: 'boolean' },
    resume: { type: 'boolean' },
    stage: { type: 'string' },
    motion: { type: 'string' },
    boundarySource: { type: 'string' },
    ids: { type: 'string' },
    cold: { type: 'boolean' },
    step: { type: 'string' },
    spacing: { type: 'string' },
    uncertain: { type: 'boolean' },
  },
})
const { input, area, output } = v
if (!input || !area || !output || !/^[a-z0-9-]+$/.test(area))
  throw Error('Use --input DIR --area NAME --output DIR')
const root = resolve(v.root || '.')
const read = async (file) => JSON.parse(await readFile(file, 'utf8'))
const write = (name, value) => writeFile(join(output, name + '.json'), JSON.stringify(value) + '\n')
const source = (type) => read(join(input, area + '-' + type + '.json'))
const osm = await source('roads')
const boundary = await source('boundary')
const features = await source('features').catch((e) => {
  if (e.code !== 'ENOENT') throw e
})
const raw = network(osm, boundary, features, v.uncertain)
const graph = v.uncertain ? serviceAudit(raw) : raw
const corridor = corridorRoads({ elements: [...graph.byWay.values(), ...graph.nodes.values()] })
const seed = v.start
  ? Number(v.start)
  : !v.uncertain && area === 'russian-hill'
    ? [...graph.touch].find(
        ([, rows]) =>
          rows.some((w) => w.tags.name === 'Polk Street') &&
          rows.some((w) => w.tags.name === 'Bay Street'),
      )?.[0]
    : undefined
if (!v.uncertain && area === 'russian-hill' && !seed)
  throw Error('Bay and Polk intersection unavailable')
const plans = traversals(graph, seed)
if (v.uncertain) {
  const tile = (p) => Math.floor(p[0].line[0][0] * 300) * 65536 + Math.floor(p[0].line[0][1] * 400)
  plans.sort((a, b) => tile(a) - tile(b))
}
const drives = plans.map((trip) => routeFor(graph, trip))
const sum = (edges) => ({
  count: edges.length,
  km: +(edges.reduce((s, e) => s + e.length, 0) / 1000).toFixed(4),
})
const stats = (items) => Object.fromEntries(Object.entries(items).map(([k, v]) => [k, sum(v)]))
const counts = (edges) => ({
  ...sum(edges),
  ways: new Set(edges.map((e) => e.way)).size,
  streetNames: new Set(edges.map((e) => graph.byWay.get(e.way).tags.name).filter(Boolean)).size,
})
const overview = {
  area,
  scope: v.uncertain
    ? 'Simulator QA only · unnamed service roads · public access unconfirmed'
    : 'Mapped road coverage · one pass per eligible centerline',
  startNode: seed,
  source: osm.osm3s,
  features: features?.osm3s,
  corridorWays: corridor.ways.length,
  mappedLamps: corridor.lamps.length,
  eligible: counts(graph.edges),
  uncertain: sum(graph.edges.filter((e) => e.uncertain)),
  byClass: stats(Object.groupBy(graph.edges, (e) => e.highway)),
  excluded: stats(Object.groupBy(graph.excluded, (e) => e.reason)),
  malformed: graph.missing.length,
  drives: drives.length,
  bounds: boundary.features?.[0]?.properties?.name || boundary.features?.[0]?.properties?.NAME,
  boundary: boundary.features?.[0]?.properties,
  boundarySource: v.boundarySource,
}
await mkdir(join(output, 'drives'), { recursive: true })
await mkdir(join(output, 'shots'), { recursive: true })
console.log(overview)
await write('plan', {
  ...overview,
  drives: drives.map(({ route, segments }, i) => ({
    i,
    distance: route.distance,
    from: route.from,
    to: route.to,
    segments,
  })),
})
await write('excluded', { ...overview, excluded: graph.excluded, malformed: graph.missing })
if (v.plan) process.exit(0)

const options = {
  step: Number(v.step ?? 40),
  spacing: Number(v.spacing ?? 85),
  stage: Number(v.stage ?? 4),
  cold: !!v.cold,
  serviceAudit: !!v.uncertain,
  motion: v.motion,
}
const { step, spacing, stage } = options
if (![0, 4, 5].includes(stage) || ![step, spacing].every((n) => Number.isFinite(n) && n >= 1))
  throw Error('Invalid graphics stage or station interval')
function samples({ segments }) {
  return segments.flatMap(({ at, until, key }) => {
    if (v.uncertain) return [{ at: (at + until) / 2, key, save: true }]
    const length = until - at
    const pictures = Math.ceil(length / spacing),
      width = length / pictures
    const per = 2 * Math.ceil(Math.max(0, width / step - 1) / 2) + 1
    return Array.from({ length: pictures * per }, (_, i) => ({
      at: at + ((i + 0.5) * width) / per,
      key,
      save: i % per === Math.floor(per / 2),
    }))
  })
}
const client = (
  await readFile(fileURLToPath(new URL('./network-review/browser.mjs', import.meta.url)), 'utf8')
).replaceAll('../../src/', '/src/')
// Resuming is useful after network failures. Don't carry captures forward
// across a renderer edit, a new geography package or changed test settings.
const hash = createHash('sha256').update(client)
for (const folder of ['src', 'public/geography']) {
  const base = join(root, folder)
  for (const file of (await readdir(base, { recursive: true })).sort()) {
    if (!/\.(js|mjs|json|geojson)$/.test(file)) continue
    hash.update(file).update(await readFile(join(base, file)))
  }
}
hash.update(JSON.stringify(corridor))
const version = hash.digest('hex')
const motion = new Map((v.motion?.split(',') || []).map((q) => q.split(':').map(Number)))
for (const [i, at] of motion)
  if (!drives[i] || !Number.isFinite(at) || at < 0 || at >= drives[i].route.distance)
    throw Error('Motion needs a valid drive:station in metres')
const cacheDir = await mkdtemp(join(resolve(output), '.vite-'))
const server = await createServer({
  cacheDir,
  root,
  configFile: false,
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  logLevel: 'error',
  plugins: [
    {
      name: 'review',
      resolveId(id) {
        if (id === '/review-driver.js') return id
      },
      load(id) {
        if (id === '/review-driver.js') return client
      },
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/api/streets/window' && req.method === 'POST') {
            req.resume()
            res.setHeader('Content-Type', 'application/json')
            return res.end('[]')
          }
          if (req.url !== '/drive.html') return next()
          res.setHeader('Content-Type', 'text/html')
          res.end(
            '<!doctype html><link rel="icon" href="data:,"><style>body{margin:0}main,canvas{width:100vw;height:100vh}</style><main></main>',
          )
        })
      },
    },
  ],
})
await server.listen()
let browser, page
const completed = new Map(),
  visited = new Set(),
  runtime = { node: process.version },
  snapshots = [],
  exceptions = [],
  reportsByField = { survey: {}, geometry: {} },
  heights = [],
  videos = [],
  warnings = [],
  failures = [],
  errors = []
const init = async () => {
  await page?.close()
  page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err.message.slice(0, 200))
  })
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 300))
  })
  await page.goto(server.resolvedUrls.local[0] + 'drive.html')
  await page.evaluate(async () => {
    window.renderDrive = (await import('/review-driver.js')).run
  })
}
const offset = Number(v.offset || 0),
  limit = Number(v.limit || drives.length)
const subset = v.ids?.split(',').map(Number)
if (subset?.some((i) => !drives[i])) throw Error('Drive not found in current plan')
const started = Date.now()
let frames = 0,
  shots = 0,
  done = 0
try {
  browser = await chromium.launch({ channel: process.env.CHROME || 'chrome' })
  runtime.browser = 'Chrome ' + browser.version()
  await init()
  for (const [i, drive] of drives.entries()) {
    if (i < offset || i >= offset + limit || (subset && !subset.includes(i))) continue
    const prefix = 'drives/' + String(i).padStart(4, '0')
    const signature = createHash('sha256')
      .update(JSON.stringify([drive, options, root, version]))
      .digest('hex')
    let result
    if (v.resume) result = await read(join(output, prefix + '.json')).catch(() => null)
    if (result?.signature === signature) {
      const files = result.motion ? [...result.shots, result.motion] : result.shots
      const valid = await Promise.all(
        files.map((row) =>
          stat(join(output, row.file))
            .then((f) => f.size > 500)
            .catch(() => false),
        ),
      )
      if (!valid.every(Boolean)) result = null
    }
    if (result?.signature !== signature) {
      const begin = Date.now()
      try {
        if (options.cold && done) await init()
        const points = samples(drive)
        if (!v.uncertain && !i) points.unshift({ at: 0, key: drive.segments[0].key, save: true })
        result = await page.evaluate((data) => window.renderDrive(data), {
          ...drive,
          corridor,
          samples: points,
          motionAt: motion.get(i),
          stage,
        })
        if (
          result.frames.length !== points.length ||
          result.shots.length !== points.filter((p) => p.save).length
        )
          throw Error('Incomplete capture')
        for (const [n, shot] of result.shots.entries()) {
          shot.file = 'shots/' + String(i).padStart(4, '0') + '-' + String(n).padStart(3, '0') + '.jpg'
          await writeFile(join(output, shot.file), Buffer.from(shot.image, 'base64'))
          delete shot.image
        }
        if (result.motion) {
          const file = 'motion-' + i + '.mp4'
          const input = Buffer.concat(result.motion.frames.map((q) => Buffer.from(q, 'base64')))
          const encoded = spawnSync(
            'ffmpeg',
            [
              '-loglevel',
              'error',
              '-y',
              '-f',
              'image2pipe',
              '-vcodec',
              'mjpeg',
              '-framerate',
              '24',
              '-i',
              'pipe:0',
              '-c:v',
              'libx264',
              '-threads',
              '2',
              '-preset',
              'fast',
              '-crf',
              '18',
              '-pix_fmt',
              'yuv420p',
              '-movflags',
              '+faststart',
              join(output, file),
            ],
            { input },
          )
          if (encoded.status !== 0)
            throw Error('Could not encode motion: ' + (encoded.stderr || encoded.error))
          result.motion.drive = i
          result.motion.file = file
          result.motion.frames = result.motion.frames.length
        }
        Object.assign(result, { signature, id: i, ms: Date.now() - begin, errors: errors.splice(0) })
        await write(prefix, result)
        console.log(
          area,
          i,
          drive.route.from.name,
          'to',
          drive.route.to.name,
          Math.round(drive.route.distance) + 'm',
          result.frames.length + ' frames',
          result.shots.length + ' shots',
          result.ms + 'ms',
          result.errors.length + ' errors',
        )
      } catch (e) {
        console.warn(i, e.message.slice(0, 400))
        failures.push({ i, error: e.message.slice(0, 500), segments: drive.segments })
        await init()
        continue
      }
    }
    runtime.device = result.device
    if (result.motion) videos.push(result.motion)
    for (const r of result.reports) {
      snapshots.push(r)
      for (const field of Object.keys(reportsByField)) {
        for (const [name, value] of Object.entries(r[field] || {})) {
          if (!Number.isFinite(value)) continue
          const stats = (reportsByField[field][name] ??= { max: 0, updatesWithData: 0 })
          stats.max = Math.max(stats.max, value)
          if (value > 0) stats.updatesWithData++
        }
      }
    }
    for (const point of result.frames) {
      const r = result.reports[point.report]
      if (!r?.survey?.layers || !r?.elevated || !r?.aerial || !r?.geometry?.roadStrips)
        exceptions.push({
          drive: i,
          at: point.at,
          key: point.key,
          survey: !!r?.survey?.layers,
          elevation: !!r?.elevated,
          aerial: !!r?.aerial,
          roads: !!r?.geometry?.roadStrips,
        })
      visited.add(point.key)
      heights.push(point.altitude)
    }
    done++
    frames += result.frames.length
    shots += result.shots.length
    for (const error of result.errors) warnings.push({ drive: i, error })
    for (const f of result.shots) {
      if (!completed.has(f.key)) completed.set(f.key, [])
      completed.get(f.key).push({ ...f, drive: i })
    }
  }
} finally {
  await browser?.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
  const rendered = graph.edges.filter((e) => completed.has(e.key))
  const missing = graph.edges.filter((e) => !completed.has(e.key))
  const summary = {
    ...overview,
    options,
    version,
    warnings,
    done,
    frames,
    shots,
    runtime,
    traversed: counts(graph.edges.filter((e) => visited.has(e.key))),
    rendered: counts(rendered),
    motion: videos,
    elevation: {
      min: Math.min(...heights),
      max: Math.max(...heights),
      invalid: heights.filter((h) => !Number.isFinite(h)).length,
    },
    geography: { complete: frames - exceptions.length, exceptions: exceptions.length },
    updates: {
      reported: snapshots.length,
      withSurvey: snapshots.filter((r) => r.survey?.layers).length,
      withElevation: snapshots.filter((r) => r.elevated).length,
      withAerial: snapshots.filter((r) => r.aerial).length,
      withOpposingWays: snapshots.filter((r) => r.opposing?.length).length,
      withHouses: snapshots.filter((r) => r.geometry?.house > 0).length,
    },
    missing: sum(missing),
    failed: failures.length,
    seconds: (Date.now() - started) / 1000,
  }
  await write('missing', { failures, missing, malformed: graph.missing })
  await write('geography', {
    ...summary.geography,
    exceptions,
    reportsByField,
    description:
      'Maxima are per district rebuild. Rebuilt windows overlap, so adding their counts would double-count objects.',
  })
  await write('coverage', summary)
  await writeFile(join(output, 'index.html'), atlas(graph, summary, completed))
  console.log(summary)
  if (failures.length) process.exitCode = 1
}
