import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { eurekaOldTown } from '../src/eureka-old-town.js'
import { createClearance } from '../src/clearance.js'
import { trackFor } from '../src/trip.js'
import { projection } from '../src/geography.js'
import { districtSurvey } from '../src/district-survey.js'
import main from '../data/corridors/redwood-highway.json' with { type: 'json' }
import scenic from '../data/corridors/redwood-avenue.json' with { type: 'json' }

async function oldTown(t) {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!String(url).startsWith('/')) throw Error('offline')
    return new Response(await readFile('public' + url))
  })
  const [lon, lat] = main.coordinates.at(-1)
  const city = { ...projection(lat, lon), districtGrid: {}, ground: () => 6, buildings: [] }
  for (const row of await districtSurvey(lat, lon))
    for (const [id, ring] of row.buildings)
      city.buildings.push({ id, outline: ring.map(([x, y]) => city.project(y, x)), height: 15, base: 0 })
  return city
}

test('both Eureka approaches fit the mapped shop and corner turrets without occupying the lane', async (t) => {
  const city = await oldTown(t)
  for (const route of [main, scenic]) {
    const track = trackFor(route)
    const lane = track.stations(route.distance - 286, route.distance, 2).map((d) => {
      const [lon, lat] = track.point(d),
        [x, z] = city.project(lat, lon),
        angle = (track.bearing(d, 4) * Math.PI) / 180
      return { x, z, y: 6, dx: Math.cos(angle), dz: Math.sin(angle), half: 4 }
    })
    const parts = [],
      skip = new Set(),
      clearance = createClearance(lane, city)
    const result = eurekaOldTown({ add: (m) => parts.push(m) }, city, lane[50], skip, clearance)
    assert.deepEqual(result.kinds, { carsonBlock: 1, manyHandsGallery: 1, oldTownGazebo: 1 })
    assert.equal(skip.size, 0)
    assert.ok(result.skip.has('w1232266716') && result.skip.has('w238372120'))
    assert.ok(!result.skip.has('w238365962'))
    for (const { geometry } of parts) {
      const { position, color, uv } = geometry.attributes
      assert.ok(position.array.every(Number.isFinite))
      assert.equal(position.count, color.count)
      assert.equal(position.count, uv.count)
      for (let i = 0; i < position.count; i++) {
        const y = position.getY(i)
        if (y > 11.8) continue
        assert.equal(clearance.point(position.getX(i), position.getZ(i), y, 0, 0.05), false)
      }
    }
  }
})

test('a newer survey, reserved facade or blocked plaza prevents duplicate geometry', async (t) => {
  const city = await oldTown(t)
  city.buildings.find((b) => b.id === 'w1232266716').survey = {}
  const skip = new Set(['w238372125'])
  const parts = [],
    group = { add: (m) => parts.push(m) }
  const clearance = { intersects: () => false, point: () => true }
  assert.equal(eurekaOldTown(group, city, { x: 900, z: 0 }, skip, clearance), undefined)
  const result = eurekaOldTown(group, city, { x: 0, z: 0 }, skip, clearance)
  assert.deepEqual(result.kinds, {})
  assert.deepEqual(result.skip, skip)
  assert.equal(parts.length, 0)
})
