import test from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { PbfWriter } from 'pbf'
import { zxyToTileId } from 'pmtiles'
import { createOverture } from './overture.mjs'

const release = '2026-12-16.0'
const point = [0.010986328125, -0.010986328058]
const gers = (id) => '213badad-ce8b-411a-a386-' + String(id).padStart(12, '0')

// A tiny genuine PMTiles v3 archive with one compressed MVT. Exercise
// range reads, directories, feature projection and joins without network.
function pack(theme, rows) {
  const shops = theme === 'places'
  const data = new PbfWriter()
  const layer = new PbfWriter()
  layer.writeStringField(1, shops ? 'place' : 'building')
  layer.writeVarintField(5, 4096)
  layer.writeVarintField(15, 2)
  let count = 0
  for (const properties of rows) {
    const tags = []
    for (const [key, value] of Object.entries(properties)) {
      layer.writeStringField(3, key)
      const p = new PbfWriter()
      if (typeof value === 'number') p.writeDoubleField(3, value)
      else if (typeof value === 'boolean') p.writeBooleanField(7, value)
      else p.writeStringField(1, typeof value === 'string' ? value : JSON.stringify(value))
      layer.writeBytesField(4, p.finish())
      tags.push(count, count++)
    }
    const f = new PbfWriter()
    f.writePackedVarint(2, tags)
    f.writeVarintField(3, shops ? 1 : 3)
    const geometry = [9, (properties.x ?? 2048) * 2, 4096]
    if (!shops) geometry.push(26, 40, 0, 0, 40, 39, 0, 15)
    f.writePackedVarint(4, geometry)
    layer.writeBytesField(2, f.finish())
  }
  data.writeBytesField(3, layer.finish())
  const tile = gzipSync(data.finish())
  const index = new PbfWriter()
  for (const n of [1, zxyToTileId(14, 8192, 8192), 1, tile.length, 1]) index.writeVarint(n)
  const root = gzipSync(index.finish())
  const header = Buffer.alloc(16384)
  header.write('PMTiles')
  header[7] = 3
  header.writeUInt32LE(127, 8)
  header.writeUInt32LE(root.length, 16)
  header.writeUInt32LE(header.length, 56)
  header.writeUInt32LE(tile.length, 64)
  header.set([1, 2, 2, 1, 14, 14], 96)
  header.set(root, 127)
  return Buffer.concat([header, tile])
}
const base = {
  '@name': 'East & West',
  operating_status: 'open',
  confidence: 0.9,
  basic_category: 'coffee_shop',
  addresses: [{ freeform: '123 River Street' }],
  sources: [{ property: '', dataset: 'Example', license: 'Apache-2.0' }],
  id: gers(1),
}
const archives = {
  buildings: pack('buildings', [
    {
      id: gers(2),
      height: 23,
      min_height: 3,
      num_floors: 6,
      facade_color: '#DAAABB',
      '@geometry_source': 'OpenStreetMap',
      sources: [{ provider: 'osm', record_id: 'w401@8', property: '' }],
    },
    { id: gers(3), is_underground: true },
    { id: gers(4), min_height: 11, height: 6 },
    { id: gers(5), x: 3700 },
  ]),
  places: pack('places', [
    base,
    { ...base, id: gers(6), confidence: 0.79 },
    { ...base, id: gers(7), operating_status: 'permanently_closed' },
    { ...base, id: gers(8), addresses: [{ freeform: 'Suite 1, 2 Park Street' }] },
    { ...base, id: gers(9), '@name': 'https://untrusted.test' },
    { ...base, id: gers(10), addresses: [{ freeform: '123 River St.' }], confidence: 0.81 },
    { ...base, id: gers(11), addresses: [{ freeform: '562 Lake Ave' }] },
    { ...base, id: gers(12), '@name': 'Other Tenant', addresses: [{ freeform: '562 Lake Avenue' }] },
    { ...base, id: gers(13), basic_category: 'corporate_or_business_office' },
    { ...base, id: gers(14), sources: [{ property: '', dataset: 'Unlicensed' }] },
    { ...base, id: gers(15), operating_status: 'unknown' },
    {
      ...base,
      id: gers(16),
      addresses: [{ freeform: '1 Main St' }],
      taxonomy: { primary: 'bakery' },
      x: 2500,
    },
  ]),
}
function serve(url, options) {
  if (url === 'https://stac.overturemaps.org/catalog.json') return Response.json({ latest: release })
  const theme = url.split('/').at(-1).split('.')[0]
  const data = archives[theme]
  const [a, b] = options.headers.Range.slice(6).split('-').map(Number)
  return new Response(data.subarray(a, b + 1), {
    status: 206,
    headers: {
      'content-range': 'bytes ' + a + '-' + b + '/' + data.length,
      'content-length': String(b - a + 1),
      etag: 'test',
    },
  })
}

test('small windows keep the source identity and reject conflicting, closed and unsafe listings', async () => {
  const calls = []
  const get = createOverture({
    request: async (url, opts) => {
      calls.push({ url, opts })
      return serve(url, opts)
    },
  })
  const result = await get({ point, radiusM: 100 })
  assert.equal(result.release, release)
  assert.equal(result.partial, false)
  assert.equal(result.sources.length, 3)
  assert.equal(result.buildings.length, 1)
  const [b] = result.buildings
  assert.equal(b.osmId, 'w401')
  assert.equal(b.height, 23)
  assert.equal(b.base, 3)
  assert.equal(b.levels, 6)
  assert.equal(b.facadeColor, '#DAAABB')
  assert.equal(b.outline.length, 4)
  assert.equal(result.places.length, 1)
  const [p] = result.places
  assert.equal(p.id, gers(1))
  assert.equal(p.category, 'cafe')
  assert.equal(p.source, 'Example')
  assert.equal(p.license, 'Apache-2.0')
  assert.equal(p.address, '123 River Street')
  assert(p.url.startsWith('https://explore.overturemaps.org/?feature=places.place.' + gers(1) + '#18/'))
  assert(Math.hypot(p.point[0] - point[0], p.point[1] - point[1]) < 1e-8)
  p.name = 'edit'
  assert.deepEqual(
    (await get({ point })).places.map((row) => [row.name, row.category]),
    [
      ['East & West', 'cafe'],
      ['East & West', 'bakery'],
    ],
  )
  assert.equal(calls.length, 5)
  for (const { url, opts } of calls.slice(1)) {
    assert.match(url, /^https:\/\/tiles\.overturemaps\.org\/2026-12-16\.0\/(places|buildings)\.pmtiles$/)
    assert.equal(opts.redirect, 'error')
    assert.match(opts.headers.Range, /^bytes=\d+-\d+$/)
  }
})

test('one cancelled caller does not cancel or duplicate another drive’s transfer', async () => {
  const barrier = Promise.withResolvers()
  const calls = []
  const get = createOverture({
    release,
    request: async (url, opts) => {
      calls.push(url)
      await barrier.promise
      return serve(url, opts)
    },
  })
  const ac = new AbortController()
  const first = get({ point, signal: ac.signal })
  const other = get({ point })
  await new Promise((r) => setImmediate(r))
  ac.abort()
  await assert.rejects(first, { name: 'AbortError' })
  barrier.resolve()
  assert.equal((await other).places.length, 2)
  assert.equal(calls.length, 4)
})

test('a full archive response is cancelled unread, then the missing theme retries after backoff', async () => {
  let cancelled = 0,
    clock = 1,
    calls = 0
  const get = createOverture({
    now: () => clock,
    request: async (url, opts) => {
      calls++
      if (url.includes('catalog')) return new Response(null, { status: 429 })
      if (url.includes('places') && clock === 1)
        return new Response(
          new ReadableStream({
            cancel() {
              cancelled++
            },
          }),
        )
      return serve(url, opts)
    },
  })
  const result = await get({ point })
  assert.equal(result.partial, true)
  assert.equal(result.buildings.length, 1)
  assert.equal(result.places.length, 0)
  assert.equal(cancelled, 1)
  await get({ point })
  assert.equal(calls, 4)
  clock += 20000
  assert.equal((await get({ point })).places.length, 2)
  assert.equal(calls, 6)
})

test('bounded high-latitude lookups, malformed release and invalid camera coordinates', async () => {
  let calls = 0,
    peak = 0,
    running = 0
  const request = async (url, opts) => {
    calls++
    peak = Math.max(peak, ++running)
    await new Promise((r) => setImmediate(r))
    running--
    return serve(url, opts)
  }
  const get = createOverture({ request, release })
  for (const args of [null, [], [181, 45], [12, -99], [null, 3]]) {
    await assert.rejects(get({ point: args }), /Invalid Overture window/)
  }
  for (const radiusM of [0, 901, NaN, '45']) await assert.rejects(get({ point, radiusM }))
  assert.equal((await get({ point: [0, 90] })).partial, true)
  assert.equal((await createOverture({ request, release: '../../bad' })({ point })).partial, true)
  assert.equal(calls, 0)
  const result = await get({ point: [179.9999, 84], radiusM: 900 })
  assert.equal(result.partial, true)
  assert(peak > 0 && peak <= 4)
  assert(calls <= 10)
})

test('mismatched ranges, changed archives and overlong bodies fail the affected theme only', async () => {
  for (const failure of ['range', 'etag', 'bytes', 'encoded']) {
    const get = createOverture({
      release,
      request: async (url, opts) => {
        const response = serve(url, opts)
        if (!url.endsWith('buildings.pmtiles') || opts.headers.Range.startsWith('bytes=0-'))
          return response
        if (failure === 'range') response.headers.set('content-range', 'bytes 1-5/6')
        if (failure === 'etag') response.headers.set('etag', 'new')
        if (failure === 'encoded') response.headers.set('content-encoding', 'gzip')
        if (failure === 'bytes')
          return new Response(new Uint8Array(Number(response.headers.get('content-length')) + 1), {
            status: 206,
            headers: response.headers,
          })
        return response
      },
    })
    const result = await get({ point })
    assert.equal(result.partial, true)
    assert.equal(result.buildings.length, 0)
    assert.equal(result.places.length, 2)
  }
})
