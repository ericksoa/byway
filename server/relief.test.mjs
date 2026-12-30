import test from 'node:test'
import assert from 'node:assert/strict'
import { projection } from '../src/geography.js'
import { terrainOrigin, reliefMaps, outcrop } from '../src/relief.js'
import { Batch } from '../src/batch.js'

test('cliff sampling stays geographically aligned on changing map origins', () => {
  const maps = reliefMaps(() => null, 5)
  const target = [47.505, -122.16]
  const lookup = (city) => {
    terrainOrigin(maps, city)
    const [x, z] = city.project(...target)
    return [x * maps.shift.z + maps.shift.x, z + maps.shift.y]
  }
  const first = lookup(projection(47.5, -122.15))
  const second = lookup(projection(47.502, -122.152))
  for (const period of [90, 20, 2.7])
    for (const i of [0, 1]) {
      const turns = (second[i] - first[i]) / period
      assert.ok(Math.abs(turns - Math.round(turns)) < 1e-6)
    }
})

test('ledges stay within their radius and penetrate the sampled hillside', () => {
  const b = new Batch()
  const ground = (x, z) => 3 + 0.4 * x - 0.9 * z
  outcrop(b, 0, 3, 0, 0.4, -0.9, 0.76, 0.65, ground)
  const offsets = []
  for (let i = 0; i < b.p.length; i += 3) {
    const [x, y, z] = b.p.slice(i, i + 3)
    assert.ok(Math.hypot(x, z) <= 0.76)
    offsets.push(y - ground(x, z))
  }
  assert.ok(Math.min(...offsets) < 0 && Math.max(...offsets) > 0.3)
})
