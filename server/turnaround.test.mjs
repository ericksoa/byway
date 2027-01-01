import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DoubleSide, Group, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { Batch } from '../src/batch.js'
import { createClearance } from '../src/clearance.js'
import { sampleFrames } from '../src/native-export.js'
import { roadProfile } from '../src/profile.js'
import { roadbed } from '../src/ramps.js'
import { roadRibbon } from '../src/roadway.js'
import { streetConnection } from '../src/yards.js'
import { trackFor } from '../src/trip.js'

function fixture(side = 'right', radius = 11) {
  const at = 119.7
  const route = {
    from: { name: 'Origin' },
    coordinates: [
      [0, -at / 111320],
      [0, 0],
      [0, -(at + 59) / 111320],
    ],
    distance: 2 * at + 59,
    roads: [{ at: 0, name: 'Test Court' }],
    drivingSides: [{ at: 0, side }],
    turnarounds: [{ at, radius }],
  }
  const track = trackFor(route)
  const profile = roadProfile(route, track)
  const city = {
    roads: [],
    ground: (_x, z) => 5 - 0.04 * z,
    project: (lat, lon) => [lon * 111320, -lat * 111320],
  }
  profile.setMap(city, city.project)
  const events = [{ type: 'road', highway: 'residential', at: 0, until: track.distance }]
  profile.events(events)
  profile.build(0)
  const materials = Object.fromEntries(
    ['asphalt', 'concrete', 'paint', 'trim', 'solid'].map((k) => [
      k,
      new MeshBasicMaterial({ side: DoubleSide }),
    ]),
  )
  const group = new Group()
  const { points, lights } = roadRibbon({
    Batch,
    group,
    track,
    sample: profile.sample,
    events,
    city,
    d: 0,
    signs: { draw() {} },
    route,
    project: city.project,
    materials,
  })
  lights()
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  return {
    at,
    city,
    points,
    profile,
    track,
    hits(which, x, z) {
      ray.ray.origin.set(x, 30, z)
      const mesh = group.children.find((m) => m.material === materials[which])
      return ray.intersectObject(mesh).map((hit) => hit.point.y)
    },
  }
}

test('a mapped dead end sweeps the driver and the Metal car smoothly onto the correct return side', () => {
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? -1 : 1
    const { at, profile, track, hits } = fixture(side, side === 'left' ? 7.5 : 11)
    assert.ok(sign * profile.pose(at - 12).x > 1.2)
    assert.ok(sign * profile.pose(at + 12).x < -1.2)
    assert.ok(profile.pose(at).z < -4)
    assert.ok(Math.abs(profile.pose(at).x) < 0.01)
    const frames = sampleFrames(profile, track, at - 37, at + 37, 10, 30)
    for (const [i, frame] of frames.entries()) {
      const p = profile.pose(frame.distanceM)
      const ego = frame.cars.find((c) => c.id === 0)
      assert.ok(frame.cars.every((c) => c.id === 0 || Math.abs(c.station - at) >= at))
      if (Math.abs(frame.distanceM - at) < 16) {
        assert.ok(Math.cos(ego.yaw - p.dir) > 0.9998)
        assert.ok(Math.abs(ego.y - p.y - 0.021) < 0.01)
      }
      if (i) {
        const prev = frames[i - 1]
        const [x, y, z, w] = frame.quaternion
        const [a, b, c, d] = prev.quaternion
        const angle = 2 * Math.acos(Math.min(1, Math.abs(x * a + y * b + z * c + w * d)))
        assert.ok(angle * 30 < 1.05, 'camera yaw speed ' + angle * 30)
      }
      if (i % 5 === 0) {
        const [surface] = hits('asphalt', p.x, p.z)
        assert.ok(Math.abs(surface - p.y) < 0.05, 'road grade at ' + p.d)
        for (const s of [-1, 1])
          for (const t of [-1, 1]) {
            const x = p.x + p.dx * s * 0.94 + p.dz * t * 2.21
            const z = p.z + p.dz * s * 0.94 - p.dx * t * 2.21
            assert.ok(hits('asphalt', x, z).length, 'pavement under vehicle ' + p.d)
          }
      }
    }
  }
})

test('one graded bulb reserves pavement past the map endpoint and a single stem on the return', () => {
  const { profile, points, hits, at, city } = fixture()
  assert.equal(points.bulbs.length, 1)
  assert.equal(hits('asphalt', 1, 60.14).length, 1)
  assert.equal(hits('asphalt', 0.5, -9).length, 1)
  assert.equal(hits('asphalt', 0.5, -12).length, 0)
  assert.ok(hits('concrete', 0.5, -12).length)
  const cloned = structuredClone(points)
  const clear = createClearance(cloned, city)
  assert.ok(clear.point(3, -8))
  assert.equal(clear.point(14, -8), false)
  const ground = [2, 6, -8, 4, 6, -8, 2, 6, -9]
  roadbed(cloned)(ground)
  assert.ok(ground[1] < 5.5)
  const saved = profile.pose(at - 1)
  profile.build(at + 40)
  assert.deepEqual(profile.pose(at - 1), saved)
})

test('entrance paths end on the rounded walk, clear of the entire driving surface', () => {
  const { city, points, profile, at } = fixture()
  const clearance = createClearance(points, city)
  const street = { x: 0, z: 0, dx: 0, dz: 1, len: 45, width: 7 }
  const surface = {
    closest: () => profile.sample(at),
    type: () => 4,
    blocked: () => false,
    ground: city.ground,
  }
  for (const x of [0, 3, -6]) {
    const entry = { x, z: -20, y: 5.8, ground: 5.8, width: 3.4, nx: 0, nz: 1 }
    const driveway = streetConnection(entry, street, surface, points, true, clearance)
    assert.ok(driveway)
    const end = driveway.vertices.at(-1)
    for (const [u, , v] of end) assert.ok(Math.abs(Math.hypot(u, v) - 13.51) < 0.025)
    for (const [u, h, v] of driveway.vertices.flat())
      assert.equal(clearance.point(u, v, h, 0.5, 1), false)
  }
  const inside = { x: 0, z: -9, y: 5, ground: 5, width: 1, nx: 0, nz: 1 }
  assert.equal(streetConnection(inside, street, surface, points, false, clearance), undefined)
})
