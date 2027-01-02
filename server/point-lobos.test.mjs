import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { districtRoads } from './district-roads.mjs'
import { extractSigns } from './signs.mjs'
import { trackFor } from '../src/trip.js'
import { projection } from '../src/geography.js'
import { pointLobos } from '../src/point-lobos.js'
import { naturalVerge, roadPoints } from '../src/roadway.js'
import { roadProfile } from '../src/profile.js'
import { createClearance } from '../src/clearance.js'
import { trafficPlan } from '../src/traffic.js'

test('the simulated park approach follows public-drive edges and reaches a single Whalers Cabin', async (t) => {
  t.mock.method(globalThis, 'fetch', () => {
    throw Error('Offline')
  })
  const route = JSON.parse(await readFile('data/corridors/point-lobos.json'))
  const { osm, complete } = await districtRoads(route)
  assert.ok(complete && route.simulationOnly && route.access.toll)
  const ways = new Map(osm.elements.filter((e) => e.type === 'way').map((e) => [e.id, e]))
  const way = ways.get(10464782),
    main = ways.get(37722769)
  const highway = main.geometry.slice(main.nodes.indexOf(89864450)).reverse()
  const branch = way.geometry.slice(1, way.nodes.indexOf(1657741434) + 1)
  assert.deepEqual(
    route.coordinates,
    [...highway, ...branch].map((q) => [q.lon, q.lat]),
  )
  assert.ok(way.nodes.includes(route.access.node))
  assert.ok(!['private', 'no'].includes(way.tags.access ?? way.tags.motor_vehicle))
  const track = trackFor(route)
  for (const view of route.overlooks) {
    const [lon, lat] = track.point(view.at)
    assert.ok(Math.hypot(lon - view.point[0], lat - view.point[1]) < 1e-6)
  }
  const profile = roadProfile(route, track)
  const city = {
    ...projection(36.519032, -121.940459),
    buildings: [{ id: 'w214418282' }, { id: 'other' }],
    ground: () => 9.5,
  }
  const at = route.overlooks[0].at
  profile.setMap(city, city.project)
  profile.events(extractSigns(route, osm))
  profile.build(at)
  const p = profile.sample(at)
  assert.equal(p.row.id, 10464782)
  assert.ok(naturalVerge(city, p, 1))
  assert.ok(!naturalVerge(city, { row: { id: 1, highway: 'service' } }, 1))
  assert.deepEqual(
    trafficPlan(at, track, profile).map((c) => c.id),
    [0],
  )
  const screen = []
  const group = { add: (m) => screen.push(m) }
  const clearance = createClearance(roadPoints(track, profile.sample, at), city)
  const cabin = pointLobos(group, city, p, new Set(), clearance)
  assert.equal(cabin.kinds.whalersCabin, 1)
  assert.deepEqual(cabin.skip, new Set(['w214418282']))
  for (const part of screen) {
    for (const a of Object.values(part.geometry.attributes)) assert.ok(a.array.every(Number.isFinite))
    if (!['structure', 'glazing', 'concrete', 'aluminum', 'crags'].includes(part.material)) continue
    const v = part.geometry.attributes.position
    for (let i = 0; i < v.count; i++)
      assert.ok(!clearance.point(v.getX(i), v.getZ(i), v.getY(i), 0, 0.01), part.material)
  }
  assert.equal(pointLobos(group, city, p, new Set(), { intersects: () => true }), undefined)
})
