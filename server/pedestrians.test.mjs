import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { footfall, walkingPaths, createPedestrians } from '../src/pedestrians.js'
import { createClearance } from '../src/clearance.js'

test('stance locks a shoe to the ground and swing returns it clear of the road', () => {
  const stride = 1.34
  const start = footfall(0, stride)
  for (const t of [0.01, 0.15, 0.38, 0.56]) {
    const p = footfall(t, stride)
    assert.equal(p.lift, 0)
    assert.ok(Math.abs(start.f - (stride * t + p.f)) < 1e-6)
  }
  assert.ok(footfall(0.78, stride).lift > 0.1)
  assert.deepEqual(footfall(1, stride), start)
})

test('people stay on commercial sidewalks and clear crossings, trees and benches', () => {
  const points = Array.from({ length: 301 }, (_, d) => ({
    x: 0,
    y: d * 0.02,
    z: -d,
    dx: 1,
    dz: 0,
    half: 4,
    d,
    grade: 0.02,
  }))
  const city = { buildings: [], ground: (x, z) => -z * 0.02, trees: [{ x: 5.61, z: -120 }] }
  const records = new Map([
    [{}, Array.from({ length: 10 }, (_, i) => ({ name: 'shop', frontX: 9, frontZ: -i * 30 }))],
  ])
  const input = {
    points,
    p: points[70],
    city,
    records,
    clearance: createClearance(points, city),
    furniture: [{ kind: 'bench', x: -5.61, z: -121 }],
    signs: { junctions: () => [{ type: 'signal', at: 98 }] },
  }
  const walkers = walkingPaths(input)
  assert.ok(walkers.length > 2)
  for (const row of walkers)
    for (const point of row.path) {
      assert.ok(Math.abs(point.x) > 4.6 && Math.abs(point.x) < 6.1)
      assert.ok(Math.abs(point.d - 98) >= 12)
      assert.ok(Math.hypot(point.x - 5.61, point.z + 120) > 0.72)
      assert.ok(Math.hypot(point.x + 5.61, point.z + 121) > 1.38)
    }
  const scene = new T.Scene(),
    actors = createPedestrians(scene)
  actors.build(input)
  for (let f = 0; f < 50; f++) {
    actors.update(f * 2, 0, 0, f * 0.17)
    for (const m of scene.children[0].children) assert.ok(m.instanceMatrix.array.every(Number.isFinite))
  }
  actors.build(null)
  actors.update(0, 0, 0, 0)
  assert.ok(scene.children[0].children.every((m) => m.count === 0))
  actors.dispose()
  assert.equal(scene.children.length, 0)
  assert.deepEqual(walkingPaths({ ...input, points: points.map((p) => ({ ...p, freeway: true })) }), [])
})

test('articulated walkers keep planted soles on their incline and replay each outfit within fixed batches', () => {
  const points = Array.from({ length: 640 }, (_, d) => ({
    d,
    x: 0,
    y: d * 0.065,
    z: -d,
    half: 3,
    dx: 1,
    dz: 0,
    grade: 0.065,
  }))
  const city = { buildings: [], trees: [], ground: (_, z) => -z * 0.065 }
  const records = new Map([
    [{}, points.filter((p) => p.d % 20 === 0).map((p) => ({ name: 'Shop', frontX: 8, frontZ: p.z }))],
  ])
  const scene = new T.Scene()
  const actors = createPedestrians(scene)
  const group = scene.children[0]
  actors.build({ city, records, points, p: points[180], clearance: createClearance(points, city) })
  const shoes = group.children.find((m) => m.name === 'Walking · sole')
  const matrix = new T.Matrix4(),
    point = new T.Vector3()
  let grounded = 0,
    lifted = 0
  const pose = (time) => {
    actors.update(180, 0, 0, time)
    for (const m of group.children) {
      assert.ok(m.count <= m.instanceMatrix.count)
      assert.ok(m.instanceMatrix.array.every(Number.isFinite))
    }
    for (let i = 0; i < shoes.count; i += 2) {
      shoes.getMatrixAt(i, matrix)
      point.setFromMatrixPosition(matrix)
      const height = point.y - city.ground(point.x, point.z) - 0.143
      assert.ok(height >= -0.0001 && height <= 0.122)
      if (height < 0.0001) grounded++
      if (height > 0.05) lifted++
    }
  }
  const snapshot = () => group.children.map((m) => m.instanceMatrix.array.slice(0, m.count * 16))
  pose(1)
  const initial = snapshot()
  for (let i = 0; i < 24; i++) pose(i * 0.137)
  assert.ok(grounded > 100 && lifted > 30)
  assert.notDeepEqual(snapshot(), initial)
  pose(1)
  assert.deepEqual(snapshot(), initial)
  actors.dispose()
})
