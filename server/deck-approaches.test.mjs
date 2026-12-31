import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Scene, Raycaster, Vector3 } from 'three'
import { trackFor } from '../src/trip.js'
import { loadCity } from '../src/cities.js'
import { projection } from '../src/geography.js'
import { setCorridor } from '../src/carriageways.js'
import { roadProfile } from '../src/profile.js'
import { roadPoints, shoulderClearance } from '../src/roadway.js'
import { deckJoins, enteringTraffic, drawFeeders } from '../src/deck-approaches.js'
import { addBayBridge } from '../src/bay-bridge.js'

async function site(id, at, map) {
  const read = async (path) => JSON.parse(await readFile('data/' + path + '.json'))
  const route = await read('routes/' + id)
  const track = trackFor(route),
    profile = roadProfile(route, track)
  const { signs } = await read('signs/' + id)
  const roads = signs.filter((r) => r.type === 'road')
  const corridor = await read('roadside/' + id + '-corridor')
  const [lon, lat] = track.point(at)
  const city = map ? await loadCity(lat, lon) : { ...projection(lat, lon), ground: () => 15 }
  setCorridor(track, corridor)
  profile.setMap(city, city.project)
  profile.events(signs)
  function build(d) {
    profile.build(d)
    return roadPoints(track, profile.sample, d, { project: city.project, city, events: signs })
  }
  return { track, profile, roads, corridor, city, build }
}

test('a mapped incoming mainline retains all its lanes beside either side of a ramp', async () => {
  for (const [id, at, way, side, count] of [
    ['sf-oakland', 2201.5, 123741452, 1, 4],
    ['seattle-rainier', 21689.7, 306060481, -1, 2],
  ]) {
    const { build, city, track, roads, corridor } = await site(id, at)
    const approach = build(at - 125)
    const joined = build(at + 90)
    assert.deepEqual(approach.feeders, joined.feeders, id)
    const [run] = approach.feeders
    assert.equal(run[0].id, way)
    assert.equal(run[0].side, side)
    assert.equal(run[0].lanes, count)
    const tip = run.at(-1),
      p = approach.find((p) => p.d === tip.d)
    assert.ok(Math.abs(tip.gap) < 0.001)
    assert.ok(Math.abs(p.offset + side * (p.half - 0.24 - p.lane / 2)) < 0.05)
    assert.ok(Math.abs(p.half - p.rampSeam.seam - 2 * tip.half) < 0.05)
    for (const s of run) assert.ok(s.gap >= -0.01 && Number.isFinite(s.y))
    const match = corridor.ways.find((w) => w.id === way)
    const joins = (ways) => {
      setCorridor(track, { ways, lamps: [] })
      return deckJoins(track, roads, city.project, at - 300, at + 300)
    }
    assert.deepEqual(joins([{ ...match, ref: 'Other' }]), [])
    assert.deepEqual(joins([{ ...match, line: match.line.toReversed() }]), [])
    assert.deepEqual(joins([{ ...match, lanes: count + 1 }]), [])
    assert.deepEqual(joins([match, { ...match, id: 32 }]), [])
  }
})

test('1st Street traffic crosses the merge on the connected deck with full overhead clearance', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const { city, profile, build, corridor } = await site('sf-oakland', 2201.5, true)
  const points = build(2250)
  const scene = new Scene()
  const release = addBayBridge(scene, city.project, city)
  t.after(release)
  scene.updateMatrixWorld()
  // Follow the westbound mainline past its split from the Fremont ramp.
  const [start, end] = corridor.ways.find((w) => w.id === 202485364).line
  const slabs = scene.getObjectByName('Deck slabs, piers and anchor blocks')
  for (const fraction of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const [lon, lat] = start.map((v, i) => v + fraction * (end[i] - v))
    const [x, z] = city.project(lat, lon)
    const ray = new Raycaster(new Vector3(x, 46, z), new Vector3(0, -1, 0), 0, 10)
    assert.ok(ray.intersectObject(slabs).length, 'upper deck ends at ' + fraction)
  }
  for (const d of [2078, 2100, 2136, 2150, 2180, 2194, 2200, 2212, 2222, 2234]) {
    const main = points.find((p) => p.d === d)
    const feeder = points.feeders[0].find((p) => p.d === d)
    for (const p of [main, feeder].filter(Boolean)) {
      const edge = p.rampSeam?.seam ?? p.half
      for (const offset of [-p.half + 0.55, (edge - p.half) / 2, edge - 0.55]) {
        const origin = new Vector3(p.x + offset * p.dx, p.y + 0.12, p.z + offset * p.dz)
        const ray = new Raycaster(origin, new Vector3(0, 1, 0), 0, 5.3)
        assert.equal(ray.intersectObject(scene, true).length, 0, 'blocked at ' + d)
      }
    }
  }
  const prior = enteringTraffic(points.feeders, 2160, profile.sample)
  const after = enteringTraffic(points.feeders, 2204, profile.sample)
  assert.equal(prior.length, 2)
  assert.deepEqual(
    prior.map((c) => c.id),
    after.map((c) => c.id),
  )
  assert.ok(prior.some((c) => c.station < 2201.5))
  assert.ok(after.every((c) => c.station > 2201.5 && c.opacity === 1))
})

test('both merge directions taper the inner divider off the lane and keep outer rail posts clear', async () => {
  for (const [id, at] of [
    ['sf-oakland', 2201.5],
    ['seattle-rainier', 21689.7],
  ]) {
    const { build } = await site(id, at)
    const points = build(at)
    const [run] = points.feeders
    const clear = shoulderClearance(points)
    const guard = []
    for (const p of points) {
      if (!p.rampSeam) continue
      const { setback, side } = p.rampSeam
      guard.push(p.rampSeam.guard)
      assert.ok(clear(p, -side * (p.half + setback)), id + ' guard at ' + p.d)
    }
    for (const scales of [guard, run.map((p) => p.dividerScale)]) {
      assert.equal(scales[0], 1)
      assert.equal(scales.at(-1), 0)
      for (let i = 1; i < scales.length; i++) {
        const delta = scales[i - 1] - scales[i]
        assert.ok(delta >= 0 && delta < 0.26)
      }
    }
    const structure = { quad() {} }
    let top = -Infinity
    drawFeeders({
      points,
      structure,
      rails: { quad() {} },
      quad(a, b, batch, near, far, h, _, high = h, kind, h2 = h, high2 = high) {
        if (batch !== structure || near(a) * a.side >= 0 || far(a) * a.side >= 0) return
        for (const [p, lift] of [
          [a, Math.max(h, high)],
          [b, Math.max(h2, high2)],
        ]) {
          for (const w of [near(p), far(p)]) {
            const inset = -w * p.side - p.half
            assert.ok(inset > 0.03 && inset < p.gap)
          }
          if (!p.dividerScale) assert.ok(lift <= Math.min(p.rim[1] - p.y, 0))
          top = Math.max(top, lift)
        }
      },
    })
    assert.ok(Math.abs(top - 0.68) < 1e-6)
  }
})
