import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routeBetween, searchPlaces } from './routes.mjs'

test('featured drives use actual road geometry in both directions, even offline', async (t) => {
  t.mock.method(globalThis, 'fetch', () => {
    throw new Error('Offline')
  })
  for (const [start, end, road] of [
    ['Seattle, WA', 'Snoqualmie Falls', 'I-90'],
    ['Seattle', 'Mt. Rainier, Washington', 'SR-706'],
    ['San Francisco, CA', 'Monterey, CA', 'CA-1'],
  ]) {
    const trip = await routeBetween(start, end)
    const back = await routeBetween(trip.to, trip.from)
    assert.notEqual(back.distance, trip.distance)
    for (const { coordinates, roads, distance, duration, from, to } of [trip, back]) {
      assert.ok(coordinates.length > 700 && distance > 0 && duration > 0)
      for (const [[lon, lat], place] of [
        [coordinates[0], from],
        [coordinates.at(-1), to],
      ]) {
        assert.ok(Math.abs(place.lat - lat) < 0.002 && Math.abs(place.lon - lon) < 0.002)
      }
      assert.equal(roads[0].at, 0)
      assert.ok(roads.some(({ name }) => name === road))
      assert.ok(roads.every(({ at }, i) => at < distance && (!i || at > roads[i - 1].at)))
    }
  }
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})

test('coordinates, malformed inputs and duplicate places need no external lookups', async () => {
  const [point] = await searchPlaces(' 47.61, -122.33 ')
  assert.deepEqual([point.lat, point.lon], [47.61, -122.33])
  await assert.rejects(searchPlaces(' '), /place name/)
  await assert.rejects(searchPlaces('91,0'), /latitude/)
  await assert.rejects(routeBetween({ lat: 0, lon: -181 }, 'Seattle'), /longitude/)
  await assert.rejects(routeBetween('Seattle', 'Seattle WA'), /different places/)
})

test('submitted searches coalesce, prefer exact town names, and route in longitude-first order', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url)
    if (url.pathname.endsWith('/search'))
      return Response.json([
        { name: 'Example County', display_name: 'Example County', lat: '2', lon: '4' },
        {
          name: 'Example',
          display_name: 'Example, USA',
          lat: '47',
          lon: '-122',
          address: { 'ISO3166-2-lvl4': 'US-WA' },
        },
      ])
    return Response.json({
      code: 'Ok',
      routes: [
        {
          distance: 1500,
          duration: 100,
          geometry: {
            coordinates: [
              [-122, 47],
              [-122.01, 47.01],
            ],
          },
          legs: [
            {
              steps: [
                { name: 'First Street', distance: 100 },
                { ref: 'I 5', distance: 900 },
                { ref: 'I 5', distance: 500 },
                { distance: 0, maneuver: { type: 'arrive' } },
              ],
            },
          ],
        },
      ],
    })
  })
  await Promise.all([searchPlaces('Example'), searchPlaces('Example')])
  const trip = await routeBetween('Example', '47.01, -122.01')
  assert.equal(calls.length, 2)
  assert.equal(calls[0].searchParams.get('q'), 'Example')
  assert.ok(calls[1].pathname.endsWith('/-122.0000000,47.0000000;-122.0100000,47.0100000'))
  assert.equal(trip.from.name, 'Example, WA')
  assert.deepEqual(trip.roads, [
    { name: 'First Street', at: 0 },
    { name: 'I-5', at: 100 },
  ])
})

test('no route gives an error instead of fabricating a straight line', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 'NoRoute' }, { status: 400 }))
  await assert.rejects(routeBetween('Seattle', '35.68,139.76'), /No connected road/)
})

test('numbered streets prefer the requested city over a same-named state', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', async (url) => {
    const q = url.searchParams.get('q')
    const row = (town) => ({
      lat: '44',
      lon: '-93',
      display_name: town,
      address: { town, house_number: '18', road: 'Third Street', state: 'Example' },
    })
    return Response.json(
      q.startsWith('18 3rd') ? [row('Elsewhere'), row('Example')] : [row('Elsewhere')],
    )
  })
  const [selected] = await searchPlaces('18 Third Street, Example, MN')
  assert.equal(calls.mock.callCount(), 2)
  assert.equal(selected.detail, 'Example')
})
