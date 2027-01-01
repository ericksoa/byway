import { routeBetween } from '../server/routes.mjs'
import { roadsideFor, roadsideWindow } from '../server/roadside.mjs'
import { signsWindow } from '../server/signs.mjs'
// Profile full moving sections, including scene rebuilds and intersections.
// With no arguments only local map fixtures are used. Passing two places
// exercises the same online map and road providers as a custom trip.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
const out = process.env.OUTPUT || 'previews/ride'
await mkdir(out, { recursive: true })
const server = await createServer({
  plugins: [
    {
      name: 'drive',
      configureServer(v) {
        // Load the real public chunks but keep private edits out of repeatable drives.
        v.middlewares.use((req, res, next) => {
          if (req.method !== 'POST' || req.url !== '/api/streets/window') return next()
          req.resume()
          res.setHeader('Content-Type', 'application/json')
          res.end('[]')
        })
        v.middlewares.use('/ride.html', (_, res) => {
          res.setHeader('content-type', 'text/html')
          res.end(
            '<!doctype html><link rel="icon" href="data:,"><style>body{margin:0}main,canvas{width:100vw;height:100vh}</style><main></main>',
          )
        })
      },
    },
  ],
  server: { host: '127.0.0.1', port: 5515, watch: null, hmr: false },
  logLevel: 'error',
})
await server.listen()
const browser = await chromium.launch({ channel: process.env.CHROME || 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(server.resolvedUrls.local[0] + 'ride.html')
  const result = {}
  const stage = Number(process.env.GRAPHICS ?? 5)
  const mode = Number(process.env.CAMERA ?? 0)
  if (![0, 4, 5, 6].includes(stage) || ![0, 1, 2, 3].includes(mode))
    throw Error('Unknown graphics or camera setting')

  const [from, to] = process.argv.slice(2)
  const cases =
    from && to
      ? [['custom', 0, 16.75]]
      : [
          ['sf-oakland', 0, 16.75],
          ['seattle-snoqualmie', 0, 16.75],
          ['sf-monterey', 0, 20.2],
        ]
  for (const [id, start, hour] of cases) {
    const custom = id === 'custom'
    const route = custom
      ? await routeBetween(from, to)
      : JSON.parse(await readFile('data/routes/' + id + '.json'))
    const signs = custom
      ? (await signsWindow(route)).rows
      : JSON.parse(await readFile('data/signs/' + id + '.json')).signs
    const supplemental = custom ? await roadsideWindow(route) : { rows: await roadsideFor(id) }
    if (route.distance < 406) throw Error('Choose a route longer than 406 m.')
    const steps = custom ? Math.min(800, Math.floor(route.distance / 1.127)) : 360
    const measure = await page.evaluate(
      async ({ route, signs, start, hour, steps, supplemental, stage, mode }) => {
        const { makeWorld } = await import('/src/world.js')
        const { trackFor } = await import('/src/trip.js')
        const host = document.querySelector('main')
        const world = makeWorld(host, route, trackFor(route), () => {}, stage)
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        await world.prepare(start, true)
        world.setTime(hour)
        world.events(signs)
        world.signs.roadside(supplemental.rows)
        if (supplemental.restaurants) world.restaurants(supplemental.restaurants)
        const intervals = [],
          costs = [],
          stalls = [],
          images = []
        for (let i = 0; i < 45; i++) {
          world.render(start, mode)
          await frame()
        }
        for (const offset of [0, 35, 104, 221]) {
          world.render(start + offset, mode)
          images.push(host.querySelector('canvas').toDataURL('image/jpeg', 0.93).split(',')[1])
        }
        world.render(start, mode)
        for (let i = 0; i < 20; i++) {
          world.render(start, mode)
          await frame()
        }
        let last = await frame(),
          t0 = last
        for (let i = 1; i <= steps; i++) {
          const d = start + i * 1.127
          const begin = performance.now()
          world.setElapsed(i / 60)
          world.render(d, mode)
          const cost = performance.now() - begin
          const t = await frame()
          costs.push(cost)
          intervals.push(t - last)
          if (t - last > 40 || cost > 40)
            stalls.push({ at: d, frame: +(t - last).toFixed(1), cpu: +cost.toFixed(1) })
          last = t
        }
        const fps = (steps * 1000) / (last - t0)
        function stats(list) {
          list.sort((a, b) => a - b)
          return {
            p95: +list[Math.floor(steps * 0.95)].toFixed(1),
            p99: +list[Math.floor(steps * 0.99)].toFixed(1),
            max: +list.at(-1).toFixed(1),
          }
        }
        const { width, height } = host.querySelector('canvas')
        world.dispose()
        return {
          images,
          stage,
          mode,
          width,
          height,
          steps,
          fps: +fps.toFixed(2),
          frames: stats(intervals),
          cpu: stats(costs),
          stalls,
        }
      },
      { route, signs, start, hour, steps, supplemental, stage, mode },
    )
    const { images, ...metrics } = measure
    for (let i = 0; i < images.length; i++)
      await writeFile(out + '/' + id + '-' + i + '.jpg', Buffer.from(images[i], 'base64'))
    result[id] = metrics
    console.log(id, JSON.stringify(metrics))
  }
  if (errors.length) throw Error(errors.join('\n'))
  await writeFile(out + '/performance.json', JSON.stringify(result, null, 2) + '\n')
} finally {
  await browser.close()
  await server.close()
}
