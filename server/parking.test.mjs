import test from 'node:test'
import assert from 'node:assert/strict'
import { parkingFlags } from './parking.mjs'
import { parkingPlan, parkingWidth } from '../src/parking.js'
import { shoulderClearance } from '../src/roadway.js'
import { vehicleBody } from '../src/car.js'

function area(flags = [1, 1], oneway = false) {
  const city = { buildings: [], roads: [], trees: [], ground: () => 0 }
  const row = { id: 0, highway: 'secondary', name: 'Test Street', dir: 'forward', parking: flags }
  const sample = (d) => ({
    x: 0,
    z: -d,
    d,
    y: 0,
    dir: 0,
    dx: 1,
    dz: 0,
    half: 4,
    grade: 0,
    row,
    direction: 1,
    oneway,
  })
  const points = Array.from({ length: 61 }, (_, i) => sample(i * 2))
  return { city, row, sample, points, clear: shoulderClearance(points), d: 0 }
}
test('only evidenced parallel curbs admit parking and mapped restrictions win', () => {
  assert.equal(parkingPlan(area([])).length, 0)
  assert.deepEqual(parkingFlags({ 'parking:lane:both': 'parallel', 'cycleway:right': 'lane' }), [1, -1])
  assert.deepEqual(
    parkingFlags({ 'parking:both:orientation': 'parallel', 'parking:left:restriction': 'no_stopping' }),
    [-1, 1],
  )
  assert.deepEqual(
    parkingFlags({ 'parking:right:orientation': 'diagonal', 'busway:left': 'lane' }),
    [-1, -1],
  )
  const reversed = area([1, -1])
  reversed.row.dir = 'backward'
  const slots = parkingPlan(reversed)
  assert.ok(slots.length)
  assert.ok(slots.every((s) => s.side === 1))
})
test('actual body dimensions stay between driving lane and curb on one- and two-way streets', () => {
  const limits = new Map()
  for (const oneway of [false, true]) {
    const spots = parkingPlan(area([1, 1], oneway))
    assert.ok(spots.length > 3)
    for (const s of spots) {
      if (!limits.has(s.kind)) {
        const g = vehicleBody(s.kind)
        g.computeBoundingBox()
        limits.set(s.kind, g.boundingBox)
        g.dispose()
      }
      const b = limits.get(s.kind)
      const w = Math.max(-b.min.x, b.max.x)
      assert.ok(Math.abs(s.x) - w > 4)
      for (const d of [b.min.z, b.max.z])
        assert.ok(Math.abs(s.x) + w < 4 + parkingWidth(spots, s.d + d, s.side))
      assert.equal(s.yaw, oneway || s.side === 1 ? 0 : Math.PI)
    }
  }
})
test('crossings, driveways, tight corners, buildings and occupied shoulders stay clear', () => {
  const input = area([0, 1])
  input.city.roads = [
    {
      line: [
        [0, -18],
        [12, -18],
      ],
      width: 4,
    },
  ]
  input.city.buildings = [
    {
      outline: [
        [6, -42],
        [11, -42],
        [11, -34],
        [6, -34],
      ],
    },
  ]
  input.crossings = [{ at: 56, half: 2 }]
  input.furniture = [{ x: 6, z: -77, kind: 'hydrant' }]
  input.junctions = [{ at: 105, extent: 6 }]
  const slots = parkingPlan(input)
  assert.ok(
    slots.every(
      (s) =>
        s.d > 25 &&
        Math.abs(s.d - 38) > 7 &&
        Math.abs(s.d - 56) >= 12 &&
        Math.abs(s.d - 77) > 7 &&
        s.d <= 91,
    ),
  )
  assert.deepEqual(parkingPlan({ ...input, clear: () => false }), [])
  input.row.bridge = true
  assert.deepEqual(parkingPlan(input), [])
})
