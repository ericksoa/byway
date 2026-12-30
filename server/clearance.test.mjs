import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import clipping from 'polygon-clipping'
import { createClearance } from '../src/clearance.js'
import { loadCity } from '../src/cities.js'
import { loadBusinesses } from '../src/businesses.js'
import { isBaySupport } from '../src/bay-bridge.js'
import { trackFor } from '../src/trip.js'
import { roadProfile } from '../src/profile.js'
import { routeBetween } from './routes.mjs'
import { signsFor } from './signs.mjs'

const flat = { ground: () => 0 }
const p = (x, z, half = 3, y = 0, angle = 0) => ({
  x,
  z,
  half,
  y,
  dx: Math.cos(angle),
  dz: Math.sin(angle),
})
const box = (x, z, u, v, base = 0, height = 10) => ({
  base,
  height,
  outline: [
    [x, z],
    [u, z],
    [u, v],
    [x, v],
  ],
})
const area = (ring) =>
  Math.abs(
    ring.reduce((s, [x, z], i) => {
      const [a, b] = ring[(i + 1) % ring.length]
      return s + x * b - a * z
    }, 0),
  ) / 2

// Independent geometric oracle. Intersect the two pavement triangles used in
// roadway.js rather than trusting the clearance module's own collision test.
function overlap(points, b, margin = 0) {
  const at = (p, sign) => [p.x + p.dx * sign * (p.half + margin), p.z + p.dz * sign * (p.half + margin)]
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      c = points[i]
    const l = at(a, -1),
      r = at(a, 1),
      s = at(c, 1),
      t = at(c, -1)
    for (const tri of [
      [l, r, s],
      [s, t, l],
    ]) {
      for (const ring of clipping.intersection([b.outline], [tri])) total += area(ring[0])
    }
  }
  return total
}

test('an anonymous through road splits a block and keeps only shops on their original wall', () => {
  const points = [p(0, -30), p(0, 30)]
  const clearance = createClearance(points, flat)
  const b = { ...box(-15, -4, 15, 4), id: 'mapped' }
  const records = [-9, 0, 9].map((x, i) => ({ id: i, edge: 0, frontX: x, frontZ: -4 }))
  const initial = structuredClone({ b, records })
  const pieces = clearance.clip(b, records)
  assert.equal(pieces.length, 2)
  assert.ok(overlap(points, b) > 40)
  for (const { building, entries } of pieces) {
    assert.equal(building.id, b.id)
    assert.ok(area(building.outline) > 70)
    assert.equal(overlap(points, building, 1.1), 0)
    assert.equal(entries.length, 1)
    const { edge, frontX, frontZ } = entries[0]
    const [x, z] = building.outline[edge],
      [u, v] = building.outline[(edge + 1) % building.outline.length]
    assert.equal(frontZ, z)
    assert.equal(frontZ, v)
    assert.ok((frontX - x) * (frontX - u) < 0)
  }
  assert.deepEqual(pieces.flatMap((e) => e.entries.map((r) => r.id)).sort(), [0, 2])
  assert.deepEqual({ b, records }, initial)
  assert.deepEqual(clearance.clip(box(-2, -1, 2, 1)), [])
  const remote = box(18, 0, 20, 5)
  assert.equal(clearance.clip(remote)[0].building, remote)
  assert.deepEqual(createClearance([p(0, -50), ...points, p(0, 55)], flat).clip(b, records), pieces)
})

test('vertical clearance keeps safe overhangs, low roofs below a flyover, and street-level landmarks', () => {
  const street = createClearance([p(0, -20), p(0, 20)], flat)
  const low = box(-10, -2, 10, 2, 3.3),
    high = box(-10, -2, 10, 2, 8)
  assert.ok(street.intersects(low))
  assert.ok(!street.intersects(high))
  assert.equal(street.clip(high)[0].building, high)
  const deck = createClearance([p(0, -20, 5, 13), p(0, 20, 5, 15)], flat)
  assert.equal(deck.clip(low).length, 2)
  assert.equal(deck.clip(box(-2, -1, 2, 1, 0, 9)).length, 1)
  assert.ok(!deck.point(0, 0, 0, 0.5, 6))
  assert.ok(deck.point(0, 0, 0, 0.5, 20))
  assert.ok(street.point(3.42, 0, 0, 0.5))
  assert.ok(!street.point(3.6, 0, 0, 0.5))
  const mesh = new T.Mesh(new T.BoxGeometry(5, 2, 2))
  mesh.position.y = 1
  assert.ok(street.landmark(mesh))
  assert.ok(!deck.landmark(mesh))
  mesh.position.y = 9
  assert.ok(!street.landmark(mesh))
  mesh.position.set(20, 1, 0)
  assert.ok(!street.landmark(mesh))
  mesh.geometry.dispose()
  mesh.geometry = new T.BufferGeometry()
  mesh.geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute([-8, 0, 0, 0, 14, -1, 0, 14, 1], 3),
  )
  mesh.position.set(0, 0, 0)
  assert.equal(street.landmark(mesh), false, 'high arch spanning the road')
  mesh.position.x = 4
  assert.equal(street.landmark(mesh), true, 'arch abutment moved into the lane')
  mesh.geometry.dispose()
  mesh.material.dispose()
})

test('buried and measured raised structures obey their source tags before clipping', () => {
  const clearance = createClearance([p(0, -5), p(0, 5)], {
    ...flat,
    buried: ['underground'],
    raised: { overhead: 8 },
  })
  assert.deepEqual(clearance.clip({ ...box(8, 3, 10, 7), id: 'underground' }), [])
  const b = { ...box(-8, -1, 8, 1, 0, 19), id: 'overhead' }
  const [{ building, entries }] = clearance.clip(b, [{ edge: 0, name: 'Not a ground floor' }])
  assert.deepEqual(building, { ...b, base: 8, height: 11 })
  assert.equal(entries.length, 0)
  assert.equal(b.base, 0)
})

test('widening approaches, acute bends, narrow segments and enclosed routes leave the swept road open', () => {
  const bends = [
    [p(-1, -17, 1.5), p(1, 14, 8)],
    [p(0, -8), p(0, -0.02, 3, 0, 0.3), p(0, 0, 3, 0, 1.04), p(5, -6, 3, 0, 2.45)],
    [p(0, -3.1), p(0, -3), p(0, -3), p(0, -2.99), p(0, 2)],
    [p(0, -15), p(0, -1), p(0.2, 0, 3, 0, 0.9), p(4, 1, 3, 0, 1.57), p(15, 1, 3, 0, 1.57)],
  ]
  for (const points of bends) {
    const c = createClearance(points, flat)
    for (const b of [
      box(-12, -11, 12, 11),
      {
        height: 5,
        base: 0,
        outline: [
          [-11, -6],
          [-2, 3],
          [-9, 4],
          [-8, 9],
          [9, 9],
          [9, -5],
        ],
      },
      box(-6, -5, -2, -2),
      box(1, -0.02, 9, 0.14),
    ]) {
      const pieces = c.clip(b)
      if (area(b.outline) > 100) assert.ok(pieces.length)
      for (const { building } of pieces) assert.ok(overlap(points, building, 1.06) < 1e-6)
    }
  }
})

test('the drive clears actual overlapping San Francisco footprints and supplemental records', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const city = await loadCity(37.7875, -122.41)
  const records = await loadBusinesses(city)
  const buildings = city.buildings.concat(records.additionalBuildings)
  const conflicts = new Set()
  for (const [start, end, station] of [
    ['Oakland', 'San Francisco', 15200],
    ['Monterey', 'San Francisco', 192800],
    ['San Francisco', 'Oakland', 6400],
  ]) {
    const route = await routeBetween(start, end),
      track = trackFor(route)
    const profile = roadProfile(route, track)
    profile.events(await signsFor(route.preset, route.reverse))
    profile.setMap(city, city.project)
    profile.build(station)
    const points = track.stations(station - 315, station + 890).map(profile.sample)
    const clearance = createClearance(points, city)
    for (const b of buildings) {
      if (b.height < 1 || isBaySupport(city, b) || !clearance.intersects(b)) continue
      conflicts.add(b.id)
      assert.ok(overlap(points, b) > 0, b.id)
      const pieces = clearance.clip(b, records.get(b))
      if (b.id === 'w184956226') assert.equal(pieces.length, 0, 'recorded underground parking')
      for (const { building } of pieces) {
        assert.ok(!clearance.intersects(building))
        assert.ok(overlap(points, building, 1.06) < 1e-5, b.id)
      }
    }
  }
  assert.ok(conflicts.has('w184956226'))
  assert.ok(conflicts.size >= 3)
})
