import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { readFileSync } from 'node:fs'
import { trackFor } from '../src/trip.js'
import { roadProfile } from '../src/profile.js'
import { projection } from '../src/geography.js'
import { profiles, vehicleBody } from '../src/car.js'
import { trafficPlan, createTraffic, separation } from '../src/traffic.js'
function road(route, events) {
  const track = trackFor(route),
    profile = roadProfile(route, track)
  profile.setMap(null, projection(...route.coordinates[0].slice().reverse()).project)
  profile.events(events)
  return { track, profile }
}
const fixture = (file) => JSON.parse(readFileSync('data/' + file + '.json', 'utf8'))
test('traffic follows marked lanes, clear shoulders and physical separation through turns and merges', () => {
  for (const id of ['sf-oakland', 'sf-oakland-reverse', 'seattle-snoqualmie', 'sf-monterey']) {
    const { track, profile } = road(fixture('routes/' + id), fixture('signs/' + id).signs)
    for (const start of [0, 1400, 3450, 6610, track.distance - 420]) {
      profile.build(start)
      for (let d = start; d < start + 380; d += 4.33) {
        const cars = trafficPlan(d, track, profile)
        assert.equal(cars[0].id, 0)
        assert.ok(cars.length <= 21)
        for (const [i, c] of cars.entries()) {
          assert.ok(Number.isFinite(c.x + c.z + c.y + c.yaw + c.pitch))
          if (c.id === 0) continue
          if (c.station - d >= -18 && c.station - d < 30) assert.equal(c.opacity, 1)
          const p = profile.sample(c.station)
          assert.ok(!c.against || !p.oneway)
          assert.ok(Math.abs((c.x - p.x) * p.dx + (c.z - p.z) * p.dz) + c.width <= p.half + 0.0001)
          for (const b of cars.slice(0, i)) assert.ok(separation(c, b) > 0)
        }
      }
    }
  }
})
test('left/right driving mirrors oncoming traffic and a seek restores identical poses', () => {
  for (const side of ['left', 'right']) {
    const { track, profile } = road(
      {
        distance: 1900,
        coordinates: [
          [4, 39],
          [4, 39.017],
        ],
        drivingSides: [{ side, at: 0 }],
        roads: [{ at: 0, name: '' }],
      },
      [
        { at: 0, until: 800, oneway: false, lanes: 2, type: 'road' },
        { at: 800, until: 1900, oneway: true, lanes: 4, type: 'road' },
      ],
    )
    profile.build(310)
    const cars = trafficPlan(310, track, profile)
    assert.ok(cars.some((c) => c.against))
    for (const c of cars.filter((c) => c.against)) assert.equal(Math.sign(c.x), side === 'left' ? 1 : -1)
    profile.build(1400)
    assert.ok(trafficPlan(1300, track, profile).every((c) => !c.against))
    profile.build(355)
    assert.deepEqual(trafficPlan(310, track, profile), cars)
  }
})
test('the four vehicle silhouettes share seven or fewer draws and cleanly detach', () => {
  const heights = new Set()
  for (const kind of Object.keys(profiles)) {
    const body = vehicleBody(kind)
    body.computeBoundingBox()
    assert.ok(body.attributes.normal.array.every(Number.isFinite))
    heights.add(body.boundingBox.max.y)
    body.dispose()
  }
  assert.equal(heights.size, 4)
  const { track, profile } = road(fixture('routes/sf-oakland'), fixture('signs/sf-oakland').signs)
  const scene = new T.Scene(),
    traffic = createTraffic(scene, track, profile)
  profile.build(5000)
  for (const mode of [0, 1, 2]) {
    traffic.update(5000, mode, 0.92)
    const meshes = scene.children[0].children
    assert.equal(meshes.length, 7)
    for (const m of meshes) {
      assert.ok(m.instanceMatrix.array.every(Number.isFinite))
      assert.ok(m.count <= m.instanceMatrix.count)
    }
  }
  traffic.dispose()
  assert.equal(scene.children.length, 0)
})
