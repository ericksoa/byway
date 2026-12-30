import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { routeBetween } from './routes.mjs'
import { signsFor } from './signs.mjs'
import { trackFor } from '../src/trip.js'
import { loadCity } from '../src/cities.js'
import { projection } from '../src/geography.js'
import { roadProfile, section } from '../src/profile.js'
import { sunDirection } from '../src/daylight.js'

test('the pavement centerline visits every routed bend, including short turns and clipped endpoints', () => {
  const route = {
    coordinates: [
      [2, 49],
      [2.0004, 49],
      [2.0004, 49.000002],
      [2.000377, 49.000019],
      [2.00034, 49.00047],
    ],
    roads: [{ at: 0, name: 'Test' }],
    distance: 82.245,
  }
  const frame = projection(49, 2),
    track = trackFor(route),
    profile = roadProfile(route, track)
  profile.setMap({ ground: (x, z) => 45 + 0.12 * x - 0.06 * z }, frame.project)
  profile.build(0)
  const stations = track.stations(-30, 500)
  assert.equal(stations[0], 0)
  assert.equal(stations.at(-1), route.distance)
  const points = stations.map(profile.sample)
  for (const [lon, lat] of route.coordinates) {
    const [x, z] = frame.project(lat, lon)
    assert.ok(points.some((p) => Math.hypot(p.x - x, p.z - z) < 1e-5))
  }
  assert.ok(points.at(-1).y - points[0].y > 5)
  const row = { lanes: 4, oneway: true, width: 14 }
  assert.ok(section(route, 10, row, false).offset > 0)
  route.drivingSides = [{ at: 0, side: 'left' }]
  assert.ok(section(route, 10, row, false).offset < 0)
})

test('city elevation and deck data keep land, towers, and traffic separated along an actual street', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const route = await routeBetween('San Francisco', 'Oakland'),
    track = trackFor(route)
  const city = await loadCity(route.from.lat, route.from.lon)
  const profile = roadProfile(route, track)
  profile.setMap(city, city.project)
  profile.events(await signsFor('sf-oakland'))
  profile.build(0)
  assert.ok(profile.height(390) - profile.height(0) > 17)
  assert.ok(profile.height(390) - profile.height(1200) > 28)
  assert.equal(profile.sample(40).lanes, 3)
  assert.equal(profile.sample(40).oneway, true)
  profile.build(2200)
  assert.ok(profile.height(2150) < 32)
  assert.ok(profile.height(2900) > 50)
  assert.equal(profile.sample(2700).lanes, 5)
  assert.equal(profile.sample(2700).bay, true)
})

test('generic ramps use a parallel deck and reject a crossing deck above the driver', () => {
  const route = {
    distance: 300,
    coordinates: [
      [0, 0],
      [300 / 111320, 0],
    ],
    roads: [{ at: 0, name: 'Ramp' }],
  }
  const profile = roadProfile(route, trackFor(route))
  const c = {
    ground: () => 2,
    bridges: [
      {
        line: [
          [0, 0, 2],
          [150, 0, 14],
          [300, 0, 3],
        ],
        width: 8,
      },
      {
        line: [
          [155, -30, 55],
          [155, 30, 55],
        ],
        width: 8,
      },
    ],
  }
  profile.setMap(c, projection(0, 0).project)
  profile.build(150)
  assert.ok(profile.height(155) > 13 && profile.height(155) < 14)
  assert.ok(profile.sample(65).grade > 0.065)
  assert.ok(profile.sample(250).grade < -0.06)
})

test('generic long tunnel grade stays invariant as the camera window moves', () => {
  const route = {
    distance: 4800,
    coordinates: [
      [0, 0],
      [4800 / 111320, 0],
    ],
    roads: [{ at: 0, name: 'Tunnel' }],
  }
  const profile = roadProfile(route, trackFor(route))
  profile.setMap(
    { ground: (x) => 30 + x / 100 + Math.max(0, 100 - Math.abs(2400 - x)) },
    projection(0, 0).project,
  )
  profile.events([{ type: 'road', at: 1000, until: 3500, tunnel: true }])
  profile.build(1800)
  const h = profile.height(2400)
  profile.build(2490)
  assert.ok(Math.abs(h - profile.height(2400)) < 0.005)
  assert.ok(Math.abs(h - 54) < 0.25)
})

test('sunrise, noon, sunset and midnight follow local solar time in both hemispheres', () => {
  for (const lat of [47.6, -33.86, 0]) {
    assert.ok(sunDirection(6, lat).x > 0.99)
    assert.ok(sunDirection(12, lat).y > 0.6)
    assert.ok(sunDirection(18, lat).x < -0.99)
    assert.ok(sunDirection(0, lat).y < -0.6)
    assert.ok(sunDirection(0, lat).distanceTo(sunDirection(24, lat)) < 1e-8)
  }
})

test('a route crossing the antimeridian follows the short arc', () => {
  const t = trackFor({
    coordinates: [
      [179.999, 48],
      [-179.999, 48],
    ],
    distance: 150,
  })
  assert.ok(Math.abs(t.point(75)[0]) > 179.9999)
  assert.ok(Math.abs(t.bearing(75) - 90) < 0.01)
})
