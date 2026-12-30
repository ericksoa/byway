import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { extractRoadside, roadsideFor, roadsideWindow } from './roadside.mjs'

const source = (elements) => ({
  osm3s: { timestamp_osm_base: '2026-12-30T01:01:00Z', copyright: 'openstreetmap.org ODbL' },
  elements,
})
const node = (id, x, y, tags) => ({ type: 'node', id, lat: y, lon: x, tags })
const route = {
  coordinates: [
    [0, 0],
    [0, 0.001],
    [0, 0.002],
  ],
  distance: 222.39,
}
const reverse = { coordinates: route.coordinates.toReversed(), distance: route.distance }

test('billboards preserve the location and operator, and never invent a campaign or expose unrelated fields', () => {
  const data = source([
    node(1, 0.000211, 0.0005, {
      advertising: 'billboard',
      direction: '225;45',
      operator: 'Company',
      lit: 'yes',
      width: '32 ft',
      'contact:email': 'not-shared',
    }),
    node(2, 0.004, 0.001, { advertising: 'billboard' }),
  ])
  const east = extractRoadside(route, data),
    west = extractRoadside(reverse, data)
  assert.equal(east.length, 1)
  assert.equal(east[0].side, 'right')
  assert.equal(west[0].side, 'left')
  assert.equal(east[0].bearing, 225)
  assert.equal(west[0].bearing, 45)
  assert.equal(east[0].at, 55.6)
  assert.equal(east[0].width, 32 * 0.3048)
  assert.equal(east[0].name, undefined)
  assert.equal(east[0].text, undefined)
  assert.equal(east[0].operator, 'Company')
  assert.equal(east[0].lit, true)
  assert.ok(!JSON.stringify(east).includes('not-shared'))
  assert.throws(() => extractRoadside(route, { ...data, remark: 'timeout' }))
})

test('gantries must cross the driven lane and only guides facing the vehicle are applicable', () => {
  const entrance = node(12, -0.00002, 0.001, {
    traffic_sign: 'guide',
    direction: '180',
    destination: 'Place A',
    'junction:ref': '12',
  })
  const gantry = {
    type: 'way',
    id: 23,
    tags: { man_made: 'gantry' },
    nodes: [11, 12, 13],
    geometry: [{ lon: -0.0002, lat: 0.001 }, entrance, { lon: 0.0002, lat: 0.001 }],
  }
  const adjacent = {
    ...gantry,
    id: 24,
    nodes: [14, 15],
    geometry: [
      { lon: 0.00005, lat: 0.001 },
      { lon: 0.0002, lat: 0.001 },
    ],
  }
  const data = source([entrance, gantry, adjacent])
  const ahead = extractRoadside(route, data),
    back = extractRoadside(reverse, data)
  const sign = ahead.find((s) => s.type === 'guide')
  assert.equal(ahead.length, 2)
  assert.equal(back.length, 1)
  assert.equal(sign.gantryId, 'way/23')
  assert.equal(sign.dest, 'Place A')
  assert.equal(sign.exit, '12')
  assert.equal(sign.at, 111.2)
  assert.equal(sign.at, ahead.find((s) => s.type === 'gantry').at)
  assert.deepEqual(sign.sources, [
    'https://www.openstreetmap.org/node/12',
    'https://www.openstreetmap.org/way/23',
  ])
})

test('a way-relative traffic sign requires a matched approach direction', () => {
  const sign = node(12, 0, 0.001, { traffic_sign: 'maxspeed', maxspeed: '30 mph', direction: 'forward' })
  const way = {
    type: 'way',
    id: 23,
    tags: { highway: 'secondary' },
    nodes: [11, 12, 13],
    geometry: [{ lon: 0, lat: 0 }, sign, { lon: 0, lat: 0.002 }],
  }
  const data = source([sign, way])
  assert.equal(extractRoadside(route, data)[0].limit, 30)
  assert.equal(extractRoadside(reverse, data).length, 0)
  assert.equal(extractRoadside(route, source([sign])).length, 0)
  const differentRoad = {
    ...way,
    geometry: [{ lon: -0.001, lat: 0.001 }, sign, { lon: 0.001, lat: 0.001 }],
  }
  assert.deepEqual(extractRoadside(route, source([sign, differentRoad])), [])
})

test('all featured sightings carry OSM provenance and retain correct route measures, including 8B across the bay', async () => {
  for (const stem of ['sf-oakland', 'sf-monterey', 'seattle-snoqualmie', 'seattle-rainier'])
    for (const back of [false, true]) {
      const name = stem + (back ? '-reverse' : '')
      const drive = JSON.parse(await readFile('data/routes/' + name + '.json'))
      const rows = await roadsideFor(stem, back)
      assert.ok(rows.length)
      for (const [i, r] of rows.entries()) {
        assert.ok(r.at >= (rows[i - 1]?.at || 0) && r.at <= drive.distance)
        assert.ok(Number.isFinite(r.offset) && r.point.length === 2 && r.point.every(Number.isFinite))
        assert.ok(
          r.sources.length &&
            r.sources.every((s) =>
              /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/.test(s),
            ),
        )
      }
    }
  const rows = await roadsideFor('sf-oakland')
  const board = rows.find((r) => r.id === 'node/11079740536')
  assert.equal(board.gantryId, 'way/1008269326')
  assert.equal(board.at, rows.find((r) => r.id === board.gantryId).at)
  assert.equal(board.exit, '8B')
  assert.equal(board.ref, 'I-580 East')
  assert.equal(board.value, 0.75)
  assert.equal(board.unit, 'mi')
  assert.equal(board.dest, 'Downtown Oakland;Hayward;Stockton')
  assert.deepEqual(await roadsideFor('../routes/sf-oakland'), [])
})

test('custom requests are bounded, cached, and preserve absolute route stations', async (t) => {
  const road = { distance: 111195, coordinates: Array.from({ length: 5001 }, (_, i) => [0, i / 5000]) }
  const calls = t.mock.method(globalThis, 'fetch', async (url, req) => {
    const points = req.body
      .get('data')
      .match(/around:88,([^)]+)\)/)[1]
      .split(',')
    assert.ok(points.length <= 1901 * 2)
    assert.ok(+points[0] > 0.3 && +points.at(-2) < 0.8)
    return Response.json(source([node(10, 0.0001, 0.5, { advertising: 'poster_box' })]))
  })
  const result = await roadsideWindow(road, 55000)
  assert.ok(result.start > 47000 && result.end < 77000)
  assert.equal(result.rows[0].at, 55597.5)
  await roadsideWindow(road, 55000)
  assert.equal(calls.mock.callCount(), 1)
  await assert.rejects(
    roadsideWindow({
      ...road,
      coordinates: [
        [0, 0],
        [0, NaN],
      ],
    }),
  )
})
