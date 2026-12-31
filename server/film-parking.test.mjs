import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parkAtEnd } from '../src/film-parking.js'
import { sampleFrames } from '../src/native-export.js'
import { roadProfile } from '../src/profile.js'
import { trackFor } from '../src/trip.js'

function fixture(endM = 72) {
  const route = {
    coordinates: [
      [0, 0],
      [72 / 111320, 0],
    ],
    distance: 72,
    roads: [{ at: 0, name: 'Test street' }],
  }
  const track = trackFor(route)
  const profile = roadProfile(route, track)
  profile.setMap({ ground: (x) => 20 - 0.1 * x }, (_, lon) => [lon * 111320, 0])
  const signs = [{ type: 'road', at: 0, until: 72, lanes: 2, highway: 'residential', width: 7 }]
  profile.events(signs)
  profile.build(30)
  return { route, fps: 24, signs, frames: sampleFrames(profile, track, 0, endM, 5.4, 24) }
}

test('curbside finish keeps the camera with the car on grade and eases to a braked stop', () => {
  const scene = fixture()
  const original = structuredClone(scene.frames)
  parkAtEnd(scene)
  const { frames } = scene
  assert.deepEqual(frames.slice(0, 180), original.slice(0, 180))
  assert.ok(frames.length > original.length)
  const last = frames.at(-1)
  const car = last.cars.find((c) => c.id === 0)
  assert.equal(last.distanceM, 72)
  assert.equal(car.station, last.distanceM)
  assert.equal(car.brake, 1)
  assert.ok(Math.abs(car.steer) < 1e-5)
  assert.ok(Math.abs(car.z + car.width - 3.26) < 0.001)
  assert.equal(last.position[1], original.at(-1).position[1])
  assert.ok((last.distanceM - frames.at(-2).distanceM) * 24 < 0.01)
  for (const [i, f] of frames.entries()) {
    const hero = f.cars.find((c) => c.id === 0)
    assert.equal(f.timeS, i / 24)
    if (i) assert.ok(f.distanceM > frames[i - 1].distanceM)
    assert.ok(Math.abs(f.position[0] - hero.x) + Math.abs(f.position[2] - hero.z) < 1e-6)
    assert.ok(hero.z + hero.width * Math.abs(hero.dz) + hero.length * Math.abs(hero.dx) < 3.5)
    assert.ok(Math.abs(Math.hypot(...f.quaternion) - 1) < 1e-6)
  }
})
test('sections before arrival pass through unchanged', () => {
  const scene = fixture(48),
    before = structuredClone(scene)
  parkAtEnd(scene)
  assert.deepEqual(scene, before)
})
