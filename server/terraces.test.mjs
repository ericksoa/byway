import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Batch, polygon } from '../src/batch.js'
import { cladding } from '../src/cladding.js'
import { detailBatches } from '../src/architecture.js'
import { drawTerrace } from '../src/terraces.js'

const row = [
  [0, 0],
  [30, 0],
  [30, 10],
  [0, 10],
]
function model({
  outline = row,
  front = 0,
  style = 'temperate',
  distance = 42,
  meta = {},
  props = {},
} = {}) {
  const materials = detailBatches(Batch, {}).materials
  for (const key in cladding) materials[key] ??= new Batch()
  const edges = new Batch(),
    roofs = new Batch()
  const grounds = outline.map(([x, z]) => x * 0.014 + z * 0.017)
  const ok = drawTerrace({
    b: { outline, ...props },
    meta,
    grounds,
    bottom: -1,
    base: 0,
    top: 8,
    polygon,
    front,
    style,
    distance,
    seed: 19,
    edges,
    roofs,
    materials,
  })
  const batches = [edges, roofs, ...Object.values(materials)]
  let vertices = 0
  for (const batch of batches) {
    assert.ok(
      batch.p.every(Number.isFinite) &&
        batch.c.every(Number.isFinite) &&
        batch.uv.every(Number.isFinite),
    )
    assert.equal(batch.p.length, batch.c.length)
    assert.equal(batch.p.length * 2, batch.uv.length * 3)
    for (let i = 1; i < batch.p.length; i += 3) assert.ok(batch.p[i] <= 8.00001 && batch.p[i] >= -1)
    vertices += batch.p.length / 3
  }
  return { ok, materials, roofs, edges, vertices }
}

test('a continuous brick row has separate entrances, sash glazing and chimney stacks', () => {
  for (const [outline, front] of [
    [row, 0],
    [row.toReversed(), 2],
  ]) {
    const { ok, materials, vertices } = model({ outline, front })
    assert.equal(ok, true)
    assert.ok(materials.kilnRed.p.length > 0)
    // The front runs along negative Z. Six glazed door panels are 64 cm wide.
    const panes = materials.glazing.p
    let panels = 0
    for (let i = 0; i < panes.length; i += 18) {
      if (panes[i + 2] < 0 && Math.abs(Math.abs(panes[i] - panes[i + 3]) - 0.64) < 0.001) panels++
    }
    assert.equal(panels, 6)
    const pots = materials.structure.p.filter((y, i) => i % 3 === 1 && y === 8)
    assert.ok(pots.length > 0)
    assert.ok(model({ outline, front, distance: 280 }).vertices < vertices / 2)
  }
})

test('an attached row with a courtyard follows the footprint, finishes and explicit roof', () => {
  const outline = [
    [0, 0],
    [26, 0],
    [26, 10],
    [10, 10],
    [10, 32],
    [0, 32],
  ]
  const flat = model({
    outline,
    style: 'arid',
    props: { roofShape: 0, roofColor: '#ff0000' },
    meta: { material: 'stucco' },
  })
  assert.equal(flat.ok, true)
  assert.ok(flat.materials.stucco.p.length)
  assert.deepEqual(flat.roofs.c.slice(0, 3), [1, 0, 0])
  assert.ok(flat.roofs.p.every((p, i) => i % 3 !== 1 || p === 8))
  for (const style of ['temperate', 'warm', 'oceania', 'east-asia']) {
    const { roofs, materials } = model({ outline, style })
    for (let i = 0; i < roofs.p.length; i += 3)
      assert.ok(roofs.p[i] <= 10.001 || roofs.p[i + 2] <= 10.001)
    if (style !== 'temperate') assert.equal(materials.kilnRed.p.length, 0)
  }
})

test('the row renderer defers commercial, photographed and elevated façades without drawing', () => {
  for (const spec of [
    { meta: { use: 'retail' } },
    { props: { survey: {} } },
    { meta: { photos: true } },
    { props: { base: 3 } },
    {
      outline: [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
    },
  ]) {
    const result = model(spec)
    assert.equal(result.ok, false)
    assert.equal(result.vertices, 0)
  }
})
