import { hasHomeDeparture, selectedDrive } from './departures.mjs'
import { areaGuide } from './area-guide.mjs'
import { streetEdits } from './street-store.mjs'
import { planChat } from './drive-requests.mjs'
import { tourStore, tourChapters } from './tour-session.mjs'
import { welcomeLine } from './welcome.mjs'
import goldenInventory from '../data/episodes/future/inventory.json' with { type: 'json' }
import { createScenery } from './scenery.mjs'
import { createConversation } from './ask.mjs'
import { listeningAvailable, transcribeRequest } from './listen.mjs'
import { createDirector } from './director.mjs'
import { createEnsemble } from './ensemble.mjs'
import { createCasting } from './casting.mjs'
import { nativeSession } from './native.mjs'
import { serveCamera, matchCamera } from './camera-library.mjs'
import { roadsideFor, roadsideWindow, presetRoadside } from './roadside.mjs'
import { signsFor, signsWindow } from './signs.mjs'
import http from 'node:http'
import { createVoiceService } from './voice.mjs'
import { existsSync, createReadStream, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { routeBetween, searchPlaces } from './routes.mjs'
import { getStories } from './stories.mjs'

if (existsSync('.env')) process.loadEnvFile('.env')
const tours = tourStore()
const native = nativeSession()
const scenery = createScenery()
const port = Number(process.env.PORT || 5173)
const dev = !process.argv.includes('--production')
const { ELEVENLABS_API_KEY: apiKey, ELEVENLABS_VOICE_ID: voice } = process.env
const preferEleven = process.env.ELEVENLABS_DEFAULT === 'true'
const narration = createVoiceService({
  apiKey,
  voice,
  model: process.env.ELEVENLABS_MODEL_ID || undefined,
  cacheOnly: !apiKey && preferEleven,
})
const assess = process.env.BYWAY_AREA_GUIDE !== 'false'
const defaultCast = createEnsemble({ stock: narration })
const casting = createCasting({ stock: narration })
// Keep story and follow-up state with the ensemble that authorized the
// lines. Disconnecting a cast lets its whole session be garbage collected.
const shows = new WeakMap()
function show(ensemble) {
  if (!shows.has(ensemble))
    shows.set(ensemble, {
      director: createDirector({ ensemble, areaStory: assess ? areaGuide.story : null }),
      conversation: createConversation({ ensemble, area: assess ? areaGuide.answer : null }),
    })
  return shows.get(ensemble)
}
const narratorName = process.env.ELEVENLABS_VOICE_NAME?.slice(0, 45)
const dist = resolve('dist')
const mime = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
}
function serve(req, res) {
  const file = resolve(dist, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname))
  const path = file === dist ? dist + '/index.html' : file
  if (!path.startsWith(dist + sep) || !statSync(path, { throwIfNoEntry: false })?.isFile())
    return res.writeHead(404).end()
  res.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream')
  createReadStream(path)
    .on('error', () => res.destroy())
    .pipe(res)
}

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host?.replace(/:\d+$/, '')))
      return res.writeHead(403).end()
    // Serve only Three's bundled Draco runtime, never the dependency tree.
    const decoder = /^\/draco\/(draco_wasm_wrapper\.js|draco_decoder\.(?:js|wasm))$/.exec(req.url)
    if (decoder) {
      res.setHeader(
        'Content-Type',
        decoder[1].endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
      )
      res.setHeader('Cache-Control', 'private, max-age=86400')
      return createReadStream(resolve('node_modules/three/examples/jsm/libs/draco/gltf', decoder[1]))
        .on('error', () => res.destroy())
        .pipe(res)
    }
    if (!req.url.startsWith('/api/')) return middleware(req, res)
    if (req.url === '/api/scenery' || req.url === '/api/scenery/facade') return scenery.handle(req, res)
    if (await serveCamera(req, res)) return
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    const ok = (body) => res.end(JSON.stringify(body))
    if (req.url === '/api/config')
      return ok({
        scenery: scenery.options,
        areaGuide: assess,
        listening: listeningAvailable(),
        castLive: defaultCast.live,
        elevenLabs: narration.enabled,
        elevenDefault: narration.enabled && preferEleven,
        elevenCached: narration.enabled && !apiKey,
        narrator: narration.enabled ? narratorName : undefined,
        nativeMetal: native.available,
      })
    if (req.url === '/api/listen') {
      if (req.method !== 'POST' || req.headers.origin !== 'http://' + host)
        return res.writeHead(403).end()
      return ok(await transcribeRequest(req))
    }
    if (
      req.method !== 'POST' ||
      ((req.url.startsWith('/api/native/') ||
        req.url.startsWith('/api/streets/') ||
        req.url.startsWith('/api/cast/') ||
        req.url === '/api/ask' ||
        req.url === '/api/plan' ||
        req.url === '/api/welcome' ||
        req.url === '/api/crew' ||
        req.url === '/api/voice') &&
        req.headers.origin !== 'http://' + host) ||
      req.headers['content-type'] !== 'application/json' ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)
    )
      return res.writeHead(403).end()
    let body = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      body += chunk
      if (body.length > 12000) return res.writeHead(413).end()
    }
    // JSON parser diagnostics can include part of a pasted credential.
    let data
    try {
      data = JSON.parse(body)
    } catch {
      return res.writeHead(400).end(JSON.stringify({ error: 'Invalid request.' }))
    }
    if (req.url.startsWith('/api/streets/')) {
      const controller = new AbortController()
      res.once('close', () => {
        if (!res.writableEnded) controller.abort()
      })
      switch (req.url) {
        case '/api/streets/window':
          return ok(await streetEdits.nearby(data?.point))
        case '/api/streets/area':
          return ok(assess ? await areaGuide.lookup(data?.point, controller.signal) : { disabled: true })
        case '/api/streets/preview': {
          return ok(await streetEdits.preview(data, controller.signal))
        }
        case '/api/streets/save':
          return ok(await streetEdits.save(data?.id))
        case '/api/streets/remove':
          return ok(await streetEdits.remove(data?.id))
        default:
          return res.writeHead(404).end()
      }
    }
    const token = req.headers['x-byway-cast']
    if (req.url.startsWith('/api/cast/')) {
      const controller = new AbortController()
      res.once('close', () => {
        if (!res.writableEnded) controller.abort()
      })
      switch (req.url) {
        case '/api/cast/connect':
          return ok(await casting.connect(data?.apiKey, controller.signal))
        case '/api/cast/preview': {
          const clip = await casting.preview(token, data?.index, controller.signal)
          res.setHeader('Content-Type', 'audio/mpeg')
          return res.end(clip)
        }
        case '/api/cast/apply':
          return ok(casting.apply(token, data?.choices))
        case '/api/cast/disconnect':
          casting.drop(token)
          return ok({})
        default:
          return res.writeHead(404).end()
      }
    }
    const ensemble = token ? casting.get(token) : defaultCast
    if (!ensemble) return res.writeHead(410).end(JSON.stringify({ error: 'Cast session expired.' }))
    const tour = tours.lookup(data?.tourId)
    // An explicit preset disambiguates itineraries sharing both endpoints.
    if (data?.departure && req.headers.origin !== 'http://' + host) return res.writeHead(403).end()
    const resolved = () =>
      tour?.route ??
      (data.scenicDrive
        ? selectedDrive(data.scenicDrive, data.departure)
        : routeBetween(data.from, data.to))
    switch (req.url) {
      case '/api/plan': {
        if (tour) return ok({ ...tour, tourId: data.tourId })
        const controller = new AbortController()
        res.once('close', () => {
          if (!res.writableEnded) controller.abort()
        })
        const plan = await planChat(data.instruction, { signal: controller.signal })
        return ok(tours.remember(plan))
      }
      case '/api/native/start':
        if (tour || data.scenicDrive) {
          // Consume route selectors here. The native player accepts only
          // validated playback options and a separate resolved itinerary.
          const { tourId, scenicDrive, departure, ...settings } = data
          const route = await resolved()
          return ok(native.start({ ...settings, from: route.from, to: route.to }, route))
        }
        return ok(native.start(data))
      case '/api/native/status':
        return ok(native.status(data))
      case '/api/native/stop':
        return ok(await native.stop(data))
      case '/api/search':
        return ok(await searchPlaces(data.query))
      case '/api/roadside':
        if (data.id === 'golden-lombard') return ok(goldenInventory.supplemental)
        return ok(
          data.id
            ? data.corridor
              ? await presetRoadside(data.id, data.reverse)
              : await roadsideFor(data.id, data.reverse)
            : await roadsideWindow(await resolved(), data.at),
        )
      case '/api/signs':
        if (data.id === 'golden-lombard') return ok(goldenInventory.signs)
        return ok(
          data.id ? await signsFor(data.id, data.reverse) : await signsWindow(await resolved(), data.at),
        )
      case '/api/route': {
        const route = await resolved()
        if (data.scenicDrive && route.corridor && !tour) {
          return ok({ ...route, homeAvailable: hasHomeDeparture(route) })
        }
        const camera = await matchCamera(route)
        return ok(camera ? { ...route, camera } : route)
      }
      case '/api/welcome':
        return ok(welcomeLine(data, ensemble))
      case '/api/ask':
      case '/api/crew': {
        const controller = new AbortController()
        res.once('close', () => {
          if (!res.writableEnded) controller.abort()
        })
        if (req.url === '/api/ask') data.historical = tour?.route?.border?.mode === 'historical'
        const { conversation, director } = show(ensemble)
        const answer = req.url === '/api/ask' ? conversation.answer : director.next
        return ok(await answer(data, controller.signal, req.url === '/api/crew' ? tour : undefined))
      }
      case '/api/guide': {
        const stops = tourChapters(tour, data.topic)
        const chapters = stops.length ? stops : await getStories(data)
        return ok(chapters.map(narration.authorize))
      }
      case '/api/voice': {
        try {
          const active = () => !res.destroyed
          const { bytes, mime } = data.speaker
            ? await ensemble.render(data.speaker, data.id, active)
            : await narration.render(data.id, active)
          res.setHeader('Content-Type', mime)
          return res.end(bytes)
        } catch {
          return res
            .writeHead(503)
            .end(JSON.stringify({ error: 'Narration unavailable. Open the chapter to read it.' }))
        }
      }
      default:
        res.writeHead(404).end()
    }
  } catch (error) {
    if (res.headersSent) return res.destroy()
    res.writeHead(error.statusCode || 400).end(JSON.stringify({ error: error.message }))
  }
})
const middleware = dev
  ? (
      await (
        await import('vite')
      ).createServer({
        server: {
          middlewareMode: true,
          hmr: { server },
          fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.cache/**'] },
        },
        appType: 'spa',
        optimizeDeps: { include: ['three', 'lucide', 'pbf', '@mapbox/vector-tile'] },
      })
    ).middlewares
  : serve
server.listen(port, '127.0.0.1', () => console.log('Byway  http://127.0.0.1:' + port))

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    server.close()
    await native.close()
    process.exit(0)
  })
}
