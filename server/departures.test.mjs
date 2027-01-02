import test from 'node:test'
import assert from 'node:assert/strict'
import { selectedDrive, prependApproach } from './departures.mjs'
import { withCitySigns } from './route-cities.mjs'
import { trackFor } from '../src/trip.js'
import { corridors } from './corridor-atlas.mjs'

test('the two northbound itineraries with identical endpoints keep different paths and signs', () => {
  const main = selectedDrive('redwood-highway')
  const scenic = selectedDrive('redwood-avenue')
  assert.deepEqual(main.from, scenic.from)
  assert.deepEqual(main.to, scenic.to)
  assert.ok(scenic.distance - main.distance > 5400)
  assert.ok(!main.overlooks.some((s) => s.name === 'Williams Grove'))
  assert.ok(scenic.overlooks.some((s) => s.name === 'Williams Grove'))
  for (const r of [main, scenic]) {
    assert.equal(r.departure, undefined)
    assert.equal(r.from.name, 'Bay & Van Ness, San Francisco')
    assert.ok(r.guideTowns.length > 5)
    for (const stop of r.overlooks) assert.ok(stop.at < r.distance)
    assert.deepEqual(r.coordinates, corridors.find((c) => c.corridor === r.corridor).coordinates)
  }
  assert.throws(() => selectedDrive('missing'), /Unknown scenic drive/)
  assert.throws(() => selectedDrive(main.corridor, 'unlisted'), /Unknown departure/)
})

test('a local approach joins exactly once and shifts route references without changing the original', () => {
  const route = {
    coordinates: [
      [0, 0],
      [0.01, 0],
      [0.02, 0],
    ],
    distance: 2223.9,
    duration: 120,
    roads: [
      { at: 0, name: 'First' },
      { at: 400, name: 'Second' },
    ],
    drivingSides: [
      { at: 0, side: 'right' },
      { at: 2000, side: 'left' },
    ],
    exits: [{ at: 1500 }],
    overlooks: [{ at: 45 }],
  }
  const before = structuredClone(route)
  const link = {
    coordinates: [
      [-0.001, 0],
      [0, 0],
    ],
    street: 'First',
    duration: 18,
  }
  const joined = prependApproach(route, link)
  assert.equal(joined.from.name, 'Home')
  assert.equal(joined.distance, 2335.1)
  assert.equal(joined.duration, 138)
  assert.deepEqual(joined.coordinates, [[-0.001, 0], ...route.coordinates])
  assert.deepEqual(
    joined.roads.map((r) => r.at),
    [0, 511.2],
  )
  assert.deepEqual(
    joined.drivingSides.map((r) => r.at),
    [0, 2111.2],
  )
  assert.equal(joined.exits[0].at, 1611.2)
  assert.equal(joined.overlooks[0].at, 156.2)
  assert.deepEqual(
    prependApproach(route, { ...link, street: 'Side' }).roads.map((r) => r.at),
    [0, 111.2, 511.2],
  )
  assert.deepEqual(route, before)
  for (const coordinates of [
    null,
    [],
    [[0, 0]],
    [
      [0.001, 0],
      [0, 0.00001],
    ],
    [
      [0, 0],
      [0, 0],
    ],
    [
      [1, 0],
      [0, 0],
    ],
    [
      [NaN, 0],
      [0, 0],
    ],
  ])
    assert.throws(() => prependApproach(route, { coordinates }))
})
test('town projections and scenic stops follow distance rather than fixed offsets', () => {
  const route = selectedDrive('redwood-avenue')
  const [x, y] = route.coordinates[0]
  const shifted = withCitySigns(
    prependApproach(route, {
      coordinates: [
        [x, y - 0.001],
        [x, y],
      ],
    }),
  )
  const track = trackFor(shifted)
  for (const stop of shifted.overlooks) {
    const point = track.point(stop.at)
    assert.ok(Math.hypot(point[0] - stop.point[0], point[1] - stop.point[1]) < 0.000002)
  }
  assert.deepEqual(
    shifted.guideTowns.map((t) => t.name),
    route.guideTowns.map((t) => t.name),
  )
  for (const [i, t] of shifted.guideTowns.entries())
    assert.ok(Math.abs(t.at - route.guideTowns[i].at - 111.2) <= 1)
})
