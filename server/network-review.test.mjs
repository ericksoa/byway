import assert from 'node:assert/strict'
import { test } from 'node:test'
import { network, meters, traversals, routeFor, serviceAudit } from '../scripts/network-review/graph.mjs'
const point = (x, y = 0) => [x * 0.001, y * 0.001]
const rect = (lo, hi) => [point(lo, -4), point(hi, -4), point(hi, 4), point(lo, 4), point(lo, -4)]
const boundary = { type: 'Polygon', coordinates: [rect(-5, 5)] }
function way(id, nodes, coords, tags = {}) {
  return {
    type: 'way',
    id,
    nodes,
    tags: { highway: 'residential', ...tags },
    geometry: coords.map(([x, y = 0]) => {
      const [lon, lat] = point(x, y)
      return { lon, lat }
    }),
  }
}
const extract = (...elements) => ({
  elements,
  osm3s: { timestamp_osm_base: '2026-01-01T00:00:00Z', copyright: 'openstreetmap.org data ODbL' },
})
test('a way with both endpoints outside is clipped to disjoint islands and excludes a hole', () => {
  const hole = rect(-1, 1).map(([x, y]) => [x, y / 2])
  const polygon = { type: 'MultiPolygon', coordinates: [[rect(-5, 5), hole], [rect(6, 7)]] }
  const g = network(extract(way(1, [1, 2], [[-9], [9]])), polygon)
  const trips = traversals(g)
  assert.equal(trips.length, 3)
  assert.ok(Math.abs(g.edges.reduce((s, e) => s + e.length, 0) - meters(point(0), point(9))) < 1e-6)
  for (const trip of trips) assert.equal(trip.length, 1)
})
test('real junction IDs split sections, while a bridge crossing never supplies a turn', () => {
  const g = network(
    extract(
      way(1, [1, 2, 3], [[-2], [0], [2]], { name: 'Main Street' }),
      way(2, [4, 2, 5], [[0, -2], [0], [0, 2]], { name: 'Bay Street' }),
      way(3, [7, 8, 9], [[-1, -1], [0], [1, 1]], { bridge: 'yes', oneway: '-1' }),
      { type: 'node', id: 2, lon: 0, lat: 0, tags: { highway: 'traffic_signals' } },
    ),
    boundary,
  )
  const routes = traversals(g, 2)
  assert.equal(routes[0][0].a, 2)
  assert.equal(g.edges.length, 5)
  assert.equal(new Set(routes.flat().map((a) => a.e.key)).size, 5)
  assert.equal(routes.flat().length, 5)
  assert.equal(routes.flat().find((a) => a.e.way === 3).a, 9)
  const along = traversals(g).find((trip) => trip[0].e.way === 1)
  const { route, events } = routeFor(g, along)
  assert.equal(route.coordinates.length, 3)
  assert.ok(events.some((e) => e.type === 'street' && e.name === 'Bay Street'))
  assert.ok(events.some((e) => e.type === 'signal'))
})
test('public access, blocked gates, signed service lanes and directional turns apply before stitching', () => {
  const service = { highway: 'service' }
  const graph = network(
    extract(
      way(1, [1, 2], [[-2], [0]], { oneway: 'yes' }),
      way(2, [2, 3], [[0], [2]], { ...service, name: 'Local Lane' }),
      way(3, [2, 4, 5], [[0], [0, 1], [0, 2]], { ...service, access: 'yes' }),
      way(4, [6, 7], [[0], [1]], { access: 'private' }),
      way(5, [8, 9], [[0], [1]], { ...service, service: 'driveway' }),
      way(6, [10, 11], [[0], [1]], service),
      way(7, [12, 13], [[0], [1]], { ...service, service: 'parking_aisle', access: 'permissive' }),
      way(8, [14, 15], [[0], [1]], { 'motorcar:conditional': 'no @ (20:00-23:00)' }),
      way(9, [16, 17], [[0], [1]], { highway: 'footway' }),
      {
        type: 'relation',
        id: 1,
        tags: { type: 'restriction', restriction: 'only_left_turn' },
        members: [
          { role: 'from', type: 'way', ref: 1 },
          { role: 'via', type: 'node', ref: 2 },
          { role: 'to', type: 'way', ref: 3 },
        ],
      },
    ),
    boundary,
    { elements: [{ type: 'node', id: 4, tags: { barrier: 'bollard' } }] },
  )
  assert.equal(graph.excluded.length, 6)
  const runs = traversals(graph, 1)
  assert.deepEqual(
    runs[0].map((a) => a.e.way),
    [1, 3],
  )
  assert.equal(runs.flat().length, 4)
  for (const trip of runs) for (const a of trip.slice(1)) assert.notEqual(a.a, 4)
  assert.equal(
    graph.out.get(2).some((a) => a.e.way === 1),
    false,
  )
})

test('a clipped one-way freeway keeps its road metadata at the city cut', () => {
  const g = network(extract(way(1, [1, 2], [[-6], [6]], { highway: 'motorway', lanes: '3' })), boundary)
  const { route, events } = routeFor(g, traversals(g)[0])
  const row = events.find((e) => e.type === 'road')
  assert.ok(row.oneway)
  assert.equal(row.lanes, 3)
  assert.equal(row.at, 0)
  assert.equal(row.until, route.distance)
  assert.equal(events.length, 1)
})

test('service QA follows unconfirmed stubs only, without repeating the public graph', () => {
  const tags = { highway: 'service' }
  const source = extract(
    way(1, [1, 2], [[-2], [0]], { name: 'Main Street' }),
    way(2, [2, 3], [[0], [2]], { ...tags, oneway: 'yes' }),
    way(3, [3, 4], [[2], [3]], { ...tags, service: 'alley' }),
    way(4, [3, 5], [[2], [2, 2]], { ...tags, access: 'private' }),
    way(5, [2, 6], [[0], [0, 2]], { ...tags, service: 'parking_aisle' }),
    way(6, [2, 7], [[0], [0, -2]], { ...tags, service: 'driveway' }),
  )
  const ordinary = network(source, boundary)
  const extra = serviceAudit(network(source, boundary, {}, true))
  assert.deepEqual(
    ordinary.edges.map((e) => e.way),
    [1, 3],
  )
  assert.deepEqual(
    extra.edges.map((e) => e.way),
    [2],
  )
  assert.deepEqual(
    traversals(extra)
      .flat()
      .map((a) => [a.a, a.b]),
    [[2, 3]],
  )
})
