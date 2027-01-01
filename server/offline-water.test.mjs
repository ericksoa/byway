import { test } from 'node:test'
import assert from 'node:assert/strict'
import { offlineWater } from '../src/offline-water.js'
import { projection } from '../src/geography.js'

test('a shared coast packet makes a single sea cutout and preserves its island and separate inland water', () => {
  const city = { ...projection(36, -121), water: [], seas: new Set(), islands: [] }
  const ring = (w, s, e, n) =>
    [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
    ].map(([x, z]) => city.unproject(x, z).reverse())
  const layer = {
    offlineWater: {
      key: '12/671/1608',
      sea: [ring(-3000, -3000, 3000, 3000)],
      inland: [ring(20, 30, 50, 65), ring(3600, 3900, 4100, 4200)],
      islands: [ring(-200, -200, 200, 200)],
    },
  }
  for (let pass = 0; pass < 2; pass++) {
    assert.equal(offlineWater(city, [layer, structuredClone(layer)]), city)
    assert.equal(city.ocean, true)
    assert.equal(city.water.length, 2)
    assert.equal(city.seas.size, 1)
    assert.ok(city.seas.has(city.water[0]))
    assert.ok(!city.seas.has(city.water[1]))
    assert.equal(city.islands.length, 1)
    assert.ok(Math.abs(city.islands[0][0][0] + 200) < 0.001)
    assert.ok(Math.abs(city.water[1][0][1] - 30) < 0.001)
  }
})

test('uncovered cells leave the live map intact', () => {
  const water = [
    [
      [1, 2],
      [2, 4],
      [3, 6],
    ],
  ]
  const city = { ...projection(35, -120), water, seas: new Set(water), ocean: true }
  offlineWater(city, [{ key: '16/0/1' }])
  assert.equal(city.water, water)
  assert.ok(city.seas.has(water[0]))
})
