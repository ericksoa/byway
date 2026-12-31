import { test } from 'node:test'
import assert from 'node:assert/strict'
import inventory from '../data/roadside/distance-signs.json' with { type: 'json' }
import { locateDistanceSigns, withCitySigns } from './route-cities.mjs'
import { cityBoards, mappedLines } from '../src/distance-boards.js'
import { highwayPlan } from '../src/guides.js'
import { mile } from '../src/trip.js'

// A short directed OSRM excerpt through ODOT Pacific Highway MP 1.24.
// The inventory point is on the shoulder, about 11 m from this polyline.
const pass = {
  coordinates: [
    [-122.612559, 42.016652],
    [-122.609595, 42.019384],
    [-122.607222, 42.021573],
    [-122.606935, 42.021848],
    [-122.606663, 42.022125],
    [-122.60647, 42.022341],
  ],
  distance: 808.38,
  roads: [{ at: 0, name: 'I-5' }],
}
const road = { type: 'road', at: 0, highway: 'motorway', until: pass.distance }
const oregon = (s) => ({ ...s, region: 'US-OR' })
const posted = [
  { name: 'Ashland', value: 15, unit: 'mi' },
  { name: 'Medford', value: 28, unit: 'mi' },
  { name: 'Portland', value: 300, unit: 'mi' },
]
const panel = {
  type: 'guide',
  kind: 'US:D2-3',
  at: 700,
  dest: 'Ashland;Medford;Portland',
  distance: '15 mi;28 mi;300 mi',
}

test('a measured Oregon I-5 panel needs the correct road, travel direction and shoulder proximity', () => {
  const { distanceBoards, cities } = withCitySigns(pass)
  assert.deepEqual(cities, [])
  assert.equal(distanceBoards.length, 1)
  const [board] = distanceBoards
  assert.equal(board.evidence, 'sign-inventory')
  assert.equal(board.ref, 'I-5')
  assert.equal(board.heading, 38)
  assert.ok(Math.abs(board.at - 705.32) < 0.1)
  assert.deepEqual(board.lines, posted)
  assert.match(board.sources[0], /gis\.odot\.state\.or\.us.*9118822/)
  const match = (edits) => locateDistanceSigns({ ...pass, ...edits }, inventory)
  assert.equal(match({ roads: [{ at: 0, name: 'US 99; I 5' }] }).length, 1)
  assert.deepEqual(match({ roads: [{ at: 0, name: 'I-505' }] }), [])
  assert.deepEqual(match({ coordinates: pass.coordinates.toReversed() }), [])
  assert.deepEqual(match({ coordinates: pass.coordinates.map(([x, y]) => [x + 0.003, y]) }), [])
})
test('unoriented evidence and zero-length segments cannot attest the direction of travel', () => {
  const sign = inventory.find((s) => s.heading === 0 && s.ref === 'I-5')
  const [x, y] = sign.point
  const south = {
    ...pass,
    coordinates: [
      [x, y],
      [x, y],
      [x, y - 0.008],
    ],
  }
  assert.deepEqual(locateDistanceSigns(south, [sign]), [])
  assert.deepEqual(locateDistanceSigns(south, [{ ...sign, heading: undefined }]), [])
})
test('the authority record wins over a second mapped copy, and a known location suppresses nearby estimates', () => {
  const measured = withCitySigns(pass)
  const { boards } = highwayPlan([road], [panel], oregon, measured)
  assert.equal(boards.length, 1)
  assert.equal(boards[0].evidence, 'sign-inventory')
  assert.deepEqual(boards[0].lines, posted)
  const extended = { ...pass, cities: [{ id: 5711789, name: 'Ashland', at: 24500, population: 20861 }] }
  const window = [{ ...road, until: 10000 }]
  assert.ok(cityBoards(extended, window, [], oregon).length)
  assert.deepEqual(cityBoards(extended, window, boards, oregon), [])
})
test('route estimates use along-road distance and a GeoNames source, never the posted mileage evidence', () => {
  // Simplified axis with a bend at Salem, intentionally away from measured poles.
  const route = withCitySigns({
    coordinates: [
      [-123.08675, 44.05207],
      [-123.0351, 44.9429],
      [-122.67621, 45.52345],
    ],
    distance: 178000,
    roads: pass.roads,
  })
  const roads = [{ ...road, until: route.distance }]
  const salem = route.cities.filter((c) => c.id === 5750162)
  assert.equal(salem.length, 1)
  assert.ok(salem[0].at > 100000 && salem[0].at < 110000)
  const signs = cityBoards(route, roads, [], oregon)
  const target = signs.find((s) => s.lines.some((l) => l.name === 'Portland' && l.value === 100))
  assert.ok(Math.abs(route.distance - target.at - 100 * mile) < 0.01)
  assert.equal(target.evidence, 'route-estimate')
  assert.ok(target.sources.includes('https://www.geonames.org/5746545/'))
  for (const s of signs) {
    assert.ok(s.lines.every((l) => l.unit === 'mi'))
    assert.equal(new Set(s.lines.map((l) => l.name)).size, s.lines.length)
    assert.ok(signs.every((other) => s === other || Math.abs(s.at - other.at) >= 9800))
  }
  const metric = cityBoards(route, roads, [], (s) => ({ ...s, region: 'MX-BCN' }))
  assert.ok(
    metric.some((s) => s.at === 78000 && s.lines.some((l) => l.unit === 'km' && l.value === 100)),
  )
  for (const blocked of [{ tunnel: true }, { bridge: true }, { highway: 'residential' }])
    assert.deepEqual(cityBoards(route, [{ ...roads[0], ...blocked }], [], oregon), [])
})
test('mapped confirmations preserve paired units and reject exit advances and invalid labels', () => {
  assert.deepEqual(mappedLines(panel), posted)
  assert.deepEqual(mappedLines({ kind: 'confirmation', dest: 'Puebla', distance: '12,5 km' }), [
    { name: 'Puebla', unit: 'km', value: 12.5 },
  ])
  for (const override of [
    { exit: '2' },
    { distance: '15 mi;28 mi' },
    { distance: '15;28;300' },
    { dest: 'Ashland;;Portland' },
    { dest: 'none;Medford;Portland' },
    { kind: 'US:E1-2' },
    { distance: '0 mi;28 mi;300 mi' },
  ]) {
    assert.equal(mappedLines({ ...panel, ...override }), undefined, JSON.stringify(override))
  }
})
