import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { projection } from '../src/geography.js'
import { installSurvey } from '../src/district-survey.js'
import { Batch, polygon } from '../src/batch.js'
import { cladding } from '../src/cladding.js'
import { detailBatches } from '../src/architecture.js'
import { drawHouse } from '../src/houses.js'

const plot = [
  [0, 0],
  [12, 0],
  [12, 9],
  [0, 9],
]
function render({
  outline = plot,
  style = 'pacific-northwest',
  front = 0,
  meta = {},
  seed = 23,
  props = {},
  range = 60,
} = {}) {
  const materials = detailBatches(Batch, {}).materials
  for (const k of Object.keys(cladding)) materials[k] ??= new Batch()
  const edges = new Batch(),
    roofs = new Batch()
  const grounds = outline.map(([x, z]) => x * 0.018 + z * 0.026)
  const b = { outline, height: 6, ...props }
  const anchors = drawHouse({
    b,
    meta,
    front,
    seed,
    style,
    grounds,
    base: 0,
    bottom: -1,
    top: 6,
    roofs,
    edges,
    polygon,
    materials,
    distance: range,
  })
  const batches = [roofs, edges, ...Object.values(materials)]
  let triangles = 0
  for (const batch of batches) {
    triangles += batch.p.length / 9
    assert.equal(batch.p.length, batch.c.length)
    assert.equal(batch.p.length / 3, batch.uv.length / 2)
    assert.ok(
      batch.p.every(Number.isFinite) &&
        batch.c.every(Number.isFinite) &&
        batch.uv.every(Number.isFinite),
    )
    for (let i = 1; i < batch.p.length; i += 3)
      assert.ok(batch.p[i] <= 6.00001 && batch.p[i] >= -1.00001)
  }
  return { anchors, roofs, materials, triangles, batches }
}

test('pitched detached homes fit their grade, address wall and return the outside drive connections', () => {
  for (const [outline, front] of [
    [plot, 0],
    [plot.toReversed(), 2],
  ]) {
    const { anchors, materials, roofs } = render({ outline, front })
    for (const p of [anchors.garage, anchors.door]) {
      assert.equal(p.edge, front)
      assert.ok(p.nx === 0 && p.nz === -1 && p.z === 0)
      assert.ok(Math.abs(p.ground - p.x * 0.018) < 1e-7)
      assert.ok(p.y >= p.ground && p.y - p.ground < 0.42)
    }
    assert.ok(
      Math.abs(anchors.door.x - anchors.garage.x) > (anchors.door.width + anchors.garage.width) / 2,
    )
    assert.equal(anchors.door.width, 0.94)
    assert.ok(materials.glazing.p.length > 36)
    assert.equal(Math.max(...roofs.p.filter((_, i) => i % 3 === 1)), 6)
  }
})

test('concave outlines retain the courtyard and trim stays within a 1.1 m setback', () => {
  const outline = [
    [0, 0],
    [12, 0],
    [12, 5],
    [5, 5],
    [5, 12],
    [0, 12],
  ]
  for (const style of [
    'pacific-northwest',
    'temperate',
    'cold',
    'arid',
    'warm',
    'tropical',
    'oceania',
    'mediterranean',
    'east-asia',
  ]) {
    const { anchors, batches, triangles } = render({ outline, style })
    assert.ok(anchors.door && triangles > 0)
    if (['warm', 'arid', 'tropical', 'east-asia', 'mediterranean'].includes(style))
      assert.ok(!anchors.garage)
    for (const { p } of batches)
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i],
          z = p[i + 2]
        assert.ok(x >= -1.1 && z >= -1.1 && x <= 13.1 && z <= 13.1)
        assert.ok(x <= 6.1 || z <= 6.1)
      }
  }
})

test('mapped roof type and material take precedence and commercial or raised volumes defer', () => {
  const { roofs, materials } = render({
    meta: { material: 'brick' },
    props: { roofShape: 0, roofColor: '#ff0000' },
  })
  assert.ok(materials.kilnRed.p.length)
  assert.deepEqual(roofs.c.slice(0, 3), [1, 0, 0])
  assert.ok(roofs.p.filter((_, i) => i % 3 === 1).every((y) => y > 5.9))
  assert.equal(render({ meta: { use: 'commercial' } }).triangles, 0)
  assert.equal(render({ props: { base: 3 } }).anchors, false)
  const close = render(),
    far = render({ range: 290 })
  assert.deepEqual(close.anchors, far.anchors)
  assert.ok(far.triangles < close.triangles / 2)
})

test('intersecting gables and hips cover each wing exactly once and leave the courtyard open', () => {
  // Request the pitched skin only. Nearby trim includes real overhangs.
  const wing = [
    [0, 0],
    [5, 0],
    [5, 3],
    [17, 3],
    [17, 11],
    [0, 11],
  ]
  for (const seed of [5, 23, 118]) {
    for (const outline of [wing, wing.toReversed()]) {
      const { roofs } = render({ outline, front: outline === wing ? 3 : 1, range: 480, seed })
      let area = 0,
        crown = 0,
        wingPeak = 0,
        edge = 6
      for (let i = 0; i < roofs.p.length; i += 9) {
        const [x, y, z, u, h, v, a, b, c] = roofs.p.slice(i, i + 9)
        area += Math.abs((u - x) * (c - z) - (a - x) * (v - z)) * 0.5
        assert.ok((x + u + a) / 3 < 5.00001 || (z + v + c) / 3 >= 3 - 0.00001)
        crown = Math.max(crown, y, h, b)
        for (const [sx, sy, sz] of [
          [x, y, z],
          [u, h, v],
          [a, b, c],
        ]) {
          if (Math.abs(sz) > 1e-6) continue
          if (Math.abs(sx - 2.5) < 1e-6) wingPeak = Math.max(wingPeak, sy)
          if (Math.abs(sx) < 1e-6) edge = Math.min(edge, sy)
        }
      }
      assert.ok(Math.abs(area - 151) < 1e-6)
      assert.ok(Math.abs(crown - 6) < 1e-6)
      assert.ok(wingPeak > edge + 0.7 && wingPeak < crown - 0.2)
    }
  }
})

test('the released Carmel ridge follows the fitted planes with or without a street edge', () => {
  const { cells } = JSON.parse(
    gunzipSync(readFileSync('public/geography/12/660/1600/landscape.json.gz')),
  )
  const cell = cells.find((c) => c.key === '16/10571/25608')
  const entry = cell.buildings.find(([id]) => id === 'w671165123')
  const [lon, lat] = entry[1][0]
  const origin = {
    ...projection(lat, lon),
    tiled: true,
    buildings: [],
    roads: [],
    trees: [],
    ground: () => 0,
  }
  const row = {
    ...cell,
    buildings: [entry],
    roads: [],
    places: [],
    barriers: [],
    objects: [],
    sources: {},
  }
  const { city } = installSurvey(origin, new Map(), [row], lat, lon, {})
  const [home] = city.buildings
  const { outline, roofSurvey } = home
  const elevations = outline.map((p) => city.ground(...p))
  const base = elevations.reduce((s, n) => s + n) / elevations.length
  const grounds = elevations.map((y) => y - base)
  assert.ok(Math.max(...grounds) > 2)
  const surface = (front, intact = true, props = {}) => {
    const roofs = new Batch()
    const b = { ...home, ...props }
    drawHouse({
      b,
      front,
      intact,
      style: 'mediterranean',
      seed: 23,
      distance: 480,
      grounds,
      top: b.height,
      base: 0,
      bottom: -1,
      edges: new Batch(),
      roofs,
      polygon,
      materials: detailBatches(Batch, {}).materials,
    })
    assert.ok(roofs.p.length)
    return roofs.p
  }
  // This footprint's longest wall runs between corners 4 and 5. Its
  // measured ridge crosses that wall, with no second gable at the door.
  assert.equal(roofSurvey.turn, 1)
  const dx = outline[5][0] - outline[4][0],
    dz = outline[5][1] - outline[4][1]
  const along = (x, z) => dx * x + dz * z
  const values = outline.map((p) => along(...p))
  const low = Math.min(...values),
    span = Math.max(...values) - low
  const points = surface(undefined)
  assert.deepEqual(points, surface(0))
  for (let i = 0; i < points.length; i += 3) {
    const t = (along(points[i], points[i + 2]) - low) / span
    const target = roofSurvey.height - roofSurvey.rise * Math.abs(2 * t - 1)
    assert.ok(Math.abs(points[i + 1] - target) < 1e-6)
  }
  assert.deepEqual(surface(undefined, false), surface(undefined, true, { roofSurvey: null }))
  const mapped = surface(0, true, { height: 6, estimatedHeight: false }).filter((_, i) => i % 3 === 1)
  assert.ok(Math.abs(Math.max(...mapped) - 6) < 1e-6)
})
