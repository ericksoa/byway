import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routeMarker, routeMarkers, normalizeRefs, assembly } from '../src/route-shields.js'
import { locateSign } from '../src/placards.js'
import { highwayPlan } from '../src/guides.js'
import { extractSigns } from './signs.mjs'

test('the route network and the marker site distinguish identical numbers', () => {
  const us = { region: 'US-CA' }
  const highway = routeMarker('101', { ...us, network: 'us-highway' })
  assert.equal(highway.kind, 'US')
  assert.equal(highway.ratio, 1.25)
  assert.equal(routeMarker('101', { ...us, network: 'us-state' }).kind, 'CA')
  assert.equal(routeMarker('101', us).kind, 'text')
  assert.equal(routeMarker('101', { network: 'us-interstate' }).kind, 'I')
  assert.equal(routeMarker('US 101', { network: 'us-interstate' }).kind, 'text')
  assert.equal(routeMarker('SR-20', { region: 'US-OR' }).kind, 'text')
  assert.equal(routeMarker('SR 99', { region: 'US-CA', washington: true }).kind, 'CA')
  assert.equal(routeMarker('CA-1', { region: 'CA-BC' }).kind, 'text')
  assert.equal(routeMarker('I 80 Business', us).kind, 'text')
  const byPoint = (point) =>
    locateSign({ type: 'road', point }, { id: 'us/seattle', region: 'Washington' }, null, null, {})
  assert.equal(routeMarker('SR 520', byPoint([-122.34, 47.6])).kind, 'WA')
  assert.equal(routeMarker('SR 9A', byPoint([-73.98, 40.75])).kind, 'NY')
  assert.equal(routeMarker('SR 1', byPoint([-122.43, 37.78])).kind, 'CA')
  assert.equal(byPoint([-0.17, 51.45]).international, true)
})

test('concurrent route shields preserve number suffixes, distinct directions and TO legends', () => {
  const refs = normalizeRefs(' I 280 north ; US 101 South ; NY 9A; CA 1 N; CA 1 South ')
  assert.equal(refs, 'I-280 North;US-101 South;NY-9A;CA-1 North;CA-1 South')
  const all = routeMarkers({ ref: refs + ';I 280 North', refTo: 'SR 85;I 880', region: 'US-CA' })
  assert.deepEqual(
    all.map((r) => [r.kind, r.number, r.direction, r.to]),
    [
      ['I', '280', 'NORTH', false],
      ['US', '101', 'SOUTH', false],
      ['NY', '9A', undefined, false],
      ['CA', '1', 'NORTH', false],
      ['CA', '1', 'SOUTH', false],
      ['CA', '85', undefined, true],
      ['I', '880', undefined, true],
    ],
  )
  const [{ ref }] = highwayPlan(
    [{ type: 'road', ref: 'I 80;I 580 West', at: 0, until: 400, highway: 'motorway' }],
    [],
    (s) => s,
  ).boards
  assert.equal(ref, 'I-80;I-580 West')
  assert.ok(assembly({ ref }).w > 2)
  assert.equal(routeMarker('US Highway 101').kind, 'US')
})

const at = (id, lon, lat) => ({ type: 'node', id, lon, lat })
const way = (id, points, tags) => ({
  type: 'way',
  id,
  nodes: points.map((p) => p.id),
  geometry: points,
  tags,
})
const osm = (...elements) => ({
  osm3s: { timestamp_osm_base: 'test', copyright: 'openstreetmap.org ODbL' },
  elements,
})
const a = at(1, -122, 37),
  b = at(2, -122, 37.001),
  c = at(3, -122, 37.002)
const route = { coordinates: [a, b, c].map((p) => [p.lon, p.lat]), distance: 222.39 }

test('use directional references and only the correct branch of a shared exit number', () => {
  const node = { ...b, tags: { highway: 'motorway_junction', ref: '2' } }
  const road = way(1, [a, b], {
    highway: 'motorway',
    oneway: 'yes',
    ref: 'I 5',
    lit: 'yes',
    layer: '-1',
    lanes: '3',
    'turn:lanes': 'through|through|merge_to_left',
  })
  const wrong = way(2, [b, at(4, -122.002, 37.002)], {
    highway: 'motorway_link',
    oneway: 'yes',
    'junction:ref': '2',
    'destination:ref': 'CA 99',
  })
  const right = way(3, [c, b], {
    highway: 'motorway_link',
    oneway: '-1',
    'junction:ref': '2',
    'destination:ref:backward': 'US 101 South',
    'destination:ref:forward': 'US 101 North',
    'destination:ref:to:backward': 'CA 85',
    'destination:backward': 'San Jose',
  })
  const signs = extractSigns(route, osm(node, road, wrong, right))
  const exit = signs.find((s) => s.type === 'exit')
  assert.equal(exit.ref, 'US-101 South')
  assert.equal(exit.refTo, 'CA-85')
  assert.equal(exit.dest, 'San Jose')
  assert.equal(exit.taken, true)
  assert.deepEqual(exit.sources, [
    'https://www.openstreetmap.org/node/2',
    'https://www.openstreetmap.org/way/3',
  ])
  const first = signs.find((s) => s.type === 'road')
  assert.equal(first.mergeSide, 'right')
  assert.equal(first.layer, -1)
  assert.equal(first.lit, 'yes')
})

test('reverse travel selects the signed route and lane direction, never compass based on heading', () => {
  const reverse = { ...route, coordinates: route.coordinates.toReversed() }
  const tags = {
    highway: 'trunk',
    lit: 'automatic',
    layer: '1.5',
    'ref:forward': 'US 101 North',
    'ref:backward': 'US 101 South',
    'turn:lanes:backward': 'merge_to_right|through',
    'turn:lanes': 'through|merge_to_left',
  }
  const data = osm(way(3, [a, b, c], tags))
  const row = (r) => extractSigns(r, data).find((s) => s.type === 'road')
  assert.equal(row(route).mergeSide, undefined)
  const backward = row(reverse)
  assert.equal(backward.mergeSide, 'left')
  assert.equal(backward.ref, 'US-101 South')
  assert.equal(backward.layer, undefined)
  assert.equal(backward.lit, undefined)
  tags['lanes:backward'] = '3'
  assert.equal(row(reverse).mergeSide, undefined)
})
