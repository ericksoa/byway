import test from 'node:test'
import assert from 'node:assert/strict'
import { cells, vegetation } from '../src/vegetation.js'
import { projection } from '../src/geography.js'
import { createClearance } from '../src/clearance.js'

test('woodland placement stays geographic through neighborhood origin changes', () => {
  const center = [47.46, -122.21],
    a = projection(...center),
    b = projection(47.463, -122.209)
  const positions = (frame) => {
    const points = []
    cells(frame, ...frame.project(...center), 110, 7.1, (x, z, s) =>
      points.push(
        frame
          .unproject(x, z)
          .map((v) => v.toFixed(7))
          .join('/') +
          '/' +
          s,
      ),
    )
    return points
  }
  const planted = positions(a)
  assert.ok(planted.length > 500)
  assert.deepEqual(positions(b), planted)
})

test('rooted tree meshes clear the street and omit masked structures and water', () => {
  const city = {
    trees: [
      { x: 0, z: 0, height: 10 },
      { x: -11, z: 0, height: 6 },
      { x: 15, z: 0, height: 9 },
      { x: 8, z: 1, height: 13, shape: 2 },
    ],
  }
  const clearance = createClearance(
    [
      { x: 0, z: -25, dx: 1, dz: 0, y: 2, half: 4 },
      { x: 0, z: 25, dx: 1, dz: 0, y: 2, half: 4 },
    ],
    city,
  )
  const rendered = {}
  vegetation(
    {
      add(mesh) {
        rendered[mesh.material] = mesh.geometry.attributes.position
      },
    },
    city,
    0,
    0,
    clearance,
    {
      ground: (x) => 2 + x * 0.07,
      type: (x) => (x < 0 ? 0 : 1),
      blocked: (x) => x > 12,
      closest: () => ({ x: 0, z: 1, half: 4, y: 2 }),
    },
  )
  assert.ok(rendered.bark.count > 35 && rendered.boughs.count > 100)
  const heights = []
  for (const [name, p] of Object.entries(rendered)) {
    assert.ok(p.array.every(Number.isFinite))
    for (let i = 0; i < p.count; i++) {
      assert.ok(p.getX(i) > 4 && p.getX(i) < 13)
      if (name === 'bark') heights.push(p.getY(i))
    }
  }
  assert.ok(Math.min(...heights) < 2.56 && Math.max(...heights) > 12)
})
