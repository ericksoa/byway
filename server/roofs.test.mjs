import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { loadCity } from '../src/cities.js'
import { Batch, polygon } from '../src/batch.js'
import { roofline } from '../src/roofs.js'
import { createClearance } from '../src/clearance.js'

const ring = [
  [0, 0],
  [16, 0],
  [16, 9],
  [0, 9],
]
const block = { height: 8, base: 0, outline: ring }
function roof(b, meta = {}, seed = 17) {
  const base = 26,
    top = base + b.base + b.height
  const roofs = new Batch(),
    edges = new Batch(),
    wall = new Batch(),
    tint = [0.8, 0.7, 0.7]
  const eave = roofline({ b, meta, seed, base, top, roofs, polygon, edges, wall, tint, distance: 100 })
  const vertices = []
  for (const batch of [roofs, edges, wall]) {
    assert.equal(batch.p.length % 9, 0)
    assert.equal(batch.p.length, batch.c.length)
    assert.equal(batch.p.length * 2, batch.uv.length * 3)
    assert.ok(batch.c.every(Number.isFinite) && batch.uv.every(Number.isFinite))
    for (let i = 0; i < batch.p.length; i += 3) {
      const [x, y, z] = batch.p.slice(i, i + 3)
      assert.ok(Number.isFinite(x + z + y))
      assert.ok(y >= base + b.base - 1e-7 && y <= top + 1e-7)
      vertices.push([x, y, z])
    }
  }
  assert.ok(vertices.length)
  assert.equal(Math.max(...vertices.map((v) => v[1])), top)
  return { vertices, eave, top, wall, edges, roofs }
}

test('recorded roof shapes respect heights, including raised arcades and short-axis gables', () => {
  for (const roofShape of [1, 2, 3, 4, 5]) {
    const { eave, top, vertices } = roof({ ...block, base: 8, roofShape, rise: 2, roofColor: '#a43117' })
    assert.equal(eave, top - 2)
    assert.ok(vertices.every(([x, , z]) => x >= 0 && x <= 16 && z >= 0 && z <= 9))
    if (roofShape === 2) assert.ok(new Set(vertices.map(([, y]) => y)).size > 5)
  }
  const { vertices, top } = roof({ ...block, roofShape: 3, rise: 2, turn: 1 })
  assert.ok(vertices.filter(([, y]) => y === top).every(([x]) => x === 8))
  const slope = roof({ ...block, roofShape: 4, rise: 2, turn: 90 })
  assert.ok(slope.vertices.some(([x, y]) => x === 0 && y === slope.top))
  assert.ok(!slope.vertices.some(([x, y]) => x === 16 && y === slope.top))
  const arcade = roof({ ...block, base: 7, roofShape: 6 })
  assert.equal(Math.min(...arcade.vertices.map((v) => v[1])), 33)
})

test('low residential inferences preserve the crown, explicit flat roofs and commercial terraces', () => {
  const home = roof(block, { use: 'house' })
  assert.ok(home.eave < home.top && home.eave > home.top - 2.4)
  assert.deepEqual(home.vertices, roof(block, { use: 'house' }).vertices)
  assert.equal(roof({ ...block, roofShape: 0 }, { use: 'house' }).eave, home.top)
  const office = roof({ ...block, height: 24 }, { use: 'commercial' })
  assert.ok(office.edges.p.length && office.top - office.eave < 0.5)
  const workshop = roof({ ...block, height: 4 }, { use: 'industrial' })
  assert.equal(workshop.eave, workshop.top)
})

test('a gable and a setback cannot put geometry back across the clipped roadway', () => {
  const samples = [-12, 12].map((z) => ({ x: 8, y: 26, z, half: 2, dx: 1, dz: 0 }))
  const clearance = createClearance(samples, { ground: () => 26 })
  for (const record of [
    { ...block, roofShape: 3, rise: 2 },
    {
      ...block,
      tapers: [
        { height: 0, outline: ring },
        {
          height: 8,
          outline: [
            [2, 1],
            [14, 1],
            [14, 8],
            [2, 8],
          ],
        },
      ],
    },
  ]) {
    const pieces = clearance.clip(record)
    assert.equal(pieces.length, 2)
    for (const { building } of pieces) {
      const { vertices } = roof(building)
      assert.ok(vertices.every(([x]) => Math.abs(x - 8) >= 3.19))
    }
  }
  const concave = [
    [0, 0],
    [16, 0],
    [16, 5],
    [5, 5],
    [5, 12],
    [0, 12],
  ]
  for (const roofShape of [1, 2, 3, 4, 5]) {
    const { vertices } = roof({ ...block, outline: concave, roofShape, rise: 1.5 })
    for (let i = 0; i < vertices.length; i += 3) {
      const tri = vertices.slice(i, i + 3)
      const x = tri.reduce((s, p) => s + p[0], 0) / 3,
        z = tri.reduce((s, p) => s + p[2], 0) / 3
      assert.ok(x <= 5 || z <= 5)
    }
  }
})

test('the bundled San Francisco tower follows its published taper rings and elevations', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const city = await loadCity(37.7875, -122.41)
  const tower = city.buildings.find((b) => b.tapers?.length)
  const { tapers } = tower
  const result = roof(tower)
  assert.equal(result.eave, 26 + tapers[1].height)
  const heights = new Set(result.vertices.map(([, y]) => y))
  for (const level of tapers.slice(1)) assert.ok(heights.has(26 + level.height))
  assert.ok(result.wall.p.length)
})
