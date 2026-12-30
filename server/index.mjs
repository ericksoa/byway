import { signsFor, signsWindow } from './signs.mjs'
import http from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, createReadStream, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { routeBetween, searchPlaces } from './routes.mjs'
import { getStories } from './stories.mjs'

if (existsSync('.env')) process.loadEnvFile('.env')
const port = Number(process.env.PORT || 5173)
const dev = !process.argv.includes('--production')
const { ELEVENLABS_API_KEY: apiKey, ELEVENLABS_VOICE_ID: voice } = process.env
const enabled = !!(apiKey && voice)
const dist = resolve('dist')
const mime = {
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

// Only allow paid synthesis of chapters issued by this server. Neither
// credentials nor arbitrary text-to-speech requests pass through the UI.
const allowed = new Map()
const inFlight = new Map()
function permit(text) {
  const id = createHash('sha256')
    .update(voice + '\0' + text)
    .digest('hex')
  if (allowed.size >= 500) allowed.delete(allowed.keys().next().value)
  allowed.set(id, text)
  return id
}
async function voiceover(id) {
  if (!enabled || !allowed.has(id)) throw Error('Narrator unavailable.')
  const file = '.cache/' + id + '.mp3'
  if (existsSync(file)) return readFile(file)
  if (inFlight.has(id)) return inFlight.get(id)
  const job = (async () => {
    const upstream = await fetch(
      'https://api.elevenlabs.io/v1/text-to-speech/' +
        encodeURIComponent(voice) +
        '?output_format=mp3_44100_128',
      {
        method: 'POST',
        headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text: allowed.get(id), model_id: 'eleven_multilingual_v2' }),
        signal: AbortSignal.timeout(30000),
      },
    )
    if (!upstream.ok) throw Error('ElevenLabs unavailable. Using the standard guide.')
    const audio = Buffer.from(await upstream.arrayBuffer())
    await mkdir('.cache', { recursive: true })
    await writeFile(file, audio, { mode: 0o600 })
    return audio
  })()
  inFlight.set(id, job)
  try {
    return await job
  } finally {
    inFlight.delete(id)
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host?.replace(/:\d+$/, '')))
      return res.writeHead(403).end()
    if (!req.url.startsWith('/api/')) return middleware(req, res)
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    const ok = (body) => res.end(JSON.stringify(body))
    if (req.url === '/api/config') return ok({ elevenLabs: enabled })
    if (
      req.method !== 'POST' ||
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
    const data = JSON.parse(body)
    switch (req.url) {
      case '/api/search':
        return ok(await searchPlaces(data.query))
      case '/api/signs':
        return ok(
          data.id
            ? await signsFor(data.id, data.reverse)
            : await signsWindow(await routeBetween(data.from, data.to), data.at),
        )
      case '/api/route':
        return ok(await routeBetween(data.from, data.to))
      case '/api/guide': {
        const chapters = await getStories(data)
        if (enabled) for (const chapter of chapters) chapter.voice = permit(chapter.text)
        return ok(chapters)
      }
      case '/api/voice': {
        const audio = await voiceover(data.id)
        res.setHeader('Content-Type', 'audio/mpeg')
        return res.end(audio)
      }
      default:
        res.writeHead(404).end()
    }
  } catch (error) {
    if (res.headersSent) return res.destroy()
    res.writeHead(400).end(JSON.stringify({ error: error.message }))
  }
})
const middleware = dev
  ? (
      await (
        await import('vite')
      ).createServer({
        server: { middlewareMode: true, hmr: { server } },
        appType: 'spa',
        optimizeDeps: { include: ['three', 'lucide', 'pbf', '@mapbox/vector-tile'] },
      })
    ).middlewares
  : serve
server.listen(port, '127.0.0.1', () => console.log('Byway  http://127.0.0.1:' + port))
