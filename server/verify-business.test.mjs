import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { verifyBusiness } from './verify-business.mjs'

const point = [-0.128, 51.5]
const node = (id, tags = { name: 'The Crumb', shop: 'bakery' }) => ({
  type: 'node',
  id,
  lon: point[0],
  lat: point[1],
  tags,
})
const data = (...elements) => ({
  osm3s: { copyright: 'www.openstreetmap.org ODbL', timestamp_osm_base: '2026-12-31T00:00:00Z' },
  elements,
})
let now = 0
beforeEach((t) => {
  now += 4000
  t.mock.method(Date, 'now', () => now)
})

test('only an exact public object ID goes to Overpass, never camera or user text', async (t) => {
  const record = node(87, {
    name: 'Café L’Étoile',
    amenity: 'cafe',
    'addr:housenumber': '19A',
    'addr:street': 'Duke Street',
    description: 'untrusted text',
    'addr:full': 'untrusted text',
    website: 'https://example.org',
  })
  const calls = t.mock.method(globalThis, 'fetch', async () => Response.json(data(record)))
  const hint = { key: 'n87', point: [-0.12805, 51.5], title: 'untrusted text' }
  const expected = {
    key: 'n87',
    title: 'Café L’Étoile',
    kind: 'business',
    category: 'cafe',
    point,
    address: '19A Duke Street',
    sources: ['https://www.openstreetmap.org/node/87'],
  }
  const answer = await verifyBusiness(hint)
  assert.deepEqual(answer, expected)
  const [, request] = calls.mock.calls[0].arguments
  assert.equal(request.method, 'POST')
  assert.equal(request.redirect, 'error')
  assert.deepEqual([...request.body], [['data', '[out:json][timeout:3];node(87);out body 1;']])
  answer.point[0] = 0
  assert.deepEqual(await verifyBusiness(hint), expected)
  assert.equal(await verifyBusiness({ key: 'n87', point: [0, 51.5] }), null)
  assert.equal(await verifyBusiness({ key: 'n88', point }), null)
  assert.equal(calls.mock.callCount(), 1)
  now += 601000
  assert.deepEqual(await verifyBusiness(hint), expected)
  assert.equal(calls.mock.callCount(), 2)
})

test('ways and relations must have a nearby center and matching type and ID', async (t) => {
  const center = { lon: -0.12835, lat: 51.5 }
  const tags = {
    tourism: 'hotel',
    name: 'The Rose',
    'addr:street': 'https://example.org',
    'addr:housenumber': '7',
  }
  const calls = t.mock.method(globalThis, 'fetch', async () => Response.json(data(feature)))
  let feature
  for (const type of ['way', 'relation']) {
    feature = { id: 16, type, tags, center }
    const key = type[0] + '16'
    assert.deepEqual(await verifyBusiness({ key, point }), {
      key,
      point: [center.lon, center.lat],
      kind: 'business',
      title: 'The Rose',
      category: 'hotel',
      sources: ['https://www.openstreetmap.org/' + type + '/16'],
    })
    assert.equal(await verifyBusiness({ key, point: [-0.13, 51.5] }), null)
    now += 4000
  }
  assert.equal(calls.mock.callCount(), 2)
  assert.equal(
    calls.mock.calls[1].arguments[1].body.get('data'),
    '[out:json][timeout:3];relation(16);out tags center 1;',
  )
})

test('invalid input, unverified businesses and unrelated or incomplete map responses yield nothing', async (t) => {
  let reply
  const calls = t.mock.method(globalThis, 'fetch', async () => Response.json(reply))
  for (const key of [null, 1, 'n01', 'n0', 'n-1', 'r10);out;', 'w9007199254740993', 'p7']) {
    assert.equal(await verifyBusiness({ key, point }), null)
  }
  const key = 'n99'
  for (const invalid of [[], [12], [1, 2, 3], [181, 0], [0, -91], [NaN, 0], ['1', 1]]) {
    assert.equal(await verifyBusiness({ key, point: invalid }), null)
  }
  assert.equal(calls.mock.callCount(), 0)
  const base = node(99)
  const bad = [
    data(),
    data(node(45)),
    data(base, base),
    { elements: [base] },
    { ...data(base), remark: 'timeout' },
    data({ ...base, type: 'way' }),
    data({ ...base, lon: 0 }),
    data({ ...base, lat: null }),
    data(node(99, { name: 'Private residence', building: 'house' })),
    ...[
      { access: 'private' },
      { disused: 'yes' },
      { abandoned: 'yes' },
      { building: 'apartments' },
      { shop: 'vacant' },
      { shop: 'unknown' },
      { name: '' },
      { name: 'Bakery' },
      { name: 'https://example.org' },
      { name: '<speak>Hi</speak>' },
      { name: 'A\nB' },
      { name: 'Café\u202e' },
      { name: '2 Main St', 'addr:housenumber': '2', 'addr:street': 'Main St' },
    ].map((tags) => data(node(99, { ...base.tags, ...tags }))),
  ]
  for (reply of bad) {
    now += 4000
    assert.equal(await verifyBusiness({ key, point }), null)
  }
  assert.equal(calls.mock.callCount(), bad.length)
})

test('abort and timeout stop the single lookup, without retries or stale results', async (t) => {
  const hint = { key: 'n21', point }
  const timer = new AbortController()
  const deadline = t.mock.method(AbortSignal, 'timeout', () => timer.signal)
  const calls = t.mock.method(
    globalThis,
    'fetch',
    (_url, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
  )
  assert.equal(await verifyBusiness(hint, AbortSignal.abort()), null)
  assert.equal(calls.mock.callCount(), 0)
  const controller = new AbortController()
  const pending = verifyBusiness(hint, controller.signal)
  controller.abort()
  assert.equal(await pending, null)
  now += 4000
  const late = verifyBusiness(hint)
  timer.abort()
  assert.equal(await late, null)
  assert.equal(calls.mock.callCount(), 2)
  assert.ok(deadline.mock.calls.every((c) => c.arguments[0] >= 3000 && c.arguments[0] <= 4000))
})
