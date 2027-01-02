import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { corridorRoads } from './corridor-roads.mjs'
import { districtRoads } from './district-roads.mjs'
import { extractSigns } from './signs.mjs'
import { oppositeSections, setCorridor, oncoming } from '../src/carriageways.js'
import { projection } from '../src/geography.js'
import { trackFor } from '../src/trip.js'
import { roadPoints } from '../src/roadway.js'
import { roadProfile } from '../src/profile.js'
import { createClearance } from '../src/clearance.js'
import { presetRoadside } from './roadside.mjs'

const frame = projection(37, -122)
const coordinate = (x, z) => frame.unproject(x, z).reverse()
function lane(id, x, tags = {}, start = 0, end = 700) {
  return {
    type: 'way',
    id,
    tags: { highway: 'motorway', ref: 'US 101', lanes: '3', ...tags },
    geometry: [-end, -start].map((z) => {
      const [lon, lat] = coordinate(x, z)
      return { lat, lon }
    }),
  }
}
function paired(direction, ways) {
  const points = Array.from({ length: 351 }, (_, i) => ({
    x: 0,
    z: -2 * i,
    y: 0,
    d: 2 * i,
    dx: 1,
    dz: 0,
    direction,
    oneway: true,
    freeway: true,
    half: 6,
    lanes: 3,
    row: { id: 1, layer: 0, highway: 'motorway', ref: 'US-101' },
  }))
  const track = {}
  setCorridor(track, corridorRoads({ elements: ways }))
  oppositeSections(track, points, frame.project, null)
  return points
}
test('both driving sides pair only opposing ways with matching references and preserve the median', () => {
  for (const direction of [1, -1]) {
    const x = -direction * 17
    const points = paired(direction, [
      lane(1, x),
      lane(3, -x),
      lane(4, x * 0.85, { ref: 'I 5' }),
      lane(5, x * 0.85, { layer: '2' }),
      lane(6, x * 0.85, { oneway: '-1' }),
      lane(7, x * 0.85, { tunnel: 'yes' }),
      lane(8, x * 0.85, { highway: 'trunk', oneway: 'no' }),
      lane(9, x),
    ])
    assert.equal(points.opposite.length, 1)
    const [run] = points.opposite
    assert.ok(run.length > 300)
    assert.ok(run.every((p) => p.id === 9 && p.half + 6 + 0.38 <= p.separation + 0.0001))
    assert.equal(createClearance(points).point(x, -200, 0), true)
    const a = oncoming(points.opposite, 200),
      b = oncoming(points.opposite, 205)
    assert.ok(a.some((c) => c.opacity === 1))
    for (const car of a) {
      assert.ok(Math.abs(car.x - x) + car.width < run[0].half)
      const next = b.find((v) => v.id === car.id)
      if (next) {
        assert.ok(next.z > car.z)
        assert.equal(next.originStation, car.originStation)
      }
    }
  }
})
test('do not bridge gaps in mapped coverage or spawn vehicles outside the measured runs', () => {
  const points = paired(1, [
    lane(2, -20, {}, 0, 212),
    lane(3, -20, {}, 300, 307),
    lane(4, -20, {}, 355, 700),
  ])
  assert.equal(points.opposite.length, 2)
  assert.ok(points.opposite[0].at(-1).d <= 212 && points.opposite[1][0].d >= 355)
  for (let d = 100; d <= 460; d += 5)
    for (const c of oncoming(points.opposite, d)) assert.ok(c.station < 212 || c.station > 355)
})
test('real highway windows preserve opposing alignment and the route after a district rebuild', async () => {
  const id = 'seattle-snoqualmie'
  const read = (f) => JSON.parse(readFileSync(f))
  const route = read('data/routes/' + id + '.json'),
    events = read('data/signs/' + id + '.json').signs
  const { highways } = await presetRoadside(id)
  const track = trackFor(route)
  const data = projection(...track.point(10000).slice().reverse())
  setCorridor(track, highways)
  const profile = roadProfile(route, track)
  profile.setMap(null, data.project)
  profile.events(events)
  const window = (at) => {
    profile.build(at)
    const points = roadPoints(track, profile.sample, at, { events, project: data.project })
    return new Map(
      points.opposite
        .flat()
        .filter((p) => p.d >= 10000 && p.d <= 10100)
        .map((p) => [p.d, p]),
    )
  }
  const a = window(9980),
    b = window(10146)
  assert.ok(a.size > 20)
  for (const [d, p] of a) {
    const q = b.get(d)
    assert.ok(q && Math.hypot(p.x - q.x, p.z - q.z) < 0.01)
    assert.ok(p.id !== profile.sample(d).row.id)
    assert.ok(highways.ways.some((w) => w.id === p.id))
    assert.ok(p.half + profile.sample(d).half < p.separation)
  }
})

test('divided urban roads need explicit one-way evidence and a matching street on the correct side', () => {
  for (const direction of [-1, 1]) {
    const x = -direction * 8,
      base = {
        highway: 'tertiary',
        name: 'Lydiard Street North',
        lanes: '1',
        ref: undefined,
        oneway: 'yes',
      }
    const points = Array.from({ length: 100 }, (_, i) => ({
      d: i * 2,
      x: 0,
      y: 0,
      z: -i * 2,
      dx: 1,
      dz: 0,
      half: 1.905,
      lanes: 1,
      oneway: true,
      freeway: false,
      direction,
      row: { ...base, lanes: 1, oneway: true, id: 148380809 },
    }))
    function match(ways) {
      const track = {}
      setCorridor(track, corridorRoads({ elements: ways }))
      const samples = structuredClone(points)
      oppositeSections(track, samples, frame.project, null)
      return samples
    }
    const invalid = [
      lane(1, x, { ...base, name: 'Other Street' }),
      lane(2, x, { ...base, oneway: '-1' }),
      lane(3, x, { ...base, oneway: undefined }),
      lane(4, -x, base),
      lane(5, x * 5, base),
      lane(6, x, { ...base, layer: '1' }),
      lane(7, x, { ...base, name: undefined }),
      lane(8, x, { ...base, highway: 'secondary' }),
    ]
    assert.deepEqual(match(invalid).opposite, [])
    const result = match([...invalid, lane(506658036, x, base)])
    assert.equal(result.opposite.length, 1)
    assert.equal(result[20].paired.id, 506658036)
    assert.ok(Math.abs(result[20].paired.half - 1.905) < 1e-5)
    assert.ok(oncoming(result.opposite, 80).length)
  }
})

test('tight motorway pairs keep every lane and the split Eel River bridges stay on separate mapped spans', async () => {
  const route = JSON.parse(readFileSync('data/corridors/redwood-highway.json'))
  const track = trackFor(route)
  for (const [start, end, ids] of [
    [24500, 25040, [394446735, 394446737]],
    [27810, 28470, [620525339, 25025887]],
    [51350, 51800, [727001359]],
    [393820, 394460, [36983043, 36983046, 25452112]],
  ]) {
    const center = (start + end) / 2
    const map = projection(...track.point(center).reverse())
    const { osm } = await districtRoads({
      coordinates: track.stations(start - 900, end + 900, 120).map(track.point),
    })
    const events = extractSigns(route, osm)
    const profile = roadProfile(route, track)
    setCorridor(track, corridorRoads(osm))
    profile.setMap(null, map.project)
    profile.events(events)
    const build = (at) => {
      profile.build(at)
      const points = roadPoints(track, profile.sample, at, { events, project: map.project })
      const result = new Map(points.opposite.flat().map((p) => [p.d, p]))
      for (const p of points) {
        if (p.d < start || p.d > end) continue
        const q = result.get(p.d)
        assert.ok(q && ids.includes(q.id), 'missing opposite at ' + p.d)
        assert.ok(q.separation >= p.half + q.half + 0.38 - 1e-6)
        assert.ok(q.shift <= 2.6 && q.lane >= 2.95 - 1e-6 && p.lane >= 2.95 - 1e-6)
        if (q.bridge) assert.equal(q.shift, 0)
      }
      return result
    }
    const first = build(start - 50),
      second = build(start + 135)
    for (const [d, q] of first) {
      if (d < start || d > end) continue
      const other = second.get(d)
      assert.ok(Math.hypot(q.x - other.x, q.z - other.z) < 0.001)
      const prev = first.get(d - 2)
      if (prev) assert.ok(Math.abs(prev.half - q.half) < 0.16 && Math.abs(prev.shift - q.shift) < 0.081)
    }
  }
})
