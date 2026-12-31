import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCorridorProvider } from './corridor.mjs'

const stop = { point: [-122.40824, 37.78737], topic: 'history' }
const coordinates = (lon, lat) => [{ lon, lat, primary: true, globe: 'earth' }]
function page(pageid, title, offset = 0) {
  return {
    pageid,
    title,
    ns: 0,
    pagelanguage: 'en',
    canonicalurl: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title.replaceAll(' ', '_')),
    coordinates: coordinates(stop.point[0], stop.point[1] + offset),
    extract:
      title +
      ' is a public square near the waterfront. Local residents funded its original stone fountain, which still stands in the center today. The next section...',
  }
}
const result = (...pages) => Response.json({ query: { pages } })

test('shared lookup preserves checked article URLs and sorts distances from the moving car', async (t) => {
  const square = page(1, 'The Plaza')
  const market = page(2, 'Café Market', 0.002)
  const request = t.mock.fn(async () =>
    result(
      market,
      square,
      { ...market, pageid: 3 },
      { ...page(5, 'Other', 0.003), extract: market.extract },
    ),
  )
  const facts = createCorridorProvider({ request })
  const [start, end] = await Promise.all([
    facts(stop),
    facts({ point: [stop.point[0], stop.point[1] + 0.002], topic: 'food' }),
  ])
  assert.deepEqual(
    start.map((r) => [r.title, r.distanceM]),
    [
      ['The Plaza', 0],
      ['Café Market', 222],
    ],
  )
  assert.equal(end[0].title, 'Café Market')
  assert.equal(end[0].wiki, true)
  assert.deepEqual(end[0].sources, [market.canonicalurl])
  assert.match(end[0].text, /today\.$/)
  end[0].sources.pop()
  assert.deepEqual((await facts(stop))[1].sources, [market.canonicalurl])
  assert.equal(request.mock.callCount(), 1)
  const [url, options] = request.mock.calls[0].arguments
  const target = new URL(url)
  assert.equal(target.origin, 'https://en.wikipedia.org')
  assert.equal(target.searchParams.get('ggscoord'), '37.787|-122.408')
  assert.equal(options.redirect, 'error')
})

test('reuses the same extracts for topic choices while keeping proximity order', async () => {
  const articles = Array.from({ length: 12 }, (_, i) => page(1 + i, 'Square ' + i, i * 0.001))
  articles.push(page(14, 'Coffee market', 0.014), page(15, 'Railway station', 0.015))
  const facts = createCorridorProvider({ request: async () => result(...articles.reverse()) })
  const food = await facts({ ...stop, topic: 'food' })
  const rail = await facts({ ...stop, topic: 'economy' })
  assert.equal(food.at(-1).title, 'Coffee market')
  assert.equal(rail.at(-1).title, 'Railway station')
  assert.ok(rail.every((v, i) => !i || v.distanceM >= rail[i - 1].distanceM))
})

test('rejects invalid inputs, remote and unverifiable places, and non-article sources', async (t) => {
  const invalid = [
    { coordinates: coordinates(-120, 39) },
    { coordinates: coordinates('0', 37) },
    { coordinates: [] },
    { coordinates: [{ lon: stop.point[0], lat: stop.point[1], primary: true, globe: 'moon' }] },
    { ns: 2 },
    { pageid: 0 },
    { pagelanguage: 'fr' },
    { pageprops: { disambiguation: '' } },
    { extract: 'Too short.' },
    { canonicalurl: 'https://en.wikipedia.org/wiki/Other' },
    { canonicalurl: 'https://en.wikipedia.org@example.org/wiki/Forum' },
    { canonicalurl: 'https://en.wikipedia.org/wiki/%FF' },
  ]
  const request = t.mock.fn(async () =>
    result(...invalid.map((v, i) => ({ ...page(i + 1, 'Forum'), ...v }))),
  )
  const facts = createCorridorProvider({ request })
  for (const point of [[1], [1, 2, 3], [180.1, 0], [0, 91], [NaN, 0], null])
    assert.deepEqual(await facts({ ...stop, point }), [])
  assert.deepEqual(await facts({ ...stop, topic: 'constructor' }), [])
  assert.equal(request.mock.callCount(), 0)
  assert.deepEqual(await facts(stop), [])
  assert.deepEqual(await facts(stop), [])
  assert.equal(request.mock.callCount(), 1)
})

test('timeout, bad response bodies and throttling yield no fabricated stories', async (t) => {
  const replies = [
    { ok: true, json: () => new Promise(() => {}) },
    new Response('not json'),
    new Response(null, { status: 429, headers: { 'Retry-After': '120' } }),
  ]
  const request = t.mock.fn(async () => replies.shift())
  const facts = createCorridorProvider({ request, timeout: 30, spacing: 0 })
  assert.deepEqual(await facts(stop), [])
  assert.ok(request.mock.calls[0].arguments[1].signal.aborted)
  assert.deepEqual(await facts(stop), [])
  assert.deepEqual(await facts(stop), [])
  assert.deepEqual(await facts({ point: [0, 0], topic: 'food' }), [])
  assert.equal(request.mock.callCount(), 3)
})

test('one cancelled rider does not cancel another, and the last departure stops upstream work', async (t) => {
  const pending = Promise.withResolvers()
  const request = t.mock.fn(() => pending.promise)
  const facts = createCorridorProvider({ request })
  const a = new AbortController(),
    b = new AbortController()
  a.abort()
  await assert.rejects(facts({ ...stop, signal: a.signal }), { name: 'AbortError' })
  assert.equal(request.mock.callCount(), 0)
  const first = facts({ ...stop, signal: b.signal })
  const c = new AbortController()
  const second = facts({ ...stop, signal: c.signal })
  b.abort()
  await assert.rejects(first, { name: 'AbortError' })
  const upstream = request.mock.calls[0].arguments[1].signal
  assert.ok(!upstream.aborted)
  c.abort()
  await assert.rejects(second, { name: 'AbortError' })
  assert.ok(upstream.aborted)
  pending.resolve(result())
})

test('a coordinate near the date line shares the nearest active cache entry and honors expiry', async (t) => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const last = { ...page(1, 'Harbor'), coordinates: coordinates(-179.9998, 0) }
  const request = t.mock.fn(async () => result(last))
  const facts = createCorridorProvider({ request })
  const east = { point: [179.9998, 0], topic: 'history' }
  assert.equal((await facts(east))[0].distanceM, 44)
  assert.equal((await facts({ ...east, point: [-179.9998, 0] }))[0].distanceM, 0)
  assert.equal(request.mock.callCount(), 1)
  now += 31 * 60 * 1000
  await facts(east)
  assert.equal(request.mock.callCount(), 2)
})

test('upstream retry-after applies across locations and permits a later recovery', async (t) => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const request = t.mock.fn(async () => result(page(1, 'Forum')))
  request.mock.mockImplementationOnce(
    async () => new Response(null, { status: 429, headers: { 'Retry-After': '120' } }),
  )
  const facts = createCorridorProvider({ request })
  assert.deepEqual(await facts(stop), [])
  now += 119000
  assert.deepEqual(await facts({ ...stop, point: [5, 5] }), [])
  assert.equal(request.mock.callCount(), 1)
  now += 1001
  assert.equal((await facts(stop))[0].title, 'Forum')
  assert.equal(request.mock.callCount(), 2)
})
