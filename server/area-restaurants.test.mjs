import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRestaurants } from './area-restaurants.mjs'

const p = { lat: 45.51942, lon: -122.67927 }
const day = '2025-05-01'
const now = () => Date.parse(day)
const osm = (...elements) =>
  Response.json({ osm3s: { timestamp_osm_base: day + 'T00:00:00Z' }, elements })
const cafe = (id, tags = {}, x = 0) => ({
  type: 'node',
  id,
  lat: p.lat,
  lon: p.lon + x,
  tags: { name: 'Coffee House', amenity: 'cafe', ...tags },
})
const place = (name = 'Coffee House') => ({
  point: [p.lon, p.lat],
  name,
  address: '20 SW Pine St',
  category: 'cafe',
  operatingStatus: 'open',
  confidence: 0.97,
  source: 'Example dataset',
  license: 'CC0-1.0',
  url: 'https://explore.overturemaps.org/?feature=places.place.test',
})
const release = '2025-04-01.0'

test('two sources identify one local restaurant, while branches stay separate and map dates remain distinct', async () => {
  const calls = []
  const lookup = createRestaurants({
    now,
    env: {},
    request: async (url) => {
      calls.push(url)
      return osm(
        cafe(8, {
          'addr:housenumber': '20',
          'addr:street': 'Southwest Pine Street',
          cuisine: 'bagel;coffee_shop',
          opening_hours: 'Mo 07:00-15:00',
          check_date: '2024-11-02',
        }),
        cafe(9, { 'addr:full': '55 Southwest Pine Street' }, 0.0001),
        { type: 'way', id: 54, center: p, tags: { name: 'Blue Café', amenity: 'restaurant' } },
        cafe(17, { name: 'Blue Cafe Restaurant' }),
      )
    },
    overture: async (options) => {
      calls.push(options)
      return { places: [place(), place('Restaurant Blue Café'), place('Another Deli')], release }
    },
  })
  const list = await lookup(p)
  assert.match(calls[0].searchParams.get('data'), /around:900,45\.519,-122\.679/)
  assert.deepEqual(calls[1].point, [-122.679, 45.519])
  assert.equal(list.checkedAt, new Date(now()).toISOString())
  assert.equal(list.places.length, 4)
  const house = list.places.find((r) => r.url.endsWith('node/8'))
  assert.equal(house.source, 'OpenStreetMap + Overture Maps')
  assert.equal(house.cuisine, 'bagel, coffee shop')
  assert.equal(house.hours, 'Mo 07:00-15:00')
  assert.equal(house.verifiedDate, '2024-11-02')
  assert.equal(house.sourceDate, day)
  assert.equal(house.sources[1].dataset, 'Example dataset')
  assert.equal(house.sources[1].sourceDate, '2025-04-01')
  assert.equal(house.release, release)
  assert.equal(house.distanceM, 0)
  assert.equal(list.places.find((r) => r.url.endsWith('/way/54')).sources.length, 2)
  assert.equal(list.places.find((r) => r.url.endsWith('/node/9')).sources.length, 1)
  assert.equal(list.partial, false)
})
test('closed or private records suppress stale matches, and malformed or low confidence records do not qualify', async () => {
  const lookup = createRestaurants({
    now,
    env: {},
    request: async () =>
      osm(
        cafe(1, { access: 'private' }),
        cafe(2, { name: 'Old Place', disused: 'yes' }),
        cafe(3, { name: 'Hotel', amenity: 'hotel' }),
        cafe(4, { name: 'Out of town' }, 0.1),
        cafe(5, { name: 'Closed place' }),
        cafe(6, { name: 'Unfinished', opening_date: '2025-12-30' }),
        cafe(7, { name: 'Gone', end_date: '2024-12-30' }),
        cafe(8, { name: '<img>' }),
      ),
    overture: async () => ({
      release,
      places: [
        place(),
        place('Old Place'),
        { ...place('Unknown'), confidence: 0.81 },
        { ...place('Deli'), operatingStatus: 'permanently_closed' },
        { ...place('Bakery'), url: 'https://example.org/private' },
      ],
    }),
  })
  assert.deepEqual((await lookup(p)).places, [])
})
test('the moving view reuses and re-measures nearby results, bounds lookup traffic, and respects Overture opt-out', async () => {
  let t = now(),
    count = 0,
    map = 0
  const lookup = createRestaurants({
    now: () => t,
    env: { BYWAY_OVERTURE: 'false' },
    overture: async () => {
      map++
    },
    request: async () => {
      count++
      return osm(...Array.from({ length: 26 }, (_, i) => cafe(i + 1, { name: 'Cafe ' + i }, i * 0.0002)))
    },
  })
  const c = new AbortController()
  const a = lookup({ ...p, signal: c.signal })
  const b = lookup(p)
  c.abort()
  await assert.rejects(a, { name: 'AbortError' })
  const first = await b
  assert.equal(first.places.length, 12)
  assert.equal(first.places[0].distanceM, 0)
  assert.equal(first.partial, false)
  assert.equal((await lookup({ ...p, lon: p.lon + 0.0002 })).places[0].name, 'Cafe 1')
  assert.equal((await lookup({ ...p, lon: p.lon + 0.003 })).partial, true)
  assert.deepEqual((await lookup({ ...p, lon: 1 })).places, [])
  assert.equal(count, 1)
  t += 4900
  await lookup({ ...p, lon: p.lon + 0.003 })
  assert.equal(count, 2)
  assert.equal(map, 0)
})
test('a failed lookup cannot hide healthy data or invent coverage', async () => {
  const fail = async () => {
    throw Error('offline')
  }
  const menu = async () => ({ release, places: [place()] })
  for (const [request, overture, n] of [
    [fail, menu, 1],
    [async () => osm(cafe(4)), fail, 1],
    [fail, fail, 0],
  ]) {
    const lookup = createRestaurants({ env: {}, request, overture })
    const list = await lookup(p)
    assert.equal(list.places.length, n)
    assert.equal(list.partial, true)
  }
})

test('nearby cross-directory aliases preserve both records without merging branches or food carts', async () => {
  const lookup = createRestaurants({
    now,
    env: {},
    request: async () =>
      osm(
        cafe(1, { name: 'Coffee Good Roasters' }),
        cafe(2, {
          name: 'Sugarpine Drive-In',
          amenity: 'restaurant',
          'addr:full': '1208 Historic Columbia River Highway',
        }),
        cafe(3, {
          name: 'Taqueria La Charrita',
          amenity: 'fast_food',
          'addr:full': '149 South Buxton Road',
        }),
        cafe(4, {
          name: 'Sugarpine Drive-In',
          amenity: 'restaurant',
          'addr:full': '1208 W Historic Columbia River Highway',
        }),
        cafe(5, { name: 'Gyro King', amenity: 'fast_food', 'addr:full': '149 S Buxton Rd' }),
        cafe(6, { name: 'Another Coffee Roastery' }, 0.001),
      ),
    overture: async () => ({
      release,
      places: [
        { ...place('Good Coffee'), address: '336 E Historic Columbia River Hwy' },
        {
          ...place('Sugarpine Drive-In'),
          category: 'restaurant',
          address: '1208 E Historic Columbia River Hwy',
        },
        {
          ...place('Taqueria La Charrita de Michoacán'),
          category: 'restaurant',
          address: '149 S Buxton Rd',
        },
        place('Another Coffee'),
      ],
    }),
  })
  const list = await lookup(p)
  assert.equal(list.places.length, 7)
  const data = (id) => list.places.find((row) => row.url.endsWith('/node/' + id))
  assert.equal(data(1).name, 'Good Coffee')
  assert.equal(data(1).sources[0].listedAs, 'Coffee Good Roasters')
  for (const id of [1, 2, 3]) assert.equal(data(id).sources.length, 2)
  for (const id of [4, 5, 6]) assert.equal(data(id).sources.length, 1)
})
