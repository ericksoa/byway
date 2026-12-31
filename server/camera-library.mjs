import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, readdir } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { trackFor } from '../src/trip.js'

const bundled = fileURLToPath(new URL('../data/camera/', import.meta.url))
const slug = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/
const cache = new Map()
const finite = Number.isFinite
const valid = (p) =>
  Array.isArray(p) && finite(p[0]) && finite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90
const text = (value) => (typeof value === 'string' ? value.trim() : '')
function link(value) {
  try {
    const url = new URL(value)
    if (['http:', 'https:'].includes(url.protocol)) return url.href
  } catch {}
}
function vector(a, b) {
  const d = b[0] - a[0]
  return [
    (d > 180 ? d - 360 : d < -180 ? d + 360 : d) * 111195 * Math.cos(((a[1] + b[1]) * Math.PI) / 360),
    (b[1] - a[1]) * 111195,
  ]
}
const metres = (a, b) => Math.hypot(...vector(a, b))
function pointName(name, [lon, lat], fallback) {
  return { name: text(name?.name) || text(name) || fallback, lat, lon, detail: text(name?.detail) }
}
function interval(items, start, end, key) {
  const result = []
  for (const item of items || []) {
    if (!finite(item.at) || item.at >= end || !text(item[key])) continue
    if (item.at <= start) result.length = 0
    result.push({ at: Math.max(0, item.at - start), [key]: text(item[key]) })
  }
  return result
}

// Coordinates from route planners are centre lines. Keep their stations even
// when the recorded camera is offset a few metres into a lane.
function parseDrive(id, document) {
  const { schema, route, frames } = document
  if (
    !['byway.drive.v1', 'byway.capture.v1'].includes(schema) ||
    !Array.isArray(frames) ||
    frames.length < 2
  )
    return
  const { distanceM, coordinates } = route
  if (
    !finite(distanceM) ||
    distanceM <= 0 ||
    !Array.isArray(coordinates) ||
    coordinates.length < 2 ||
    !coordinates.every(valid)
  )
    return
  const start = frames[0].distanceM,
    end = frames.at(-1).distanceM,
    distance = end - start
  if (!(start >= 0 && distance > 0 && end <= distanceM + 0.5)) return
  const track = trackFor({ coordinates, distance: distanceM })
  const timeline = []
  for (const { timeS, distanceM: d, longitude, latitude } of frames) {
    if (
      !finite(timeS) ||
      !finite(d) ||
      timeS < 0 ||
      timeS <= timeline.at(-1)?.[0] ||
      d - start < timeline.at(-1)?.[1]
    )
      return
    if (
      (longitude != null || latitude != null) &&
      (!valid([longitude, latitude]) || metres([longitude, latitude], track.point(d)) > 16)
    )
      return
    timeline.push([timeS, d - start])
  }
  const duration = timeline.at(-1)[0] - timeline[0][0]
  // A render may cover only part of its source drive. Clip metadata and
  // geometry together and rebase all distances on the first video frame.
  const path = [track.point(start)]
  for (const d of track.stations(start, end, distanceM))
    if (d > start && d < end) path.push(track.point(d))
  path.push(track.point(end))
  if (!path.every(valid) || !path.some((p) => metres(path[0], p) > 0)) return
  const roads = interval(route.roads, start, end, 'name')
  const from = pointName(start === 0 && route.from, path[0], roads[0]?.name || 'Start')
  const to = pointName(
    Math.abs(end - distanceM) < 0.5 && route.to,
    path.at(-1),
    roads.at(-1)?.name || 'Finish',
  )
  const sources = (document.sources || route.attribution || [])
    .map((s) => ({ name: text(s.name), url: link(s.url) }))
    .filter((s) => s.name && s.url)
  const url = '/api/camera/' + id
  const summary = {
    id,
    title: text(document.title) || from.name + ' → ' + to.name,
    kind: ['recorded', 'rendered'].includes(document.kind)
      ? document.kind
      : schema === 'byway.capture.v1'
        ? 'recorded'
        : 'rendered',
    description: text(document.description),
    attribution: text(document.attribution) || sources.map((s) => s.name).join(' · '),
    sourceUrl: link(document.sourceUrl) || sources[0]?.url || '',
    date: text(document.date),
    url: url + '/video',
    routeUrl: url + '/route',
    from,
    to,
    distance,
    duration,
    startM: 0,
    endM: distance,
  }
  const depth = document.neural
  // One local atlas per second. A GPS fix is not necessarily a video frame.
  // Calibrations must cover the entire source timeline before any subroute
  // may use them. Ignore malformed sidecars and keep video available.
  if (
    depth?.format === 'byway.depth.v1' &&
    [20, 30].includes(depth.fps) &&
    Number.isSafeInteger(depth.frames) &&
    depth.frames > 0 &&
    depth.sheets === Math.ceil(depth.frames / depth.fps) &&
    Math.abs(depth.frames / depth.fps - duration) < 0.06 &&
    [depth.width, depth.height].every((n) => Number.isInteger(n) && n > 0 && n <= 1024) &&
    [depth.focal, depth.inverseScale].every((n) => Number.isFinite(n) && n > 0) &&
    [depth.cx, depth.cy].every(Number.isFinite)
  ) {
    const scans = Array.isArray(depth.scans)
      ? depth.scans.filter(
          (s) =>
            s &&
            slug.test(s.slug) &&
            text(s.title) &&
            Number.isSafeInteger(s.first) &&
            Number.isSafeInteger(s.last) &&
            s.first >= 0 &&
            s.last < timeline.length &&
            s.last > s.first &&
            timeline[s.last][1] > timeline[s.first][1] &&
            finite(s.seconds) &&
            s.seconds > 0 &&
            s.count > 0,
        )
      : []
    summary.neural = { ...depth, scans, root: '/neural/' + id }
  }
  const drive = {
    from,
    to,
    distance,
    duration,
    coordinates: path,
    roads,
    drivingSides: interval(route.drivingSides, start, end, 'side'),
    attribution: sources,
  }
  return { summary, drive, timeline, track: trackFor(drive) }
}

async function fileInfo(file) {
  const info = await lstat(file).catch(() => null)
  return info?.isFile() && info.size > 0 ? info : null
}
// The two approved encodes share a camera timeline. Do not apply these
// visual annotations to a user's unrelated clip that reuses the same slug.
const unionEncodes = new Set([
  '928ef6a1488ffa4708bbf526e16689cc20943d0accec980da4ad9ebd4f1ba891',
  'f7ed19e8d6bcacc2c8daf18ee7fd0903c89e61726bf5bc8705f3d0883663b346',
])
async function knownFilm(dir) {
  const file = await open(join(dir, 'drive.mp4'), constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const sum = createHash('sha256')
    for await (const chunk of file.createReadStream({ autoClose: false })) sum.update(chunk)
    return unionEncodes.has(sum.digest('hex'))
  } finally {
    await file.close()
  }
}
async function load(dir, id) {
  if (!slug.test(id)) return
  const manifest = join(dir, 'drive.json')
  const [info, video, poster] = await Promise.all([
    fileInfo(manifest),
    fileInfo(join(dir, 'drive.mp4')),
    fileInfo(join(dir, 'poster.jpg')),
  ])
  if (!info || !video || info.size > 64 * 1024 * 1024) return
  const version = [info.ino, info.size, info.mtimeMs, video.ino, video.size, video.mtimeMs].join('/')
  let data = cache.get(manifest)
  if (!data || data.version !== version) {
    const handle = await open(manifest, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const parsed = parseDrive(id, JSON.parse(await handle.readFile('utf8')))
      if (!parsed) return
      if (id === 'union-square' && (await knownFilm(dir))) parsed.summary.sightSheet = 'union-square'
      data = { version, ...parsed }
      if (cache.size >= 32) cache.delete(cache.keys().next().value)
      cache.set(manifest, data)
    } finally {
      await handle.close()
    }
  }
  return {
    ...data,
    dir,
    summary: { ...data.summary, poster: poster ? '/api/camera/' + id + '/poster' : null },
  }
}
async function library(only) {
  const custom = process.env.BYWAY_CAMERA_DIR
  const result = new Map()
  const roots = custom && isAbsolute(custom) ? [custom, bundled] : [bundled]
  for (const root of roots) {
    const dirs = await readdir(root, { withFileTypes: true }).catch(() => [])
    async function add(dir, id) {
      if ((only && only !== id) || result.has(id)) return
      // An incomplete export should not disable the other available drives.
      const clip = await load(dir, id).catch(() => null)
      if (clip) result.set(id, clip)
    }
    if (root === custom && dirs.some((e) => e.isFile() && e.name === 'drive.json'))
      await add(root, basename(root))
    for (const d of dirs) if (d.isDirectory()) await add(join(root, d.name), d.name)
  }
  return [...result.values()]
}
function descriptor(clip, startM = 0, endM = clip.drive.distance) {
  return { ...clip.summary, frames: clip.timeline, startM, endM }
}

// Project both ends onto segments, not just vertices. Keep distinct visits
// to the same junction so loops can match without accepting a reverse drive.
function projections({ drive, track }, point) {
  const stations = track.stations(0, drive.distance, drive.distance)
  const hits = []
  for (let i = 1; i < stations.length; i++) {
    const a = track.point(stations[i - 1]),
      b = track.point(stations[i])
    const [dx, dy] = vector(a, b),
      [x, y] = vector(a, point)
    const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)))
    const error = Math.hypot(x - t * dx, y - t * dy)
    if (error <= 9) hits.push({ at: stations[i - 1] + t * (stations[i] - stations[i - 1]), error })
  }
  const best = []
  for (const hit of hits.sort((a, b) => a.error - b.error)) {
    if (!best.some((p) => Math.abs(p.at - hit.at) < 18)) best.push(hit)
    if (best.length === 12) break
  }
  return best
}
function scorePath(query, clip, start, end) {
  const length = end - start
  if (length <= 0 || Math.abs(length - query.distance) > Math.max(4, 0.06 * query.distance))
    return Infinity
  const ratio = length / query.distance
  const sample = (d) => clip.track.point(start + d * ratio)
  // Include vertices of both paths so a short detour cannot hide between
  // equally spaced samples. A parallel road must also agree in direction.
  const stations = new Set(query.stations(0, query.distance, Math.max(10, query.distance / 100000)))
  for (const d of clip.track.stations(start, end, clip.drive.distance)) stations.add((d - start) / ratio)
  let error = 0
  for (const d of stations) {
    const gap = metres(query.point(d), sample(d))
    if (gap > 11) return Infinity
    const l = Math.max(0, d - 10),
      r = Math.min(query.distance, d + 10)
    const [a, b] = vector(query.point(l), query.point(r)),
      [x, y] = vector(sample(l), sample(r))
    if (a * x + b * y < 0.64 * Math.hypot(a, b) * Math.hypot(x, y)) return Infinity
    error += gap
  }
  return error / stations.size
}

export async function matchCamera(route) {
  if (
    !finite(route?.distance) ||
    route.distance <= 0 ||
    !Array.isArray(route.coordinates) ||
    route.coordinates.length < 2 ||
    !route.coordinates.every(valid)
  )
    return null
  const query = trackFor(route)
  // A persistent lateral offset is more likely to be a parallel street.
  let best = 7,
    match = null
  for (const clip of await library()) {
    if (route.distance > clip.drive.distance * 1.07 + 4) continue
    const starts = projections(clip, route.coordinates[0])
    if (!starts.length) continue
    const ends = projections(clip, route.coordinates.at(-1))
    for (const a of starts)
      for (const b of ends) {
        const score = scorePath(query, clip, a.at, b.at)
        if (score < best) {
          best = score
          match = descriptor(clip, a.at, b.at)
        }
      }
  }
  return match
}

function rangeFor(header, size) {
  if (!header) return [0, size - 1]
  const m = /^bytes=(\d*)-(\d*)$/i.exec(header)
  if (!m || (!m[1] && !m[2])) return
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1
  if (start <= end) return [start, end]
}
async function media(req, res, clip, poster) {
  const name = poster ? 'poster.jpg' : 'drive.mp4'
  const handle = await open(join(clip.dir, name), constants.O_RDONLY | constants.O_NOFOLLOW).catch(
    () => null,
  )
  if (!handle) {
    res.writeHead(404).end()
    return
  }
  let stream
  try {
    const info = await handle.stat(),
      size = info.size
    if (!info.isFile() || !size) {
      res.writeHead(404).end()
      return
    }
    const header = req.headers.range
    res.setHeader('Accept-Ranges', 'bytes')
    const range = rangeFor(header, size)
    if (!range) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
      return
    }
    const [start, end] = range
    if (header) res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
    res.writeHead(header ? 206 : 200, {
      'Content-Type': poster ? 'image/jpeg' : 'video/mp4',
      'Content-Length': end - start + 1,
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    stream = handle.createReadStream({ start, end })
    res.once('close', () => stream.destroy())
    stream.on('error', () => res.destroy()).pipe(res)
  } finally {
    if (!stream) await handle.close()
  }
}

export async function serveCamera(req, res) {
  const path = req.url.split('?')[0]
  if (path !== '/api/camera' && !path.startsWith('/api/camera/')) return false
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return true
  }
  function json(body) {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify(body))
    return true
  }
  if (path === '/api/camera') return json((await library()).map((c) => c.summary))
  const m = /^\/api\/camera\/([^/]+)\/(route|video|poster)$/.exec(path)
  const clip = m && slug.test(m[1]) && (await library(m[1]))[0]
  if (!clip || (m[2] === 'poster' && !clip.summary.poster)) {
    res.writeHead(404).end()
    return true
  }
  if (m[2] === 'route') return json({ ...clip.drive, camera: descriptor(clip) })
  await media(req, res, clip, m[2] === 'poster')
  return true
}
