import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Batch, polygon } from '../src/batch.js'
import { detailBatches, modelWall } from '../src/architecture.js'
import { buildingTop, terracePlan } from '../src/crown.js'
import { streetBay } from '../src/street-bays.js'

const block = {
  height: 76,
  base: 0,
  outline: [
    [0, 0],
    [24, 0],
    [24, 15],
    [0, 15],
  ],
}
const tint = [0.5, 0.49, 0.44]

test('stepped crowns respect both windings, published heights, and mapped roof exceptions', () => {
  for (const outline of [block.outline, block.outline.slice().reverse()]) {
    const b = { ...block, outline }
    const options = {
      b,
      seed: 512,
      design: { style: 'curtain' },
      base: 5,
      top: 81,
      polygon,
      tint,
      distance: 100,
      roofs: new Batch(),
      edges: new Batch(),
      wall: new Batch(),
    }
    const { eave, removed } = buildingTop(options)
    assert.ok(removed > 1 && eave > 5 && eave < 81)
    const points = [...options.roofs.p, ...options.edges.p, ...options.wall.p]
    for (let i = 0; i < points.length; i += 3) {
      const [x, y, z] = points.slice(i, i + 3)
      assert.ok(x >= 0 && x <= 24 && z >= 0 && z <= 15)
      assert.ok(y >= eave - 1e-7 && y <= 81 + 1e-7)
    }
    assert.ok(points.includes(81))
    for (const exception of [{ base: 3 }, { tapers: [{}] }, { roofShape: 0 }, { roofShape: 3 }]) {
      assert.equal(terracePlan({ ...b, ...exception }, 512), undefined)
    }
    assert.equal(buildingTop({ ...options, intact: false }).removed, 0)
  }
  assert.equal(
    terracePlan(
      {
        ...block,
        outline: [
          [0, 0],
          [40, 0],
          [40, 9],
          [8, 9],
          [8, 25],
          [0, 25],
        ],
      },
      7,
    ),
    undefined,
  )
})

test('projecting bays, escape landings, garage doors and arches stay clear of pavement', () => {
  for (const style of ['residential', 'masonry', 'stone', 'industrial', 'fin']) {
    const { materials } = detailBatches(Batch, null)
    materials.shutter = new Batch()
    const design = { style, material: 'stucco', stone: tint, glass: [0.2, 0.2, 0.2], seed: 48 }
    const parking = style === 'industrial'
    const args = { materials, design, pt: (u, h, d = 0) => [u * 22, h, d], width: 22, near: true }
    modelWall({
      ...args,
      top: 24,
      lobby: 4,
      levels: 6,
      tint,
      deep: true,
      escape: true,
      mass: parking,
      parking,
      y1: 0,
      y2: 0,
    })
    streetBay({
      ...args,
      start: 0.06,
      end: 0.22,
      elaborate: true,
      garage: parking,
      seed: 48,
      k: 1,
      y: 0,
    })
    for (const { p, c, uv } of Object.values(materials)) {
      assert.ok(p.every(Number.isFinite) && c.every(Number.isFinite) && uv.every(Number.isFinite))
      for (let i = 0; i < p.length; i += 3) {
        assert.ok(p[i] >= 0 && p[i] <= 22)
        assert.ok(p[i + 1] >= -0.3 && p[i + 1] <= 24)
        assert.ok(p[i + 2] >= 0 && p[i + 2] <= 1.08)
      }
    }
    if (style === 'masonry') assert.ok(materials.aluminum.p.includes(0.984))
    if (style === 'residential') assert.ok(materials.glazing.p.some((x, i) => i % 3 === 2 && x > 0.6))
  }
})
