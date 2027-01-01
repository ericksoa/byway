import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liveMotion } from '../src/drive-motion.js'
import { projection } from '../src/geography.js'
import { roadProfile } from '../src/profile.js'
import { trackFor } from '../src/trip.js'
import { paceLoop } from './local-timing.mjs'
import { extractSigns } from './signs.mjs'

// A short two-way stem with a turning circle, followed by four blocks.
const frame = projection(42, 2)
const nodes = [
  [0, 0],
  [100, 0],
  [-600, 0],
  [-600, -600],
  [0, -600],
].map(([x, z], id) => {
  const [lat, lon] = frame.unproject(x, z)
  return { type: 'node', id, lat, lon }
})
const way = (id, ids, maxspeed) => ({
  type: 'way',
  id,
  nodes: ids,
  geometry: ids.map((i) => nodes[i]),
  tags: { highway: 'residential', maxspeed },
})
const osm = {
  osm3s: { timestamp_osm_base: '2025-01-01', copyright: 'OpenStreetMap.org ODbL' },
  elements: [
    way(10, [0, 1], '20 mph'),
    way(11, [0, 2], '10 mph'),
    way(12, [2, 3, 4, 0], '30 mph'),
    { ...nodes[2], tags: { highway: 'stop', stop: 'all' } },
    { ...nodes[3], tags: { highway: 'traffic_signals' } },
  ],
}
const route = Object.freeze({
  coordinates: [0, 1, 0, 2, 3, 4, 0].map((i) => [nodes[i].lon, nodes[i].lat]),
  roads: [{ at: 0, name: 'Example Road' }],
  distance: 2600,
  duration: 300,
  turnarounds: [{ at: 100, radius: 11 }],
})

test('the local schedule matches live 300 m windows through a turnaround, lower limit and controls', () => {
  const timed = paceLoop(route, osm, 480)
  assert.equal(timed.routingDuration, route.duration)
  assert.equal(timed.driveSchedule.seconds, 480)
  assert.ok(Math.abs(timed.duration - 480) < 0.05)
  assert.ok(timed.driveSchedule.cruise > route.distance / 480)
  const signs = extractSigns(timed, osm)
  const track = trackFor(timed)
  const profile = roadProfile(timed, track)
  profile.setMap(null, frame.project)
  profile.events(signs)
  const live = liveMotion(track, profile)
  live.events(signs)
  let d = 0,
    elapsed = 0,
    next = 0,
    held = 0
  while (d < track.distance && elapsed < 500) {
    if (d >= next) {
      profile.build(next)
      next += 300
    }
    const state = live.advance(d, 0.1)
    elapsed += 0.1
    d = state.distanceM
    if (d > 201 && d < 790) assert.ok(state.velocity <= 10 * 0.44704)
    if (state.velocity === 0) held++
  }
  assert.equal(d, route.distance)
  assert.ok(held >= 45)
  assert.ok(Math.abs(elapsed - timed.duration) < 0.11)
})

test('unreachable durations report the time at the nearest cruise bound and allow refitting', () => {
  const fast = paceLoop(route, null, 180)
  assert.equal(fast.driveSchedule.cruise, 10)
  assert.ok(fast.duration > 180)
  const slow = paceLoop(fast, null, 3600)
  assert.equal(slow.driveSchedule.cruise, 2.5)
  assert.ok(slow.duration < 3600 && slow.duration > fast.duration)
  assert.equal(slow.routingDuration, route.duration)
})
