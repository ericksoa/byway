import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { projection } from '../src/geography.js'
import { sampleFrames } from '../src/native-export.js'
import { roadProfile } from '../src/profile.js'
import { trafficPlan } from '../src/traffic.js'
import { trackFor } from '../src/trip.js'
import { hardtopRig } from '../src/touring-car.js'
import { inTroutdale, hardtop } from '../src/troutdale.js'

test('Troutdale uses municipal limits including exclusions and ignores neighboring towns', () => {
  assert.equal(inTroutdale(-122.3894, 45.54074), true)
  assert.equal(inTroutdale(-122.40682, 45.53712), true)
  for (const [x, y] of [
    [-122.425, 45.54074],
    [-122.416, 45.531],
    [-122.411163, 45.560634],
    [-122.408809, 45.559295],
    [-122.389374, 45.509507],
    [-122.384594, 45.509391],
    [-122.380725, 45.508177],
    [-122.431, 45.549],
    [NaN, 45.528],
  ])
    assert.equal(inTroutdale(x, y), false)
})

test('only the player changes at the boundary, in either direction, for live and native frames', () => {
  const points = [
    [-122.4135, 45.54074],
    [-122.4097, 45.54074],
  ]
  for (const coordinates of [points, points.toReversed()]) {
    const map = projection(45.54074, -122.4116)
    const route = {
      from: { name: 'West' },
      to: { name: 'East' },
      coordinates,
      distance: 297,
      roads: [{ at: 0, name: 'Test road' }],
    }
    const track = trackFor(route)
    const profile = roadProfile(route, track)
    profile.setMap(null, map.project)
    profile.events([{ type: 'road', highway: 'residential', at: 0, until: 297, lanes: 2 }])
    profile.build(0)
    const frames = sampleFrames(profile, track, 0, 297, 15, 5)
    const active = new Set()
    for (const { distanceM, cars } of frames) {
      const expected = inTroutdale(...track.point(distanceM))
      const live = trafficPlan(distanceM, track, profile)
      active.add(expected)
      for (const stream of [cars, live]) {
        assert.equal(stream[0].id, 0)
        assert.equal(Boolean(stream[0].torino), expected)
        assert.ok(stream.slice(1).every((c) => !('torino' in c)))
        if (expected) assert.equal(stream[0].length, hardtop.length / 2)
      }
    }
    assert.equal(active.size, 2)
    assert.deepEqual(trafficPlan(1, track, profile)[0].torino, frames[0].cars[0].torino)
  }
})

test('both renderers share a full-scale car with rolling wheels and live head and brake lights', async () => {
  const bytes = readFileSync(new URL('../public/vehicle/torino-74.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  const refs = []
  const animate = hardtopRig(scene, { reflect: (m) => refs.push(m.name) })
  const shell = scene.getObjectByName('GranTorino1974')
  const bounds = new T.Box3().setFromObject(shell)
  const size = bounds.getSize(new T.Vector3())
  assert.ok(Math.abs(size.z - hardtop.length) < 0.005)
  assert.ok(size.x >= hardtop.width && size.x < hardtop.width + 0.18)
  assert.ok(Math.abs(bounds.min.y) < 0.002)
  assert.ok(size.y > 1.32 && size.y < 1.46)
  assert.ok(refs.includes('SmokedGlass') && refs.includes('Brightwork'))
  const part = (name) => shell.getObjectByName(name)
  assert.equal(part('RearL').position.z - part('FrontL').position.z, hardtop.wheelbase)
  const car = { steer: 0.18, brake: 0, station: hardtop.radius * Math.PI }
  animate(car, 0)
  const brake = part('RubyLens').material
  const lamp = part('SealedBeam').material
  const running = [brake.emissiveIntensity, lamp.emissiveIntensity]
  animate({ ...car, brake: 1 }, 1)
  assert.ok(brake.emissiveIntensity > running[0] + 3)
  assert.ok(lamp.emissiveIntensity > running[1] + 5)
  for (const side of ['L', 'R']) {
    assert.equal(part('Front' + side).rotation.y, -0.18)
    assert.equal(part('Rear' + side).rotation.y, 0)
    assert.ok(Math.abs(part('RollRear' + side).rotation.x + Math.PI) < 1e-6)
  }
})
