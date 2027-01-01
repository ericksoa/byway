import { test } from 'node:test'
import assert from 'node:assert/strict'
import { losOsos } from '../src/los-osos.js'
import { createClearance } from '../src/clearance.js'

test('The ranch replaces only its own footprint and respects crossing pavement', () => {
  const city = {
    project: (lat, lon) => [(lon + 120.8870059) * 90870, (35.2743833 - lat) * 111320],
    ground: () => 15.4,
    buildings: [{ id: 'w122390931' }, { id: 'w316464933' }, { id: 'someone-else' }],
    trees: [
      { x: 2, z: 1, inferred: true },
      { x: 2, z: 5 },
    ],
  }
  const meshes = [],
    skip = new Set(['prior'])
  const group = { add: (mesh) => meshes.push(mesh) }
  const p = { x: -25, z: 39 }
  const site = losOsos(group, city, p, skip, createClearance([], city))
  assert.deepEqual(site.skip, new Set(['prior', 'w122390931', 'w316464933']))
  assert.deepEqual(skip, new Set(['prior']))
  assert.deepEqual(site.trees, [city.trees[1]])
  const roof = meshes.find((m) => m.material === 'roof').geometry
  roof.computeBoundingBox()
  assert.ok(roof.boundingBox.max.y > 21.9 && roof.boundingBox.max.y < 22.1)
  for (const m of meshes)
    for (const a of Object.values(m.geometry.attributes))
      assert.ok(a.array.every(Number.isFinite), m.material)
  const crossing = createClearance(
    [-32, 39].map((x) => ({ x, z: 12, dx: 0, dz: 1, half: 3, y: 15.4 })),
    city,
  )
  meshes.length = 0
  assert.equal(losOsos(group, city, p, skip, crossing), undefined)
  assert.equal(meshes.length, 0)
})
