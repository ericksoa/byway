import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { projection } from '../src/geography.js'
import { districtGround, districtSurvey, installSurvey } from '../src/district-survey.js'
import { gateway } from '../src/gateway.js'
import { wallSpans } from '../src/building-atlas.js'
import { retiredTenant } from '../src/retired-tenants.js'

const read = async (path) => readFile('public/geography/' + path, 'utf8')
const point = [45.54077, -122.389958]
function local(t) {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
}
function city(center, tiled = true) {
  return {
    ...projection(...center),
    center,
    tiled,
    buildings: [],
    roads: [],
    trees: [],
    parks: [],
    ground: () => 12,
  }
}

test('public survey tiles have matching content hashes, documented sources and continuous shared elevations', async () => {
  const { chunks } = JSON.parse(await read('districts.json'))
  const tiles = new Map()
  const owners = new Set()
  for (const { key, sha256, area } of chunks) {
    assert.match(key, /^16\/\d+\/\d+$/)
    assert.ok(!tiles.has(key))
    const data = await read(key + '/district.json')
    assert.equal(createHash('sha256').update(data).digest('hex'), sha256, key)
    const row = JSON.parse(data)
    assert.equal(row.key, key)
    assert.equal(row.area, area)
    assert.equal(row.version, 1)
    assert.ok(row.sources.terrain && row.sources.osm.buildings)
    for (const [id, outline, attrs] of row.buildings) {
      assert.ok(!owners.has(id), id)
      owners.add(id)
      assert.ok(outline.length >= 3)
      assert.equal(attrs.address, undefined)
      assert.ok(!attrs.roofColor || /^#[a-f0-9]{6}$/.test(attrs.roofColor))
    }
    for (const p of row.places)
      if (p.id.startsWith('overture:')) {
        assert.ok(
          p.confidence >= 0.9 &&
            p.operatingStatus === 'open' &&
            p.source &&
            p.license &&
            p.url &&
            p.address,
        )
        assert.ok(!retiredTenant({ ...p, sourceDate: row.sources.overture.slice(0, 10) }))
      }
    if (row.ground) {
      let sum = 0
      const g = row.ground.map((delta) => (sum += delta))
      assert.equal(g.length, 65 ** 2)
      assert.equal(Buffer.from(row.cover, 'base64').length, 4096)
      assert.ok(g.every((n) => n === -9999 || (Number.isSafeInteger(n) && n >= -50 && n <= 5000)))
      tiles.set(key, g)
    }
  }
  let seams = 0
  for (const [key, g] of tiles) {
    const [, x, y] = key.split('/').map(Number)
    const south = tiles.get('16/' + x + '/' + (y + 1)),
      east = tiles.get('16/' + (x + 1) + '/' + y)
    for (let i = 0; i < 65; i++) {
      if (south) assert.equal(g[64 * 65 + i], south[i])
      if (east) assert.equal(g[i * 65 + 64], east[i * 65])
    }
    if (south || east) seams++
  }
  assert.ok(seams > 0)
})

test('surveyed footprints replace generalized blocks, keep protected models and rebind real tenants', () => {
  const map = city([0, 0])
  const wall = (id, a, b) => ({
    id,
    outline: [
      [a, 0],
      [b, 0],
      [b, 10],
      [a, 10],
    ],
    base: 0,
    height: 5,
  })
  const known = { ...wall('w3', 20, 30), survey: { walls: {} } }
  map.buildings = [wall('tile-one', 0, 20), known]
  const ll = ([x, z]) => map.unproject(x, z).reverse()
  const pack = {
    area: 'Example',
    sources: { terrain: 'survey', osm: { places: '2025-01-01' } },
    buildings: [wall('w1', 0, 10), wall('w2', 10, 20), wall('w3', 20, 30)].map((b) => [
      b.id,
      b.outline.map(ll),
      { height: 7 },
    ]),
    trees: [],
    barriers: [],
    objects: [],
    roads: [['w5', [ll([0, -6]), ll([30, -6])], 'Main Street']],
    places: [{ name: 'Coffee', category: 'cafe', id: 'n12', point: ll([14, 3]) }],
  }
  const result = installSurvey(map, new Map(), [pack], 0, 0, { publicFeatures: [] })
  assert.equal(result.city.buildings.length, 3)
  assert.ok(result.city.buildings.includes(known))
  assert.equal(result.shops.get(result.city.buildings.find((b) => b.id === 'w2'))[0].name, 'Coffee')
  assert.equal(map.buildings.length, 2)
  assert.equal(map.buildings[0].id, 'tile-one')
})

test('the gateway is projected at the surveyed crossing, with safe supports and grade continuity in the worker', async (t) => {
  local(t)
  const layers = await districtSurvey(...point)
  const view = city(point)
  const { city: map } = installSurvey(view, new Map(), layers, ...point, { publicFeatures: [] })
  assert.ok(map.districtStats.places > 0 && map.districtStats.trees > 0)
  const worker = districtGround(structuredClone(map.districtGrid), view.ground)
  assert.equal(worker(0, 0), map.ground(0, 0))
  assert.ok(worker(0, 0) > 19 && worker(0, 0) < 35)
  assert.equal(worker(1400, 0), 12)
  const spans = []
  const group = { add: ({ geometry }) => spans.push(geometry.getAttribute('position').array) }
  assert.ok(!gateway(group, map, { x: 0, z: 0 }, [], { point: () => true }))
  assert.equal(spans.length, 0)
  assert.ok(gateway(group, map, { x: 0, z: 0 }, [], { point: () => false }))
  assert.equal(spans.length, 3)
  for (const vertices of spans)
    for (let i = 0; i < vertices.length; i += 3) {
      assert.ok(Number.isFinite(vertices[i] + vertices[i + 1] + vertices[i + 2]))
      if (Math.abs(vertices[i + 2]) < 7) assert.ok(vertices[i + 1] - worker(0, 0) > 5.25)
    }
})

test('Bay and Polk receives rising street terrain, mapped park details and street trees', async (t) => {
  local(t)
  const origin = [37.8043599, -122.4234834],
    lots = { publicFeatures: [] }
  const map = city(origin, false)
  const { city: installed } = installSurvey(
    map,
    new Map(),
    await districtSurvey(...origin),
    ...origin,
    lots,
  )
  assert.ok(installed.parks.length > 0)
  assert.ok(installed.trees.some((row) => row.source.startsWith('sf')))
  assert.ok(lots.publicFeatures.some((f) => f.properties.material === 'masonry'))
  const end = installed.project(37.8015452, -122.4229169)
  assert.ok(installed.ground(...end) - installed.ground(0, 0) > 10)
})

test('only bay registrations may span measured projections and never a corner or reversal', () => {
  const front = [
    [0, 0],
    [7, 0],
  ]
  const outline = [
    [0, 0],
    [1.5, 0],
    [2, 1.09],
    [5, 1.09],
    [5.5, 0],
    [7, 0],
    [7, 12],
    [0, 12],
  ]
  assert.deepEqual(wallSpans(outline, front), [])
  assert.equal(wallSpans(outline, front, true).length, 5)
  assert.deepEqual(wallSpans(outline.with(2, [2, 1.4]), front, true), [])
  assert.deepEqual(wallSpans(outline.with(2, [1.4, 1.09]), front, true), [])
})
test('retired signs cannot reenter the dining guide through older directory data', () => {
  const old = {
    name: 'Taste Of Village Chinese Restaurant',
    sourceDate: '2026-12-16',
    point: [-122.386006, 45.540582],
  }
  assert.ok(retiredTenant(old))
  assert.ok(!retiredTenant({ ...old, name: 'Village Bakery' }))
  assert.ok(!retiredTenant({ ...old, point: [-122.391, 45.54] }))
  assert.ok(!retiredTenant({ ...old, sourceDate: '2027-02-01' }))
})

test('traffic packets are independently reproducible and exclude private parcel and personal fields', async () => {
  const { areas } = JSON.parse(await read('traffic.json'))
  for (const { chunks, tiles } of areas) {
    const seen = new Set()
    for (const { key, count, sha256 } of chunks) {
      assert.ok(tiles.includes(key))
      const bytes = await read(key + '/traffic.json')
      assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256)
      const row = JSON.parse(bytes)
      assert.equal(row.elements.length, count)
      for (const item of row.elements) {
        const id = item.type + item.id
        assert.ok(!seen.has(id), id)
        seen.add(id)
        assert.ok(
          !Object.keys(item.tags).some((k) =>
            /^(?:phone|email|contact|note|description|operator|owner|user)\b/.test(k),
          ),
        )
        if (item.type === 'way') {
          assert.equal(item.nodes.length, item.geometry.length)
          assert.ok(!item.tags['addr:housenumber'] && !['private', 'no'].includes(item.tags.access))
        }
      }
    }
  }
})

test('ordinary browser and Metal route inventory works through both districts with Overpass unavailable', async (t) => {
  const { signsWindow } = await import('./signs.mjs')
  const { roadsideWindow } = await import('./roadside.mjs')
  const { districtDining, districtRoads } = await import('./district-roads.mjs')
  const { createRestaurants } = await import('./area-restaurants.mjs')
  const trap = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('no service')
  })
  const catalog = JSON.parse(await read('traffic.json'))
  for (const [name, road] of [
    ['troutdale', 'East Historic Columbia River Highway'],
    ['russian-hill', 'Polk Street'],
  ]) {
    const area = catalog.areas.find((a) => a.area === name)
    const all = (
      await Promise.all(
        area.chunks.map(async (c) => JSON.parse(await read(c.key + '/traffic.json')).elements),
      )
    ).flat()
    const way = all
      .filter(
        (x) =>
          x.type === 'way' &&
          x.tags.name === road &&
          x.geometry.every(
            (p) =>
              p.lon >= area.bounds[0] &&
              p.lat >= area.bounds[1] &&
              p.lon <= area.bounds[2] &&
              p.lat <= area.bounds[3],
          ),
      )
      .sort((a, b) => b.geometry.length - a.geometry.length)[0]
    const coordinates = way.geometry.map(({ lon, lat }) => [lon, lat])
    const { distanceTo } = await import('../src/street-data.js')
    const distance = coordinates.slice(1).reduce((s, c, i) => s + distanceTo(c, coordinates[i]), 0)
    const route = { coordinates, distance }
    assert.ok((await districtRoads(route)).complete)
    const signs = await signsWindow(route)
    assert.ok(signs.rows.some((r) => r.type === 'road' && r.id === way.id && r.name === road))
    assert.ok(signs.rows.every((r) => r.sources?.length > 0))
    const other = await roadsideWindow(route)
    assert.ok(other.objects.length > 0)
    const [lon, lat] = coordinates[0]
    const directory = await districtDining({ lon, lat })
    assert.ok(directory.offline && directory.elements.length)
  }
  assert.equal(trap.mock.calls.length, 0)
  const listings = await createRestaurants({ env: { BYWAY_OVERTURE: 'false' } })({
    lat: 45.54075,
    lon: -122.38767,
  })
  assert.ok(listings.partial && listings.places.length)
  assert.ok(!listings.places.some((p) => p.name.includes('Taste of Village')))
  assert.equal(
    await districtRoads({
      coordinates: [
        [0, 0],
        [0, 1],
      ],
    }),
    null,
  )
})
