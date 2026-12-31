import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extractRoadside, roadsideFor } from './roadside.mjs'
import { markerSize } from '../src/service-signs.js'

const route = {
  coordinates: [
    [0, 0],
    [0, 0.001],
    [0, 0.002],
  ],
  distance: 222.39,
}
const road = {
  type: 'way',
  id: 7,
  nodes: [1, 2, 3],
  geometry: route.coordinates.map(([lon, lat]) => ({ lon, lat })),
  tags: { highway: 'primary' },
}
function records(tags, { lon = 0.00006, reverse = false, ways = [] } = {}) {
  return extractRoadside(reverse ? { ...route, coordinates: route.coordinates.toReversed() } : route, {
    osm3s: { timestamp_osm_base: 'test', copyright: 'openstreetmap.org ODbL' },
    elements: [{ type: 'node', id: 2, lon, lat: 0.001, tags }, ...ways],
  })
}
function dimensions(s) {
  return markerSize(s).map((m) => Math.round(m * 10000) / 10)
}

test('milepost layouts preserve tenths and only include shields with sufficient context', async () => {
  const posts = await roadsideFor('seattle-rainier')
  const seattle = { ...posts.find((s) => s.id === 'node/10948470283'), region: 'US-WA' }
  assert.equal(seattle.value, 163.9)
  assert.deepEqual(dimensions(seattle), [304.8, 1524])
  assert.deepEqual(dimensions({ ...seattle, routeRef: 'I-5' }), [304.8, 1524])
  assert.deepEqual(dimensions({ ...seattle, routeRef: 'I-5 South' }), [457.2, 1524])
  const mile = (distance) => records({ highway: 'milestone', distance, ref: 'US 12 West' })[0]
  assert.deepEqual(dimensions({ ...mile('260.0 mi'), region: 'US-WA' }), [457.2, 1524])
  assert.deepEqual(dimensions({ ...mile('260 mi'), region: 'US-WA' }), [457.2, 1371.6])
  assert.equal(mile('260 mi').routeRef, 'US-12 West')
  assert.equal(mile('2;3 mi'), undefined)
  assert.equal(mile(undefined), undefined)
})

test('OSM unitless distances are kilometres, independent of the local speed unit', () => {
  const mark = (distance, tags) => records({ highway: 'milestone', distance, ...tags })[0]
  const uk = mark('2.8', { ref: 'M27', carriageway_ref: 'B' })
  assert.equal(uk.unit, 'km')
  assert.deepEqual(dimensions({ ...uk, region: 'GB' }), [760, 920])
  assert.deepEqual(dimensions({ ...uk, region: 'GB', carriageway: undefined }), [480, 640])
  assert.deepEqual(dimensions({ ...mark('240', { ref: 'MEX 99' }), region: 'MX' }), [300, 1200])
  assert.deepEqual(dimensions({ ...mark('241 km', { ref: 'MEX 99' }), region: 'MX' }), [300, 760])
  assert.deepEqual(dimensions({ ...mark('240', { ref: '99' }), region: 'MX' }), [300, 760])
})

test('mapped facilities do not inherit guessed amenities or a nearby destination’s symbols', () => {
  const rest = { highway: 'rest_area' }
  const [plain] = records(rest)
  assert.deepEqual(plain.amenities, [])
  assert.equal(plain.evidence, 'mapped-facility')
  assert.deepEqual(dimensions({ ...plain, region: 'US-CA' }), [3352.8, 1676.4])
  const [site] = records({
    ...rest,
    drinking_water: 'yes',
    toilets: 'no',
    parking: 'yes',
    'destination:symbol': 'toilets,unknown',
  })
  assert.deepEqual(site.amenities, ['parking', 'water'])
  assert.equal(site.kind, 'parking_area')
  assert.deepEqual(records({ ...rest, access: 'private' }), [])
  assert.deepEqual(records({ ...rest, disused: 'yes' }), [])
  const sign = {
    traffic_sign: 'US:D9-18',
    direction: 'S',
    'junction:ref': '38',
    'destination:symbol': 'food,fuel,ev_charge,lodging',
  }
  const [board] = records(sign)
  assert.equal(board.evidence, 'mapped-sign')
  assert.equal(board.exit, '38')
  assert.deepEqual(board.amenities, ['fuel', 'food', 'lodging', 'charging'])
  assert.deepEqual(records({ ...sign, destination: 'Town;Stop' }), [])
  assert.deepEqual(records({ ...sign, 'destination:symbol': 'food;lodging' }), [])
  assert.deepEqual(records(sign, { reverse: true }), [])
})

test('detached warning and posted speed signs require an unambiguous approach-facing sign', () => {
  const hill = { traffic_sign: 'US:W7-1a[6%]', direction: 'S' }
  const [warning] = records(hill)
  assert.equal(warning.kind, 'truck_grade')
  assert.equal(warning.grade, 6)
  assert.equal(warning.evidence, 'traffic_sign')
  assert.deepEqual(records(hill, { reverse: true }), [])
  for (const direction of [undefined, 'both', 'forward', '90', '540', '135'])
    assert.deepEqual(records({ ...hill, direction }), [])
  const speed = { traffic_sign: 'MX:SR-9', maxspeed: '90', direction: '180' }
  assert.equal(records(speed)[0].limit, 90)
  assert.deepEqual(records({ ...speed, 'maxspeed:conditional': '60 @ wet' }), [])
  assert.deepEqual(records({ maxspeed: '90', direction: '180' }), [])
  assert.deepEqual(records({ ...hill, traffic_sign: 'US:W4-2' }), [])
  assert.equal(records({ ...hill, traffic_sign: 'US:W10-1' })[0].evidence, 'traffic_sign')
  assert.equal(records({ railway: 'level_crossing' }, { lon: 0 })[0].evidence, undefined)
})

test('opposite faces of the same sign use their own mapped code, limit and direction', () => {
  const t = {
    'traffic_sign:forward': 'US:W4-2R',
    'traffic_sign:backward': 'US:R2-1',
    'maxspeed:backward': '40 mph',
  }
  const way = { lon: 0, ways: [road] }
  const [forward] = records(t, way)
  const [backward] = records(t, { ...way, reverse: true })
  assert.equal(forward.kind, 'lane_ends_right')
  assert.deepEqual(forward.sources, [
    'https://www.openstreetmap.org/node/2',
    'https://www.openstreetmap.org/way/7',
  ])
  assert.equal(backward.type, 'speed')
  assert.equal(backward.limit, 40)
  assert.equal(backward.unit, 'mph')
  assert.deepEqual(records(t, { lon: 0, ways: [road, { ...road, id: 8 }] }), [])
  assert.deepEqual(records(t, { lon: 0 }), [])
  assert.deepEqual(records({ ...t, direction: 'backward' }, way), [])
})

test('the Elbe facility has the same two mapped amenities on both approaches', async () => {
  const [mapped] = records({
    highway: 'rest_area',
    name: 'Elbe Rest Area',
    picnic_table: 'yes',
    toilets: 'yes',
    free_coffee_program: 'no',
  })
  assert.deepEqual(mapped.amenities, ['toilets', 'picnic'])
  for (const reverse of [false, true]) {
    const stop = (await roadsideFor('seattle-rainier', reverse)).find((s) => s.id === 'way/1322947644')
    assert.deepEqual(stop.amenities, mapped.amenities)
    assert.equal(stop.evidence, 'mapped-facility')
    assert.equal(stop.side, reverse ? 'right' : 'left')
    assert.match(stop.amenitiesSource, /^https:\/\/wsdot\.wa\.gov\//)
  }
})
