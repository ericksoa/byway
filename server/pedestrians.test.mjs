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
