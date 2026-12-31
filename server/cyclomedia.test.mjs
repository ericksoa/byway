import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { createCyclomedia } from './cyclomedia.mjs'

const env = {
  BYWAY_CYCLOMEDIA: 'true',
  CYCLOMEDIA_API_KEY: 'test key + token',
  CYCLOMEDIA_USERNAME: 'test-user',
  CYCLOMEDIA_PASSWORD: 'test-password',
}
const wall = { left: [-122.401, 37.78], right: [-122.4009, 37.78], heightM: 8.8, baseM: 2 }
const probe = (patch = {}) => {
  const fields = {
    'recording-id': 'TEST1234',
    'recording-date': '2024-01-01T12:24:05.1350000+02:00',
    'recording-location-lon': -122.40095,
    'recording-location-lat': 37.77989,
    'recording-location-height': 23.1,
    'recording-location-groundleveloffset': 2.1,
    'recording-location-lat-precision': 0.1,
    ...patch,
  }
  const attrs = Object.entries(fields)
    .map(([k, v]) => k + '="' + v + '"')
    .join(' ')
  return new Response(
    '<?xml version="1.0" ?><RenderingMetaData url="https://example.invalid/?apiKey=test-secret" ' +
      attrs +
      ' />',
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  )
}
const jpeg = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#898283' } })
  .withExif({ IFD0: { ImageDescription: 'test-secret' } })
  .jpeg()
  .toBuffer()
const photo = (patch = {}, data = jpeg) =>
  new Response(data, {
    headers: {
      'Content-Type': 'image/jpeg',
      'Recording-Id': 'TEST5678',
      'Recording-Date': '2024-04-10T10:30:00Z',
      'RecordingLocation-Longitude': -122.40094,
      'RecordingLocation-Latitude': 37.77986,
      'RecordingLocation-Height': 23.8,
      'RecordingLocation-GroundLevelOffset': 2.1,
      'Render-Width': 256,
      'Render-Height': 256,
      ...patch,
    },
  })
const service = (request, options = {}) => createCyclomedia({ env, request, ...options })

test('Cyclomedia needs explicit opt-in, all credentials and plausible finite walls', async () => {
  let calls = 0
  const request = async () => {
    calls++
    return probe()
  }
  for (const change of [
    { BYWAY_CYCLOMEDIA: 'false' },
    { CYCLOMEDIA_USERNAME: 'invalid:user' },
    { CYCLOMEDIA_PASSWORD: '' },
    { CYCLOMEDIA_API_KEY: null },
    { BYWAY_CYCLOMEDIA_LIMIT: '251' },
    { BYWAY_CYCLOMEDIA_LIMIT: '-2' },
  ]) {
    const c = service(request, { env: { ...env, ...change } })
    assert.equal(c.enabled, false)
    assert.equal(await c.facade(wall), null)
  }
  const c = service(request)
  for (const change of [
    { left: [1, 2, 3] },
    { right: wall.left },
    { right: [-122.398, 37.78] },
    { baseM: -1 },
    { heightM: '5' },
    { left: [-122.401, NaN] },
    { right: [-181, 90] },
  ])
    assert.equal(await c.facade({ ...wall, ...change }), null)
  assert.equal(await c.facade(wall, AbortSignal.abort()), null)
  assert.equal(c.remaining, 24)
  assert.equal(calls, 0)
})

test('ground-relative corners are ordered from outside and only the selected JPEG reaches the caller', async () => {
  const calls = []
  const c = service(async (url, request) => {
    calls.push([new URL(url), request])
    return calls.length === 1 ? probe() : photo()
  })
  const result = await c.facade({ ...wall, url: 'https://example.invalid', apiKey: 'client-override' })
  assert.equal(calls.length, 2)
  for (const [url, request] of calls) {
    assert.equal(url.origin, 'https://atlasapi.cyclomedia.com')
    assert.equal(request.redirect, 'error')
    assert.equal(url.searchParams.get('apiKey'), env.CYCLOMEDIA_API_KEY)
    assert.equal(
      request.headers.Authorization,
      'Basic ' + Buffer.from('test-user:test-password').toString('base64'),
    )
  }
  assert.equal(calls[0][0].searchParams.get('format'), 'xml')
  assert.match(calls[0][0].pathname, /RenderByLocation2D\/4326\/-122.40095000\/37.78000000\/$/)
  const surface = calls[1][0]
  assert.match(surface.pathname, /RenderSurface\/4326\//)
  assert.equal(surface.searchParams.get('margin'), '0')
  assert.deepEqual(surface.pathname.split('/').at(-2).split(';').map(Number), [
    ...wall.left,
    31.8,
    ...wall.right,
    31.8,
    ...wall.right,
    23,
    ...wall.left,
    23,
  ])
  const { bytes, ...publicData } = result
  assert.equal(result.recordingId, 'TEST5678')
  assert.equal(result.date, '2024-04-10T10:30:00Z')
  assert.equal(result.mime, 'image/jpeg')
  assert.equal(result.width, 256)
  assert.equal(result.height, 256)
  assert.doesNotMatch(JSON.stringify(publicData), /token|test-secret|password|apiKey/)
  assert.ok(jpeg.includes('test-secret'))
  assert.ok(!bytes.includes('test-secret'))
  assert.equal((await sharp(bytes).metadata()).format, 'jpeg')
})

test('unavailable or unsuitable coverage cannot trigger the second request', async () => {
  for (const source of [
    () => new Response('<Fault/>', { headers: { 'Content-Type': 'application/xml' } }),
    () => new Response('access denied', { status: 401 }),
    () => {
      throw Error('sensitive URL')
    },
    () => probe({ 'recording-location-lon': -122.39 }),
    () => probe({ 'recording-location-lat': 37.7801 }),
    () => probe({ 'recording-location-height': '' }),
    () => probe({ 'recording-location-groundleveloffset': 0 }),
    () => probe({ 'recording-location-lat-precision': 25 }),
    () => probe({ 'recording-date': 'not a date' }),
    () => probe({ garbage: 'x'.repeat(66000) }),
  ]) {
    let calls = 0
    const c = service(async () => {
      calls++
      return source()
    })
    assert.equal(await c.facade(wall), null)
    assert.equal(calls, 1)
  }
})

test('reject provider errors, wrong camera side or grade, invalid or mismatched JPEG dimensions', async () => {
  for (const source of [
    () => photo({ 'Content-Type': 'application/xml' }),
    () => photo({ 'Recording-Id': 'bad name' }),
    () => photo({ 'RecordingLocation-Height': 125 }),
    () => photo({ 'RecordingLocation-Latitude': 37.7801 }),
    () => photo({ 'RecordingLocation-Longitude': -122.402 }),
    () => photo({ 'RecordingLocation-LatitudePrecision': 7 }),
    () => photo({ 'Render-Width': 999 }),
    () => photo({ 'Content-Length': 9000000 }),
    () => photo({}, jpeg.subarray(0, 100)),
    () => photo({}, Buffer.from('not JPEG')),
  ]) {
    const c = service(async (url) => (url.includes('RenderSurface') ? source() : probe()))
    assert.equal(await c.facade(wall), null)
  }
  const c = service(async (url) => (url.includes('RenderSurface') ? photo() : probe()))
  assert.equal(await c.facade({ ...wall, heightM: 3 }), null)
})

test('coalesce duplicate walls, honor individual cancellation and bound paid attempts across expiration', async () => {
  let calls = 0,
    clock = Date.parse('2026-01-01')
  const c = service(
    async (url) => {
      calls++
      return url.includes('RenderSurface') ? photo() : probe()
    },
    { env: { ...env, BYWAY_CYCLOMEDIA_LIMIT: '2' }, now: () => clock },
  )
  const controller = new AbortController()
  const first = c.facade(wall, controller.signal)
  const other = c.facade({ ...wall })
  controller.abort()
  assert.equal(await first, null)
  assert.ok(await other)
  assert.ok(await c.facade(wall))
  assert.equal(calls, 2)
  assert.equal(c.remaining, 1)
  clock += 900001
  assert.ok(await c.facade(wall))
  assert.equal(calls, 4)
  assert.equal(c.remaining, 0)
  assert.ok(await c.facade(wall))
  assert.equal(await c.facade({ ...wall, baseM: 1 }), null)
  assert.equal(calls, 4)
})
