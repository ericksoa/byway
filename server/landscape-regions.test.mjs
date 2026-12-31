import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projection } from '../src/geography.js'
import { createClearance } from '../src/clearance.js'
import { climateClass, landscapeAt, landscapePatch } from '../src/landscape-regions.js'
import { vegetation } from '../src/vegetation.js'

const fresno = [-119.79, 36.73]
const seattle = [-122.34, 47.6]
const nyc = [-73.98, 40.74]

test('the historical grid distinguishes climates and elevation modifies only inferred profiles', () => {
  const examples = [
    [fresno, 6, 'US-CA'],
    [seattle, 9, 'US-WA'],
    [nyc, 14, 'US-NY'],
    [[-121.42, 47.41], 18, 'US-WA'],
    [[-60.03, -3.12], 1, 'BR'],
    [[-116.54, 33.83], 4, 'US-CA'],
    [[10.7, 59.9], 26, 'NO'],
  ]
  for (const [point, code, region] of examples) {
    assert.equal(climateClass(...point), code)
    assert.equal(landscapeAt(...point).region, region)
  }
  assert.equal(climateClass(180, -22), climateClass(-180, -22))
  assert.ok(landscapeAt(...fresno).dry > landscapeAt(...seattle).dry + 0.5)
  assert.ok(landscapeAt(...nyc).pine < landscapeAt(...seattle).pine - 0.5)
  assert.ok(landscapeAt(...fresno, 1800).pine > landscapeAt(...fresno, 100).pine)
  assert.ok(landscapeAt(...nyc, 3300).density < landscapeAt(...nyc, 300).density)
  const here = projection(...nyc.toReversed()),
    next = projection(40.738, -73.981)
  const sample = (frame) => landscapePatch(frame, 0, 0).at(...frame.project(...nyc.toReversed()), 14)
  assert.deepEqual(sample(here), sample(next))
})

function rendered([lon, lat], trees = [], woodland = true) {
  const city = { ...projection(lat, lon), trees, woods: woodland ? [[]] : [], ground: () => 30 }
  const road = [-38, 38].map((z) => ({ x: 0, z, y: 30, dx: 1, dz: 0, half: 5 }))
  const surface = {
    ground: city.ground,
    type: (x, z) => (Math.abs(x) < 38 && Math.abs(z) < 38 ? (woodland ? 3 : 1) : 0),
    blocked: () => false,
    closest: (_, z) => ({ x: 0, z, y: 30, half: 5 }),
  }
  const stats = { dry: 0, tufts: 0, branches: 0, top: 0 }
  vegetation(
    {
      add({ material, geometry }) {
        const { position, uv } = geometry.attributes
        if (material === 'boughs') stats.branches = position.count
        for (let i = 0; i < position.count; i++) {
          if (material === 'verge') {
            stats.tufts++
            if (Math.floor(uv.getX(i) * 4) === 1) stats.dry++
          }
          if (material === 'bark' || material === 'canopies' || material === 'broadleaf') {
            assert.ok(Math.abs(position.getX(i)) > 5, 'vegetation in road')
            stats.top = Math.max(stats.top, position.getY(i) - 30)
          }
        }
      },
    },
    city,
    0,
    0,
    createClearance(road, city),
    surface,
  )
  return stats
}

test('a common forest mask produces regional canopy and ground cover and keeps the roadway clear', () => {
  const dry = rendered(fresno),
    wet = rendered(seattle),
    east = rendered(nyc)
  assert.ok(dry.dry / dry.tufts > wet.dry / wet.tufts + 0.18)
  assert.ok(wet.branches > east.branches * 2)
  assert.ok(wet.top > dry.top + 10)
  assert.equal(rendered(seattle, [], false).top, 0)
})

test('a measured conifer retains its shape and height even in an arid neighborhood', () => {
  const trees = [{ x: 22, z: 1, shape: 2, height: 35.4 }]
  const dry = rendered(fresno, trees, false),
    wet = rendered(seattle, trees, false)
  assert.ok(dry.branches > 0)
  assert.ok(Math.abs(dry.top - 35.4) < 0.3)
  assert.deepEqual(dry, wet)
})
