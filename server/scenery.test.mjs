import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { createScenery } from './scenery.mjs'
import { mergeDetail, sceneWindows } from '../src/scene-detail.js'
import { routeCoverage } from '../src/route-scenery.js'
import { streetWalls } from '../src/photographed-walls.js'
import { restaurantRecords } from '../src/restaurant-records.js'
import { recordChanges, applyChanges } from '../src/district-changes.js'
import { trackFor } from '../src/trip.js'

const local = {
  project: (y, x) => [x, y],
  unproject: (x, y) => [y, x],
  tiled: true,
  roads: [
    {
      line: [
        [-30, -6],
        [50, -6],
      ],
      width: 6,
      name: 'Main Street',
    },
    {
      line: [
        [25, -30],
        [25, 50],
      ],
      width: 6,
      name: 'Side Street',
    },
  ],
}
const lot = (x, id = 'tile-' + x) => ({
  id,
  base: 0,
  height: 7,
  outline: [
    [x, 0],
    [x + 10, 0],
    [x + 10, 10],
    [x, 10],
  ],
})
const place = (x, y = 3, address = '12 Main St', name = 'Acorn') => ({
  id: 'shop' + x,
  point: [x, y],
  name,
  address,
  category: 'cafe',
  source: 'example',
})
const data = {
  point: [10, 2],
  places: [],
  buildings: [],
  trees: [],
  sources: [],
  release: '2026-12-16.0',
}
test('existing footprints keep their height and material, collinear overlaps are excluded and missing footprints can add shops', () => {
  const b = lot(0, 'w1'),
    city = { ...local, buildings: [b] },
    original = new Map()
  original.materials = new Map([[b, { material: 'brick' }]])
  const row = { ...lot(0), osmId: 'w1', height: 40, facadeMaterial: 'glass', levels: 2 }
  const overlapping = {
    ...lot(5),
    outline: [
      [15, 10],
      [5, 10],
      [5, 0],
      [15, 0],
    ],
  }
  const { records, report } = mergeDetail(city, original, {
    ...data,
    places: [place(16)],
    buildings: [row, overlapping, lot(10)],
  })
  assert.equal(report.buildings, 1)
  assert.equal(records.additionalBuildings[0].id, 'overture:tile-10')
  assert.equal(records.materials.get(b).material, 'brick')
  assert.equal(records.materials.get(b).levels, 2)
  assert.equal(records.get(records.additionalBuildings[0])[0].name, 'Acorn')
  assert.equal(b.height, 7)
  assert.deepEqual(original.materials.get(b), { material: 'brick' })
  assert.equal(
    mergeDetail({ ...city, tiled: false }, original, { ...data, buildings: [lot(10)] }).report.buildings,
    0,
  )
})
test('shared walls and ambiguous nearby matches stay empty, a matching street controls corner placement', () => {
  const a = lot(0),
    b = lot(10),
    city = { ...local, buildings: [a, b] }
  const { records, report } = mergeDetail(city, new Map(), {
    ...data,
    places: [place(10), place(19, 8, '2 Main St', 'Bank')],
  })
  assert.equal(report.shops, 1)
  assert.equal(records.get(b)[0].edge, 0)
  assert.equal(records.get(b)[0].name, 'Bank')
  assert.equal(records.get(b)[0].frontage, 'street-axis')
})
test('OSM only replaces the same tenant when its live position resolves to the right footprint', () => {
  const a = lot(0),
    b = lot(20)
  const city = { ...local, buildings: [a, b] }
  const { records } = mergeDetail(city, new Map(), { ...data, places: [place(4)] })
  const live = { ...place(24, 3, '22 Main Street'), id: 'n34' }
  const merged = restaurantRecords(city, records, [live], {}, {})
  assert.equal(merged.get(a)[0].id, 'overture:shop4')
  assert.equal(merged.get(b)[0].id, 'n34')
  assert.equal(
    restaurantRecords(city, records, [{ ...live, point: [-22, 30] }], {}, {}).get(a)[0].id,
    'overture:shop4',
  )
  const duplicate = restaurantRecords(
    city,
    records,
    [{ ...live, name: 'The Acorn', point: [4, 3], address: '12 Main Street' }],
    {},
    {},
  )
  assert.deepEqual(
    duplicate.get(a).map((r) => r.id),
    ['n34'],
  )
})
test('the worker reuses its geometry and replaces only changed rows across windows', () => {
  const a = lot(0),
    b = lot(10),
    c = lot(20),
    city = { buildings: [a, b], trees: [1] }
  const before = new Map([
    [a, [place(3)]],
    [c, [place(23)]],
  ])
  before.additionalBuildings = [c]
  before.materials = new Map([[a, { material: 'brick' }]])
  const after = new Map([[b, [place(13)]]])
  after.materials = new Map([[b, { levels: 4 }]])
  const cloned = structuredClone({
    city,
    before,
    extra: before.additionalBuildings,
    materials: before.materials,
  })
  Object.assign(cloned.before, { additionalBuildings: cloned.extra, materials: cloned.materials })
  const patch = structuredClone(recordChanges(city.buildings, before, after))
  applyChanges(cloned.city, cloned.before, { ...patch, trees: [2] })
  const kept = cloned.city.buildings[1]
  assert.deepEqual([...cloned.before.keys()], [kept])
  assert.equal(cloned.before.get(kept)[0].name, 'Acorn')
  assert.equal(cloned.before.materials.get(kept).levels, 4)
  assert.deepEqual(cloned.city.trees, [2])
})
test('street photography follows the front face, never covers an existing photographed shop and is independent of winding', () => {
  const street = { point: () => [5, -5], distance: 300 }
  for (const reverse of [true, false]) {
    const b = lot(0),
      row = {
        name: 'Cafe',
        id: 'n1',
        address: '12 Main Street',
        addressSource: 'business',
        edge: reverse ? 2 : 0,
      }
    if (reverse) b.outline.reverse()
    const records = new Map([[b, [row]]])
    const [target] = streetWalls({ ...local, ground: () => 0 }, records, street, 0)
    assert.deepEqual(target.wall, { left: [10, 0], right: [0, 0], heightM: 7 })
    row.photo = { image: 'prior' }
    assert.equal(streetWalls({ ...local, ground: () => 0 }, records, street, 0).length, 0)
  }
})
test('route strip samples along a bend and fast seeks cancel obsolete requests', async (t) => {
  const route = {
    distance: 9000,
    coordinates: [
      [0, 0],
      [0, 0.05],
      [0.05, 0.05],
    ],
  }
  const coverage = routeCoverage(route, [{ name: 'A', center: [0, 0.025], reach: 2800 }])
  assert.ok(coverage.city >= 24 && coverage.city <= 26)
  assert.deepEqual(
    coverage.segments.map((s) => s.city),
    [true, false],
  )
  const signals = []
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    signals.push(signal)
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  })
  const windows = sceneWindows(trackFor(route))
  const tasks = Array.from({ length: 10 }, (_, i) => windows.load(i * 300, true))
  assert.equal(windows.load(2701, true), tasks.at(-1))
  assert.equal(signals.filter((s) => !s.aborted).length, 3)
  windows.dispose()
  assert.ok(signals.every((s) => s.aborted))
  await Promise.all(tasks)
})
test('map failure preserves canopy and street photos require a same-origin opt-in server', async (t) => {
  let calls = 0
  const service = createScenery({
    env: {},
    map: async () => {
      throw Error('offline')
    },
    forest: async () => ({ trees: [[1, 2, 8]], sources: [] }),
    photos: {
      enabled: true,
      async facade() {
        calls++
        return null
      },
    },
  })
  const server = http.createServer(service.handle)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const host = 'http://127.0.0.1:' + server.address().port
  const post = (path, body, origin = host) =>
    fetch(host + '/api/scenery' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin },
      body: JSON.stringify(body),
    })
  const result = await (await post('', { point: [0, 0], trees: true })).json()
  assert.deepEqual(result.trees, [[1, 2, 8]])
  assert.ok(result.partial)
  assert.equal((await post('', { point: [999, 0], trees: true })).status, 400)
  const q = { left: [1, 2], right: [1.0001, 2], heightM: 4 }
  assert.equal((await post('/facade', q, 'https://example.com')).status, 403)
  assert.equal(calls, 0)
  assert.equal((await post('/facade', q)).status, 204)
  assert.equal(calls, 1)
  assert.equal(createScenery({ native: true }).options.cyclomedia, false)
})

test('prefetched detail survives a handoff, with one foreground retry on an empty provider failure', async (t) => {
  const route = {
    distance: 4000,
    coordinates: [
      [0, 0],
      [0, 0.036],
    ],
  }
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return calls === 1
      ? new Response('', { status: 503 })
      : Response.json({
          places: [{ name: 'shop' }],
          buildings: [],
          trees: [],
          sources: [],
          partial: true,
        })
  })
  const loads = sceneWindows(trackFor(route), 6)
  try {
    await loads.load(450, true, true)
    const detail = await loads.load(480, true)
    assert.equal(detail.places.length, 1)
    assert.equal(calls, 2)
    const future = loads.load(750, true, true)
    await future
    assert.equal(loads.load(790, true), future)
    assert.equal(calls, 3)
  } finally {
    loads.dispose()
  }
})
