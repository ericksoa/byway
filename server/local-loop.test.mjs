import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localLoop } from './local-loop.mjs'
import { circuit } from './local-roads.mjs'

// A 150 m cul-de-sac off a one-way square. The building sits 10 m off
// the pavement, between the two mapped vertices on the stem.
const point = (x = 0, y = 0) => ({ lon: x / 111195, lat: y / 111195 })
const coord = ({ lon, lat }) => [lon, lat]
const nodes = [null, point(-150), point(), point(300), point(300, 300), point(0, 300)]
const origin = { ...point(-60, 10), street: 'Example Court' }
const center = {
  ...point(),
  name: 'Meadow, Exampleton',
  boundary: {
    type: 'Polygon',
    coordinates: [
      [point(-200, -50), point(350, -50), point(350, 350), point(-200, 350), point(-200, -50)].map(
        coord,
      ),
    ],
  },
}
const names = ['Oak Road', 'Pine Street', 'Birch Lane', 'Alder Way']
const elements = [
  { type: 'node', id: 1, ...nodes[1], tags: { highway: 'turning_circle', diameter: '20' } },
  ...[origin.street, ...names].map((name, i) => {
    const ids = [i + 1, i === 4 ? 2 : i + 2]
    return {
      type: 'way',
      id: i + 10,
      nodes: ids,
      geometry: ids.map((id) => nodes[id]),
      tags: { name, highway: 'residential', oneway: i ? 'yes' : 'no' },
    }
  }),
  { type: 'node', id: 7, ...point(150, 320), tags: { name: 'Meadow Park', leisure: 'park' } },
]
const request = {
  from: '812 Example Ct',
  area: 'Meadow',
  locale: 'Exampleton',
  turnaround: true,
  seconds: 240,
  topic: 'history',
}
const lookup = {
  search: async (query) => {
    assert.ok(['Example Ct, Exampleton', 'Meadow, Exampleton'].includes(query))
    return [query.startsWith('Meadow') ? center : nodes[2]]
  },
  map: async (query) => {
    assert.ok(!query.includes('812'))
    return {
      osm3s: { timestamp_osm_base: '2025-01-01', copyright: 'OpenStreetMap.org ODbL' },
      elements: query.includes('addr:housenumber')
        ? [{ center: point(-60, 10), tags: { 'addr:housenumber': '812', 'addr:street': origin.street } }]
        : elements,
    }
  },
}

function routed(start, end, pins, options) {
  assert.deepEqual(start, end)
  assert.equal(start.street, origin.street)
  assert.equal(options.localLoop, true)
  assert.deepEqual(
    pins.slice(1).map((p) => p.name),
    names,
  )
  const line = [point(-60), pins[0], nodes[2]]
  for (const [i, pin] of pins.slice(1).entries()) line.push(pin, nodes[i === 3 ? 2 : i + 3])
  line.push(point(-60))
  return {
    from: start,
    to: end,
    coordinates: line.map(coord),
    distance: 1500,
    duration: 165,
    roads: [
      { at: 0, name: origin.street },
      ...names.map((name, i) => ({ name, at: 240 + 300 * i })),
      { at: 1440, name: origin.street },
    ],
    snaps: [0, 90, 390, 690, 990, 1290, 1500].map((at) => ({
      at,
      meters: at === 0 || at === 1500 ? 10 : 0,
    })),
  }
}

test('the loop visits the mapped turning circle first and returns along connected streets', async () => {
  const result = await localLoop(request, { ...lookup, route: routed })
  const { route, loop, stops } = result
  assert.deepEqual(route.coordinates[0], route.coordinates.at(-1))
  assert.deepEqual(route.coordinates[1], coord(nodes[1]))
  assert.deepEqual(route.turnarounds, [
    { at: 90, radius: 10, source: 'https://www.openstreetmap.org/node/1' },
  ])
  assert.equal(stops[1].at, 90)
  assert.equal(stops.at(-1).at, route.distance)
  assert.equal(loop.inside, 1)
  assert.ok(loop.boundary && loop.turnaround)
  assert.ok(Math.abs(route.duration - request.seconds) < 0.1)
  assert.ok(result.localChapters.some((row) => row.title === 'Meadow Park'))
  assert.ok(!JSON.stringify(result).includes(request.from))
})

test('a private spur or a turning circle on a different street cannot satisfy a turnaround', () => {
  const options = { ...request, radius: 900 }
  assert.throws(() => circuit([], center, origin, options), /connected local roads/)
  assert.throws(() => circuit(elements, center, undefined, options), /starting street/)
  assert.throws(() => circuit(elements.slice(1), center, origin, options), /turning circle/)
  assert.throws(
    () => circuit(elements, center, { ...origin, street: 'Other Court' }, options),
    /turning circle/,
  )
  const restricted = structuredClone(elements)
  restricted[1].tags.access = 'private'
  assert.throws(
    () => circuit(restricted, center, origin, options),
    /turning circle|connected local roads/,
  )
})

test('broken street connections and router detours cannot become a preview', async () => {
  const disconnected = async () => {
    throw Error('No connected road route found.')
  }
  await assert.rejects(localLoop(request, { ...lookup, route: disconnected }), /continuous loop/)
  const detour = (start, end, pins, options) => {
    // The fake router covers one lap. Longer retry requests have no route.
    if (pins.length > names.length + 1) return disconnected()
    const road = routed(start, end, pins, options)
    road.roads[1].freeway = true
    return road
  }
  await assert.rejects(localLoop(request, { ...lookup, route: detour }), /continuous loop/)
})
