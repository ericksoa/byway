import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routeBetween } from './routes.mjs'
import { districtRoads } from './district-roads.mjs'
import { signsWindow } from './signs.mjs'
import { projection } from '../src/geography.js'
import { trackFor } from '../src/trip.js'
import { corridorSurvey } from '../src/corridor-survey.js'
import { valleyLandmarks } from '../src/valley-landmarks.js'
import { readFile } from 'node:fs/promises'
import carmel from '../data/corridors/carmel.json' with { type: 'json' }
import valley from '../data/corridors/carmel-valley.json' with { type: 'json' }

test('the valley drive joins Carmel, visits the Mission in the marked direction and stays on G16', async (t) => {
  const net = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Offline')
  })
  const route = await routeBetween(carmel.to, valley.to)
  assert.equal(route.corridor, 'carmel-valley')
  assert.deepEqual(route.coordinates[0], carmel.coordinates.at(-1))
  const [{ osm, complete }, { rows }] = await Promise.all([districtRoads(route), signsWindow(route, 0)])
  assert.ok(complete)
  assert.equal(net.mock.callCount(), 0)
  const roads = rows.filter((q) => q.type === 'road'),
    ways = new Map(osm.elements.filter((q) => q.type === 'way').map((q) => [q.id, q]))
  const aisle = roads.find((r) => r.id === route.visitorAccess.way)
  assert.equal(ways.get(aisle.id).tags.service, 'parking_aisle')
  assert.ok(aisle.oneway && aisle.dir === 'forward')
  assert.equal(route.visitorAccess.access, 'customers')
  assert.ok(route.overlooks.some((t) => t.way === aisle.id && t.parkingWay === 204510605))
  const highway = roads.slice(roads.findIndex((r) => r.name === 'Carmel Valley Road'))
  assert.ok(highway.length > 1 && highway.every((r) => r.ref === 'CR G16' || r.id === 1490176399))
  assert.equal(highway.at(-1).id, 839776739)
  const track = trackFor(route)
  const eq = ([x, y], p) => p?.lon === x && p.lat === y
  for (let k = 1; k < route.coordinates.length; k++) {
    const d = (track.vertexAt(k - 1) + track.vertexAt(k)) / 2
    const row = roads.find((q) => d >= q.at && d < q.until)
    const { geometry } = ways.get(row.id),
      step = row.dir === 'forward' ? 1 : -1
    assert.ok(
      geometry.some(
        (p, i) => eq(route.coordinates[k - 1], p) && eq(route.coordinates[k], geometry[i + step]),
      ),
      'edge ' + k,
    )
  }
  for (const stop of route.overlooks) {
    const [lon, lat] = track.point(stop.at)
    assert.ok(Math.hypot(lon - stop.point[0], lat - stop.point[1]) < 1e-6, stop.name)
  }
})

test('the village library fits its surveyed footprint and yields to other surveys and the driven road', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => new Response(await readFile('public' + url)))
  const stop = valley.overlooks.find((q) => q.source.endsWith('/624031801'))
  const [lon, lat] = stop.point
  const id = 'w624031801'
  const [, ring] = (await corridorSurvey(lat, lon)).flatMap((r) => r.buildings).find((b) => b[0] === id)
  const center = projection(lat, lon)
  const b = { id, outline: ring.map(([x, y]) => center.project(y, x)) }
  const city = { ...center, buildings: [b], ground: () => 122.26 }
  const parts = new Map()
  const urban = {
    add: ({ material, geometry }) => parts.set(material, geometry.attributes.position.array),
  }
  const render = (blocked = false, skip = new Set()) =>
    valleyLandmarks(urban, city, { x: 0, z: 0 }, skip, { intersects: () => blocked, point: () => false })
  assert.equal(render(true), undefined)
  assert.equal(render(false, new Set([id])), undefined)
  b.survey = {}
  assert.equal(render(), undefined)
  delete b.survey
  assert.equal(parts.size, 0)
  const result = render()
  assert.ok(result.skip.has(id) && result.kinds.carmelValleyLibrary)
  assert.ok([...parts.values()].every((p) => p.every(Number.isFinite)))
  const roof = parts.get('roof')
  const ridge = Math.max(...roof.filter((_, i) => i % 3 === 1))
  assert.ok(Math.abs(ridge - 127.955) < 0.2)
})
