import assert from 'node:assert/strict'
import { test } from 'node:test'
import { trackFor } from '../src/trip.js'
import { corridors } from './corridor-atlas.mjs'
import { districtRoads } from './district-roads.mjs'
import { routeBetween } from './routes.mjs'
import { extractSigns, signsWindow } from './signs.mjs'
import { roadsideWindow } from './roadside.mjs'

const drives = ['pebble-beach', 'carmel', 'highway-1-south'].map((id) =>
  corridors.find((r) => r.corridor === id),
)
const [pebble, carmel, coast] = drives
const same = (v, [lon, lat]) => v?.lon === lon && v.lat === lat

test('the three Central Coast drives join and every segment matches a directed OSM edge offline', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Offline')
  })
  for (const [i, r] of drives.entries()) {
    if (i) {
      assert.deepEqual(drives[i - 1].to, r.from)
      assert.deepEqual(drives[i - 1].coordinates.at(-1), r.coordinates[0])
    }
    assert.equal((await routeBetween(r.from, r.to)).corridor, r.corridor)
    const { osm, complete } = await districtRoads(r)
    assert.ok(complete)
    const ways = new Map(osm.elements.filter((o) => o.type === 'way').map((o) => [o.id, o]))
    const rows = extractSigns(r, osm).filter((q) => q.type === 'road')
    const track = trackFor(r)
    for (let k = 1; k < r.coordinates.length; k++) {
      const a = r.coordinates[k - 1],
        b = r.coordinates[k]
      const at = (track.vertexAt(k - 1) + track.vertexAt(k)) / 2
      const road = rows.find((q) => q.at <= at && q.until > at)
      const { geometry, tags } = ways.get(road.id)
      const step = road.dir === 'forward' ? 1 : -1
      assert.ok(
        geometry.some((p, j) => same(p, a) && same(geometry[j + step], b)),
        r.corridor + ' edge ' + k,
      )
      assert.ok(step === 1 ? tags.oneway !== '-1' : !['yes', 'true', '1'].includes(tags.oneway))
      assert.ok(
        !['private', 'no'].includes(tags.motorcar ?? tags.motor_vehicle ?? tags.vehicle ?? tags.access),
      )
      if (k >= 2) assert.notDeepEqual(r.coordinates[k - 2], b)
    }
    for (const view of r.overlooks) {
      assert.ok(rows.some((q) => q.id === view.way && q.at <= view.at && view.at <= q.until))
      const [x, y] = track.point(view.at)
      assert.ok(Math.hypot(x - view.point[0], y - view.point[1]) < 1e-6, view.name)
      assert.match(view.source, /^https:\/\/www\.openstreetmap\.org\/(node|way)\/\d+$/)
    }
    for (let at = 0; at < r.distance;) {
      const end = Math.min((await signsWindow(r, at)).end, (await roadsideWindow(r, at)).end)
      if (end >= r.distance - 0.01) break
      assert.ok(end > at + 4000)
      at = end - 4000
    }
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('the visitor gate, coastal loop, southbound highway and park turning roads are distinct', async () => {
  const { osm } = await districtRoads(pebble)
  assert.ok(
    osm.elements.some(
      (o) =>
        o.id === pebble.access.node && o.tags.barrier === 'toll_booth' && same(o, pebble.access.point),
    ),
  )
  const cypress = pebble.overlooks.find((v) => v.parkingWay === 893064363)
  assert.deepEqual(cypress.lookAt, [-121.965213, 36.568735])
  assert.ok(extractSigns(pebble, osm).some((q) => q.id === cypress.way && q.sidewalk === 'no'))
  const town = extractSigns(carmel, (await districtRoads(carmel)).osm)
  const scenic = town.filter((q) => q.type === 'road' && q.name === 'Scenic Road' && q.oneway)
  assert.deepEqual(
    scenic.map((q) => [q.id, q.dir]),
    [
      [244898135, 'forward'],
      [10467676, 'forward'],
    ],
  )
  const events = extractSigns(coast, (await districtRoads(coast)).osm)
  const exit = events.find((q) => q.type === 'exit' && q.taken)
  assert.equal(exit.dest, 'South Bay Boulevard')
  const roads = events.filter((q) => q.type === 'road')
  const ca1 = roads.filter((q) => q.at >= 801.6 && q.at < exit.at)
  assert.ok(ca1.some((q) => q.id === 120270844 && q.bridge && q.dir === 'backward'))
  assert.ok(ca1.every((q) => q.ref === 'CA-1'))
  assert.deepEqual(
    roads.filter((q) => q.highway === 'service').map((q) => q.id),
    [10545170, 122392549],
  )
  assert.ok(!roads.some((q) => q.id === 907160746))
})
