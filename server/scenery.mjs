// The interactive renderer and the isolated Metal scene exporter request
// identical geographical windows. Never accept a provider URL from a client.
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { createCyclomedia } from './cyclomedia.mjs'
import { overtureWindow } from './overture.mjs'
import { canopyWindow } from './canopy.mjs'

const compress = promisify(gzip)
const empty = { buildings: [], places: [], trees: [], sources: [] }
const failed = { ...empty, partial: true }
function valid(point) {
  return (
    Array.isArray(point) &&
    point.length === 2 &&
    point.every(Number.isFinite) &&
    Math.abs(point[0]) <= 180 &&
    Math.abs(point[1]) <= 90
  )
}

export function createScenery({
  env = process.env,
  native = false,
  map = overtureWindow,
  forest = canopyWindow,
  photos = native ? null : createCyclomedia({ env }),
} = {}) {
  const options = {
    overture: env.BYWAY_OVERTURE !== 'false',
    canopy: env.BYWAY_CANOPY !== 'false',
    cyclomedia: !!photos?.enabled,
  }
  let busy = 0
  async function window({ point, trees }, signal) {
    const safe = async (loader) => {
      try {
        return await loader({ point, signal, radiusM: 600 })
      } catch {
        return failed
      }
    }
    const [blocks, cover] = await Promise.all([
      options.overture ? safe(map) : empty,
      trees && options.canopy ? safe(forest) : empty,
    ])
    return {
      buildings: blocks.buildings,
      places: blocks.places,
      trees: cover.trees,
      sources: [...(blocks.release ? blocks.sources : []), ...cover.sources],
      release: blocks.release,
      partial: !!(blocks.partial || cover.partial),
    }
  }
  async function handle(req, res) {
    const host = req.headers.host
    res.setHeader('Cache-Control', 'no-store')
    if (
      !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(host) ||
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + host ||
      req.headers['content-type'] !== 'application/json'
    )
      return res.writeHead(403).end()
    if (busy >= 6) return res.writeHead(429).end()
    busy++
    const abort = new AbortController()
    const cancel = () => abort.abort()
    res.once('close', cancel)
    try {
      let bytes = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        bytes += part
        if (bytes.length > 1024) return res.writeHead(413).end()
      }
      let data
      try {
        data = JSON.parse(bytes)
      } catch {
        return res.writeHead(400).end()
      }
      if (req.url === '/api/scenery/facade') {
        if (!options.cyclomedia) return res.writeHead(404).end()
        if (!valid(data?.left) || !valid(data?.right) || !Number.isFinite(data.heightM))
          return res.writeHead(400).end()
        const image = await photos.facade(data, abort.signal)
        if (!image) return res.writeHead(204).end()
        res.setHeader('Content-Type', image.mime)
        res.setHeader('X-Byway-Captured', image.date)
        res.setHeader('X-Byway-Recording', image.recordingId)
        res.end(image.bytes)
        return
      }
      if (!valid(data?.point) || typeof data.trees !== 'boolean') return res.writeHead(400).end()
      const attributes = await window(data, AbortSignal.any([abort.signal, AbortSignal.timeout(8500)]))
      if (res.destroyed) return
      const json = JSON.stringify(attributes)
      res.setHeader('Content-Type', 'application/json')
      if (json.length > 4096 && /\bgzip\b/.test(req.headers['accept-encoding'])) {
        res.setHeader('Content-Encoding', 'gzip')
        res.end(await compress(json, { level: 2 }))
      } else res.end(json)
    } catch {
      if (!res.headersSent) res.writeHead(503).end()
      else res.destroy()
    } finally {
      res.off('close', cancel)
      busy--
    }
  }
  return { options, handle }
}

export function sceneryPlugin() {
  const service = createScenery({ native: true })
  return {
    name: 'byway-scenery',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/api/scenery') return service.handle(req, res)
        next()
      })
    },
  }
}
