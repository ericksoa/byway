import assert from 'node:assert/strict'
import test from 'node:test'
import { Color } from 'three'
import { Batch, polygon } from '../src/batch.js'
import { createFrontages } from '../src/frontages.js'
import { surveyFinish, surveyReturn } from '../src/survey-returns.js'
import { createClearance } from '../src/clearance.js'

const face = {
  id: 'measured',
  wall: [
    [0, 0],
    [12, 0],
  ],
  image: '/geography/test.jpg',
  uv: [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  start: 0,
  end: 1,
  relief: { openings: [{ kind: 'window', box: [0.1, 0.6, 0.17, 0.9], depth: 0.13 }] },
}
const building = {
  id: 'w111',
  outline: [
    [0, 0],
    [12, 0],
    [12, 9],
    [0, 9],
  ],
  base: 0,
  height: 5.7,
  color: '#eff0ed',
  roofShape: 'flat',
  survey: { name: 'Sample', levels: 1, trim: '#94accc', walls: { 0: face } },
}

test('a measured single-storey wall keeps its photograph and blank returns keep the survey paint', (t) => {
  const before = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = class {
    getContext() {
      return {}
    }
  }
  t.after(() => {
    if (before) globalThis.OffscreenCanvas = before
    else delete globalThis.OffscreenCanvas
  })
  const city = {
    id: 'test',
    center: [45, 5],
    ground: () => 0,
    buildings: [building],
    unproject: (x, y) => [x, y],
  }
  const meshes = {}
  const render = createFrontages({
    Batch,
    group: {
      add({ geometry, material }) {
        meshes[material] = geometry.attributes
      },
    },
    walls: ['w0', 'w1', 'w2', 'w3'],
    masonry: ['brick', 'stone'],
    trim: 'trim',
    solid: 'solid',
  })
  const draw = (entries) =>
    render.build(
      city,
      new Map([[building, entries]]),
      new Set(),
      0,
      0,
      new Batch(),
      polygon,
      createClearance([], city),
      { wall: () => ({ distance: 20, facing: 0 }), distance: () => 20 },
    )
  const captured = draw([])
  assert.deepEqual(
    captured.photoWalls.map((q) => q.id),
    ['measured'],
  )
  const original = meshes['store:/geography/test.jpg'].position.array
  assert.equal(meshes.paintedPlaster.position.count, 18)
  assert.deepEqual(
    [...meshes.paintedPlaster.color.array.slice(0, 3)],
    new Color(building.color).toArray().map(Math.fround),
  )
  assert.equal(meshes.glazing, undefined)
  const named = draw([
    {
      id: 'n1',
      name: 'Bakery',
      category: 'bakery',
      frontX: 6,
      frontZ: 9,
      edge: 2,
      logo: { image: '/brands/bakery.jpg', width: 160, height: 80 },
    },
  ])
  assert.equal(named.found[0].name, 'Bakery')
  assert.ok(meshes['store:/brands/bakery.jpg'])
  assert.equal(meshes.paintedPlaster.position.count, 12)
  assert.deepEqual(original, meshes['store:/geography/test.jpg'].position.array)
})

test('only observed levels inform plain glazing and a clipped piece receives no projections', () => {
  const finish = surveyFinish({ ...building, survey: { ...building.survey, levels: 2 } })
  const draw = (intact) => {
    const materials = { paintedPlaster: new Batch(), structure: new Batch(), glazing: new Batch() }
    surveyReturn({
      finish,
      materials,
      intact,
      pt: (u, y, z = 0) => [u * 12, y, z],
      width: 12,
      bottom: -1.3,
      top: 8,
      ground: 0,
      levels: 2,
      distance: 25,
      seed: 0,
    })
    return materials
  }
  const { glazing, structure } = draw(true)
  assert.ok(glazing.p.length > 0)
  for (let i = 1; i < glazing.p.length; i += 3) assert.ok(glazing.p[i] > 0 && glazing.p[i] < 4)
  for (let i = 1; i < glazing.uv.length; i += 2) assert.ok(glazing.uv[i] >= 2 && glazing.uv[i] <= 3)
  for (let i = 2; i < structure.p.length; i += 3) assert.ok(structure.p[i] >= 0 && structure.p[i] < 0.25)
  const cut = draw(false)
  assert.equal(cut.paintedPlaster.p.length, 18)
  assert.equal(cut.structure.p.length + cut.glazing.p.length, 0)
  assert.equal(surveyFinish({}), undefined)
})
