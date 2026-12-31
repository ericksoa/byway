import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routeMarker, routeMarkers, assembly } from '../src/route-shields.js'

test('ODOT TM212 retains suffixes and narrows markers with two digit ones', () => {
  const region = 'US-OR'
  assert.equal(routeMarker('217', { region }).kind, 'text')
  assert.equal(routeMarker('217', { region, network: 'us-state' }).kind, 'OR')
  assert.equal(routeMarker('217', { region, network: 'us-highway' }).kind, 'US')
  assert.equal(routeMarker('OR 22').ratio, 1)
  assert.equal(routeMarker('OR 211').ratio, 1)
  assert.equal(routeMarker('OR 217').ratio, 1.25)
  const west = routeMarker('OR-99W North', { region })
  assert.deepEqual([west.kind, west.number, west.direction], ['OR', '99W', 'NORTH'])
})

test('a connecting TO stays over the right shield and above its own direction across rows', () => {
  const { cells, h } = assembly({
    region: 'US-OR',
    ref: 'OR 99W North;OR 217;TO I 5 South',
    refTo: 'I 5 South;US 101',
  })
  assert.equal(cells.length, 2)
  assert.deepEqual(
    cells.map((c) => c.plates),
    [[['NORTH'], [], ['TO', 'SOUTH']], [['TO']]],
  )
  assert.ok(cells[0].top > 1 && cells[1].top > 0.5 && h > 3.5)
})

test('Québec arterial and route networks select distinct shields with French directions', () => {
  const region = 'CA-QC'
  const signs = routeMarkers({ region, ref: 'A-20 Est;R-132 West;VERS A-15 Nord', refTo: 'A 15 N' })
  assert.deepEqual(
    signs.map((m) => [m.kind, m.number, m.direction, m.to]),
    [
      ['QC-A', '20', 'EST', false],
      ['QC-R', '132', 'OUEST', false],
      ['QC-A', '15', 'NORD', true],
    ],
  )
  assert.equal(routeMarker('20', { region, network: 'ca-provincial-arterial' }).kind, 'QC-A')
  assert.equal(routeMarker('132', { region, network: 'ca-provincial' }).kind, 'QC-R')
  assert.equal(routeMarker('20', { region }).kind, 'text')
  assert.equal(routeMarker('20', { region: 'CA-ON', network: 'ca-provincial-arterial' }).kind, 'text')
  assert.equal(routeMarker('I-87', { region }).kind, 'text')
  const listed = routeMarkers({
    region,
    type: 'reassurance',
    highway: 'motorway',
    name: 'Autoroute Jean-Lesage',
    ref: '20',
    refTo: '132',
  })
  assert.deepEqual(
    listed.map((m) => m.kind),
    ['QC-A', 'text'],
  )
})

test('British motorway connections use brackets, and a plain A number needs road-class evidence', () => {
  const region = 'GB'
  const [a, m, link] = routeMarkers({ region, ref: 'A1(M);M25', refTo: 'M4' })
  assert.equal(a.kind, 'GB')
  assert.equal(a.number, 'A1(M)')
  assert.equal(m.bg, a.bg)
  assert.equal(link.inlineTo, true)
  assert.equal(link.number, 'M4')
  assert.equal(assembly({ region, refTo: 'M4' }).cells[0].top, 0)
  const primary = routeMarker('A11', { region, network: 'gb-trunk' })
  const ordinary = routeMarker('A11', { region, network: 'gb-primary' })
  assert.notEqual(primary.bg, ordinary.bg)
  assert.equal(ordinary.bg, routeMarker('B1234', { region }).bg)
  assert.equal(routeMarker('A11', { region }).kind, 'text')
})

test('MLIT national and expressway markers preserve route groups and circular routes', () => {
  const region = 'JP'
  const listed = routeMarkers({ region, ref: 'E1;E1A;C4;CA;国道246号;National Route 246' })
  assert.deepEqual(
    listed.map((m) => m.kind),
    ['JP-express', 'JP-express', 'JP-express', 'JP-express', 'JP'],
  )
  assert.ok(listed[1].ratio > listed[0].ratio)
  assert.equal(routeMarker('246', { region }).kind, 'text')
  assert.equal(routeMarker('246', { region, network: 'jp-national' }).kind, 'JP')
  assert.equal(routeMarker('1', { region, type: 'road', name: '桜田通り;国道1号' }).kind, 'JP')
  assert.equal(routeMarker('1', { region, type: 'exit', name: '国道1号' }).kind, 'text')
  assert.equal(routeMarker('C1', { region }).kind, 'text')
})
