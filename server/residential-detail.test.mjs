import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Batch, polygon } from '../src/batch.js'
import { detailBatches } from '../src/architecture.js'
import { drawHouse } from '../src/houses.js'
import { drawTerrace } from '../src/terraces.js'
import { addYards, streetConnection } from '../src/yards.js'

const road = { x: -50, z: -14, dx: 1, dz: 0, len: 100, width: 6 }
const garden = {
  ground: () => 0,
  type: () => 4,
  blocked: () => false,
  closest: () => undefined,
  landscape: { at: () => ({ density: 0.75, height: 13, dry: 0.1, pine: 0.7 }) },
}
const ranch = [
  [0, 0],
  [13, 0],
  [13, 10],
  [0, 10],
]

function model({
  outline = ranch,
  front = 0,
  top = 5,
  seed = 23,
  sf = false,
  distance = 48,
  grade = () => 0,
  major = false,
  roofMaterial,
  material,
  elevation = 0,
} = {}) {
  const { materials } = detailBatches(Batch, {})
  materials.roofSlates = new Batch()
  materials.paintedPlaster = new Batch()
  const roofs = new Batch(),
    edges = new Batch()
  const street = { edge: front, dist: 14, nx: 0, nz: -1, road: { ...road, major } }
  const style = sf ? 'san-francisco' : 'pacific-northwest'
  const grounds = outline.map(([x, z]) => elevation + grade(x, z))
  const bottom = Math.min(...grounds) - 1.3
  const draw = sf ? drawTerrace : drawHouse
  const entries = draw({
    b: { outline, roofColor: '#00ff00', roofMaterial, material },
    meta: {},
    grounds,
    bottom,
    base: elevation,
    top: elevation + top,
    seed,
    front,
    style,
    street,
    materials,
    roofs,
    edges,
    polygon,
    distance,
  })
  const batches = [roofs, edges, ...Object.values(materials)]
  let triangles = 0
  for (const b of batches) {
    triangles += b.p.length / 9
    assert.ok(b.p.every(Number.isFinite) && b.c.every(Number.isFinite) && b.uv.every(Number.isFinite))
    const maxX = Math.max(...outline.map((v) => v[0]))
    const maxZ = Math.max(...outline.map((v) => v[1]))
    for (let i = 1; i < b.p.length; i += 3) {
      const x = b.p[i - 1],
        y = b.p[i],
        z = b.p[i + 1]
      assert.ok(y >= bottom - 1e-6 && y <= elevation + top + 1e-6)
      assert.ok(x >= -1.1 && x <= maxX + 1.1 && z >= -1.1 && z <= maxZ + 1.1)
    }
  }
  assert.deepEqual(roofs.c.slice(0, 3), [0, 1, 0])
  return {
    entries,
    roofs,
    materials,
    triangles,
    lot: { ...entries, kind: sf ? 'terrace' : 'house', x: 6, z: 5, street, style, outline, seed },
  }
}

test('a low Northwest ranch fits a covered entrance and a beveled double garage inside its roof envelope', () => {
  const { entries, roofs, materials, triangles } = model()
  assert.ok(entries.garage.width > 4.5)
  assert.ok(roofs.p.some((z, i) => i % 3 === 2 && z < -1 && roofs.p[i - 1] > entries.door.y + 2.2))
  const wall = materials.structure.p
  let bevels = 0
  for (let i = 0; i < wall.length; i += 9) {
    const [x, y, z, , , a, , , b] = wall.slice(i, i + 9)
    if (
      Math.abs(x - entries.garage.x) < entries.garage.width / 2 &&
      y > 0.15 &&
      y < 1.64 &&
      Math.max(z, a, b) < -0.05 &&
      Math.min(z, a, b) > -0.1 &&
      Math.max(z, a, b) - Math.min(z, a, b) > 0.03
    )
      bevels++
  }
  assert.ok(bevels > 30)
  const far = model({ distance: 290 })
  assert.deepEqual(far.entries, entries)
  assert.ok(far.triangles < triangles / 2)
  assert.equal(model({ major: true }).entries.garage, undefined)
})

test('roof courses keep measured scale along gables and hips while preserving supplied roof colours', () => {
  for (const seed of [5, 23]) {
    const { p, uv, c } = model({ seed }).materials.roofSlates
    assert.ok(p.length > 0)
    assert.deepEqual(c.slice(0, 3), [0, 1, 0])
    for (let tri = 0; tri < p.length / 3; tri += 3) {
      for (let j = 0; j < 3; j++) {
        const a = tri + j,
          b = tri + ((j + 1) % 3)
        const dy = p[3 * a + 1] - p[3 * b + 1]
        const d = Math.hypot(p[3 * a] - p[3 * b], dy, p[3 * a + 2] - p[3 * b + 2])
        const dv = uv[2 * a + 1] - uv[2 * b + 1]
        assert.ok(Math.abs(d - 3 * Math.hypot(uv[2 * a] - uv[2 * b], dv)) < 1e-6)
        if (Math.abs(dy) < 1e-6) assert.ok(Math.abs(dv) < 1e-6)
      }
    }
  }
  assert.equal(model({ roofMaterial: 'metal' }).materials.roofSlates.p.length, 0)
})

test('a forward garage wing can have a different wall and grade from the front door', () => {
  const outline = [
    [0, 0],
    [6, 0],
    [6, 2],
    [15, 2],
    [15, 11],
    [0, 11],
  ]
  const { entries } = model({ outline, front: 2, grade: (x, z) => 0.018 * x + 0.04 * z })
  assert.equal(entries.garage.edge, 0)
  assert.equal(entries.garage.z, 0)
  assert.equal(entries.door.edge, 2)
  assert.equal(entries.door.z, 2)
  assert.ok(entries.garage.y > (entries.garage.x + entries.garage.width / 2) * 0.018)
})

test('a hillside row house has one street entrance and two stacked bays in either winding', () => {
  const home = [
    [0, 0],
    [7.63, 0],
    [7.63, 19],
    [0, 19],
  ]
  for (const [outline, front] of [
    [home, 0],
    [home.toReversed(), 2],
  ]) {
    const fit = { outline, front, seed: 7, top: 10, sf: true, grade: (x, z) => x * 0.052 + z * 0.087 }
    const { entries, materials, triangles, lot } = model(fit)
    assert.equal(entries.door.edge, front)
    assert.ok(materials.paintedPlaster.p.length)
    assert.equal(model({ ...fit, material: 'brick' }).materials.paintedPlaster.p.length, 0)
    assert.equal(entries.garage.nz, -1)
    const ground = entries.garage.x * 0.052 - 0.32
    assert.ok(Math.abs(entries.garage.ground - ground) < 1e-6)
    assert.ok(entries.garage.y - ground < 0.17)
    const glass = materials.glazing.p
    const panes = []
    for (let i = 0; i < glass.length; i += 18)
      if (glass[i + 2] < -0.6 && glass[i + 5] < -0.6) panes.push([glass[i], glass[i + 1], glass[i + 2]])
    assert.equal(panes.length, 2)
    assert.equal(panes[0][0], panes[1][0])
    assert.ok(panes[1][1] - panes[0][1] > 3)
    const far = model({ ...fit, distance: 290 })
    assert.deepEqual(far.entries, entries)
    assert.ok(far.triangles < triangles / 2)
    const yards = addYards({ add() {} }, [lot], garden, [], 0, 0, { point: () => false })
    assert.equal(yards.paths.length, 2)
    assert.equal(model({ ...fit, grade: (x) => 0.21 * x }).entries.garage, undefined)
  }
})

test('both shoulders of a flared driveway follow the sloping sidewalk and reject obstructions', () => {
  const entry = { x: 0, y: 0.13, z: 0, ground: 0, nx: 0.28, nz: -0.96, width: 4.86 }
  const p = { x: 0, z: -14, dx: 0, dz: 1, half: 3, d: 14, y: 0.43, grade: 0.08 }
  const surface = { ...garden, closest: () => p }
  const { vertices } = streetConnection(entry, road, surface, [], true)
  const [[a, , b], [c, , d]] = vertices[0]
  assert.ok(Math.abs((c - a) * entry.nx + (d - b) * entry.nz) < 1e-6)
  for (const [x, y, z] of vertices.at(-1)) {
    assert.ok(Math.abs(x) > entry.width / 2 + 0.32)
    assert.ok(Math.abs(y - (p.y + 0.15 + x * p.grade)) < 1e-6)
    assert.equal(z, -8.5)
  }
  const blocked = (x, z) => Math.abs(x) > 2.58 && z < -7.4
  assert.equal(streetConnection(entry, road, { ...surface, blocked }, [], true), undefined)
})

test('foundation plants use clear garden ground and leave doors, driveways and existing hardscape clear', () => {
  const { lot } = model()
  const yards = (surface, point = () => false) =>
    addYards({ add() {} }, [lot], surface, [], 0, 0, { point })
  const { sprays, nearPath } = yards(garden)
  assert.ok(sprays.length)
  for (const {
    foot: [x, y, z],
  } of sprays) {
    assert.ok(y <= garden.ground(x, z))
    assert.equal(nearPath(x, z, 0.85), false)
  }
  assert.equal(yards({ ...garden, type: () => -1 }).sprays.length, 0)
  assert.equal(yards({ ...garden, blocked: () => true }).sprays.length, 0)
  assert.equal(yards(garden, () => true).sprays.length, 0)
})

test('attached garages mix glazed carriage doors, wide or narrow panels, and solid timber', () => {
  const lights = new Set()
  for (let seed = 1; seed <= 42; seed++) {
    const { entries, materials } = model({
      outline: [
        [0, 0],
        [7.6, 0],
        [7.6, 16],
        [0, 16],
      ],
      top: 9,
      elevation: 42,
      sf: true,
      seed,
    })
    if (!entries.garage) continue
    const { x, width } = entries.garage
    const panes = materials.glazing.p
    let n = 0
    for (let i = 0; i < panes.length; i += 18)
      if (
        panes[i + 2] < 0 &&
        panes[i + 1] < entries.garage.y + 2.2 &&
        Math.abs(panes[i] - x) < width / 2
      )
        n++
    lights.add(n)
  }
  assert.deepEqual(lights, new Set([0, 2, 4]))
})

test('raised driveway edges slope back to terrain without tall vertical strips above the pavement', () => {
  const garage = { x: 0, z: 0, nx: 0, nz: -1, y: 0.52, ground: 0.31, width: 3.02 }
  const { lot } = model()
  const parts = []
  const ground = (x, z) => 0.063 * x + 0.018 * z
  const surface = { ...garden, ground }
  const yards = addYards(
    {
      add(part) {
        parts.push(part)
      },
    },
    [{ ...lot, door: null, garage }],
    surface,
    [],
    0,
    0,
    { point: () => false },
  )
  assert.equal(yards.paths.length, 1)
  const { position, normal } = parts[0].geometry.attributes
  let sloped = 0
  for (let i = 0; i < position.count; i += 3) {
    const relative = [i, i + 1, i + 2].map(
      (k) => position.getY(k) - ground(position.getX(k), position.getZ(k)),
    )
    if (Math.max(...relative) < 0.15 || Math.min(...relative) > 0.036) continue
    assert.ok(Math.abs(normal.getY(i)) > 0.1)
    sloped++
  }
  assert.ok(sloped >= 4)
})

test('a service lane with a missing sidewalk has a closed apron anchored to the rendered ground', () => {
  const { lot } = model()
  const garage = { x: 0, z: 0, nx: 0, nz: -1, y: 0.5, ground: 0.38, width: 3.1 }
  const p = {
    x: 0,
    z: -14,
    dx: 0,
    dz: 1,
    half: 2.9,
    d: 14,
    y: 0.34,
    grade: 0.08,
    row: { highway: 'service' },
  }
  const ground = (x, z) => 0.06 * x + 0.009 * z
  const parts = []
  const result = addYards(
    {
      add(m) {
        parts.push(m)
      },
    },
    [{ ...lot, door: null, garage }],
    { ...garden, ground, closest: () => p },
    [{ ...p, x: -4, y: p.y - 4 * p.grade }, p, { ...p, x: 4, y: p.y + 4 * p.grade }],
    0,
    0,
    { point: () => false },
  )
  const end = result.paths[0].vertices.at(-2)
  const lip = result.paths[0].vertices.at(-1)
  for (const [x, y, z] of lip) {
    assert.ok(z > p.z + p.half && z < p.z + p.half + 0.05)
    assert.ok(y < p.y + p.grade * x)
  }
  for (const [x, y, z] of end) {
    assert.ok(z > p.z + p.half + 0.5 && z < p.z + p.half + 1)
    assert.ok(Math.abs(y - ground(x, z)) < 0.1)
  }
  // At the mouth the concrete extends below both shoulders, even if
  // the adjacent sidewalk turns away and the supporting soil drops.
  const { position } = parts[0].geometry.attributes
  for (const [x, , z] of lip)
    assert.ok(
      position.array.some(
        (u, i) =>
          i % 3 === 0 &&
          Math.abs(x - u) < 1e-5 &&
          Math.abs(z - position.array[i + 2]) < 1e-5 &&
          position.array[i + 1] < ground(x, z) - 0.1,
      ),
    )
})
