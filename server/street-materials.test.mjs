import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { Batch } from '../src/batch.js'
import { loadCity, landmarks } from '../src/cities.js'
import { createClearance } from '../src/clearance.js'
import { roadPoints, roadRibbon } from '../src/roadway.js'
import { roadProfile } from '../src/profile.js'
import { trackFor } from '../src/trip.js'
import { projection } from '../src/geography.js'
import { geometryArrays } from '../src/native-export.js'
import { isTransitCenter } from '../src/transit-center.js'

test('the First Street opening keeps the metal skin facing out and each added layer clear of the road', async (t) => {
  t.mock.method(globalThis, 'fetch', async (p) => new Response(await readFile('public' + p)))
  const route = JSON.parse(await readFile('data/routes/sf-oakland.json'))
  const city = await loadCity(route.from.lat, route.from.lon)
  const track = trackFor(route)
  const profile = roadProfile(route, track)
  profile.setMap(city, city.project)
  const { signs } = JSON.parse(await readFile('data/signs/sf-oakland.json'))
  profile.events(signs)
  profile.build(1500)
  const clear = createClearance(
    roadPoints(track, profile.sample, 1500, { events: signs, city, project: city.project }),
    city,
  )
  const id = 'w542375290'
  assert.ok(isTransitCenter(city))
  assert.equal(isTransitCenter({ ...city, models: [] }), false)
  const { group } = landmarks(
    { ...city, models: city.models.filter((m) => m.id === id) },
    new T.MeshLambertMaterial(),
    new T.MeshStandardMaterial(),
  )
  const portal = group.children.filter((m) => m.userData.id === id)
  assert.deepEqual(
    new Set(portal.map((m) => m.material.name)),
    new Set(['canopies', 'glazing', 'transit-metal']),
  )
  for (const mesh of portal) {
    mesh.geometry.computeBoundingBox()
    const c = mesh.geometry.boundingBox.getCenter(new T.Vector3())
    mesh.position.y = city.ground(c.x, c.z)
    assert.equal(clear.landmark(mesh), false)
  }
  const screen = portal.find((m) => m.material.name === 'transit-metal')
  const { position, normal, uv } = screen.geometry.attributes
  const approach = profile.sample(1549)
  let front = 0,
    rear = 0
  for (let i = 0; i < position.count; i++) {
    if (uv.getX(i) < 1.5) continue
    const dot = normal.getX(i) * approach.dz - normal.getZ(i) * approach.dx
    const ahead =
      (position.getX(i) - approach.x) * approach.dz - (position.getZ(i) - approach.z) * approach.dx
    if (ahead > 0) {
      assert.ok(dot > 0.7)
      rear++
    } else {
      assert.ok(dot < -0.7)
      front++
    }
  }
  assert.ok(front > 0 && rear > 0)
  for (let d = 1531; d <= 1573; d += 7) {
    const p = profile.sample(d)
    const ray = new T.Raycaster(new T.Vector3(p.x, p.y, p.z), new T.Vector3(0, 1, 0))
    const gap = ray.intersectObject(screen)[0]?.distance
    assert.ok(gap > 10 && gap < 12)
  }
})

test('only explicitly tagged road spans use stone relief, with identical surface codes across exports', () => {
  const map = projection(19.04, -98.19)
  const route = {
    from: { name: 'Start' },
    distance: 400,
    roads: [{ at: 0, name: 'Street' }],
    coordinates: [0, 100, 200, 300, 400].map((d) => map.unproject(0, -d).reverse()),
  }
  const track = trackFor(route)
  const profile = roadProfile(route, track)
  const city = { id: 'example', ground: () => 0, roads: [] }
  profile.setMap(city, map.project)
  const events = ['paving_stones', 'sett', 'asphalt', 'concrete'].map((surface, i) => ({
    type: 'road',
    at: 100 * i,
    until: 100 * (i + 1),
    lanes: 2,
    surface,
  }))
  profile.events(events)
  for (const d of [0, 250]) {
    profile.build(d)
    const group = new T.Group()
    const materials = Object.fromEntries(
      ['asphalt', 'paint', 'solid', 'trim', 'concrete'].map((k) => [k, new T.MeshStandardMaterial()]),
    )
    const { lights } = roadRibbon({
      Batch,
      group,
      track,
      route,
      sample: profile.sample,
      city,
      materials,
      events,
      d,
      signs: { draw() {}, junctions: () => [] },
    })
    const surface = group.children.find((m) => m.material === materials.asphalt).geometry
    const codes = new Set()
    const attrs = geometryArrays(surface)
    for (let i = 0; i < attrs.index.length; i += 3) {
      const j = attrs.index[i]
      const kind = attrs.roadSection[j * 4 + 3]
      const station =
        2 *
        (attrs.uv[j * 2 + 1] +
          attrs.uv[attrs.index[i + 1] * 2 + 1] +
          attrs.uv[attrs.index[i + 2] * 2 + 1])
      const segment = Math.min(3, Math.floor((station + 0.001) / 100))
      assert.equal(kind, [3, 4, 1, 2][segment], 'Unexpected section at ' + station)
      codes.add(kind)
    }
    assert.equal(codes.size, 4)
    lights()
  }
})
