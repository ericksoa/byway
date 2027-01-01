import test from 'node:test'
import assert from 'node:assert/strict'
import { neighborhood, houseStyle, zoneType } from '../src/neighborhood.js'
import { projection } from '../src/geography.js'
import { districtRoads } from '../src/district-mesh.js'
import { clipLine, additionalRoads } from '../src/visible-roads.js'
import { streetConnection } from '../src/yards.js'
import { unmarkedStreet } from '../src/roadway.js'

const square = (x, z, w = 12, h = 10) => [
  [x, z],
  [x + w, z],
  [x + w, z + h],
  [x, z + h],
]
function block(zone = 'residential', count = 1, spacing = 18) {
  const buildings = Array.from({ length: count }, (_, i) => ({
    id: 'tile-' + i,
    outline: square(i * spacing - 6, -5),
    height: 5,
    base: 0,
  }))
  return {
    buildings,
    landUses: zone ? [{ type: zone, rings: [square(-140, -140, 280, 280)] }] : [],
    roads: [
      {
        line: [
          [-240, 18],
          [240, 18],
        ],
        width: 6,
        class: 'minor',
      },
    ],
    ...projection(45.5, -122.5),
  }
}
test('the same footprint takes its use from the block, unless direct evidence takes priority', () => {
  for (const [zone, kind] of [
    ['residential', 'house'],
    ['retail', 'retail'],
    ['industrial', 'industrial'],
    ['commercial', 'commercial'],
  ]) {
    const c = block(zone),
      b = c.buildings[0],
      decide = neighborhood(c, null, 0, 0)
    assert.equal(decide(b).kind, kind)
    assert.equal(decide(b, { use: 'apartments' }).kind, 'apartments')
    assert.equal(decide(b, { use: 'house' }).kind, 'house')
    assert.equal(decide(b, { use: 'garage' }).kind, 'auxiliary')
    assert.equal(decide(b, { use: 'school' }), undefined)
    assert.equal(decide(b, { photos: {} }), undefined)
    assert.equal(decide(b, null, [{ name: 'Store', category: 'bakery' }]).kind, 'retail')
    assert.equal(decide(b, null, [{ address: '42', name: '' }]).kind, kind)
    assert.equal(decide(b).front, 2)
  }
  assert.equal(zoneType({ class: 'school' }), 'protected')
  assert.equal(houseStyle(-122.5, 45.5), 'pacific-northwest')
  assert.equal(houseStyle(139.71, 35.68), 'east-asia')
  assert.equal(houseStyle(151.2, -33.8), 'oceania')
})
test('small zones, holes, shared walls, clusters and low-confidence fallbacks remain distinct', () => {
  const c = block(),
    b = c.buildings[0]
  c.landUses.push({ type: 'protected', rings: [square(-10, -10, 20, 20)] })
  assert.equal(neighborhood(c, null, 0, 0)(b), undefined)
  c.landUses[1].rings.push(square(-3, -3, 6, 6))
  assert.equal(neighborhood(c, null, 0, 0)(b).kind, 'house')
  const terrace = block('residential', 2, 12)
  assert.equal(neighborhood(terrace, null, 0, 0)(terrace.buildings[0]).kind, 'terrace')
  const empty = block(null)
  assert.equal(neighborhood(empty, null, 0, 0)(empty.buildings[0]), undefined)
  const cluster = block(null, 5, 15)
  const classify = neighborhood(cluster, null, 0, 0)
  assert.equal(classify(cluster.buildings[1]).reason, 'neighbors')
  assert.equal(
    classify(cluster.buildings[1]).front,
    neighborhood(cluster, null, 140, 8)(cluster.buildings[1]).front,
  )
  cluster.roads[0].class = 'motorway'
  assert.equal(neighborhood(cluster, null, 0, 0)(cluster.buildings[1]), undefined)
})
test('long roads with both endpoints offscreen retain both shoulders over a cross slope; tunnels stay buried', () => {
  const main = {
    line: [
      [-1500, 0],
      [1500, 0],
    ],
    width: 7,
  }
  const path = {
    line: [
      [2, -700],
      [2, 700],
    ],
    width: 1.6,
    path: true,
  }
  const tunnel = { ...main, brunnel: 'tunnel' }
  assert.deepEqual(clipLine(...main.line, 0, 0, 300), [
    [-300, 0],
    [300, 0],
  ])
  const ground = (x, z) => 0.08 * x + 0.21 * z
  const s = districtRoads({ roads: [main, path, tunnel], ground }, { x: 0, z: 0 }, [], () => {}, {
    ground,
  })
  assert.equal(s.segments, 2)
  for (const mesh of [s, s.paths]) {
    assert.ok(mesh.p.length > 0)
    for (let i = 0; i < mesh.p.length; i += 3)
      assert.ok(mesh.p[i + 1] > ground(mesh.p[i], mesh.p[i + 2]))
  }
  const extra = additionalRoads(
    [main],
    [
      main,
      path,
      tunnel,
      {
        line: [
          [3, -90],
          [3, 90],
        ],
        width: 4,
      },
    ],
    0,
    0,
    100,
  )
  assert.equal(extra.length, 2)
})
test('no inferred driveway over traffic, waterways or other structures; markings respect explicit road data', () => {
  const e = { x: 0, z: 14, ground: 0, y: 0.1, nx: 0, nz: -1, width: 3 }
  const r = { x: -50, z: 0, dx: 1, dz: 0, len: 100, width: 6 }
  const p = { x: 0, z: 0, dx: 0, dz: 1, half: 3, d: 10, y: 0, grade: 0, lanes: 2 }
  const surface = { ground: () => 0, type: () => 4, blocked: () => false, closest: () => p }
  const fit = streetConnection(e, r, surface, [], true)
  assert.ok(fit.vertices.flat().every(([x, y, z]) => z >= p.half + 2.48 && Number.isFinite(x + y)))
  assert.equal(streetConnection(e, r, { ...surface, blocked: () => true }, [], true), undefined)
  assert.equal(streetConnection(e, r, { ...surface, type: () => 0 }, [], true), undefined)
  assert.equal(unmarkedStreet({ highway: 'residential' }, p), true)
  assert.equal(unmarkedStreet({ highway: 'residential', markings: 'yes' }, p), false)
  assert.equal(unmarkedStreet({ highway: 'secondary' }, p), false)
  p.freeway = true
  assert.equal(streetConnection(e, r, surface, [], true), undefined)
})
