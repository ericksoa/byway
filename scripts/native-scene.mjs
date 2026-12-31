import { parkAtEnd } from '../src/film-parking.js'
import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { exportHorizon } from './native-horizon.mjs'
import { routeBetween } from '../server/routes.mjs'
import { signsWindow } from '../server/signs.mjs'
import { roadsideWindow, roadsideFor } from '../server/roadside.mjs'

const { values: v } = parseArgs({
  options: Object.fromEntries(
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
const [signs, supplemental] = stock
  ? [stock.signs, stock.supplemental]
  : !id
    ? await Promise.all([
        signsWindow(route, start)
          .then((s) => s.rows)
          .catch((error) => {
            console.warn('Signs unavailable', error.message)
            return []
          }),
        roadsideWindow(route, start).catch((error) => {
          console.warn('Roadside data unavailable', error.message)
          return { rows: [] }
        }),
      ])
    : [
        (await json('data/signs/' + id + '.json')).signs,
        { rows: await roadsideFor(id.replace(/-reverse$/, ''), id.endsWith('-reverse')) },
      ]
await mkdir(resolve(out, 'textures'), { recursive: true })
// Send typed arrays as binary streams instead of routing large geometry
// through JSON or exposing an arbitrary file-write endpoint to the browser.
const token = '/native-' + randomUUID() + '/'
const server = await createServer({
  plugins: [
    {
      name: 'native',
      configureServer(s) {
        s.middlewares.use((req, res, next) => {
          const decoder = /^\/draco\/(draco_wasm_wrapper\.js|draco_decoder\.(?:js|wasm))$/.exec(req.url)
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
          if (!req.url.startsWith(token) || req.method !== 'POST') return next()
          const file = req.url.slice(token.length)
          if (!/^(scene\.bin|textures\/\d+\.(png|jpg|webp))$/.test(file)) {
            res.writeHead(400).end()
            return
          }
          pipeline(req, createWriteStream(resolve(out, file))).then(
            () => res.end(),
            () => res.writeHead(500).end(),
          )
        })
      },
    },
  ],
  server: { port: 5695, host: '127.0.0.1', watch: null, hmr: false },
  logLevel: 'error',
})
await server.listen()
let browser
try {
  browser = await chromium.launch({ channel: process.env.CHROME || 'chrome' })
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  page.on('console', (m) => {
    if (['error', 'log'].includes(m.type())) console.log(m.text().slice(0, 200))
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0] + 'export.html')
  const scene = await page.evaluate(
    async (params) => (await import('/src/native-export.js')).capture(params),
    { route, start, end, fps, speed, hour, signs, supplemental, radius, token },
  )
  if (errors.length) throw Error(errors.join('\n'))
  if (!scene.meshes.some((m) => m.roadSection)) throw Error('No road geometry was exported')
  if (episode && end === route.distance && end - start >= 30) parkAtEnd(scene)
  scene.horizon = await exportHorizon(scene.center[0], scene.center[1], out, scene.frames[0].position)
  if (scene.horizon && !scene.sources.some((s) => s.url === scene.horizon.url))
    scene.sources.push({ name: scene.horizon.source, url: scene.horizon.url })
  await writeFile(resolve(out, 'scene.json'), JSON.stringify(scene))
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
} finally {
  await browser?.close()
  await server.close()
}
