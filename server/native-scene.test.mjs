import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { geometryArrays, nativeInstances, sampleFrames } from '../src/native-export.js'
import { projection } from '../src/geography.js'
import { roadProfile } from '../src/profile.js'
import { Batch } from '../src/batch.js'
import { roadRibbon } from '../src/roadway.js'
import { trackFor } from '../src/trip.js'
import { timeline } from '../scripts/native-film.mjs'
import { nativeSession } from './native.mjs'

test('native batches reverse winding without merging a seam or clipping HDR paint', () => {
  const g = new T.BufferGeometry()
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0], 3),
  )
  g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 1, 1, 0, 1, 0, 0], 2))
  g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(18).fill(2.5), 3))
  g.setAttribute('roadSection', new T.Float32BufferAttribute(new Float32Array(24).fill(1.75), 4))
  const compact = geometryArrays(g)
  assert.deepEqual([...compact.index], [0, 2, 1, 2, 0, 3])
  assert.deepEqual([...compact.uv], [0, 0, 1, 0, 1, 1, 0, 1])
  assert.equal(compact.color[1], 2.5)
  assert.equal(compact.roadSection.length, 16)
  g.attributes.uv.setY(3, 0.2)
  assert.equal(geometryArrays(g).position.length, 15)
  g.setIndex([0, 1, 2, 3, 4, 5])
  assert.deepEqual([...geometryArrays(g).index], [0, 2, 1, 3, 5, 4])
})

test('native instance transforms include parent transforms and matching visible tints', () => {
  const group = new T.Group()
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), 2)
  group.add(mesh)
  group.position.set(4, 5, 6)
  mesh.position.y = 1
  mesh.setMatrixAt(0, new T.Matrix4().makeTranslation(80, 0, 0))
  mesh.setMatrixAt(1, new T.Matrix4().makeTranslation(5, 2, 1))
  mesh.setColorAt(0, new T.Color(1, 0, 0))
  mesh.setColorAt(1, new T.Color(0, 0.5, 1))
  group.updateMatrixWorld(true)
  const range = new T.Box3(new T.Vector3(0, 0, 0), new T.Vector3(10, 10, 10))
  const { instances, instanceColors } = nativeInstances(mesh, range)
  assert.equal(instances.length, 16)
  assert.deepEqual([...instances.slice(12)], [9, 8, 7, 1])
  assert.deepEqual([...instanceColors], [0, 0.5, 1])
})

test('native camera and traffic share the lane profile through a graded turn', () => {
  const map = projection(44, 4)
  const route = {
    from: { name: 'From' },
    to: { name: 'To' },
    distance: 200,
    roads: [{ at: 0, name: 'Example' }],
    coordinates: [
      [0, 0],
      [0, -80],
      [120, -80],
    ].map((p) => map.unproject(...p).reverse()),
  }
  const track = trackFor(route)
  const profile = roadProfile(route, track)
  profile.setMap({ ground: (x, z) => 0.03 * x - 0.02 * z }, map.project)
  profile.build(100)
  const frames = sampleFrames(profile, track, 25, 155, 12, 10)
  assert.equal(frames.at(-1).distanceM, 155)
  const velocities = frames.slice(1).map((f, i) => (f.distanceM - frames[i].distanceM) * 10)
  assert.ok(Math.min(...velocities) < 6)
  assert.ok(velocities[0] > 11 && velocities.at(-1) > 11)
  for (let i = 1; i < velocities.length; i++) {
    const a = (velocities[i] - velocities[i - 1]) * 10
    assert.ok(a >= -3.201 && a <= 2.151)
  }
  const samples = timeline({ route, frames, fps: 10 }, 1.05, 32)
  assert.ok(
    Math.abs(samples[0].distanceM - (frames[10].distanceM + frames[11].distanceM) * 0.5) < 0.00001,
  )
  assert.equal(samples.at(-1).timeS, 3.2)
  for (let i = 1; i < samples.length; i++) assert.ok(samples[i].distanceM > samples[i - 1].distanceM)
  for (const f of frames) {
    const p = profile.pose(f.distanceM)
    assert.deepEqual(f.position, [p.x, p.y + 1.64, p.z])
    const ego = f.cars.find((c) => c.id === 0)
    assert.ok(Math.hypot(ego.x - p.x, ego.z - p.z) < 1)
    assert.ok(Math.abs(Math.hypot(...f.quaternion) - 1) < 1e-6)
  }
})

test('short gaps between two junctions have no floating sidewalk and surviving ends are capped', () => {
  const map = projection(42, 8)
  const route = {
    from: { name: 'A' },
    to: { name: 'B' },
    distance: 110,
    roads: [{ at: 0, name: 'Road' }],
    coordinates: [
      [0, 0],
      [0, -110],
    ].map((p) => map.unproject(...p).reverse()),
  }
  const city = { id: 'it/test', ground: () => 0, roads: [] }
  const track = trackFor(route)
  const profile = roadProfile(route, track)
  profile.setMap(city, map.project)
  profile.build(0)
  const group = new T.Group()
  const materials = Object.fromEntries(
    ['asphalt', 'paint', 'solid', 'trim', 'concrete'].map((role) => [
      role,
      new T.MeshBasicMaterial({ side: T.DoubleSide }),
    ]),
  )
  const { lights } = roadRibbon({
    Batch,
    group,
    track,
    sample: profile.sample,
    city,
    d: 0,
    materials,
    route,
    signs: {
      draw() {},
      junctions: () => [
        { at: 30, type: 'signal' },
        { at: 48, type: 'signal' },
      ],
    },
  })
  const walk = group.children.find((m) => m.material === materials.concrete)
  const curb = group.children.find((m) => m.material === materials.solid)
  const x = profile.sample(39).half + 1.3
  for (const side of [-1, 1]) {
    const probe = new T.Raycaster(new T.Vector3(side * x, 1, -39), new T.Vector3(0, -1, 0))
    assert.equal(probe.intersectObject(walk).length, 0)
    for (const dir of [-1, 1]) {
      probe.set(new T.Vector3(side * x, 0.1, -39), new T.Vector3(0, 0, dir))
      const first = probe.intersectObject(curb)[0]
      assert.ok(first?.distance > 12 && first.distance < 20)
    }
  }
  lights()
})

test('native launch rejects unsafe settings before selecting an engine or resolving a route', () => {
  const session = nativeSession()
  const route = { from: 'San Francisco', to: 'Oakland' }
  for (const extra of [
    { quality: 7 },
    { hour: 99 },
    { cycle: -1 },
    { camera: 'bogus' },
    { weather: 'ice --stuck-wipers' },
    { weather: ['ice'] },
    { metric: 1 },
    { start: -10 },
    { out: '/tmp/foo' },
    { from: { lat: 92, lon: 0 } },
  ]) {
    assert.throws(() => session.start({ ...route, ...extra }), { statusCode: 400 })
  }
  assert.throws(() => session.status({ id: 'invalid' }), { statusCode: 404 })
})
