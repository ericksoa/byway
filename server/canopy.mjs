// WRI/Meta v6 canopy height. A tile is a 65536² Web Mercator BigTIFF
// with a separately DEFLATE-compressed, horizontally differenced strip per
// row. Read only the index and the rows crossing this part of the route.
import { inflateSync } from 'node:zlib'
import { setImmediate as yieldCPU } from 'node:timers/promises'

const origin = 'https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/'
const world = 2 ** 25,
  side = 65536,
  rad = Math.PI / 180
const wrap = (v, n) => ((v % n) + n) % n
const latitude = (y) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / world))) / rad
const scale = (y) => (40075016.68557849 / world) * Math.cos(latitude(y) * rad)
const quad = (x, y) =>
  Array.from({ length: 9 }, (_, i) => ((x >> (8 - i)) & 1) + 2 * ((y >> (8 - i)) & 1)).join('')
const radius = 400
const indexSize = 2 * 8 * side + 4096
const maxBytes = 28 * 1024 ** 2
const blank = () => ({ trees: [], sources: [], partial: true })
function source() {
  return {
    name:
      'High Resolution Canopy Height Maps. Tree locations and heights inferred by Byway. Source imagery for CHM © 2016 Maxar. Accessed ' +
      new Date().toISOString().slice(0, 10),
    url: 'https://registry.opendata.aws/dataforgood-fb-forests/',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    author: 'Meta and World Resources Institute (WRI), 2024',
  }
}

async function range(request, url, start, length, signal, etag) {
  const stop = start + length - 1
  if (!Number.isSafeInteger(stop) || start < 0 || length < 1 || length > maxBytes || stop >= 2 ** 34)
    throw Error('Invalid strip range')
  signal.throwIfAborted()
  const headers = { Range: 'bytes=' + start + '-' + stop, 'Accept-Encoding': 'identity' }
  if (etag) headers['If-Match'] = etag
  const res = await request(url, { signal, redirect: 'error', headers })
  const parts = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get('content-range'))
  if (
    res.status !== 206 ||
    Number(res.headers.get('content-length')) !== length ||
    !parts ||
    +parts[1] !== start ||
    +parts[2] !== stop ||
    !(+parts[3] > stop) ||
    (etag && res.headers.get('etag') !== etag) ||
    !['identity', null].includes(res.headers.get('content-encoding'))
  ) {
    await res.body?.cancel()
    throw Error('Canopy range unavailable')
  }
  const bytes = Buffer.allocUnsafe(length)
  let offset = 0
  for await (const chunk of res.body) {
    signal.throwIfAborted()
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  if (offset !== length) throw Error('Short canopy range')
  return { bytes, etag: res.headers.get('etag') }
}

function u64(b, i) {
  const n = Number(b.readBigUInt64LE(i))
  if (!Number.isSafeInteger(n)) throw Error('Invalid TIFF offset')
  return n
}

function index({ bytes: b, etag }) {
  if (
    b.readUInt16LE(0) !== 0x4949 ||
    b.readUInt16LE(2) !== 43 ||
    b.readUInt16LE(4) !== 8 ||
    u64(b, 8) !== 16
  )
    throw Error('Expected little-endian BigTIFF')
  const count = u64(b, 16),
    tags = {}
  if (count > 24) throw Error('Unexpected TIFF fields')
  for (let i = 0; i < count; i++) {
    const pos = 24 + i * 20,
      id = b.readUInt16LE(pos)
    if (id === 273 || id === 279) {
      if (b.readUInt16LE(pos + 2) !== 16 || u64(b, pos + 4) !== side) throw Error('Invalid row index')
    }
    tags[id] = u64(b, pos + 12)
  }
  for (const [id, value] of Object.entries({
    256: side,
    257: side,
    258: 8,
    259: 8,
    262: 1,
    277: 1,
    278: 1,
    317: 2,
    339: 1,
  })) {
    if (tags[id] !== value) throw Error('Unsupported canopy layout')
  }
  if (![tags[273], tags[279]].every((pos) => pos >= 24 + count * 20 && pos + side * 8 <= b.length))
    throw Error('Invalid strip table')
  return { etag, offset: (y) => u64(b, tags[273] + y * 8), size: (y) => u64(b, tags[279] + y * 8) }
}

// Store compressed strips, never a route or a neighborhood's decompressed
// raster. Crossing a street east-west normally needs zero additional reads.
function stripReader(request) {
  const indexes = new Map(),
    cache = new Map()
  let bytes = 0
  return async function strips(key, y0, h, budget, signal) {
    const url = origin + key + '.tif'
    let table = indexes.get(key)
    if (!table) {
      budget(indexSize)
      table = index(await range(request, url, 0, indexSize, signal))
      if (indexes.size >= 8) indexes.delete(indexes.keys().next().value)
      indexes.set(key, table)
    }
    const rows = new Array(h)
    for (const span of cache.values()) {
      if (span.key !== key || span.etag !== table.etag) continue
      for (let i = Math.max(y0, span.start); i < Math.min(y0 + h, span.end); i++)
        rows[i - y0] = span.data[i - span.start]
    }
    // A moving window leaves at most one new span on either end. Do not
    // issue unbounded little reads after many disjoint route seeks.
    for (let i = 0; i < h;) {
      if (rows[i]) {
        i++
        continue
      }
      const start = y0 + i,
        offset = table.offset(start)
      let length = 0
      while (i < h && !rows[i]) {
        const pos = table.offset(y0 + i),
          n = table.size(y0 + i)
        if (pos !== offset + length || n < 1 || n > side + 256) throw Error('Invalid canopy strip')
        length += n
        i++
      }
      budget(length)
      const body = await range(request, url, offset, length, signal, table.etag)
      const end = y0 + i,
        data = []
      for (let y = start; y < end; y++) {
        const at = table.offset(y) - offset
        const row = body.bytes.subarray(at, at + table.size(y))
        rows[y - y0] = row
        data.push(row)
      }
      while (bytes + length > 48 * 1024 ** 2 || cache.size >= 64) {
        const id = cache.keys().next().value
        bytes -= cache.get(id).length
        cache.delete(id)
      }
      cache.set(Symbol(), { key, start, end, etag: table.etag, data, length })
      bytes += length
    }
    return rows
  }
}

async function extract(values, w, x0, y0, cx, cy, reach, signal) {
  // Smooth on the global pixel lattice. Retain the integer numerator of
  // the separable [1,2,1] kernel so ties have the same result in every crop.
  const smooth = new Uint16Array(values.length)
  for (let y = 1; y < w - 1; y++) {
    if (y % 48 === 0) {
      await yieldCPU()
      signal.throwIfAborted()
    }
    for (let i = y * w + 1; i < (y + 1) * w - 1; i++) {
      smooth[i] =
        values[i - w - 1] +
        2 * values[i - w] +
        values[i - w + 1] +
        2 * (values[i - 1] + 2 * values[i] + values[i + 1]) +
        values[i + w - 1] +
        2 * values[i + w] +
        values[i + w + 1]
    }
  }
  const peaks = [],
    bins = new Map()
  // Tree crowns at most 30 m tall in the renderer need <20 m separation.
  const cell = Math.ceil(20 / scale(cy))
  for (let y = 4; y < w - 4; y++) {
    if (y % 24 === 0) {
      await yieldCPU()
      signal.throwIfAborted()
    }
    outer: for (let x = 4; x < w - 4; x++) {
      const a = y * w + x,
        s = smooth[a]
      if (s < 64 || values[a] < 3 || values[a] > 100) continue
      let total = 0,
        dx = 0,
        dy = 0,
        cover = 0
      for (let j = -3; j <= 3; j++)
        for (let i = -3; i <= 3; i++) {
          const k = a + j * w + i,
            t = smooth[k]
          if (values[k] > 100 || t > s || (s === t && k < a)) continue outer
          if (t > Math.max(32, s * 0.4)) cover++
          const weight = Math.max(0, t - s * 0.45)
          total += weight
          dx += i * weight
          dy += j * weight
        }
      if (cover < 9) continue
      const u = x0 + x + 0.5 + dx / total,
        v = y0 + y + 0.5 + dy / total
      const id = Math.floor((u - x0) / cell) + 4096 * Math.floor((v - y0) / cell)
      const peak = { u, v, id, s, a, height: Math.min(values[a], 30) }
      peaks.push(peak)
      if (!bins.has(id)) bins.set(id, [])
      bins.get(id).push(peak)
    }
  }
  const trees = []
  // Compare each peak to all stronger neighbors, even if those neighbors
  // are themselves suppressed. This bounds the halo needed for consistent
  // placement on adjoining tiles. The route center only trims the output.
  next: for (let n = 0; n < peaks.length; n++) {
    const p = peaks[n]
    if (n % 128 === 0) {
      await yieldCPU()
      signal.throwIfAborted()
    }
    const m = scale(p.v)
    if (Math.hypot(p.u - cx, p.v - cy) * m > reach) continue
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        for (const q of bins.get(p.id + i + 4096 * j) || []) {
          if (q.s < p.s || (q.s === p.s && q.a >= p.a)) continue
          if (Math.hypot(q.u - p.u, q.v - p.v) * m < Math.max(4, 0.32 * (q.height + p.height)))
            continue next
        }
      }
    trees.push([(wrap(p.u, world) / world) * 360 - 180, latitude(p.v), p.height])
  }
  return trees
}

export function createCanopyProvider({ request = fetch, timeout = 14000 } = {}) {
  const strips = stripReader(request)
  let active = 0
  return async function canopyWindow({ point, signal } = {}) {
    if (
      !Array.isArray(point) ||
      point.length !== 2 ||
      !point.every(Number.isFinite) ||
      Math.abs(point[0]) > 180 ||
      Math.abs(point[1]) > 85 ||
      active >= 3 ||
      signal?.aborted
    )
      return blank()
    active++
    try {
      const deadline = AbortSignal.timeout(timeout)
      const stop = signal ? AbortSignal.any([signal, deadline]) : deadline
      const [lon, lat] = point,
        cx = ((lon + 180) / 360) * world,
        cy = (1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) * (world / 2)
      // Keep a 21 m halo beyond the maximum suppression distance, plus
      // room for smoothing and sub-pixel centering. Poleward of 69°,
      // reduce the radius rather than decoding more than 2049² samples.
      const resolution = scale(cy)
      const reach = Math.min(radius, Math.floor((1024 - 12) * resolution) - 21)
      const r = Math.ceil((reach + 21) / resolution) + 12
      const x0 = Math.floor(cx) - r,
        y0 = Math.floor(cy) - r,
        w = r * 2 + 1
      const values = new Uint8Array(w * w)
      let partial = reach < radius,
        ready = false,
        bytes = 0,
        calls = 0
      function budget(n) {
        bytes += n
        if (++calls > 12 || bytes > maxBytes) throw Error('Canopy request limit')
      }
      // At most four tiles, including wraparound at the date line.
      for (let y = y0; y < y0 + w;) {
        const ty = Math.floor(y / side),
          localY = y - ty * side,
          h = Math.min(side - localY, y0 + w - y)
        for (let x = x0; x < x0 + w;) {
          const tx = Math.floor(x / side),
            localX = x - tx * side,
            width = Math.min(side - localX, x0 + w - x)
          try {
            const rows = await strips(quad(wrap(tx, 512), ty), localY, h, budget, stop)
            for (let j = 0; j < h; j++) {
              if (j % 12 === 0) {
                await yieldCPU()
                stop.throwIfAborted()
              }
              const row = inflateSync(rows[j], { maxOutputLength: side })
              if (row.length !== side) throw Error('Invalid canopy scan line')
              for (let i = 1; i < localX + width; i++) row[i] += row[i - 1]
              values.set(row.subarray(localX, localX + width), (y - y0 + j) * w + x - x0)
            }
            ready = true
          } catch {
            stop.throwIfAborted()
            partial = true
            for (let j = 0; j < h; j++) {
              const a = (y - y0 + j) * w + x - x0
              values.fill(255, a, a + width)
            }
          }
          x += width
        }
        y += h
      }
      if (!ready) return blank()
      const trees = await extract(values, w, x0, y0, cx, cy, reach, stop)
      stop.throwIfAborted()
      return { trees, sources: [source()], partial }
    } catch {
      return blank()
    } finally {
      active--
    }
  }
}

export const canopyWindow = createCanopyProvider()
