import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { loadCity } from '../src/cities.js'
import { signsWindow } from './signs.mjs'
import marin from '../data/corridors/us-101-marin.json' with { type: 'json' }
import { roadProfile } from '../src/profile.js'
import { trackFor } from '../src/trip.js'
import { addGoldenGate, goldenGateHeight } from '../src/golden-gate.js'

const name = 'Golden Gate Bridge'
const northTower = [-122.4792839, 37.8254838]
const project = (lat, lon) => [
  (lon + 122.42493148) * 111320 * Math.cos((37.80090373 * Math.PI) / 180),
  (37.80090373 - lat) * 111320,
]

test('Golden Gate deck matching needs the actual carriageway, heading and road', () => {
  assert.ok(Math.abs(goldenGateHeight(...northTower, 175, name) - 75) < 0.1)
  assert.ok(Math.abs(goldenGateHeight(-122.4791861, 37.8255059, -5, 'US 101') - 75) < 0.1)
  assert.equal(goldenGateHeight(...northTower, -5, name), null)
  assert.equal(goldenGateHeight(...northTower, 92, name), null)
  assert.equal(goldenGateHeight(...northTower, 175, 'Fort Point Road'), null)
  assert.equal(goldenGateHeight(-122.4749, 37.8254838, 175, name), null)
  assert.ok(Math.abs(goldenGateHeight(-122.480721, 37.832187, 142, name) - 69.5) < 0.1)
})

test('mapped suspended deck keeps three lanes and a continuous crest after a district rebuild', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const city = await loadCity(37.82, -122.478)
  const segments = city.bridges.filter(
    (b) =>
      b.line.length >= 70 &&
      b.line.some(
        ([x, z]) => Math.hypot(...project(37.8255, -122.479235).map((v, i) => v - [x, z][i])) < 10,
      ),
  )
  assert.equal(segments.length, 2)
  for (const { line } of segments) {
    const coordinates = line.map(([x, z]) => city.unproject(x, z).reverse())
    const distance = line
      .slice(1)
      .reduce((s, [x, z], i) => s + Math.hypot(x - line[i][0], z - line[i][1]), 0)
    const route = { roads: [{ at: 0, name }], coordinates, distance }
    const track = trackFor(route),
      profile = roadProfile(route, track)
    profile.setMap(city, city.project)
    profile.build(700)
    let count = 0,
      peak = -Infinity,
      last
    for (let d = 0; d < distance; d += 3) {
      const p = profile.sample(d)
      if (last != null) assert.ok(Math.abs(p.y - last) < 0.24)
      last = p.y
      if (!p.gate) continue
      assert.equal(p.lanes, 3)
      assert.equal(p.half, 4.7)
      assert.ok(p.oneway && p.freeway)
      peak = Math.max(peak, p.y)
      count++
    }
    assert.ok(peak > 81.4 && peak < 81.7)
    assert.ok(count > 580)
    const before = profile.pose(1000)
    profile.build(1300)
    assert.deepEqual(profile.pose(1000), before)
  }
})

test('both Golden Gate towers and the main cable low point clear every active lane', () => {
  const scene = new T.Scene(),
    skip = new Set()
  const night = addGoldenGate(scene, { project }, skip)
  assert.ok(skip.has('w1330586852') && skip.has('w1330832666'))
  scene.updateMatrixWorld()
  const lamps = scene.getObjectByName('Golden Gate · lighting')
  night(1)
  assert.ok(lamps.material.emissiveIntensity > 0)
  const bridge = scene.getObjectByName('Golden Gate Bridge')
  for (const [s, h] of [
    [0, 75],
    [642, 81.5],
    [1284, 75],
  ]) {
    for (const sign of [-1, 1])
      for (const lane of [1.6, 4.7, 7.7]) {
        const start = bridge.localToWorld(new T.Vector3(lane * sign, h + 0.16, s))
        const ray = new T.Raycaster(start, new T.Vector3(0, 1, 0), 0, 5.25)
        assert.equal(
          ray.intersectObject(bridge, true).length,
          0,
          'obstruction at ' + s + ', lane ' + sign * lane,
        )
      }
  }
})

test('both directions stay in the actual bridge opening through each curved approach', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const city = await loadCity(37.82, -122.478)
  const group = new T.Group()
  addGoldenGate(group, city, new Set())
  group.updateMatrixWorld()
  const bridge = group.getObjectByName(name)
  // Measure against the exported median blocks, independently of the
  // mathematical curve used to fit the live pavement and steering.
  const members = bridge.getObjectByName('Golden Gate · towers and roadway')
  const median = []
  const matrix = new T.Matrix4()
  for (let i = 0; i < members.count; i++) {
    members.getMatrixAt(i, matrix)
    const m = matrix.elements
    if (Math.abs(m[5] - 0.81) < 0.001 && m[0] < 0.36)
      median.push({ x: m[12], z: m[14], depth: m[10], skew: m[8] / m[10] })
  }
  const local = (p) => bridge.worldToLocal(new T.Vector3(p.x, p.y, p.z))
  const track = trackFor(marin)
  const profile = roadProfile(marin, track)
  profile.setMap(city, city.project)
  profile.events((await signsWindow(marin, 0)).rows)
  const crossings = []
  for (const [i, road] of marin.roads.entries()) {
    if (road.name !== name) continue
    const start = Math.floor(road.at) - 12
    let count = 0
    for (let at = start; at < marin.roads[i + 1].at + 12; at++) {
      if ((at - start) % 400 === 0) profile.build(at)
      const p = profile.sample(at)
      if (!p.gate) continue
      const { z } = local(p)
      const block = median.find((m) => Math.abs(m.z - z) <= m.depth / 2 + 0.001)
      if (!block) continue
      for (const point of [p, profile.pose(at)]) {
        const q = local(point)
        const offset = (q.x - block.x - block.skew * (q.z - block.z)) / Math.hypot(1, block.skew)
        const target = p.dx > 0 ? 4.7 : -4.7
        assert.ok(Math.abs(offset - target) < 0.2, 'lane outside deck at ' + at)
      }
      const a = profile.pose(at - 1),
        b = profile.pose(at + 1)
      assert.ok(Math.abs(Math.sin(a.dir - b.dir)) < 0.035, 'abrupt steering at ' + at)
      assert.ok(Math.abs(a.y - b.y) < 0.19, 'abrupt rise at ' + at)
      count++
    }
    crossings.push(count)
  }
  assert.equal(crossings.length, 2)
  assert.ok(crossings.every((n) => n > 2700))
})
