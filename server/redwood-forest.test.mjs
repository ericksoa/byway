import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Batch } from '../src/batch.js'
import { treeForm, canopyLimit, forest } from '../src/coastal-plants.js'
import { fern, flutedStem } from '../src/redwood-grove.js'
import { richardsonGrove } from '../src/richardson-grove.js'
import { crown, vegetation } from '../src/vegetation.js'
import { trackFor } from '../src/trip.js'
import { loadNeighborhood } from '../src/geography.js'
import { districtSurvey, installSurvey } from '../src/district-survey.js'
import { corridors } from './corridor-atlas.mjs'

test('large redwoods keep the observed canopy top, slope contact and root clearance through both detail levels', () => {
  const height = 54,
    seed = 0.82
  const stand = treeForm(forest.complexRedwood, height, seed)
  assert.ok(stand.redwood && stand.complex)
  assert.ok(stand.bole > 2 * treeForm(forest.secondRedwood, height, seed).bole)
  assert.equal(treeForm(forest.complexRedwood, 6, seed).redwood, undefined)
  assert.equal(canopyLimit(forest.complexRedwood), 100)
  assert.equal(canopyLimit(forest.oak), 64)
  assert.equal(canopyLimit(), 39)
  const ground = (x, z) => 10 + 0.6 * x - 0.3 * z
  const tree = { u: 0, v: 0, y: ground(0, 0), height, stand, seed }
  for (const near of [true, false]) {
    const trunk = new Batch()
    flutedStem(trunk, tree, near, ground)
    let contacts = 0
    for (let i = 0; i < trunk.p.length; i += 3) {
      const [x, y, z] = trunk.p.slice(i, i + 3)
      if (y <= 10) {
        assert.ok(y < ground(x, z))
        contacts++
      }
      assert.ok(Math.hypot(x, z) < stand.bole * 1.66 + 0.085)
    }
    assert.ok(contacts > 0)
    const cap = new Batch()
    crown(cap, 0, 10, 0, height, stand.radius, false, seed, near, true)
    assert.equal(Math.max(...cap.p.filter((_, i) => i % 3 === 1)), 10 + height)
  }
  const fronds = new Batch()
  fern(fronds, 0, 10, 0, 0.9, seed, true)
  assert.ok(Math.min(...fronds.p.filter((_, i) => i % 3 === 1)) < 10)
  assert.ok(Math.max(...fronds.p.filter((_, i) => i % 3 === 1)) > 10.55)
  assert.ok(fronds.uv.every((v, i) => (i % 2 ? v > 0 && v < 0.5 : v > 0.5 && v < 1)))
})

test('root margin can veto a wide profile stem even where an ordinary trunk fits', () => {
  const city = {
    trees: [
      {
        x: 0,
        z: 0,
        height: 38,
        inferred: true,
        canopy: true,
        community: forest.complexRedwood,
        bole: 2,
      },
    ],
  }
  const surface = {
    landscape: { dry: 0 },
    type: () => 3,
    blocked: () => false,
    ground: () => 0,
    closest: () => undefined,
  }
  const objects = []
  const clearance = { point: (x, z, y, margin) => margin >= 3 }
  vegetation({ add: (o) => objects.push(o) }, city, 0, 0, clearance, surface)
  assert.equal(objects.length, 0)
  clearance.point = () => false
  vegetation({ add: (o) => objects.push(o) }, city, 0, 0, clearance, surface)
  assert.ok(objects.some((o) => o.material === 'bark'))
})

test('a road reference alone cannot plant a grove or displace a mapped tree', () => {
  const layers = [
    {
      offlineRoads: [
        [
          965697081,
          0,
          [
            [0, 40.0202266],
            [0, 40.0212266],
          ],
        ],
      ],
    },
  ]
  const project = ([x, y]) => [x, (40.0212266 - y) * 111320]
  const peaks = [{ x: -12, z: 8, height: 34, inferred: true, canopy: true, community: forest.redwood }]
  assert.equal(richardsonGrove(layers, project, []), 0)
  assert.equal(richardsonGrove(layers, project, [{ ...peaks[0], community: forest.grass }]), 0)
  const explicit = { x: -12, z: 8, inferred: false, height: 9, source: 'n123' }
  const mixed = [explicit, ...peaks]
  richardsonGrove(layers, project, mixed)
  assert.ok(mixed.includes(explicit))
  assert.ok(!mixed.some((t) => t.source === 'richardson-profile' && Math.hypot(t.x + 12, t.z - 8) < 6))
  assert.ok(richardsonGrove(layers, project, peaks) > 0)
})

test('offline US 101 supplies the Richardson profile and Avenue packets distinguish Founders from younger stands', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!String(url).startsWith('/')) throw Error('offline')
    return new Response(await readFile('public' + url))
  })
  async function at(route, metres) {
    const [lon, lat] = trackFor(corridors.find((c) => c.corridor === route)).point(metres)
    const layers = await districtSurvey(lat, lon)
    const base = await loadNeighborhood(lat, lon, layers)
    const { city } = installSurvey(base, new Map(), layers, lat, lon, { publicFeatures: [] })
    return city.trees.filter((t) => Math.hypot(t.x, t.z) < 85)
  }
  const rich = await at('redwood-highway', 313410)
  const fitted = rich.filter((t) => t.source === 'richardson-profile')
  assert.ok(fitted.length >= 10)
  assert.ok(fitted.every((t) => t.inferred && t.canopy && t.height >= 22 && t.bole > 0))
  const founders = await at('redwood-avenue', 369020)
  const younger = await at('redwood-avenue', 382330)
  assert.ok(founders.filter((t) => t.community === forest.complexRedwood).length > 15)
  assert.ok(younger.filter((t) => t.community === forest.secondRedwood).length > 15)
  assert.ok(!founders.concat(younger).some((t) => t.source === 'richardson-profile'))
})
