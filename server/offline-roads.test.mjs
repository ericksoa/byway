import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indexRoads } from '../scripts/corridor/offline_roads.mjs'
import { offlineRoads } from '../src/offline-roads.js'
import { projection } from '../src/geography.js'
import { tileKey } from '../src/street-data.js'
import { districtRoads } from './district-roads.mjs'
import { districtRoads as drawRoads } from '../src/district-mesh.js'

const project = (lat, lon) => [lon, lat]
const way = (id, points, tags = {}) => ({
  type: 'way',
  id,
  tags: { highway: 'residential', ...tags },
  geometry: points.map(([lon, lat]) => ({ lon, lat })),
})
const layers = (cells) => [...cells.values()].map((offlineRoads) => ({ offlineRoads }))

test('offline cells retain crossing edges, rejoin overlaps and respect reverse one-way bridges', () => {
  const line = [-0.003, 0.001, 0.003, 0.005, 0.006, 0.009, 0.011].map((x) => [x, -0.002])
  const bridge = way(1, line, { oneway: '-1', bridge: 'yes', layer: '1', width: '7.3', lanes: '2' })
  const long = way(
    2,
    [
      [-0.02, 0.0004],
      [0.02, 0.0004],
    ],
    { highway: 'secondary' },
  )
  const keys = [tileKey(line[1]), tileKey(line[4])]
  const cells = indexRoads(keys, [
    bridge,
    bridge,
    long,
    way(3, line, { highway: 'footway', footway: 'crossing' }),
    way(4, line, { motor_vehicle: 'no' }),
  ])
  const [first, second] = layers(cells)
  const result = offlineRoads({ project }, [second, first, second])
  assert.equal(result.length, 2)
  assert.deepEqual(result[0].line, [...line].reverse())
  assert.equal(result[0].brunnel, 'bridge')
  assert.equal(result[0].layer, 1)
  assert.equal(result[0].width, 7.3)
  assert.equal(result[0].lanes, 2)
  assert.equal(result[0].oneway, true)
  assert.deepEqual(result[1].line, [
    [-0.02, 0.0004],
    [0.02, 0.0004],
  ])
  assert.deepEqual(result, offlineRoads({ project }, [first, second]))
})

test('missing cells never create shortcuts and mapped crossings survive partial tile coverage', () => {
  const props = { width: 6, class: 'residential' }
  const axis = (...xs) => xs.map((x) => [x, 0])
  const part = (start, ...xs) => [10, start, axis(...xs), props]
  const first = { offlineRoads: [part(0, 0, 10, 20)] }
  const crossing = [
    12,
    0,
    [
      [10, -10],
      [10, 10],
    ],
    props,
  ]
  const next = { offlineRoads: [part(4, 60, 70), crossing] }
  const known = { ...props, line: axis(0, 20) }
  const all = offlineRoads({ project }, [first, next])
  assert.deepEqual(
    all.filter((q) => q.id === 10).map((q) => q.line),
    [axis(0, 10, 20), axis(60, 70)],
  )
  const city = { project, roads: [known] }
  assert.equal(offlineRoads(city, [{}]), city.roads)
  const partial = offlineRoads(city, [first, next])
  assert.equal(partial.length, 3)
  assert.equal(partial[0], known)
  assert.deepEqual(partial[1].line, axis(60, 70))
  assert.deepEqual(
    partial[2].line,
    [-10, 0, 10].map((x) => [10, x]),
  )
})

test('Carmel and Bixby have projected pavement and side streets without a vector provider', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Offline')
  })
  for (const [lon, lat, ids] of [
    [-121.922707, 36.5551438, ['Ocean Avenue', 'Dolores Street']],
    [-121.9025937, 36.3725015, ['Bixby Creek Bridge', 'Coast Road']],
  ]) {
    const { osm } = await districtRoads({
      coordinates: [
        [lon, lat],
        [lon + 0.00001, lat],
      ],
    })
    const frame = { ...projection(lat, lon), ground: () => 10 }
    const cells = indexRoads([tileKey([lon, lat])], osm.elements)
    const roads = offlineRoads(frame, layers(cells))
    for (const name of ids)
      assert.ok(
        roads.some((r) => r.name === name && r.line.some((p) => Math.hypot(...p) < 1)),
        name,
      )
    const mesh = drawRoads({ ...frame, roads }, { x: 0, z: 0 }, [], () => {})
    assert.ok(mesh.segments > 1 && mesh.p.length > 0 && mesh.p.every(Number.isFinite))
  }
  assert.equal(fetch.mock.callCount(), 0)
})
