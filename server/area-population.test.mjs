import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCityPopulation } from './area-population.mjs'

const point = { lat: -37.7548726, lon: 175.2704393 }
const entity = 'http://www.wikidata.org/entity/'
function row(changes = {}) {
  const keys = {
    id: '2190324',
    item: entity + 'Q200028',
    type: entity + 'Q515',
    country: 'NZ',
    loc: 'Point(175.283333333 -37.783333333)',
    n: '176500',
    date: '2020-06-30T00:00:00Z',
    ...changes,
  }
  return Object.fromEntries(Object.entries(keys).map(([k, value]) => [k, { value }]))
}
const result = (...bindings) => Response.json({ results: { bindings } })
test('nearby city reports a cited year and the distance to a public place, keeping pins local', async () => {
  let count = 0,
    lookup
  const search = createCityPopulation({
    request: async (url) => {
      count++
      lookup = url.searchParams.get('query')
      return result(row({ date: '2019-05-12T00:00:00Z', n: '104000' }), row())
    },
  })
  const [a, b] = await Promise.all([search(point), search({ ...point, lat: -37.78 })])
  assert.equal(count, 1)
  assert.match(lookup, /P1566/)
  assert.match(lookup, /P585/)
  assert.match(lookup, /prov:wasDerivedFrom/)
  assert.ok(!lookup.includes(String(point.lat)) && !lookup.includes(String(point.lon)))
  assert.deepEqual(a, {
    name: 'Hamilton',
    geography: 'Nearby city',
    population: 176500,
    year: 2020,
    period: '2020',
    source: 'Wikidata · GeoNames',
    url: 'https://www.wikidata.org/wiki/Q200028#P1082',
    distanceM: 3362,
  })
  assert.ok(b.distanceM < a.distanceM)
})
test('no city figure for ambiguous, distant, cross-border, invalid or undated records', async () => {
  const invalid = [
    { n: '-1' },
    { date: '' },
    { date: '2100-01-01T00:00:00Z' },
    { loc: 'Point(174.7635 -36.8485)' },
    { item: 'https://bad.example/Q200028' },
    { country: 'AU' },
    { id: '2177091' },
    { type: entity + 'Q112865' },
  ]
  for (const rows of [
    invalid.map(row),
    [row(), row({ n: '10000' })],
    [row(), row({ item: entity + 'Q99' })],
  ]) {
    const lookup = createCityPopulation({ request: async () => result(...rows) })
    assert.equal(await lookup(point), null)
  }
  let called = false
  const lookup = createCityPopulation({
    request: async () => {
      called = true
      return result(row())
    },
  })
  assert.equal(await lookup({ lat: 0, lon: 0 }), null)
  assert.equal(await lookup({ lat: 37.78, lon: -122.4 }), null)
  await assert.rejects(lookup({ ...point, signal: AbortSignal.abort() }), { name: 'AbortError' })
  assert.equal(called, false)
})
test('expired provider failures can be retried, never converted to an undated GeoNames total', async () => {
  let ms = 0,
    calls = 0
  const lookup = createCityPopulation({
    request: async () => {
      if (!calls++) throw Error('unavailable')
      return result(row())
    },
    now: () => ms,
  })
  assert.equal(await lookup(point), null)
  assert.equal(await lookup(point), null)
  ms += 65000
  assert.equal((await lookup(point)).year, 2020)
  assert.equal(calls, 2)
})
test('one departing listener can leave a shared lookup immediately', async () => {
  const { promise, resolve } = Promise.withResolvers()
  const lookup = createCityPopulation({ request: () => promise })
  const c = new AbortController()
  const first = lookup({ ...point, signal: c.signal }),
    remaining = lookup(point)
  c.abort()
  await assert.rejects(first, { name: 'AbortError' })
  resolve(result(row()))
  assert.equal((await remaining).population, 176500)
})
