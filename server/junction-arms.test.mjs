import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { trackFor } from '../src/trip.js'
import { projection } from '../src/geography.js'
import { roadProfile } from '../src/profile.js'
import assert from 'node:assert/strict'
import { junctionArms } from '../src/roadway.js'

const sample = (d) => ({ d, x: 0, y: 0, z: -d, dx: 1, dz: 0, half: 3.5 })
const road = (line, tags) => ({ line, width: 6, ...tags })
function arms(roads, profile = sample) {
  const points = Array.from({ length: 41 }, (_, i) => profile(i * 2))
  return junctionArms({ roads, ground: () => 0 }, points, profile)
}

test('a long oblique segment opens opposite curbs at their own road stations', () => {
  // The road crosses our centre at 41 m, midway between samples. Its
  // mapped endpoints lie well outside both the nearest hash cells.
  const line = [
    [-70, 99],
    [70, -181],
  ]
  const result = arms([road(line), road(line.toReversed())])
  assert.equal(result.length, 2)
  for (const arm of result) {
    assert.equal(arm.p.d, 41)
    assert.ok(Math.abs(arm.center - (41 + arm.side * 7)) < 1e-6)
    assert.ok(Math.abs(arm.radius - 3 * Math.sqrt(5)) < 1e-6)
  }
})

test('a T with a short final segment and a fork keep both real branches on one side', () => {
  const result = arms([
    road([
      [23, -22],
      [0.12, -22],
      [0, -22],
    ]),
    road([
      [0.45, -22.45],
      [18, -40],
    ]),
    road([
      [0, -22],
      [0, -50],
    ]),
  ])
  assert.equal(result.length, 2)
  assert.ok(result.every((arm) => arm.side === 1))
  assert.deepEqual(
    result.map((a) => a.center).sort((a, b) => a - b),
    [22, 25.5],
  )
})

test('paths, grade separation, shallow merges and stubs cannot create a side street', () => {
  const line = [
    [-36, -24],
    [38, -24],
  ]
  for (const tag of [
    { path: true },
    { brunnel: 'bridge' },
    { brunnel: 'tunnel' },
    { layer: -1 },
    { width: 1.8 },
  ])
    assert.deepEqual(arms([road(line, tag)]), [])
  for (const elevation of [
    { y: 3 },
    { row: { bridge: true } },
    { row: { tunnel: true } },
    { gate: true },
    { freeway: true },
  ])
    assert.deepEqual(
      arms([road(line)], (d) => ({ ...sample(d), ...elevation })),
      [],
    )
  assert.deepEqual(
    arms([
      road([
        [0, -22],
        [1.5, -22],
      ]),
      road([
        [2.4, -36],
        [18, -36],
      ]),
      road([
        [-3, 0],
        [3, -72],
      ]),
    ]),
    [],
  )
})

test('a route turning at an intersection does not create two additional arms', () => {
  const corner = (d) => ({
    ...sample(d),
    x: Math.max(0, d - 40),
    z: -Math.min(d, 40),
    dx: d === 40 ? Math.SQRT1_2 : d < 40 ? 1 : 0,
    dz: d === 40 ? Math.SQRT1_2 : d < 40 ? 0 : 1,
  })
  const roads = [
    road([
      [0, 0],
      [0, -40],
      [40, -40],
    ]),
  ]
  assert.deepEqual(arms(roads, corner), [])
  const through = arms(
    [
      ...roads,
      road([
        [0, -40],
        [0, -80],
      ]),
    ],
    corner,
  )
  assert.equal(through.length, 1)
  assert.equal(through[0].side, -1)
})

test('the mapped bend on Brantford Crescent does not cut a false opening', async () => {
  const route = JSON.parse(await readFile('data/field-drives/calgary/route.json', 'utf8'))
  const track = trackFor(route),
    profile = roadProfile(route, track)
  const city = { ...projection(route.from.lat, route.from.lon), ground: () => 0, roads: [] }
  // Reverse the mapped bend and introduce 2 cm of coordinate rounding.
  const bend = route.coordinates
    .slice(1, 8)
    .reverse()
    .map(([x, y]) => {
      const [u, v] = city.project(y, x)
      return [u + 0.02, v - 0.02]
    })
  city.roads.push(road(bend))
  profile.setMap(city, city.project)
  profile.build(80)
  assert.deepEqual(junctionArms(city, track.stations(0, 150, 2).map(profile.sample), profile.sample), [])
})
