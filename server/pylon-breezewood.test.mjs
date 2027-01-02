import assert from 'node:assert/strict'
import test from 'node:test'
import { breezewoodSigns } from '../src/breezewood-signs.js'
import { createClearance } from '../src/clearance.js'
import { projection } from '../src/geography.js'
import { trackFor } from '../src/trip.js'
import data from '../data/districts/breezewood-signs.json' with { type: 'json' }
import west from '../data/corridors/breezewood.json' with { type: 'json' }
import east from '../data/corridors/breezewood-east.json' with { type: 'json' }

const city = { ...projection(...data.origin), ground: () => 0 }
const p = { x: 0, z: 0 }
test('Breezewood sign artwork stays on the two distinct vertical faces and every site has supporting evidence', () => {
  for (const site of data.pylons) {
    const { x, z, kind } = site
    assert.ok(site.topReturns > 0 && data.photos[site.photo], kind)
    let inspected = false
    const project = { ...city, ground: (u, v) => (x === u && z === v ? 0 : NaN) }
    const stamp = {
      add({ geometry, material }) {
        const { position, normal, color } = geometry.attributes
        for (const attribute of [position, normal, color])
          assert.ok(attribute.array.every(Number.isFinite))
        if (material !== 'lightbox') return
        inspected = true
        const angle = (site.axis * Math.PI) / 180
        let front = 0,
          rear = 0
        for (let j = 0; j < position.count; j += 3) {
          const depth = (i) =>
            (position.getZ(i) - z) * Math.cos(angle) - (position.getX(i) - x) * Math.sin(angle)
          const d = depth(j)
          assert.ok(Math.abs(d) > 0.25 && Math.abs(d) < 0.5, kind)
          assert.ok(Math.abs(d - depth(j + 1)) < 0.001 && Math.abs(d - depth(j + 2)) < 0.001, kind)
          if (d > 0) front++
          else rear++
        }
        assert.ok(front > 30 && front === rear, kind)
      },
    }
    const result = breezewoodSigns(stamp, project, p, new Set(), { point: () => false })
    assert.equal(result.kinds.breezewoodPylons, 1)
    assert.ok(inspected && result.open(x, z), kind)
  }
})
test('the strip appears in both directions, leaves the car corridor clear and respects preexisting reservations', () => {
  const skip = new Set(['unrelated'])
  for (const [route, at] of [
    [west, 1120],
    [east, 5000],
  ]) {
    const track = trackFor(route)
    const cars = track.stations(at - 500, at + 500, 1).map((d) => {
      const a = (track.bearing(d, 4) * Math.PI) / 180
      const [lon, lat] = track.point(d),
        [x, z] = city.project(lat, lon)
      return { x, z, y: 0, dx: Math.cos(a), dz: Math.sin(a), half: 10.8 }
    })
    const clearance = createClearance(cars, city)
    const result = breezewoodSigns({ add() {} }, city, p, skip, clearance)
    assert.equal(result.kinds.breezewoodPylons, data.pylons.length)
    assert.deepEqual(result.skip, skip)
    for (const s of data.pylons)
      if (result.open(s.x, s.z)) assert.ok(!clearance.point(s.x, s.z, 0, 0.6, s.height))
  }
  const none = { add: () => assert.fail('Unexpected pylon geometry') }
  assert.equal(breezewoodSigns(none, city, p, skip, { point: () => true }), undefined)
  assert.equal(
    breezewoodSigns(none, { ...city, ...projection(36.5, -121.9) }, p, skip, { point: () => false }),
    undefined,
  )
})
