import test from 'node:test'
import assert from 'node:assert/strict'
import { regionAt } from '../src/regions.js'
import { lampProfile, planLights } from '../src/lighting.js'

test('regional lookup follows a crossing, permits short water gaps and rejects invalid or remote points', () => {
  for (const [lon, lat, id] of [
    [-74.0073, 40.711, 'US-NY'],
    [-74.0404, 40.72, 'US-NJ'],
    [-122.6765, 45.523, 'US-OR'],
    [-122.675, 45.629, 'US-WA'],
    [-122.4785, 37.8199, 'US-CA'],
    [-123.1, 49.27, 'CA-BC'],
    [-157.8583, 21.3069, 'US-HI'],
    [-66.112, 18.451, 'PR'],
    [144.7508, 13.477, 'GU'],
    [139.754, 35.69, 'JP'],
    [-99.1332, 19.4326, 'MX-CMX'],
    [-99.66, 19.29, 'MX-MEX'],
    [-103.34, 20.67, 'MX-JAL'],
    [-117.023, 32.514, 'MX-BCN'],
    [0, 0, ''],
    [NaN, 37, ''],
    [181, 37, ''],
    [0, -91, ''],
  ])
    assert.equal(regionAt(lon, lat), id)
})

test('short transects cross the Census state and international boundaries exactly once', () => {
  // I-5 at San Ysidro and the Siskiyous, then the land boundary near Blaine.
  for (const [from, to, expected] of [
    [
      [-117.03524677, 32.5420188],
      [-117.03498782, 32.54174972],
      ['US-CA', 'MX-BCN'],
    ],
    [
      [-122.61529528, 42.00540689],
      [-122.615435, 42.005739],
      ['US-CA', 'US-OR'],
    ],
    [
      [-122.75, 49.0021],
      [-122.75, 49.0027],
      ['US-WA', 'CA-BC'],
    ],
  ]) {
    const seen = []
    for (let i = 0; i <= 40; i++) {
      const id = regionAt(...from.map((x, j) => x + ((to[j] - x) * i) / 40))
      if (seen.at(-1) !== id) seen.push(id)
    }
    assert.deepEqual(seen, expected)
  }
})

test('lighting distinguishes a ramp, a city street and regional freeway fixtures', () => {
  const freeway = { freeway: true, row: { highway: 'motorway' } }
  assert.equal(lampProfile('US-CA', freeway), 'caltrans')
  assert.equal(
    lampProfile('US-CA', { freeway: false, row: { highway: 'motorway_link' } }),
    'californiaRamp',
  )
  assert.equal(lampProfile('US-WA', freeway), 'washington')
  assert.equal(lampProfile('US-NY', { freeway: false }), 'octagonal')
  assert.equal(lampProfile('US-NY', freeway), 'northeast')
  assert.equal(lampProfile('DE', freeway), 'european')
  assert.equal(lampProfile('JP', freeway), 'compact')
})

test('a mapped freeway lamp can supply the curb location while explicit darkness and tunnels stay unlit', () => {
  const track = { point: () => [-122.33, 47.61] }
  const p = { d: 0, x: 0, z: 0, half: 4, dx: 1, dz: 0, freeway: true, row: {} }
  const site = { x: 4.62, z: 0, side: 1, p }
  const points = { lamps: [{ id: 73, x: 5, z: 0.25, height: 10 }] }
  assert.deepEqual(planLights([site], track, null), [])
  const [light] = planLights([site], track, null, points)
  assert.deepEqual(
    [light.type, light.measured, light.x, light.z, light.height],
    ['washington', 73, 5, 0.25, 10],
  )
  for (const row of [{ lit: 'no' }, { lit: 'yes', tunnel: true }]) {
    assert.deepEqual(planLights([{ ...site, p: { ...p, row } }], track, null, points), [])
  }
})
