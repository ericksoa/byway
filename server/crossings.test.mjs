import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCrossings, welcomeName } from '../src/crossings.js'
import shapes from '../src/region-boundaries.json' with { type: 'json' }
import { trackFor } from '../src/trip.js'

async function detector(t, route, track = trackFor(route)) {
  t.mock.method(globalThis, 'fetch', async (path) => {
    assert.ok(
      [
        '/signs/subdivisions.json.gz',
        '/cities/catalog.json',
        '/signs/cities/boundaries.json.gz',
      ].includes(path),
    )
    return new Response(readFileSync('public' + path))
  })
  return createCrossings(route, track)
}
test('English labels are bounded to known regions and assigned subdivisions', () => {
  for (const key of new Set(shapes.map((s) => s[0]))) {
    if (key === 'XD') continue
    assert.ok(welcomeName(key, 'country'), key)
    if (key.includes('-')) assert.ok(welcomeName(key, 'state'), key)
  }
  assert.equal(welcomeName('MX-BCN', 'country'), 'Mexico')
  assert.equal(welcomeName('MX-BCN', 'state'), 'Baja California')
  assert.equal(welcomeName('US-CA', 'state'), 'California')
  assert.equal(welcomeName('CA-BC', 'state'), 'British Columbia')
  for (const unknown of ['US-XXX', 'GB-CA', 'ZZ', 'constructor', null])
    assert.equal(welcomeName(unknown, 'country'), undefined)
  assert.equal(welcomeName('US', 'state'), undefined)
})
test('forward travel catches administrative entries between frames and gives country priority', async (t) => {
  const pairs = [
    [[-117.04, 32.566], [-117.034, 32.51], 'country', 'Mexico', 'MX-BCN'],
    [[-122.756, 48.99], [-122.756, 49.02], 'country', 'Canada', 'CA-BC'],
    [[7.72, 48.57], [7.88, 48.57], 'country', 'Germany', 'DE'],
    [[146.96, -36.14], [146.92, -36.02], 'state', 'New South Wales', 'AU-NSW'],
    [[9.95, 48.4], [10.2, 48.43], 'state', 'Bavaria', 'DE-BY'],
    [[-122.74, 41.97], [-122.65, 42.08], 'state', 'Oregon', 'US-OR'],
    [[-99.08, 19.43], [-98.91, 19.4], 'state', 'State of Mexico', 'MX-MEX'],
    [[-74.03, 40.74], [-73.995, 40.74], 'state', 'New York', 'US-NY'],
  ]
  for (const [from, to, kind, name, region] of pairs) {
    const c = await detector(t, { coordinates: [from, to], distance: 6000 })
    assert.equal(c.update(0), null)
    const hit = c.update(6000)
    assert.ok(hit.at > 0 && hit.at <= 6000)
    if (kind === 'country') assert.equal(hit.region.split('-')[0], region.split('-')[0])
    assert.deepEqual(hit, {
      kind,
      name,
      region: kind === 'country' ? hit.region : region,
      country: region.split('-')[0],
      at: hit.at,
    })
    assert.equal(c.update(6000), null)
    assert.equal(c.update(0, true), null)
    assert.equal(c.update(6000, true), null)
    assert.equal(c.update(6000), null)
  }
})
test('a drive with municipal gaps never welcomes the starting city or repeats a brief re-entry', async (t) => {
  for (const [id, names] of [
    ['sf-oakland', ['Oakland']],
    ['seattle-rainier', []],
    ['seattle-snoqualmie', ['Bellevue']],
  ]) {
    const route = JSON.parse(readFileSync('data/routes/' + id + '.json'))
    const c = await detector(t, route)
    const entered = []
    for (let at = 0; at < Math.min(route.distance, 20000); at += 100) {
      const hit = c.update(at)
      if (hit) entered.push(hit.name)
    }
    assert.deepEqual(entered, names)
  }
})
test('a transient brush is ignored, a sustained crossing is reported and a higher-priority entry wins', async (t) => {
  const us = [-117.04, 32.566],
    mx = [-117.034, 32.51]
  const c = await detector(
    t,
    { distance: 800 },
    { point: (d) => ((d >= 50 && d < 75) || d >= 400 ? mx : us) },
  )
  assert.equal(c.update(0), null)
  assert.equal(c.update(200), null)
  assert.equal(c.update(550).name, 'Mexico')
  assert.equal(c.update(600), null)
  assert.equal(c.update(800), null)
})
