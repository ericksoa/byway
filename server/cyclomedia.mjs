// https://developer.cyclomedia.com/our-apis/panorama-rendering-api/
// The recording's height and street offset share a vertical reference.
// Terrain tile heights may have a different datum, especially near coasts.
import { projection } from '../src/geography.js'

const root = 'https://atlasapi.cyclomedia.com/api/PanoramaRendering/'
const maxDistance = 45
const maxImageBytes = 8 * 1024 * 1024
const maxCacheBytes = 32 * 1024 * 1024
const range = (x, min, max) => Number.isFinite(x) && x >= min && x <= max
const point = (p) => Array.isArray(p) && p.length === 2 && range(p[0], -180, 180) && range(p[1], -85, 85)
const location = ([x, y]) => [x.toFixed(8), y.toFixed(8)]

// Left and right are as seen from the street. With the viewer below a
// west-to-east wall in map coordinates, the viewer is south of the wall.
function wall({ left, right, heightM, baseM = 0 }) {
  if (!point(left) || !point(right) || !range(heightM, 1, 120) || !range(baseM, 0, 100)) return
  if (Math.abs(left[0] - right[0]) > 180) return
  const lon = (left[0] + right[0]) / 2
  const lat = (left[1] + right[1]) / 2
  const { project } = projection(lat, lon)
  const [dx, dz] = project(right[1], right[0])
  const half = Math.hypot(dx, dz)
  if (!range(half, 0.75, 60)) return
  const a = location(left),
    b = location(right)
  return {
    key: [a, b, heightM, baseM].join('/'),
    midpoint: location([lon, lat]).join('/'),
    aspect: (2 * half) / heightM,
    ratio: maxDistance / heightM,
    // Local axes are east and south. Reject a camera behind the wall or
    // at a grazing angle even when the service found a nearby recording.
    visible(x, y) {
      if (!range(x, -180, 180) || !range(y, -90, 90)) return false
      const [east, south] = project(y, x)
      const distance = Math.hypot(east, south)
      const facing = (dx * south - dz * east) / half
      return range(distance, 1, maxDistance) && facing > 0.5 * distance
    },
    corners(ground) {
      const bottom = ground + baseM
      const top = (bottom + heightM).toFixed(3)
      const z = bottom.toFixed(3)
      // Upper left, upper right, lower right, lower left.
      return [...a, top, ...b, top, ...b, z, ...a, z].join(';')
    },
  }
}

// A successful HTTP response can still be an XML Fault. Accept only the
// documented metadata element. Its "url" attribute can contain the API key.
function metadata(xml) {
  const tag = xml
    .trim()
    .match(
      /^(?:<\?xml\s+[^?]*\?>\s*)?<RenderingMetaData\s+([^<>]+?)\s*\/?>(?:\s*<\/RenderingMetaData>)?$/i,
    )
  if (!tag) return null
  const fields = new Map()
  for (const [, name, value] of tag[1].matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) {
    const k = name.toLowerCase().replaceAll('-', '')
    if (fields.has(k)) return null
    fields.set(k, value)
  }
  return (field) => fields.get(field.toLowerCase().replaceAll('-', ''))
}

function camera(get, target, now) {
  if (!get) return
  const number = (key) => {
    const value = get('RecordingLocation-' + key)
    return value?.trim() ? Number(value) : NaN
  }
  const id = get('Recording-Id')
  const date = get('Recording-Date')
  if (
    !/^[A-Za-z0-9_-]{1,64}$/.test(id || '') ||
    !/^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/i.test(date || '') ||
    !range(Date.parse(date), 0, now + 86400000)
  )
    return

  // Some RenderSurface responses only return the coordinates in the
  // requested SRS. Never interpret projected X/Y or a national Z as WGS84.
  const wgs = /^(?:epsg:)?4326$/i.test(get('RecordingLocation-Srs') || '')
  const coordinate = (fields) => fields.map(number).find(Number.isFinite)
  const x = coordinate(wgs ? ['Longitude', 'Lon', 'X'] : ['Longitude', 'Lon'])
  const y = coordinate(wgs ? ['Latitude', 'Lat', 'Y'] : ['Latitude', 'Lat'])
  const height = coordinate(wgs ? ['Height', 'Z'] : ['Height'])
  const offset = number('GroundLevelOffset')
  if (!target.visible(x, y) || !range(height, -500, 9000) || !range(offset, 0.5, 6)) return
  for (const field of ['Lon', 'Longitude', 'Lat', 'Latitude', 'Height']) {
    const precision = number(field + 'Precision')
    if (Number.isFinite(precision) && !range(precision, 0, 1.5)) return
  }
  return { recordingId: id, date, ground: height - offset }
}

async function read(response, cap, signal) {
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  try {
    if (Number(response.headers.get('content-length')) > cap) return null
    while (true) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) return Buffer.concat(chunks, size)
      size += value.byteLength
      if (size > cap) return null
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

// Decode and re-encode the JPEG to reject truncated content and strip EXIF,
// ancillary fields and any access-bearing source URL before browser delivery.
async function texture(bytes, aspect, headers) {
  if (!bytes || bytes.readUInt16BE(0) !== 0xffd8) return null
  const { default: sharp } = await import('sharp')
  const image = sharp(bytes, { limitInputPixels: 24 * 1024 * 1024, failOn: 'warning' })
  const { format, width, height } = await image.metadata()
  if (
    format !== 'jpeg' ||
    !range(width, 64, 8192) ||
    !range(height, 64, 8192) ||
    !range(width / height / aspect, 0.85, 1.15)
  )
    return null
  for (const [header, expected] of [
    ['Render-Width', width],
    ['Render-Height', height],
  ]) {
    if (headers.has(header) && Number(headers.get(header)) !== expected) return null
  }
  const data = await image.jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toBuffer()
  if (data.length > maxImageBytes) return null
  return { bytes: data, mime: 'image/jpeg', width, height }
}

export function createCyclomedia({ env = process.env, request = fetch, now = Date.now } = {}) {
  const { CYCLOMEDIA_API_KEY: key, CYCLOMEDIA_USERNAME: user, CYCLOMEDIA_PASSWORD: password } = env
  const limit = Number(env.BYWAY_CYCLOMEDIA_LIMIT ?? 24)
  const valid = (s) => typeof s === 'string' && s.trim().length > 0 && !/[\p{Cc}]/u.test(s)
  const enabled =
    env.BYWAY_CYCLOMEDIA === 'true' &&
    Number.isInteger(limit) &&
    range(limit, 1, 250) &&
    valid(key) &&
    valid(user) &&
    !user.includes(':') &&
    valid(password)
  const authorization = enabled ? 'Basic ' + Buffer.from(user + ':' + password).toString('base64') : ''
  let remaining = enabled ? limit : 0,
    size = 0
  const cache = new Map()
  const pending = new Map()

  async function call(path, params, signal) {
    signal.throwIfAborted()
    const url = new URL(path + '/', root)
    url.search = new URLSearchParams({ ...params, apiKey: key })
    const xml = params.format === 'xml'
    const r = await request(url.href, {
      signal,
      redirect: 'error',
      cache: 'no-store',
      headers: {
        Authorization: authorization,
        Accept: xml ? 'application/xml, text/xml' : 'image/jpeg',
      },
    })
    const type = r.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (
      r.status !== 200 ||
      r.redirected ||
      (xml ? !['application/xml', 'text/xml'].includes(type) : type !== 'image/jpeg')
    ) {
      await r.body?.cancel()
      return null
    }
    const bytes = await read(r, xml ? 65536 : maxImageBytes, signal)
    return bytes && { bytes, headers: r.headers }
  }

  async function load(target, signal) {
    const probe = await call('RenderByLocation2D/4326/' + target.midpoint, { format: 'xml' }, signal)
    if (!probe) return null
    const street = camera(metadata(probe.bytes.toString('utf8')), target, now())
    if (!street) return null
    const photo = await call(
      'RenderSurface/4326/' + target.corners(street.ground),
      { index: 0, margin: 0, maxElevation: 75, maxDistanceToHeightRatio: target.ratio.toFixed(5) },
      signal,
    )
    if (!photo) return null
    // RenderSurface picks the best angle independently, not necessarily
    // the nearest panorama. Check its own camera and local road grade.
    const selected = camera((name) => photo.headers.get(name), target, now())
    if (!selected || Math.abs(street.ground - selected.ground) > 1.25) return null
    const image = await texture(photo.bytes, target.aspect, photo.headers)
    if (!image || signal.aborted) return null
    return {
      ...image,
      recordingId: selected.recordingId,
      date: selected.date,
      source: 'Cyclomedia',
      attribution: '© Cyclomedia',
      url: 'https://www.cyclomedia.com/',
    }
  }

  function remember(key, value) {
    const bytes = value?.bytes.length ?? 0
    while (size + bytes > maxCacheBytes) {
      const oldest = cache.keys().next().value
      size -= cache.get(oldest).size
      cache.delete(oldest)
    }
    cache.set(key, { value, size: bytes, expires: now() + 15 * 60_000 })
    size += bytes
  }

  async function facade(input, signal) {
    if (!enabled || !input || signal?.aborted) return null
    const target = wall(input)
    if (!target) return null
    const hit = cache.get(target.key)
    if (hit?.expires > now()) return hit.value
    if (hit) {
      size -= hit.size
      cache.delete(target.key)
    }
    let job = pending.get(target.key)
    if (!job) {
      if (!remaining || pending.size >= 4) return null
      remaining--
      const controller = new AbortController()
      const deadline = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
      job = { controller, count: 0 }
      pending.set(target.key, job)
      // Never surface provider errors. The request URL contains credentials.
      job.promise = load(target, deadline)
        .catch(() => null)
        .then((value) => {
          pending.delete(target.key)
          if (deadline.aborted) return null
          remember(target.key, value)
          return value
        })
    }
    job.count++
    let cancel
    const aborted = new Promise((resolve) => {
      cancel = () => resolve(null)
    })
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      return await Promise.race([job.promise, aborted])
    } finally {
      signal?.removeEventListener('abort', cancel)
      if (!--job.count) job.controller.abort()
    }
  }
  return {
    enabled,
    facade,
    get remaining() {
      return remaining
    },
  }
}
