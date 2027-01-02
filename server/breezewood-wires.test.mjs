import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh } from 'three'
import { breezewoodWires } from '../src/breezewood-wires.js'
import { createClearance } from '../src/clearance.js'
import { projection } from '../src/geography.js'
import { trackFor } from '../src/trip.js'
import field from '../data/districts/breezewood-wires.json' with { type: 'json' }
import west from '../data/corridors/breezewood.json' with { type: 'json' }
import east from '../data/corridors/breezewood-east.json' with { type: 'json' }

const city = { ...projection(...field.origin), ground: (x, z) => 398 + x * 0.02 - z * 0.003 }
const p = { x: 0, z: 0 }
test('the Lincoln Highway spans clear both directions of traffic on sloped terrain', () => {
  for (const [route, focus] of [
    [west, 1100],
    [east, 5041],
  ]) {
    const track = trackFor(route)
    const road = track.stations(focus - 460, focus + 460, 1).map((at) => {
      const [lon, lat] = track.point(at)
      const [x, z] = city.project(lat, lon)
      const a = (track.bearing(at, 3) * Math.PI) / 180
      return { x, z, y: city.ground(x, z), dx: Math.cos(a), dz: Math.sin(a), half: 10.8 }
    })
    const clear = createClearance(road, city)
    let cables = 0
    const group = {
      add({ geometry, material }) {
        assert.equal(clear.landmark(new Mesh(geometry)), false, material)
        const { position } = geometry.attributes
        assert.ok(position.array.every(Number.isFinite))
        if (material !== 'solid') return
        for (let i = 0; i < position.count; i++) {
          const x = position.getX(i),
            z = position.getZ(i)
          assert.ok(position.getY(i) - city.ground(x, z) > 6.3)
          if (x > 6 && x < 40 && z > 8 && z < 15) cables++
        }
      },
    }
    const stats = breezewoodWires(group, city, p, clear)
    assert.ok(stats.breezewoodSpans >= 11 && cables > 0)
  }
})
test('an omitted pole breaks adjacent spans and an obstructed crossing drops both wires', () => {
  const group = { add() {} }
  const draw = (point) => breezewoodWires(group, city, p, { point })
  assert.deepEqual(
    draw(() => false),
    { breezewoodPoles: 14, breezewoodSpans: 13 },
  )
  assert.equal(draw((x) => x === 83).breezewoodSpans, 11)
  assert.equal(draw((x, z) => x > 6 && x < 40 && z > 8 && z < 15).breezewoodSpans, 12)
  assert.equal(
    draw(() => true),
    undefined,
  )
  assert.equal(breezewoodWires(group, city, { x: 5000, z: 5000 }, { point: () => false }), undefined)
})
