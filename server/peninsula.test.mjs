import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { routeBetween } from './routes.mjs'
import { districtRoads } from './district-roads.mjs'
import { signsWindow, extractSigns } from './signs.mjs'
import { roadsideWindow } from './roadside.mjs'
import { routeInventory } from './native-route.mjs'
import { welcomeLine } from './welcome.mjs'
import { torinoCue } from '../src/torino-cue.js'
import { fitSpan } from '../src/overpasses.js'
import { corridorSurvey } from '../src/corridor-survey.js'
import { trackFor } from '../src/trip.js'

test('a Troutdale start or crossing reveals the high school car once per simulation', () => {
  const cue = torinoCue({ point: (at) => (at === 0 ? [-122.4, 37.77] : [-122.3894, 45.54074]) })
  const lines = [],
    crew = { welcome: (event) => lines.push(welcomeLine(event, { authorize: (x) => x })) }
  cue(0, crew)
  assert.equal(lines.length, 0)
  cue(2, crew)
  cue(0, crew)
  cue(2, crew)
  assert.equal(lines.length, 1)
  assert.equal(lines[0].speaker, 'deez')
  assert.match(lines[0].text, /white seventy-four Gran Torino.*high school/)
})

test('Peninsula drives keep their own carriageways and load all sign windows offline', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', () => {
    calls++
    throw Error('Offline')
  })
  const sf = 'San Francisco, CA',
    sj = 'San José, California'
  const outbound = await routeBetween(sf, sj),
    back = await routeBetween(sj, sf)
  assert.deepEqual(outbound.to, back.from)
  assert.deepEqual(outbound.from, back.to)
  assert.deepEqual(outbound.coordinates.at(-1), back.coordinates[0])
  for (const [r, id, ref, total] of [
    [outbound, 'us-101-south', 'US-101', 48],
    [back, 'i-280-north', 'I-280', 43],
  ]) {
    assert.equal(r.corridor, id)
    assert.ok(!r.preset && !r.episode)
    const exits = new Set(),
      roads = new Map()
    for (let at = 0; at < r.distance;) {
      const result = await signsWindow(r, at)
      for (const s of result.rows) {
        if (s.type === 'road') roads.set(s.id, s)
        if (s.type === 'exit') exits.add(s.sources[0])
      }
      if (result.end >= r.distance) break
      assert.ok(result.end > at + 4800)
      at = result.end - 4800
    }
    assert.equal(exits.size, total)
    assert.ok([...roads.values()].filter((r) => r.ref?.includes(ref)).length > 75)
    const inv = await routeInventory(r)(r.distance * 0.52, r.distance * 0.52 + 300)
    assert.ok(inv.supplemental.highways.ways.length > 0)
    assert.ok(inv.signs.some((s) => s.type === 'road' && s.ref?.includes(ref)))
    const { coordinates } = r
    assert.ok((await districtRoads({ coordinates: coordinates.slice(320, 400) })).complete)
    assert.equal(
      (await districtRoads({ coordinates: [coordinates[0], coordinates.at(-1)] })).complete,
      false,
    )
  }
  assert.ok(
    (await roadsideWindow(back, 55000)).rows.some(
      (s) => s.name === 'Crystal Springs Safety Roadside Rest Area',
    ),
  )
  assert.equal(calls, 0)
})

test('both catalog layers have unique, verified geographic tiles and no editor or contact fields', async () => {
  for (const [dir, index, file] of [
    ['data/corridors', 'index', 'roads'],
    ['public/geography', 'corridors', 'landscape'],
  ]) {
    const { chunks } = JSON.parse(await readFile(dir + '/' + index + '.json'))
    const seen = new Set()
    for (const c of chunks) {
      assert.match(c.key, /^12\/\d+\/\d+$/)
      assert.ok(!seen.has(c.key))
      seen.add(c.key)
      const bytes = await readFile(dir + '/' + c.key + '/' + file + '.json.gz')
      assert.equal(createHash('sha256').update(bytes).digest('hex'), c.sha256)
      const text = gunzipSync(bytes).toString()
      const row = JSON.parse(text)
      assert.equal(row.key, c.key)
      assert.match(row.osm3s.copyright, /ODbL/)
      assert.doesNotMatch(text, /"(phone|contact|email|user|uid|changeset|website|operator)(:|")/)
      if (file === 'roads') assert.equal(row.elements.length, c.count)
      else {
        assert.equal(row.cells.length, c.cells)
        for (const cell of row.cells) {
          assert.equal(cell.ground.length, 65 * 65)
          assert.equal(Buffer.from(cell.cover, 'base64').length, 4096)
        }
      }
    }
  }
})

test('an upper road needs a known lower crossing, grade clearance and room for its piers', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => new Response(await readFile('public' + url)))
  const route = await routeBetween('San Jose', 'San Francisco')
  const [lon, lat] = trackFor(route).point(35240)
  const layers = await corridorSurvey(lat, lon)
  assert.ok(
    layers
      .flatMap((c) => c.spans || [])
      .some((s) => s.id === 25797466 && s.crosses.some(([id]) => id === 968159285)),
  )
  assert.deepEqual(await corridorSurvey(45, -120), [])
  const span = {
    line: [
      [-55, 0],
      [55, 0],
    ],
    crosses: [[22, 0.5]],
    width: 10,
  }
  const lower = { x: 0, y: 12, z: 0, dx: 1, dz: 0, half: 8, row: { id: 22 }, freeway: true }
  const check = (q, ground = 12) =>
    fitSpan(span, [q], { ground: () => ground }, { point: (x) => Math.abs(x) < 10 })
  const deck = check(lower)
  assert.ok(deck.point(55, 0, -1.32)[1] - lower.y > 5.8)
  assert.ok(!deck.clear(55, 3) && deck.clear(32, 3))
  assert.equal(check({ ...lower, row: { id: 23 } }), undefined)
  assert.equal(check({ ...lower, dx: 0, dz: 1 }), undefined)
  assert.equal(check({ ...lower, row: { id: 22, bridge: true } }), undefined)
  assert.equal(check(lower, 0), undefined)
})

test('a collinear via pin retains its directed lane data without moving controls or bridging detours', () => {
  const geometry = [0, 0.001, 0.002, 0.003].map((lon) => ({ lon, lat: 0 }))
  const way = {
    type: 'way',
    id: 5,
    nodes: [1, 2, 3, 4],
    geometry,
    tags: { highway: 'motorway', lanes: '3' },
  }
  const signal = { type: 'node', id: 3, ...geometry[2], tags: { highway: 'traffic_signals' } }
  const data = {
    elements: [way, signal],
    osm3s: { timestamp_osm_base: '2026-12-31', copyright: 'openstreetmap.org ODbL' },
  }
  const run = (lat = 0, osm = data) =>
    extractSigns(
      {
        distance: 333.6,
        coordinates: [
          [0, 0],
          [0.001, 0],
          [0.0015, lat],
          [0.002, 0],
          [0.003, 0],
        ],
      },
      osm,
    )
  assert.deepEqual(
    run()
      .filter((v) => v.type === 'road')
      .map((v) => [v.at, v.until, v.lanes]),
    [[0, 333.6, 3]],
  )
  assert.deepEqual(
    run()
      .filter((v) => v.type === 'signal')
      .map((v) => v.point),
    [[0.002, 0]],
  )
  assert.equal(run(0.00003).filter((v) => v.type === 'road').length, 2)
  const duplicate = { ...way, id: 7, nodes: [2, 3], geometry: geometry.slice(1, 3) }
  assert.equal(
    run(0, { ...data, elements: [way, signal, duplicate] }).filter((v) => v.type === 'road').length,
    2,
  )
})
