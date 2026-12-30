import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routeBetween } from './routes.mjs'
import { signsFor } from './signs.mjs'
import { trackFor } from '../src/trip.js'
import { roadProfile } from '../src/profile.js'
import { projection } from '../src/geography.js'
import { roadPoints, pos, shoulderClearance } from '../src/roadway.js'

function profileFor(route, events) {
  const track = trackFor(route),
    profile = roadProfile(route, track)
  const [lon, lat] = track.point(0)
  profile.setMap(null, projection(lat, lon).project)
  profile.events(events)
  return { track, profile }
}
function checkMotion(profile, from, to) {
  let old = profile.pose(from),
    velocity
  for (let i = 1; i <= (to - from) * 10; i++) {
    const d = from + i * 0.1
    const now = profile.pose(d)
    const dx = now.x - old.x,
      dz = now.z - old.z
    // Compare wrapped angles, including turns through due south.
    const yaw = Math.atan2(Math.sin(now.dir - old.dir), Math.cos(now.dir - old.dir))
    assert.ok(Math.hypot(dx, dz) < 0.135, 'lateral jump near ' + d)
    assert.ok(Math.abs(now.half - old.half) < 0.04, 'abrupt lane width near ' + d)
    assert.ok(Math.abs(yaw) < 0.023, 'abrupt turn near ' + d)
    if (velocity) {
      assert.ok(Math.hypot(dx - velocity.dx, dz - velocity.dz) < 0.015, 'pose kink near ' + d)
      assert.ok(Math.abs(yaw - velocity.yaw) < 0.001, 'steering kink near ' + d)
    }
    velocity = { dx, dz, yaw }
    old = now
  }
}

test('unnamed street tapers and bends retain source vertices in both driving conventions', () => {
  const frame = projection(43, 2)
  const original = [
    [0, 0],
    [0, 51.71],
    [0, 87.25],
    [-46.17, 87.25],
    [-91.38, 87.25],
  ]
  for (const side of ['left', 'right']) {
    const route = {
      coordinates: original.map((p) => frame.unproject(...p).reverse()),
      distance: 178.63,
      drivingSides: [{ at: 0, side }],
      roads: [{ at: 0, name: '' }],
    }
    const rows = [
      { at: 0, until: 46.81, lanes: 2, oneway: false },
      { at: 46.81, until: 87.25, lanes: 4, oneway: true },
      { at: 87.25, until: 130.14, lanes: 3, oneway: true },
      { at: 130.14, until: 178.63, lanes: 1, oneway: true },
    ].map((row) => ({ ...row, type: 'road' }))
    const { track, profile } = profileFor(route, rows)
    profile.build(87.12)
    checkMotion(profile, 24.67, 166.21)
    assert.equal(Math.sign(profile.pose(12).offset), side === 'left' ? -1 : 1)
    const points = roadPoints(track, profile.sample, 87.12)
    for (const [x, z] of original) assert.ok(points.some((p) => Math.hypot(x - p.x, z - p.z) < 1e-5))
    // Both boundaries must advance along the road, even where a sharp
    // turn falls between two regular stations.
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i]
      for (const sign of [-1, 1]) {
        const [x, , z] = pos(a, sign * a.half),
          [u, , v] = pos(b, sign * b.half)
        for (const p of [a, b])
          assert.ok((u - x) * p.dz - (v - z) * p.dx > 0, 'inverted edge near ' + a.d)
      }
    }
  }
})

test('rebuilding, skipping forward or approaching from a ramp preserve the exact same pose', async () => {
  for (const [a, b, from, to] of [
    ['San Francisco', 'Oakland', 2120, 2270],
    ['Oakland', 'San Francisco', 13590, 13760],
    ['San Francisco', 'Monterey', 1600, 2140],
  ]) {
    const route = await routeBetween(a, b)
    const { profile } = profileFor(route, await signsFor(route.preset, route.reverse))
    profile.build(from)
    checkMotion(profile, from, to)
    const before = profile.pose(from + 67.21)
    profile.build(to)
    assert.deepEqual(profile.pose(from + 67.21), before)
    profile.build(from + 166)
    assert.deepEqual(profile.pose(from + 67.21), before)
  }
})

test('poles and guardrails cannot intrude into another roadway at a corner or underpass', () => {
  const p = { x: 0, z: 0, dx: 1, dz: 0, d: 0, half: 3, y: 0 }
  const crossing = (y) =>
    shoulderClearance([
      p,
      { ...p, z: -40, d: 40 },
      { ...p, x: -10, z: -1, d: 85, y, half: 2 },
      { ...p, x: 12, z: -1, d: 107, y, half: 2 },
    ])
  assert.equal(crossing(0)(p, 3), false)
  assert.equal(crossing(7)(p, 3), true)
  assert.equal(crossing(7)(p, 3.62, 0.26, 8), false)
  assert.equal(crossing(12)(p, 3.62, 0.26, 8), true)
})
