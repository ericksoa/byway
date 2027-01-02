import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { extractSigns, signsFor, signsWindow } from './signs.mjs'
import { citySigns } from '../src/city-signs.js'
import { matchSigns } from '../src/sign-match.js'
import { loadCity } from '../src/cities.js'
import { trackFor } from '../src/trip.js'

test('Bay Bridge events trace actual route edges, direction and approach lanes', async () => {
  const east = await signsFor('sf-oakland')
  const west = await signsFor('sf-oakland', true)
  const spans = east.filter((r) => r.type === 'road')
  assert.ok(
    spans.every(
      (r, i) =>
        r.until > r.at &&
        r.sources.includes('https://www.openstreetmap.org/way/' + r.id) &&
        (!i || r.at >= spans[i - 1].until),
    ),
  )
  assert.ok(spans.some((r) => r.ref === 'I-80' && r.bridge && r.lanes === 5 && r.oneway))
  assert.ok(spans.some((r) => r.ref === 'I-80' && r.tunnel && r.lanes === 5))
  const left = east.find((s) => s.exit === '4A')
  assert.equal(left.side, 'left')
  assert.equal(left.dest, 'Treasure Island')
  assert.ok(left.sources.includes('https://www.openstreetmap.org/way/179235221'))
  assert.equal(east.find((s) => s.exit === '4B').dest, undefined)
  assert.equal(west.find((s) => s.exit === '4').side, 'right')
})

test('the SF sign inventory and street ranges provide independent evidence', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const route = JSON.parse(await readFile('data/routes/sf-oakland.json'))
  const city = await loadCity(route.from.lat, route.from.lon)
  const crossings = await citySigns(city)
  const signs = matchSigns({ city, route, controls: [], crossings, track: trackFor(route), d: 0 })
  const powell = signs.find((s) => s.name === 'Powell Street')
  assert.equal(powell.block, 300)
  assert.equal(powell.blockRight, true)
  assert.ok(powell.sources.some((url) => url.includes('cnn=10678000')))
  // Only retired blades were present at this junction in the snapshot.
  assert.equal(powell.sfmta, undefined)
  const post = signs.find((s) => s.name === 'Post Street')
  assert.equal(post.sfmta, true)
  assert.equal(post.inventoryId, 'S235802')
  assert.equal(post.block, 400)
  assert.equal(post.blockRight, false)
  assert.equal(post.evidence, 'intersection')
  assert.equal(post.height, 8 * 0.0254)
})

test('long trips fetch bounded OSM windows, cached in original route meters', async (t) => {
  const coordinates = Array.from({ length: 7001 }, (_, i) => [i * 0.0005, 0])
  const route = { coordinates, distance: 111195 * 3.5 }
  const calls = t.mock.method(globalThis, 'fetch', async (_, req) => {
    const path = req.body
      .get('data')
      .match(/node\(around:2,([^)]+)\)/)[1]
      .split(',')
      .map(Number)
    assert.ok(path.length < 6500 * 2)
    const [lat, lon] = path
    const way = {
      type: 'way',
      id: 213,
      nodes: [1, 2, 3],
      tags: { highway: 'primary', oneway: 'yes', 'lanes:forward': '2', width: '7.4' },
      geometry: [0, 1, 2].map((i) => ({ lat, lon: lon + i * 0.0005 })),
    }
    return Response.json({
      osm3s: { copyright: 'openstreetmap.org ODbL', timestamp_osm_base: 'test' },
      elements: [way],
    })
  })
  const window = await signsWindow(route, 180000)
  assert.ok(window.start >= 167940 && window.start <= 168000)
  assert.ok(window.end >= 215000 && window.end < 215060)
  assert.equal(window.rows.length, 1)
  const [road] = window.rows
  assert.equal(road.at, window.start)
  assert.ok(Math.abs(road.until - road.at - 111.195) < 0.2)
  assert.equal(road.lanesForward, 2)
  assert.equal(road.lanesBackward, undefined)
  assert.equal(road.width, 7.4)
  await signsWindow(route, 180000)
  assert.equal(calls.mock.callCount(), 1)
})

test('clipped endpoints retain the adjoining directed road and only real nodes carry signs', () => {
  const way = {
    type: 'way',
    id: 81,
    nodes: [1, 2, 3, 4],
    geometry: [0, 1, 2, 3].map((x) => ({ lon: x / 1000, lat: 0 })),
    tags: { highway: 'primary', lanes: '2', oneway: 'yes', ref: 'US 20', maxspeed: '30 mph' },
  }
  const signals = way.geometry.map((point, i) => ({
    type: 'node',
    id: i + 1,
    ...point,
    tags: { highway: 'traffic_signals' },
  }))
  const run = (road, points, ...extra) =>
    extractSigns(
      { coordinates: points, distance: 222.39 },
      {
        elements: [road, ...signals, ...extra],
        osm3s: { timestamp_osm_base: 'test', copyright: 'openstreetmap.org ODbL' },
      },
    )
  const points = [0.5, 1, 2, 2.5].map((x) => [x / 1000, 0])
  for (const [oneway, dir, coords] of [
    ['yes', 'forward', points],
    ['-1', 'backward', points.toReversed()],
  ]) {
    const rows = run({ ...way, tags: { ...way.tags, oneway } }, coords)
    const roads = rows.filter((r) => r.type === 'road')
    assert.deepEqual(
      roads.map((r) => [r.at, r.until, r.id, r.dir, r.lanes]),
      [[0, 222.4, way.id, dir, 2]],
    )
    assert.deepEqual(
      rows.filter((r) => r.type === 'signal').map((r) => r.point),
      coords.slice(1, 3),
    )
    assert.deepEqual(
      rows.filter((r) => r.at === 0 || r.at === 222.4).map((r) => r.type),
      ['road'],
    )
  }
  assert.deepEqual(run(way, points.toReversed()), [])
  const initial = (rows) => rows.find((r) => r.at === 0)
  assert.equal(initial(run(way, [[0.0005, 0.00001], ...points.slice(1)])), undefined)
  const overlap = { ...way, id: 82, nodes: [5, 6], geometry: [{ lon: 0.0002, lat: 0 }, way.geometry[1]] }
  assert.equal(initial(run(way, points, overlap)), undefined)
  const other = { ...way, nodes: way.nodes.slice(1), geometry: way.geometry.slice(1) }
  assert.equal(initial(run(other, points, overlap)), undefined)
})
