import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { routeBetween } from './routes.mjs'
import { trackFor, roadAt } from '../src/trip.js'
import { bayHeight, inBay, onBayBridge, addBayBridge } from '../src/bay-bridge.js'

async function trip(reverse) {
  const route = await routeBetween(
    ...(reverse ? ['Oakland', 'San Francisco'] : ['San Francisco', 'Oakland']),
  )
  const track = trackFor(route)
  return (d) => [...track.point(d), track.bearing(d), roadAt(route, d)]
}

test('I-80 climbs to two distinct levels above the bay and crosses below the island terrain', async () => {
  const east = await trip(false),
    west = await trip(true)
  // The entrance underpasses the Fremont exit. The two outlines match
  // within a few meters in plan while the elevations differ by ten.
  assert.ok(Math.abs(bayHeight(...east(2150)) - 29) < 1)
  assert.ok(bayHeight(...west(13700)) > 39)
  assert.ok(bayHeight(...east(2240)) < 35)
  assert.ok(bayHeight(...east(4000)) > 67)
  assert.ok(bayHeight(...west(11820)) > 77)
  assert.ok(bayHeight(...east(5700), 96) < 57)
  assert.ok(bayHeight(...west(10150), 96) > 66)
  assert.ok(bayHeight(...east(9400)) < 7)
  assert.equal(bayHeight(...east(1500)), null)
  assert.equal(bayHeight(-122.37, 37.81, 40, 'I-80'), null)
  assert.equal(inBay(-122.33, 47.6), false)
  for (const [point, a, b] of [
    [east, 2203, 9440],
    [west, 6370, 13670],
  ]) {
    let previous = bayHeight(...point(a))
    for (let d = a + 2; d <= b; d += 2) {
      const args = point(d),
        h = bayHeight(...args)
      assert.equal(onBayBridge(...args), true, 'Missing bridge at station ' + d)
      assert.ok(Math.abs(previous - h) < 0.25, 'Discontinuous deck grade at station ' + d)
      previous = h
    }
  }
})

test('portal cuts, trusses, hangers and crossover clear the road on both decks', async () => {
  const east = await trip(false),
    west = await trip(true)
  const project = (lat, lon) => [(lon + 122.42) * 88000, (37.8 - lat) * 111320]
  const scene = new THREE.Scene()
  const release = addBayBridge(scene, project)
  scene.updateMatrixWorld()
  const lights = scene.getObjectByName('Road lighting and cable markers')
  const day = lights.material.emissiveIntensity
  release.night(1)
  assert.ok(lights.material.emissiveIntensity > day)
  for (const [point, stations] of [
    [east, [2150, 2700, 5604, 5710, 6041, 6066, 6428.5, 6981, 6987]],
    [west, [9372, 9400, 10150, 10239, 11820]],
  ]) {
    for (const d of stations) {
      const [lon, lat, bearing, name] = point(d)
      const [x, z] = project(lat, lon)
      const y = bayHeight(lon, lat, bearing, name)
      const ray = new THREE.Raycaster(
        new THREE.Vector3(x, y + 0.2, z),
        new THREE.Vector3(0, 1, 0),
        0,
        5.3,
      )
      const hit = ray.intersectObject(scene, true)[0]
      assert.ok(!hit, hit?.object.name + ' obstructs station ' + d)
    }
  }
  release()
  assert.equal(scene.children.length, 0)
})
