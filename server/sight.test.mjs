import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { loadCity, landmarks } from '../src/cities.js'
import { addGoldenGate } from '../src/golden-gate.js'
import { addBayBridge } from '../src/bay-bridge.js'
import { sightTargets, visibleSights } from '../src/sight.js'
import { Batch } from '../src/batch.js'
import { embedTracks, projectTracks } from '../src/railways.js'

function view() {
  return {
    scene: new T.Scene(),
    urban: new T.Group(),
    road: new T.Group(),
    landmarksGroup: new T.Group(),
    unproject: (x, z) => [-z / 111320, x / 111320],
    frontages: [],
  }
}

test('San Francisco landmarks follow the actual camera, visibility flags and transformed bridge meshes', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const city = await loadCity(37.78748, -122.407426)
  const frame = view()
  frame.unproject = city.unproject
  const { group, skip } = landmarks(city)
  frame.landmarksGroup.add(group)
  const monument = group.children.find((m) => m.name.startsWith('Dewey Monument'))
  const [x, z] = city.project(37.787935, -122.4075199)
  const y = city.ground(x, z)
  monument.position.y = y
  addGoldenGate(frame.landmarksGroup, city, skip)
  const disposeBridge = addBayBridge(frame.scene, city.project)
  const targets = sightTargets(frame)
  const dewey = targets.find((t) => t.key === 'dewey-monument')
  assert.ok(Math.abs(dewey.point[0] + 122.4075199) < 0.00002)
  assert.ok(dewey.samples.every(([, h]) => h > y - 1))
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.31, 5800)
  const [cx, cz] = city.project(37.78748, -122.407426)
  camera.position.set(cx, city.ground(cx, cz) + 1.64, cz)
  camera.lookAt(x, y + 10, z)
  const clear = (probes) => probes.map(() => true)
  const [row] = visibleSights([dewey], camera, clear)
  assert.ok(Math.abs(row.x - 0.5) < 0.01 && row.distanceM > 48 && row.distanceM < 55)
  camera.rotateY(Math.PI)
  assert.deepEqual(visibleSights([dewey], camera, clear), [])
  monument.visible = false
  assert.equal(
    sightTargets(frame).some((t) => t.key === 'dewey-monument'),
    false,
  )
  const gate = targets.find((t) => t.key === 'golden-gate')
  const bay = targets.find((t) => t.key === 'bay-bridge')
  assert.ok(gate.samples.length > 10 && bay.samples.length > 10)
  assert.ok(gate.samples.every(([u, , v]) => Math.abs(city.unproject(u, v)[1] + 122.4785) < 0.003))
  assert.ok(bay.samples.every(([u, , v]) => city.unproject(u, v)[1] > -122.403))
  disposeBridge()
})

test('only mounted and facing OSM signs count, with minimum visible extent after occlusion', () => {
  const frame = view()
  const tenant = {
    name: 'Nintendo SAN FRANCISCO',
    address: '331 Powell Street',
    category: 'video_games',
    id: 'n12850136757',
    nx: 0,
    nz: 1,
    location: [-122.408, 37.787],
  }
  frame.frontages.push(tenant, { ...tenant, sign: { center: [2, 1, -12], height: 0.68, width: 2.36 } })
  const targets = sightTargets(frame)
  assert.equal(targets.length, 1)
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.31, 5800)
  const clear = (probes) => probes.map(() => true)
  const [shop] = visibleSights(targets, camera, clear)
  assert.equal(shop.key, tenant.id)
  assert.equal(shop.address, tenant.address)
  assert.ok(shop.x > 0.5 && shop.y < 0.5)
  assert.deepEqual(
    visibleSights(targets, camera, (probes) => probes.map((p, i) => !i)),
    [],
  )
  camera.position.z = -24
  camera.rotateY(Math.PI)
  assert.deepEqual(visibleSights(targets, camera, clear), [])
  camera.position.z = -100
  assert.deepEqual(
    visibleSights(
      [
        {
          ...targets[0],
          kind: 'landmark',
          normal: null,
          samples: [
            [0, 0, 0],
            [0.01, 0, 0],
          ],
        },
      ],
      camera,
      clear,
    ),
    [],
  )
})

test('the cable slot has to exist on the live road surface, ordinary tram rails do not qualify', () => {
  for (const cable of [false, true]) {
    const frame = view()
    const grid = projectTracks(
      [
        {
          way: 1,
          gauge: 1067,
          cable,
          points: [
            [0, -10],
            [0, 10],
          ],
        },
      ],
      (x, z) => [x, z],
    )
    const batch = new Batch()
    embedTracks(batch, [-4, 1, -10, 4, 1, -10, 4, 3, 10, -4, 1, -10, 4, 3, 10, -4, 3, 10], grid)
    batch.draw(frame.road, new T.MeshStandardMaterial()).name = 'Mapped street rails'
    const [rail] = sightTargets(frame)
    assert.equal(!!rail, cable)
    if (cable) {
      assert.equal(rail.key, 'cable-track')
      assert.ok(
        rail.samples.every(([x, y, z]) => Math.abs(x) < 0.022 && Math.abs(y - 2.012 - z * 0.1) < 0.001),
      )
    }
  }
})

test('a close centered sign can outrank a larger building behind it', () => {
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.31, 5800)
  const shop = {
    key: 'sign',
    kind: 'business',
    samples: [
      [-1, 1, -12],
      [1, 1, -12],
      [0, 1, -12],
    ],
  }
  const facade = {
    key: 'facade',
    kind: 'landmark',
    samples: [
      [-6, 4, -14],
      [8, 3, -14],
      [9, 6, -14],
    ],
  }
  const seen = visibleSights([facade, shop], camera, (points) => points.map(() => true))
  assert.deepEqual(
    seen.map((row) => row.key),
    ['sign', 'facade'],
  )
})
