import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractSigns } from './signs.mjs'

const point = (id, lon, lat) => ({ type: 'node', id, lon, lat })
const a = point(1, 0, 0),
  b = point(2, 0, 0.001),
  c = point(3, 0, 0.002),
  right = point(4, 0.00028, 0.00196),
  left = point(5, -0.00028, 0.00196)
const junction = (tags) => ({ ...b, tags: { highway: 'motorway_junction', ...tags } })
const way = (id, points, tags) => ({
  id,
  type: 'way',
  nodes: points.map((p) => p.id),
  geometry: points.map(({ lon, lat }) => ({ lon, lat })),
  tags: { oneway: 'yes', ...tags },
})
const approach = (tags) => way(10, [a, b], { highway: 'motorway', ...tags })
const through = way(11, [b, c], { highway: 'motorway', destination: 'Mainline' })
const link = (tags = {}, points = [b, right], id = 12) =>
  way(id, points, { highway: 'motorway_link', ...tags })
function exits(elements, finish = c) {
  const route = { distance: 222.39, coordinates: [a, b, finish].map((p) => [p.lon, p.lat]) }
  const osm = {
    osm3s: { timestamp_osm_base: 'test', copyright: 'www.openstreetmap.org ODbL' },
    elements,
  }
  return extractSigns(route, osm).filter((e) => e.type === 'exit')
}

test('directional link tags identify a signed exit even when Overpass omits the untagged node', () => {
  const branch = link(
    {
      oneway: '-1',
      highway: 'trunk_link',
      'destination:backward': 'Chalco',
      'destination:forward': 'Wrong city',
      'destination:street:backward': 'Avenida Central',
      'destination:ref:backward': 'MEX 150D',
      'destination:ref:to:backward': 'MEX 115',
      'junction:ref': '4B',
    },
    [right, b],
  )
  const parts = [approach({ highway: 'trunk' }), through, branch]
  const [record] = exits(parts)
  assert.equal(record.evidence, 'signed-link')
  assert.equal(record.exit, '4B')
  assert.equal(record.dest, 'Chalco;Avenida Central')
  assert.equal(record.ref, 'MEX 150D')
  assert.equal(record.refTo, 'MEX 115')
  assert.equal(record.taken, false)
  assert.equal(record.side, undefined)
  assert.equal(record.exclusive, undefined)
  assert.deepEqual(record.branch.coordinates[0], [b.lon, b.lat])
  assert.deepEqual(record.sources, [
    'https://www.openstreetmap.org/node/2',
    'https://www.openstreetmap.org/way/12',
    'https://www.openstreetmap.org/way/10',
  ])
  const [chosen] = exits(parts, right)
  assert.equal(chosen.taken, true)
  assert.equal(chosen.branch, undefined)
})
test('number, street, destination route and junction name work independently without invented labels', () => {
  const base = [approach(), through]
  for (const [tag, value, field, expected] of [
    ['junction:ref', '23A', 'exit', '23A'],
    ['destination:street', 'Main Street', 'dest', 'Main Street'],
    ['destination:ref', 'US 101', 'ref', 'US-101'],
    ['destination:ref:to', 'I 80', 'refTo', 'I-80'],
    ['exit_to', 'Airport', 'dest', 'Airport'],
  ]) {
    const [e] = exits([...base, link({ [tag]: value })])
    assert.equal(e[field], expected)
    assert.equal(e.side, undefined)
  }
  const [named] = exits([...base, junction({ name: 'Harbour Junction' }), link()])
  assert.equal(named.name, 'Harbour Junction')
  assert.equal(named.dest, 'Harbour Junction')
  assert.equal(named.exit, undefined)
  assert.deepEqual(
    exits([...base, junction({ name: 'Harbour Junction', 'name:signed': 'no' }), link()]),
    [],
  )
  assert.deepEqual(exits([...base, link({ name: 'Connector', ref: '7' })]), [])
})
test('independent numbered splits share a station and use only corresponding signed lane evidence', () => {
  const base = [
    approach({
      lanes: '3',
      'turn:lanes': 'left|through|through;right',
      'destination:lanes': 'West|Mainline|East',
    }),
    through,
    junction({ ref: '7' }),
  ]
  const x = link({ destination: 'West', 'junction:ref': '7A' }, [b, left], 13)
  const y = link({ destination: 'East', 'junction:ref': '7B' })
  const result = exits([...base, y, x], right)
  assert.deepEqual(
    result.map((r) => [r.at, r.exit, r.dest, r.side, r.taken, r.exclusive]),
    [
      [111.2, '7A', 'West', 'left', false, true],
      [111.2, '7B', 'East', 'right', true, undefined],
    ],
  )
  assert.deepEqual(result, exits([...base, x, y], right))
  x.tags.destination = 'East'
  assert.ok(
    exits([...base, x, y], right).every((e) => e.side === undefined && e.exclusive === undefined),
  )
  x.tags['junction:ref'] = '7B'
  x.tags.destination = 'West'
  const [ambiguous] = exits([...base, x, y])
  assert.equal(ambiguous.dest, undefined)
  assert.equal(ambiguous.branch, undefined)
  assert.equal(exits([...base, x, y], right)[0].dest, 'East')
})
test('entrances, private links, mismatched geography and unsigned branch ends are excluded', () => {
  const base = [approach(), through]
  for (const policy of [
    { access: 'private' },
    { access: 'no' },
    { vehicle: 'delivery' },
    { motor_vehicle: 'no' },
    { motorcar: 'private' },
    { 'motorcar:forward': 'no' },
    { hov: 'designated' },
    { 'access:conditional': 'no @ (wet)' },
    { oneway: 'reversible' },
  ]) {
    assert.deepEqual(exits([...base, link({ destination: 'East', ...policy })]), [])
  }
  const entrance = link({ destination: 'East' }, [right, b])
  assert.deepEqual(exits([...base, junction({ ref: '3' }), entrance]), [])
  assert.deepEqual(exits([approach({ highway: 'motorway_link' }), junction({ ref: '3' }), through]), [])
  assert.deepEqual(exits([...base, link({ destination: 'East' }, [point(2, 0.0003, 0.001), right])]), [])
  assert.deepEqual(exits([...base, link({ oneway: 'no', 'destination:backward': 'Inbound' })]), [])
  assert.deepEqual(
    exits([approach({ highway: 'residential' }), through, link({ destination: 'On ramp' })]),
    [],
  )
  assert.deepEqual(exits([approach(), link({ destination: 'East' })]), [])
})
