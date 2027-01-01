import { streetEdits } from '../server/street-store.mjs'
import { regionalSides } from '../src/traffic-regions.js'
import { parkAtEnd } from '../src/film-parking.js'
import { createHash, randomUUID } from 'node:crypto'
import { on } from 'node:events'
import { constants, createReadStream, createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { copyFile, readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { exportHorizon } from './native-horizon.mjs'
import { withCitySigns } from '../server/route-cities.mjs'
import { routeBetween } from '../server/routes.mjs'
import { routeInventory } from '../server/native-route.mjs'
import { presetRoadside } from '../server/roadside.mjs'

const { values: v } = parseArgs({
  options: {
    session: { type: 'boolean' },
    ...Object.fromEntries(
      [
        'from',
        'to',
        'route-file',
        'inventory',
        'preset',
        'out',
        'fps',
        'speed',
        'length',
        'start',
        'hour',
        'radius',
      ].map((k) => [k, { type: 'string' }]),
    ),
  },
})
const { preset = 'sf-oakland', out = '/tmp/byway-native/scene' } = v
const start = Number(v.start ?? 0),
  length = Number(v.length ?? 250),
  fps = Number(v.fps ?? 30),
  speed = Number(v.speed ?? 11.5),
  hour = Number(v.hour ?? 16.75),
  radius = Number(v.radius ?? 180)
const knownPreset = /^(sf-oakland|sf-monterey|seattle-rainier|seattle-snoqualmie)(-reverse)?$/
const routeFile = v['route-file']
if (!knownPreset.test(preset)) throw Error('Unknown preset')
if (!!v.from !== !!v.to || [v.preset, v.from, routeFile].filter(Boolean).length > 1) {
  throw Error('Use --preset, --route-file, or both --from and --to')
}
const json = async (file) => JSON.parse(await readFile(file))
const route = routeFile
  ? await json(routeFile)
  : v.from
    ? await routeBetween(v.from, v.to)
    : await json('data/routes/' + preset + '.json')
if (
  !route?.from ||
  !route?.to ||
  !Array.isArray(route.roads) ||
  !Number.isFinite(route.distance) ||
  !Array.isArray(route.coordinates) ||
  route.coordinates.length < 2 ||
  !route.coordinates.every(
    (p) =>
      Array.isArray(p) &&
      p.length === 2 &&
      p.every(Number.isFinite) &&
      Math.abs(p[0]) <= 180 &&
      Math.abs(p[1]) <= 90,
  )
)
  throw Error('Expected a Byway OSRM route with valid endpoints, coordinates, distance and roads')
// Reuse an exact route file from the planner. Avoid geocoding again, and
// resolve only the matching direction of the bundled way/sign inventories.
if (!route.cities) Object.assign(route, withCitySigns(route))
if (!route.preset && !route.episode) route.drivingSides = regionalSides(route)
const id =
  routeFile || v.from
    ? route.preset
      ? route.preset + (route.reverse && !route.preset.endsWith('-reverse') ? '-reverse' : '')
      : null
    : preset
if (id && !knownPreset.test(id)) throw Error('Unknown route preset')
const end = Math.min(route.distance, start + length)
if (!(
  start >= 0 &&
  Number.isFinite(length) &&
  end > start &&
  end - start <= 320 &&
  fps >= 1 &&
  fps <= 120 &&
  speed >= 0.5 &&
  speed <= 100 &&
  hour >= 0 &&
  hour <= 24 &&
  radius > 0 &&
  radius <= 1500
))
  throw Error('Check shot bounds. One scene supports up to 320 metres.')
const episode = route.episode === 'golden-lombard'
const stock = v.inventory
  ? await json(v.inventory)
  : episode
    ? await json('data/episodes/future/inventory.json')
    : null
if (v.session && (!process.send || !routeFile || !v.out || v.inventory))
  throw Error('A session requires a planner route and a connected worker.')
const scenery = !id && !stock
const inventory = scenery ? routeInventory(route) : null
const presetData =
  stock ||
  (id
    ? {
        signs: (await json('data/signs/' + id + '.json')).signs,
        supplemental: await presetRoadside(id.replace(/-reverse$/, ''), id.endsWith('-reverse')),
      }
    : null)

// One browser and server per route. Rotate the write capability for every
// section so a late upload can never reach another section's files.
let upload
let prior = new Map()
const plugins = scenery ? [(await import('../server/scenery.mjs')).sceneryPlugin()] : []
const server = await createServer({
  // Keep the exporter isolated from a running development or field review
  // server. A shared optimizer cache can invalidate an in-flight module URL.
  cacheDir: '.cache/vite-native',
  configFile: false,
  envFile: false,
  plugins: [
    ...plugins,
    {
      name: 'native',
      configureServer(s) {
        s.middlewares.use(async (req, res, next) => {
          const decoder = /^\/draco\/(draco_wasm_wrapper\.js|draco_decoder\.(?:js|wasm))$/.exec(req.url)
          if (req.url === '/api/streets/window') {
            res.setHeader('Cache-Control', 'no-store')
            if (
              req.method !== 'POST' ||
              req.headers.origin !== 'http://' + req.headers.host ||
              !/^127\.0\.0\.1:\d+$/.test(req.headers.host) ||
              req.headers['content-type'] !== 'application/json'
            )
              return res.writeHead(403).end()
            let raw = ''
            for await (const part of req) {
              raw += part
              if (raw.length > 200) return res.writeHead(413).end()
            }
            try {
              const rows = await streetEdits.nearby(JSON.parse(raw)?.point)
              return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(rows))
            } catch {
              return res.writeHead(400).end()
            }
          }
          if (req.url === '/favicon.ico') {
            res.writeHead(204).end()
            return
          }
          if (decoder) {
            res.setHeader(
              'content-type',
              decoder[1].endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
            )
            createReadStream(
              resolve('node_modules/three/examples/jsm/libs/draco/gltf', decoder[1]),
            ).pipe(res)
            return
          }
          if (req.url === '/export.html') {
            res.setHeader('content-type', 'text/html')
            res.end(
              '<body style="margin:0"><link rel="icon" href="data:,"><main style="width:100vw;height:100vh"></main>',
            )
            return
          }
          if (!upload || !req.url.startsWith(upload.token) || req.method !== 'POST') return next()
          if (req.headers.origin !== 'http://' + req.headers.host) return res.writeHead(403).end()
          const { token, out, textures } = upload
          const file = req.url.slice(token.length)
          if (!/^(scene\.bin|textures\/\d+\.(png|jpg|webp))$/.test(file)) {
            res.writeHead(400).end()
            return
          }
          const dest = resolve(out, file)
          const texture = v.session && file.startsWith('textures/')
          const id = req.headers['x-byway-copy']
          if (id !== undefined) {
            // Only the server assigns source paths. Copy-on-write leaves
            // either section safe to release without affecting the other.
            const src = texture && prior.get(id)
            if (!src || !src.endsWith(file.slice(file.lastIndexOf('.')))) return res.writeHead(409).end()
            copyFile(src, dest, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE).then(
              () => {
                textures.set(id, dest)
                res.end()
              },
              () => res.writeHead(409).end(),
            )
            return
          }
          const hash = texture && createHash('sha256')
          if (hash) req.on('data', (chunk) => hash.update(chunk))
          pipeline(req, createWriteStream(dest)).then(
            () => {
              if (hash) textures.set(hash.digest('hex'), dest)
              res.end()
            },
            () => res.writeHead(500).end(),
          )
        })
      },
    },
  ],
  server: {
    port: 5695,
    host: '127.0.0.1',
    watch: null,
    hmr: false,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.cache/**', '**/previews/**'] },
  },
  logLevel: 'error',
})
await server.listen()
let browser
try {
  const env = Object.fromEntries(
    ['HOME', 'PATH', 'TMPDIR', 'LANG', 'LC_ALL', 'USER']
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]]),
  )
  browser = await chromium.launch({ channel: process.env.CHROME || 'chrome', env })
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  page.on('console', (m) => {
    if (['error', 'log'].includes(m.type())) console.log(m.text().slice(0, 200))
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0] + 'export.html')
  async function capture(out, start, end) {
    // Overlap the first map/sign queries with scenery and tile prefetch.
    const roadside = presetData ?? inventory(start, end)
    if (v.session && scenery)
      await page.evaluate(
        async ({ route, start, end, length }) => {
          const { primeRoad } = await import('/src/native-export.js')
          primeRoad(route, (start + end) / 2, length)
        },
        { route, start, end, length },
      )
    const { signs, supplemental } = await roadside
    await mkdir(resolve(out, 'textures'), { recursive: true })
    const token = '/native-' + randomUUID() + '/'
    const textures = new Map()
    upload = { token, out, textures }
    const scene = await page.evaluate(
      async (params) => (await import('/src/native-export.js')).capture(params),
      {
        route,
        start,
        end,
        fps,
        speed,
        hour,
        signs,
        supplemental,
        radius,
        token,
        scenery,
        session: !!v.session,
        priorTextures: [...prior.keys()],
      },
    )
    upload = null
    if (errors.length) throw Error(errors.join('\n'))
    if (!scene.meshes.some((m) => m.roadSection)) throw Error('No road geometry was exported')
    if (episode && end === route.distance && end - start >= 30) parkAtEnd(scene)
    scene.horizon = await exportHorizon(scene.center[0], scene.center[1], out, scene.frames[0].position)
    if (scene.horizon && !scene.sources.some((s) => s.url === scene.horizon.url))
      scene.sources.push({ name: scene.horizon.source, url: scene.horizon.url })
    if (v.session)
      scene.textureIds = Object.fromEntries(
        [...textures].map(([id, path]) => [path.slice(out.length + 1), id]),
      )
    await writeFile(resolve(out, 'scene.json'), JSON.stringify(scene))
    prior = textures
    if (!v.session)
      console.log(
        out,
        scene.city,
        scene.meshes.length,
        'meshes',
        scene.materials.length,
        'materials',
        scene.frames.length,
        'frames',
        scene.surveyCredits,
      )
  }
  if (!v.session) await capture(out, start, end)
  else if (process.connected) {
    // Never deserialize an output path or code from the IPC channel.
    // The launcher owns the private route directory and section length.
    const work = on(process, 'message', { close: ['disconnect'] })
    process.send({ ready: true })
    for await (const [job] of work) {
      const index = job?.index
      if (!Number.isSafeInteger(index) || index < 0) throw Error('Invalid section index.')
      const offset = start + length * index
      if (offset >= route.distance) throw Error('Section beyond end of route.')
      await capture(resolve(out, String(index)), offset, Math.min(route.distance, offset + length))
      if (!process.connected) break
      process.send({ index, ok: true })
    }
  }
} finally {
  await browser?.close()
  await server.close()
}
