import test from 'node:test'
import assert from 'node:assert/strict'
import { Float32BufferAttribute } from 'three'
import { groundAt, findings, stations } from '../scripts/corridor-review/measure.mjs'

test('kilometre handoffs do not skip the endpoints or duplicate the transition', () => {
  const legs = [
    ...stations(0, 1000, 40, false),
    ...stations(1000, 2000, 40, false),
    ...stations(2000, 2001.3, 40, true),
  ]
  assert.equal(legs[0].at, 0)
  assert.equal(legs.at(-1).at, 2001.3)
  for (let i = 1; i < legs.length; i++) {
    const gap = legs[i].at - legs[i - 1].at
    assert.ok(gap > 0 && gap <= 40)
    assert.ok(legs[i].save || legs[i - 1].save)
  }
  assert.throws(() => stations(0, 100, 0, true))
})
test('road intrusion checks follow the terrain diagonal on a nonuniform mesh', () => {
  const pts = []
  for (const z of [-2, 0, 8]) for (const x of [3, 5, 15]) pts.push(x, x === 15 && z === 8 ? 10 : 0, z)
  const terrain = new Float32BufferAttribute(pts, 3)
  assert.equal(groundAt(terrain, 10, 2), 2.5)
  assert.equal(groundAt(terrain, 10, 6), 5)
  assert.equal(groundAt(terrain, 15, 8), 10)
  assert.equal(groundAt(terrain, 3, -2), 0)
  assert.equal(groundAt(terrain, 16, 7), undefined)
})
test('inspect missing lane, terrain cuts and rebuild discontinuities separately', () => {
  const sample = {
    map: 'test',
    roads: 5,
    elevation: true,
    aerial: true,
    way: 5,
    surface: 0.01,
    intrusion: 0.08,
    freeway: true,
    oneway: true,
  }
  assert.deepEqual(findings(sample), ['terrain-through-lane', 'opposite-unmatched'])
  assert.deepEqual(findings({ ...sample, tunnel: true }), [])
  assert.deepEqual(
    findings({ ...sample, tunnel: true, surface: undefined, stepUp: 0.4, sideStep: 0.9, turnStep: 5 }),
    ['no-lane-under-camera', 'height-at-rebuild', 'lateral-at-rebuild', 'heading-at-rebuild'],
  )
})

test('adjacent map handoffs retain a populated margin and are independent of travel direction', async (t) => {
  const { readFile } = await import('node:fs/promises')
  const { findCity, listCities } = await import('../src/cities.js')
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const names = async (points) => Promise.all(points.map(async (y) => (await findCity(y, -122.406))?.id))
  const stations = Array.from({ length: 161 }, (_, i) => 37.77 - 0.00025 * i)
  const south = await names(stations)
  const north = await names(stations.toReversed())
  assert.deepEqual(south, north.reverse())
  assert.deepEqual(
    south.filter((v, i) => !i || v !== south[i - 1]),
    ['us/san-francisco', 'us/daly-city'],
  )
  assert.equal((await findCity(37.747839, -122.40431))?.id, 'us/daly-city')
  for (const p of await listCities()) assert.equal((await findCity(...p.center))?.id, p.id)
})
