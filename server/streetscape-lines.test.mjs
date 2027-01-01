import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClearance } from '../src/clearance.js'
import { streetscape } from '../src/streetscape.js'
import { vegetation } from '../src/vegetation.js'
import { plantedVerge, terrainPatch } from '../src/terrain.js'

const ground = (x, z) => 0.03 * z + 0.045 * x
const rows = [
  {
    id: 'trunks',
    kind: 'trees',
    species: 'fir',
    spacing: 9,
    line: [
      [-8, -27],
      [-8, 15],
      [-8, 27],
    ],
  },
  { id: 'individual', kind: 'trees', species: 'broadleaf', line: [[8, 14]] },
  {
    id: 'boards',
    kind: 'fence',
    line: [
      [12, -32],
      [12, 32],
    ],
  },
  {
    id: 'wire',
    kind: 'fence',
    material: 'chain_link',
    line: [
      [-13, -32],
      [-13, 32],
    ],
  },
  {
    id: 'side',
    kind: 'path',
    line: [
      [10, -32],
      [10, 32],
    ],
    width: 2,
  },
  {
    id: 'trimmed',
    kind: 'hedge',
    line: [
      [-10, -32],
      [-10, 32],
    ],
  },
]
function draw(
  streetscapeFeatures = rows,
  { direction = 1, trees = [], blocked = () => false, nearPath = () => false } = {},
) {
  const points = Array.from({ length: 81 }, (_, d) => {
    const z = (40 - d) * direction
    return {
      x: 0,
      z,
      d,
      dx: direction,
      dz: 0,
      half: 3.5,
      y: ground(0, z) + 0.35,
      grade: -0.03 * direction,
    }
  })
  const city = { trees, streetscape: streetscapeFeatures, ground }
  const group = {
    add({ geometry, material }) {
      const { position, uv, color } = geometry.attributes
      for (const a of [position, uv, color]) assert.ok(a.array.every(Number.isFinite))
      meshes[material] = position.array
    },
  }
  const meshes = {},
    counts = {}
  const surface = {
    ground,
    blocked,
    closest: (_, z) => points[Math.max(0, Math.min(80, Math.round(40 - z * direction)))],
    type: () => 1,
    yards: { nearPath, trees: [] },
    landscape: { dry: 0.2, at: () => ({ pine: 0, dry: 0.2 }) },
  }
  const clearance = createClearance(points, city)
  surface.streetscape = streetscape(group, city, { x: 0, z: 0 }, points, surface, clearance, counts)
  vegetation(group, city, 0, 0, clearance, surface)
  return { meshes, counts, anchors: surface.streetscape.trees }
}

test('survey lines follow the ground and stay on their geographic sides in either direction', () => {
  const { meshes, counts, anchors } = draw()
  assert.deepEqual(draw(rows, { direction: -1 }), { meshes, counts, anchors })
  assert.ok(counts.fencePanels > 10 && counts.pathSegments > 30 && counts.hedgeSegments > 12)
  assert.ok(
    meshes.stucco &&
      meshes.aluminum &&
      meshes.solid &&
      meshes.bark &&
      meshes.broadleaf &&
      meshes.canopies,
  )
  assert.equal(anchors.filter((t) => t.shape === 2).length, 6)
  assert.equal(anchors.filter((t) => t.shape === 1).length, 1)
  for (let i = 0; i < meshes.concrete.length; i += 3) {
    const [x, y, z] = meshes.concrete.subarray(i, i + 3)
    const lift = y - ground(x, z)
    assert.ok((x === 9 || x === 11) && Math.min(Math.abs(lift - 0.063), Math.abs(lift + 0.18)) < 0.001)
  }
})

test('road, building and driveway masks leave through gaps in paths, fences and tree rows', () => {
  const { meshes, anchors } = draw(
    [
      ...rows,
      {
        id: 'bad',
        kind: 'fence',
        line: [
          [-16, -23],
          [16, -23],
        ],
      },
    ],
    {
      blocked: (_, z) => Math.abs(z) < 2,
      nearPath: (_, z) => Math.abs(z - 14) < 2,
    },
  )
  for (const name of ['stucco', 'aluminum', 'solid', 'concrete']) {
    const p = meshes[name]
    for (let i = 0; i < p.length; i += 3) {
      assert.ok(Math.abs(p[i]) > 6)
      assert.ok(Math.abs(p[i + 2]) > 1.85 && Math.abs(p[i + 2] - 14) > 1.85)
    }
  }
  assert.ok(anchors.every((t) => t.v !== 14))
})

test('tree observations win over infill; tree rows win over inferred duplicates', () => {
  const point = { x: 8, z: 14, height: 11, shape: 1 }
  const single = draw([rows[1]])
  assert.deepEqual(draw([rows[1], rows[1]], { trees: [{ ...point, inferred: true }] }), single)
  const surveyed = draw([rows[1]], { trees: [point] })
  assert.equal(surveyed.anchors.length, 0)
  assert.ok(surveyed.meshes.bark)
  const far = draw([
    {
      kind: 'trees',
      id: 'far',
      spacing: 10,
      line: [
        [8, -750],
        [8, 750],
      ],
    },
  ])
  assert.equal(far.anchors.length, 78)
})

test('path bends share corner vertices and leave gateways in crossing fences', () => {
  const path = {
    kind: 'path',
    material: 'asphalt',
    id: 'bend',
    width: 2,
    line: [
      [9, 0],
      [19, 0],
      [19, 10],
    ],
  }
  const fence = {
    kind: 'fence',
    id: 'wall',
    line: [
      [14, -10],
      [14, 10],
    ],
  }
  const tree = { kind: 'trees', id: 'obstruction', line: [[19, 4]] }
  const first = draw([tree, fence, path])
  assert.deepEqual(first, draw([path, fence, tree]))
  const { stucco, asphalt } = first.meshes
  assert.equal(first.anchors.length, 0)
  for (let i = 2; i < stucco.length; i += 3) assert.ok(Math.abs(stucco[i]) > 1)
  for (const [x, z] of [
    [18, 1],
    [20, -1],
  ]) {
    let repeats = 0
    for (let i = 0; i < asphalt.length; i += 3) if (asphalt[i] === x && asphalt[i + 2] === z) repeats++
    assert.ok(repeats >= 4)
  }
})

function bank(t, streetscape, highway) {
  const prior = globalThis.OffscreenCanvas
  let canvas = 0
  // Stand in for terrainPatch’s two raster masks at known coordinates.
  globalThis.OffscreenCanvas = class {
    getContext() {
      const data = new Uint8ClampedArray(1024 * 1024 * 4)
      if (canvas++ === 0) {
        for (let k = 0; k < data.length; k += 4) data[k] = 255
        const idx = (z) =>
          4 * (Math.floor(512 + (7.5 * 1024) / 2600) + 1024 * Math.floor(512 + (z * 1024) / 2600))
        data[idx(20)] = 0
        data[idx(15) + 1] = 35
      } else {
        const idx = (z) => (Math.floor(512 + 7.5 * 1.125) + 1024 * Math.floor(512 + z * 1.125)) * 4
        data[idx(5)] = 255
        data[idx(10) + 1] = 255
      }
      return {
        beginPath() {},
        lineTo() {},
        closePath() {},
        setTransform() {},
        fillRect() {},
        fill() {},
        stroke() {},
        getImageData: () => ({ data }),
      }
    }
  }
  t.after(() => {
    if (prior) globalThis.OffscreenCanvas = prior
    else delete globalThis.OffscreenCanvas
  })
  const points = Array.from({ length: 90 }, (_, i) => ({
    row: { highway },
    x: 0,
    z: i - 45,
    half: 3.5,
    y: 1,
    grade: 0,
    dx: 1,
    dz: 0,
  }))
  let mesh
  const city = {
    tiled: true,
    land: [],
    roads: [],
    buildings: Array.from({ length: 20 }, () => ({ height: 3, outline: [] })),
    ground: () => 1,
    streetscape,
  }
  const surface = terrainPatch({
    city,
    x: 0,
    z: 0,
    roadPoints: points,
    group: { add: (row) => (mesh = row.geometry) },
  })
  function green(z) {
    const { position, color } = mesh.attributes
    for (let i = 0; i < position.count; i++)
      if (position.getZ(i) === z && position.getX(i) === 7.5) return color.getY(i) - color.getX(i) > 0.35
    assert.fail('expected a terrain vertex')
  }
  return { surface, green }
}

test('a group of observations plants the bank and respects water, parking and paved junctions', (t) => {
  const strip = plantedVerge(rows, 0, 0)
  assert.ok(strip(7.5, 0) && strip(15, 0))
  assert.equal(plantedVerge([rows[0], rows[0]], 0, 0)(-8, 0), false)
  const { surface, green } = bank(t, rows, 'residential')
  assert.ok(green(0))
  assert.ok(surface.ground(7.5, 0) > 1)
  for (const z of [5, 10, 15, 20]) assert.ok(!green(z))
})

test('paved service courts meet the rear walk without raising driving lanes or mapped surfaces', (t) => {
  const { surface, green } = bank(t, [], 'service')
  assert.equal(green(0), false)
  assert.ok(surface.ground(7.5, 0) > 1 && surface.ground(7.5, 0) < 1.143)
  for (const x of [0, 2.5, 17.5]) assert.ok(surface.ground(x, 0) < 0.7)
  for (const z of [5, 10, 15, 20]) assert.ok(surface.ground(7.5, z) < 0.7)
})
