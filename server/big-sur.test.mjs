import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createClearance } from '../src/clearance.js'
import { Batch } from '../src/batch.js'
import { roadProfile } from '../src/profile.js'
import { trackFor } from '../src/trip.js'
import { bixbyWay, bixbyHeight, bixbyStation, bixbyBridge, bixbyCreek } from '../src/big-sur.js'

const project = (lat, lon) => [(lon + 121.90197) * 89637, (36.37147 - lat) * 111320]
function passage(route, reverse) {
  const i = route.roads.findIndex((r) => r.name === 'Bixby Creek Bridge')
  const start = route.roads[i].at,
    end = route.roads[i + 1].at
  const at = reverse ? route.distance - end : start,
    until = reverse ? route.distance - start : end
  const trip = reverse
    ? {
        ...route,
        roads: [{ at, name: 'Bixby Creek Bridge' }],
        coordinates: route.coordinates.slice().reverse(),
      }
    : route
  const track = trackFor(trip)
  const profile = roadProfile(trip, track)
  // The stream runs a full 79 m below the deck. Neither direction should
  // descend to it, even when rebuilding after the camera crosses the crown.
  profile.setMap({ ground: (_x, z) => (Math.abs(z) < 95 ? 4 : 82.9 - 0.02 * z) }, project)
  profile.events([
    {
      type: 'road',
      id: bixbyWay,
      at,
      until,
      highway: 'primary',
      lanes: 2,
      bridge: true,
      dir: reverse ? 'forward' : 'backward',
    },
  ])
  profile.build(at)
  const middle = (at + until) / 2
  const vehicle = profile.pose(middle),
    sample = profile.sample(middle)
  assert.ok(sample.bixby > 121 && sample.bixby < 127)
  assert.ok(Math.abs(sample.y - 82.98) < 0.15)
  assert.ok(Math.abs(sample.grade - (reverse ? 0.01936 : -0.01936)) < 0.001)
  assert.ok(Math.abs(vehicle.x - sample.x) > 1.5)
  assert.equal(Math.sign(vehicle.x - sample.x), reverse ? 1 : -1)
  profile.build(until + 50)
  assert.ok(Math.abs(profile.sample(middle).y - sample.y) < 1e-7)
  return track.stations(at - 5, until + 5, 2).map(profile.sample)
}

test('Bixby’s mapped crossing has one measured arch and two clear lanes in either direction', async () => {
  const route = JSON.parse(await readFile('data/corridors/highway-1-south.json'))
  const south = passage(route, false),
    north = passage(route, true)
  const paint = (rows) => {
    const body = new Batch(),
      trim = new Batch()
    const span = bixbyBridge(rows, body, trim)
    assert.ok(Math.abs(span.last - span.first - 217.6) < 0.01)
    assert.ok(body.p.every(Number.isFinite) && trim.p.every(Number.isFinite))
    return { body, trim }
  }
  const { body, trim } = paint(south)
  const back = paint(north)
  const loop = paint([...south, ...north])
  assert.equal(loop.body.p.length, body.p.length)
  assert.equal(loop.trim.p.length, trim.p.length)
  assert.equal(back.body.p.length, body.p.length)
  // A normal at the next station is not the road edge on a bend.
  // Query both triangles of each actual lane strip in each direction.
  for (const [points, parts] of [
    [south, [body, trim]],
    [north, [back.body, back.trim]],
  ]) {
    const road = createClearance(points, {})
    for (const { p } of parts)
      for (let i = 0; i < p.length; i += 3) {
        if (p[i + 1] < 80.4) continue
        const j = i % 9 === 6 ? i - 6 : i + 3
        for (const t of [0, 0.5]) {
          const x = p[i] + (p[j] - p[i]) * t,
            h = p[i + 1] + (p[j + 1] - p[i + 1]) * t,
            z = p[i + 2] + (p[j + 2] - p[i + 2]) * t
          const s = bixbyStation(x / 89637 - 121.90197, 36.37147 - z / 111320, 165, { id: bixbyWay })
          if (s == null || h < bixbyHeight(s) + 0.119) continue
          assert.ok(!road.point(x, z, h), 'above-pavement geometry at station ' + s + ' enters the lane')
        }
      }
  }
  assert.equal(bixbyStation(-121.90187, 36.37141, 165, { id: 10466330 }), undefined)
  assert.equal(bixbyStation(-121.90187, 36.37141, 70, { id: bixbyWay }), undefined)
})

test('Canyon landscaping preserves measured trees and removes inferred crowns from the beach', () => {
  const city = {
    project,
    trees: [
      { x: -41, z: 20, inferred: true },
      { x: 12, z: 33 },
      { x: 251, z: 42, inferred: true },
    ],
  }
  const meshes = [],
    surface = { blocked: () => false, ground: () => 4 }
  const screen = { add: (m) => meshes.push(m) }
  const c = bixbyCreek(screen, city, { x: 0, z: 0 }, {}, surface)
  assert.deepEqual(c.trees, city.trees.slice(1))
  assert.equal(surface.blocked(-42, 9, 0, false), true)
  assert.equal(surface.blocked(-42, 9, 0, true), false)
  assert.ok(
    meshes.length === 2 &&
      meshes.every((m) => m.geometry.attributes.position.array.every(Number.isFinite)),
  )
})

test('primary-road bench and abutment fit is stable from either end while city hills retain their grade', () => {
  const distance = 1800
  function build(reverse, highway, ground) {
    const coords = [
      [0, 0],
      [distance / 111320, 0],
    ]
    const route = {
      distance,
      coordinates: reverse ? coords.reverse() : coords,
      roads: [{ at: 0, name: 'Test route' }],
    }
    const profile = roadProfile(route, trackFor(route))
    profile.setMap({ ground, tiled: true }, (lat, lon) => [111320 * lon, -111320 * lat])
    const row = { type: 'road', highway, lanes: 2 }
    profile.events([
      { ...row, at: 0, until: 840 },
      { ...row, at: 840, until: 960, bridge: true },
      { ...row, at: 960, until: distance },
    ])
    profile.build(680)
    return profile
  }
  const ground = (x) =>
    70 + x * 0.023 - 11 * Math.max(0, 1 - Math.abs(x - 494) / 24) - (x > 835 && x < 966 ? 41 : 0)
  const forward = build(false, 'primary', ground),
    back = build(true, 'primary', ground)
  const before = forward.height(494)
  assert.ok(forward.sample(494).highwayFit)
  assert.ok(forward.height(900) > 90 && forward.height(900) < 93)
  for (let i = 412; i <= 1008; i += 4) {
    assert.ok(Math.abs(forward.sample(i).grade) < 0.115, 'implausible grade at ' + i)
    assert.ok(
      Math.abs(forward.height(i) - back.height(distance - i)) < 0.05,
      'directional mismatch at ' + i,
    )
  }
  forward.build(350)
  assert.ok(Math.abs(forward.height(494) - before) < 0.005)
  const city = build(false, 'residential', (x) => 40 + 0.19 * x)
  assert.ok(Math.abs(city.sample(494).grade - 0.19) < 0.001)
})
