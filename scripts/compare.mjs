// Run from the project root with Chrome. Forest and coast scenes fetch open map
// data. The benchmark needs neither paid services nor speech playback.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
const stage = Number(process.argv[2] ?? 5)
const out = process.env.OUTPUT || 'docs/rendering'
await mkdir(out, { recursive: true })
const server = await createServer({
  plugins: [
    {
      name: 'bench',
      configureServer(v) {
        v.middlewares.use('/bench.html', (_, res) => {
          res.setHeader('content-type', 'text/html')
          res.end(
            '<!doctype html><link rel="icon" href="data:,"><style>body{margin:0}main,canvas{width:100vw;height:100vh}</style><main></main>',
          )
        })
      },
    },
  ],
  server: { host: '127.0.0.1', port: 5511, watch: null, hmr: false },
  logLevel: 'error',
})
await server.listen()
const browser = await chromium.launch({
  channel: process.env.CHROME || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('response', (r) => {
    if (r.status() >= 400) console.error(r.status(), r.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(server.resolvedUrls.local[0] + 'bench.html')
  const result = await page.evaluate(async () => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      scenes: {},
    }
  })
  for (const [name, id, frac] of [
    ['forest', 'seattle-snoqualmie', 0.58],
    ['seattle', 'seattle-snoqualmie', 0.00048],
    ['coast', 'sf-monterey', 0.43],
  ]) {
    const route = JSON.parse(await readFile('data/routes/' + id + '.json'))
    const { signs } = JSON.parse(await readFile('data/signs/' + id + '.json'))
    const scene = await page.evaluate(
      async ({ route, signs, frac, stage }) => {
        const { makeWorld } = await import('/src/world.js')
        const { trackFor } = await import('/src/trip.js')
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        const at = route.distance * frac
        const world = makeWorld(document.querySelector('main'), route, trackFor(route), () => {}, stage)
        await world.prepare(at, true)
        world.events(signs)
        for (let i = 0; i < 12; i++) {
          world.render(at, 0)
          await frame()
        }
        await new Promise((r) => setTimeout(r, 500))
        for (let i = 0; i < 15; i++) {
          world.render(at, 0)
          await frame()
        }
        const canvas = document.querySelector('main canvas')
        world.render(at, 0)
        const image = canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
        const start = await frame()
        let last = start
        const intervals = []
        while (last - start < 2200) {
          world.render(at + (last - start) * 0.01, 0)
          const t = await frame()
          intervals.push(t - last)
          last = t
        }
        const fps = (1000 * intervals.length) / (last - start)
        intervals.sort((a, b) => a - b)
        world.dispose()
        return {
          image,
          fps: +fps.toFixed(1),
          p95: +intervals[Math.floor(intervals.length * 0.95)].toFixed(2),
        }
      },
      { stage, route, signs, frac },
    )
    await writeFile(out + '/' + stage + '-' + name + '.jpg', Buffer.from(scene.image, 'base64'))
    result.scenes[name] = { fps: scene.fps, p95: scene.p95 }
    console.log(stage, name, result.scenes[name])
  }
  if (errors.length) throw Error(errors.join('\n'))
  console.log(result.gpu)
  await writeFile(out + '/' + stage + '.json', JSON.stringify(result, null, 2) + '\n')
} finally {
  await browser.close()
  await server.close()
}
