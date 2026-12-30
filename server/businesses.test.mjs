import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { loadCity, listCities } from '../src/cities.js'
import { loadBusinesses, matchBusinesses } from '../src/businesses.js'

test('street-facing records exclude upper floors, unknown buildings and contested boundaries', () => {
  const block = (x) => ({
    id: 'tile-' + x,
    base: 0,
    height: 8,
    outline: [
      [x, 0],
      [x + 12, 0],
      [x + 12, 10],
      [x, 10],
    ],
  })
  const a = block(0),
    b = block(14)
  const city = {
    buildings: [a, b],
    roads: [
      {
        width: 6,
        line: [
          [-30, -7],
          [60, -7],
        ],
      },
    ],
  }
  const base = { x: 5, z: 8, category: 'cafe' }
  const records = matchBusinesses(city, [
    { ...base, name: 'Ground-floor cafe', level: '0' },
    { ...base, name: 'Upstairs', level: '2' },
    { ...base, name: 'No footprint', x: 45 },
    { ...base, name: 'Equidistant', x: 13 },
    { ...base, name: 'On the wall', x: 21, z: -0.5 },
  ])
  assert.equal(records.size, 2)
  assert.deepEqual(
    [...records.values()].flat().map((r) => r.name),
    ['Ground-floor cafe', 'On the wall'],
  )
  assert.equal(records.get(a)[0].match, 'inside')
  assert.equal(records.get(b)[0].match, 'boundary')
  assert.equal(records.get(a)[0].edge, 0)
  assert.equal(records.get(a)[0].frontZ, 0)
  assert.equal(records.get(a)[0].address, '')
})

test('every offline place references an existing wall, retains its source and appears only once', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => {
    assert.match(path, /^\/(cities|businesses)\//)
    return new Response(await readFile('public' + path))
  })
  for (const place of (await listCities()).filter((p) => p.local)) {
    const city = await loadCity(...place.center)
    const map = await loadBusinesses(city),
      seen = new Set()
    const buildings = new Set([...city.buildings, ...map.additionalBuildings])
    const named = []
    for (const [b, entries] of map) {
      assert.ok(buildings.has(b))
      for (const record of entries) {
        const { url, id, edge, frontX, frontZ, name, address } = record
        assert.ok(!seen.has(id), id)
        seen.add(id)
        assert.ok(name || address)
        if (name) named.push(record)
        assert.match(url, /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/)
        assert.ok(edge >= 0 && edge < b.outline.length)
        const [x, z] = b.outline[edge],
          [u, v] = b.outline[(edge + 1) % b.outline.length]
        const t = ((u - x) * (frontX - x) + (v - z) * (frontZ - z)) / ((u - x) ** 2 + (v - z) ** 2)
        assert.ok(t >= 0 && t <= 1)
        assert.ok(Math.hypot(x + t * (u - x) - frontX, z + t * (v - z) - frontZ) < 0.03)
      }
    }
    assert.ok(named.length > 500, city.id)
    if (city.id === 'us/san-francisco') {
      const shop = named.find((r) => r.id === 'n383507544')
      assert.equal(shop.name, 'Pinecrest Diner')
      assert.equal(shop.address, '401 Geary Street')
      assert.equal(shop.frontage, 'street-axis')
      assert.equal(shop.buildingUrl, 'https://www.openstreetmap.org/way/71504436')
      assert.ok(!seen.has('n3394945428'), '7th-floor restaurant must not become a street tenant')
      assert.equal(named.filter((r) => r.name === 'The Westin St. Francis').length, 1)
    }
    if (city.id === 'us/oakland')
      assert.ok(named.some((r) => r.name === 'Fluid510' && r.address === '1544 Broadway'))
  }
})
