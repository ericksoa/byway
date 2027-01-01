import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Batch, polygon } from '../src/batch.js'
import { cladding } from '../src/cladding.js'
import { detailBatches } from '../src/architecture.js'
import { drawCommercial } from '../src/commercial.js'

const outline = [
  [0, 0],
  [18, 0],
  [18, 11],
  [0, 11],
]
function generate(
  kind,
  { props = {}, meta = {}, distance = 60, reverse = false, style = 'temperate' } = {},
) {
  const materials = detailBatches(Batch, {}).materials
  for (const key of Object.keys(cladding)) materials[key] ??= new Batch()
  const edges = new Batch(),
    roofs = new Batch()
  const b = {
    outline: reverse ? outline.toReversed() : outline,
    height: kind === 'auxiliary' ? 3.7 : 7.7,
    ...props,
  }
  const grounds = b.outline.map(([x, z]) => 0.012 * x - 0.015 * z)
  const ok = drawCommercial({
    kind,
    style,
    front: reverse ? 2 : 0,
    materials,
    b,
    meta,
    grounds,
    base: 0,
    bottom: -1.5,
    top: b.height,
    distance,
    polygon,
    edges,
    roofs,
    seed: 103,
  })
  let vertices = 0
  for (const batch of [roofs, edges, ...Object.values(materials)]) {
    assert.equal(batch.p.length % 9, 0)
    assert.equal(batch.uv.length * 3, batch.p.length * 2)
    assert.ok(batch.uv.every(Number.isFinite) && batch.c.every(Number.isFinite))
    vertices += batch.p.length / 3
    for (let i = 0; i < batch.p.length; i += 3) {
      const [x, y, z] = batch.p.slice(i, i + 3)
      assert.ok(y >= -1.5 && y <= b.height + 0.0001)
      assert.ok(x >= -1.1 && x <= 19.1 && z >= -1.1 && z <= 12.1)
    }
  }
  return { ok, materials, roofs, vertices, edges }
}

test('retail and office entries respect both wall windings and leave blind service returns', () => {
  for (const reverse of [false, true])
    for (const kind of ['retail', 'commercial']) {
      const { ok, materials, vertices } = generate(kind, { reverse })
      assert.ok(ok && vertices > 0)
      const glass = materials.glazing.p
      assert.ok(glass.length > 0)
      const front = glass.filter((_, i) => i % 3 === 2 && glass[i] < 0)
      assert.ok(front.length > glass.length / 6)
      assert.ok(Math.min(...materials.structure.p.filter((_, i) => i % 3 === 2)) < -0.9)
      assert.ok(generate(kind, { reverse, distance: 280 }).vertices < vertices)
    }
})

test('industrial and outbuilding doors use shutters, with a separate office only on a sufficiently wide warehouse', () => {
  const shed = generate('auxiliary')
  const works = generate('industrial')
  assert.ok(shed.ok && works.ok)
  assert.ok(shed.materials.shutter.p.length > 0)
  assert.ok(works.materials.shutter.p.length > shed.materials.shutter.p.length)
  assert.equal(shed.materials.glazing.p.length, 0)
  assert.ok(works.materials.glazing.p.length > 0)
  const mapped = generate('commercial', {
    meta: { material: 'brick' },
    props: { roofShape: 'flat', roofColor: '#ab0100' },
  })
  assert.ok(mapped.materials.kilnRed.p.length + mapped.materials.kiln.p.length)
  assert.equal(mapped.roofs.c[2], 0)
  assert.ok(mapped.roofs.c[0] > mapped.roofs.c[1])
  assert.ok(mapped.roofs.p.filter((_, i) => i % 3 === 1).every((y) => y < 7.7))
})

test('mapped architecture and unknown kinds fall through with no partial draws', () => {
  for (const result of [
    generate('retail', { meta: { photos: {} } }),
    generate('industrial', { props: { survey: {} } }),
    generate('auxiliary', { props: { base: 2 } }),
    generate('residential'),
  ]) {
    assert.equal(result.ok, false)
    assert.equal(result.vertices, 0)
  }
})
