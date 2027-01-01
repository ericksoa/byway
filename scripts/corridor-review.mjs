// Read-only public route QA. Supply a Byway route and a verified inventory
// with absolute metre offsets. Screenshots are sparse spatial samples;
// motion clips use the simulator's ordinary time-based driving controller.
import { parseArgs } from 'node:util'
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { stations } from './corridor-review/measure.mjs'
import { gallery } from './corridor-review/gallery.mjs'

const { values: v } = parseArgs({
  options: {
    offline: { type: 'boolean' },
    ...Object.fromEntries(
      ['route', 'inventory', 'out', 'start', 'end', 'step', 'stage', 'hour', 'motion', 'width'].map(
        (key) => [key, { type: 'string' }],
      ),
    ),
  },
})
if (!v.route || !v.out)
  throw Error('Use --route FILE --inventory FILE --out DIR [--step 40] [--motion 1500,5580]')
const read = async (path) => JSON.parse(await readFile(path, 'utf8'))
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const route = await read(v.route)
const inventory = v.inventory ? await read(v.inventory) : { signs: [], supplemental: {} }
const start = Number(v.start ?? 0),
  end = Math.min(route.distance, Number(v.end ?? route.distance)),
  step = Number(v.step ?? 40),
  stage = Number(v.stage ?? 4),
  hour = Number(v.hour ?? 14.1),
  width = Number(v.width ?? 960)
if (
  !Array.isArray(route.coordinates) ||
  !Array.isArray(inventory.signs) ||
  !(
    start >= 0 &&
    end > start &&
    step >= 1 &&
    step <= 100 &&
    hour >= 0 &&
    hour < 24 &&
    width >= 480 &&
    width <= 1920 &&
    width % 32 === 0 &&
    [0, 4, 5].includes(stage)
  )
)
  throw Error('Invalid input settings')
const motion = v.motion?.split(',').map(Number) || []
if (motion.some((m) => !(m >= start && m < end))) throw Error('Invalid motion start')
const root = resolve(v.out)
await mkdir(join(root, 'shots'), { recursive: true })
await mkdir(join(root, 'sections'), { recursive: true })
const save = (file, obj) => writeFile(join(root, file + '.json'), JSON.stringify(obj) + '\n')
const settings = {
  start,
  end,
  step,
  stage,
  hour,
  width,
  height: (width * 9) / 16,
  speed: 25,
  offline: !!v.offline,
}
const coverage = {
  settings,
  distance: route.distance,
  routeHash: digest(route),
  inventoryHash: digest(inventory),
  roadTags: inventory.signs.filter((s) => s.type === 'road').length,
  source: '© OpenStreetMap contributors · https://www.openstreetmap.org/copyright',
  sections: [],
  errors: [],
  motion: [],
}
const cacheDir = await mkdtemp(join(root, '.vite-'))
const server = await createServer({
  cacheDir,
  configFile: false,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  plugins: [
    {
      name: 'corridor-review',
      configureServer(s) {
        s.middlewares.use((req, res, next) => {
          if (req.method === 'POST' && req.url === '/api/streets/window') {
            req.resume()
            res.setHeader('Content-Type', 'application/json')
            return res.end('[]')
          }
          if (req.url !== '/corridor.html') return next()
          res.setHeader('Content-Type', 'text/html')
          res.end(
            '<!doctype html><link rel="icon" href="data:,"><style>body{margin:0}main,canvas{width:100vw;height:100vh}</style><main></main>',
          )
        })
      },
    },
  ],
})
let browser, page
const frames = [],
  timer = Date.now()
async function launch() {
  await page?.close().catch(() => {})
  page = await browser.newPage({ viewport: { width, height: settings.height } })
  if (v.offline) {
    const local = new URL(server.resolvedUrls.local[0]).origin
    await page.route(/^https?:/, (request) =>
      new URL(request.request().url()).origin === local
        ? request.continue()
        : request.abort('internetdisconnected'),
    )
  }
  page.on('pageerror', (e) => coverage.errors.push(e.message.slice(0, 180)))
  page.on('response', (r) => {
    if (r.status() >= 400)
      coverage.errors.push(r.status() + ' ' + new URL(r.url()).pathname.slice(0, 180))
  })
  await page.goto(server.resolvedUrls.local[0] + 'corridor.html')
  coverage.browser = browser.version()
  coverage.runtime = await page.evaluate(
    async (options) => (await import('/scripts/corridor-review/browser.mjs')).open(options),
    { route, inventory, ...settings },
  )
}

try {
  await server.listen()
  browser = await chromium.launch({ channel: process.env.CHROME || 'chrome' })
  await launch()
  for (let lo = start; lo < end; lo += 1000) {
    const hi = Math.min(lo + 1000, end),
      sample = stations(lo, hi, step, hi === end)
    const t = Date.now()
    let result
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        result = await page.evaluate((points) => window.capture(points), sample)
        break
      } catch (e) {
        coverage.errors.push({ at: lo, attempt, error: e.message.slice(0, 400) })
        if (attempt) throw e
        await launch()
      }
    }
    if (result.length !== sample.length) throw Error('Missing driver samples')
    for (const { row, image } of result) {
      if (image) {
        row.file = 'shots/' + String(Math.round(row.at * 1000)).padStart(9, '0') + '.jpg'
        await writeFile(join(root, row.file), Buffer.from(image, 'base64'))
      }
      frames.push(row)
    }
    const rows = result.map((r) => r.row)
    const section = {
      from: lo,
      to: hi,
      ms: Date.now() - t,
      frames: rows.length,
      shots: rows.filter((r) => r.file).length,
      issues: rows.filter((r) => r.flags.length).length,
    }
    coverage.sections.push(section)
    await save('sections/' + String(Math.round(lo)).padStart(6, '0'), rows)
    console.log(
      Math.round(hi) + 'm',
      section.ms + 'ms',
      section.shots + ' views',
      section.issues + ' flags',
      coverage.errors.length + ' errors',
    )
  }
  for (const at of motion) {
    const { images, start, end } = await page.evaluate((at) => window.motion(at), at)
    const file = 'motion-' + at + '.mp4'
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
        join(root, file),
      ],
      { input: Buffer.concat(images.map((row) => Buffer.from(row, 'base64'))) },
    )
    if (encoded.status !== 0) throw Error('Motion encode failed')
    coverage.motion.push({ start, end, file, fps: 24, frames: images.length })
  }
} finally {
  await browser?.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
  const sum = (key) => frames.filter((r) => r[key]).length
  const totals = {
    start: frames[0]?.at,
    end: frames.at(-1)?.at,
    samples: frames.length,
    saved: sum('file'),
    rebuilds: sum('rebuild'),
    maps: sum('map'),
    aerial: sum('aerial'),
    elevation: sum('elevation'),
    tagged: sum('way'),
    opposite: sum('opposite'),
    pairedAtCamera: sum('pairedAtCamera'),
    freewayPairedAtCamera: frames.filter((r) => r.freeway && r.pairedAtCamera).length,
    fittedAtCamera: frames.filter((r) => r.fittedPair && r.fittedPair === r.pairedAtCamera).length,
    survey: sum('survey'),
    terrainSamples: frames.filter((r) => Number.isFinite(r.intrusion)).length,
    deckSamples: frames.filter((r) => Number.isFinite(r.surface)).length,
    freeway: sum('freeway'),
    seconds: (Date.now() - timer) / 1000,
  }
  totals.flags = Object.fromEntries(
    Object.entries(
      Object.groupBy(
        frames.flatMap((r) => r.flags),
        (k) => k,
      ),
    ).map(([k, v]) => [k, v.length]),
  )
  coverage.totals = totals
  await save('frames', frames)
  await save('coverage', coverage)
  await save(
    'issues',
    frames.filter((r) => r.flags.length),
  )
  await writeFile(join(root, 'index.html'), gallery(frames, coverage))
  console.log(totals)
}
