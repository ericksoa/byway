import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projection } from '../src/geography.js'
import { trackFor } from '../src/trip.js'
import { roadProfile } from '../src/profile.js'
import { sampleFrames } from '../src/native-export.js'
import { driveMotion, liveMotion, aspect } from '../src/drive-motion.js'
import { trafficPlan } from '../src/traffic.js'
import { timeline } from '../scripts/native-film.mjs'

function simulation(route, events) {
  const track = trackFor(route),
    profile = roadProfile(route, track)
  profile.setMap(null, projection(...route.coordinates[0].toReversed()).project)
  profile.events(events)
  profile.build(300)
  return { profile, track }
}
const straight = {
  distance: 900,
  roads: [{ at: 0, name: 'Local' }],
  coordinates: [
    [2, 42],
    [2, 42.00809],
  ],
}
const cap = (at, until, limit, unit) => ({ type: 'speed', at, until, unit, limit, evidence: 'maxspeed' })

test('tagged limits apply in both units, including braking before a fractional boundary and a change of section', () => {
  const events = [
    cap(0, 300.4, 60, 'mph'),
    cap(300.4, 479.9, 30, 'km/h'),
    { type: 'speed', at: 600, evidence: 'traffic_sign', limit: 3, unit: 'mph' },
  ]
  const { profile, track } = simulation(straight, events)
  const plan = driveMotion(profile, track, 0, 800, 12, events)
  const velocity = (d) => plan.sample(plan.timeAt(d)).velocity
  assert.ok(velocity(40) > 25 && velocity(40) <= 60 * 0.44704)
  assert.ok(velocity(270) < velocity(40))
  for (let d = 300.4; d <= 479.9; d += 0.5) assert.ok(velocity(d) <= 30 / 3.6)
  assert.equal(velocity(630), 12)
  const a = driveMotion(profile, track, 0, 300, 12, events)
  const b = driveMotion(profile, track, 300, 600, 12, events)
  assert.ok(Math.abs(a.sample(a.duration).velocity - b.sample(0).velocity) < 1e-7)
  assert.ok(Math.abs(velocity(300) - b.sample(0).velocity) < 1e-7)
})

test('a staged signal exactly at the section boundary holds, releases at green and resumes at 3×', () => {
  const events = [
    { type: 'signal', at: 314.5, sources: ['https://www.openstreetmap.org/node/123'] },
    { type: 'stop', at: 444.2 },
  ]
  const { profile, track } = simulation(straight, events)
  const plan = driveMotion(profile, track, 0, 600, 12, events)
  const [signal] = plan.signals
  assert.equal(signal.id, 3145)
  assert.equal(aspect(signal, signal.amber - 0.1), 2)
  assert.equal(aspect(signal, signal.amber), 1)
  assert.equal(aspect(signal, signal.red), 0)
  assert.equal(aspect(signal, signal.green), 2)
  assert.ok(plan.sample(signal.red).distanceM < 300)
  assert.equal(plan.sample(signal.green).velocity, 0)
  assert.ok(plan.sample(signal.green + 1).velocity > 0)
  const controller = liveMotion(track, profile)
  controller.events(events)
  let d = 0,
    held = 0
  for (let frame = 1; frame < 1000 && d < 540; frame++) {
    const state = controller.advance(d, 3 / 30)
    d = state.distanceM
    assert.ok(Math.abs(d - plan.sample(frame * 0.1).distanceM) < 0.0001)
    if (state.velocity === 0 && d === 300) held++
    if (controller.light(3145) === 0) assert.ok(d <= 300)
  }
  assert.ok(held >= 33 && held <= 34)
  assert.ok(d > 540)
  controller.reset()
  assert.equal(controller.advance(300, 1).velocity, 0)
  assert.equal(controller.light(3145), 0)
  const frames = sampleFrames(profile, track, 300, 360, 12, 10)
  assert.ok(frames[10].stopped && frames[10].cars[0].brake === 1)
  const film = timeline({ route: straight, frames, fps: 10 }, 0, 55)
  assert.equal(film[15].distanceM, 300)
  assert.ok(film.at(-1).distanceM > 300)
})

test('cleared vehicles coast in both directions through a red hold while the approach queues stay put', () => {
  const at = 314.5
  const events = [{ type: 'signal', at, sources: ['https://www.openstreetmap.org/node/123'] }]
  const { profile, track } = simulation(straight, events)
  const approach = sampleFrames(profile, track, 250, 300, 12, 10)
  const departure = sampleFrames(profile, track, 300, 360, 12, 10)
  const position = (frame, id) => frame.cars.find((c) => c.id === id).station
  const start = departure[0],
    end = departure.filter((f) => f.stopped).at(-1)
  const oncoming = start.cars.find((c) => c.against && c.station < at)
  const waiting = start.cars.find((c) => c.against && c.station > at)
  for (const car of start.cars) {
    assert.ok(Math.abs(position(approach.at(-1), car.id) - car.station) < 1e-6)
  }
  for (const id of [0, 4, waiting.id]) assert.equal(position(start, id), position(end, id))
  assert.ok(position(end, 2) > position(start, 2) + 5)
  assert.ok(position(end, oncoming.id) < position(start, oncoming.id) - 5)
  const live = liveMotion(track, profile)
  live.events(events)
  for (let i = 0; i < 30; i++) {
    const pose = live.advance(300, 0.1)
    const cars = trafficPlan(pose.distanceM, track, profile, live.flow)
    for (const car of cars) {
      const initial = position(start, car.id)
      assert.equal(car.station < at, initial < at)
      assert.ok(Math.abs(position(departure[i + 1], car.id) - car.station) < 0.08)
    }
  }
})

test('the leading van remains visible and steers continuously around mapped and unsurveyed corners', () => {
  const read = (file) => JSON.parse(readFileSync('data/' + file + '.json'))
  const frame = projection(42, 2)
  const example = {
    distance: 450,
    roads: [{ at: 0, name: 'Local' }],
    coordinates: [
      [0, 0],
      [0, -125],
      [100, -125],
      [100, -350],
    ].map((p) => frame.unproject(...p).reverse()),
  }
  for (const [id, from, corner] of [
    ['sf-oakland', 280, 389],
    ['seattle-snoqualmie', 35, 149],
    [null, 10, 125],
  ]) {
    const route = id ? read('routes/' + id) : example
    const events = id ? read('signs/' + id).signs : []
    const { profile, track } = simulation(route, events)
    const frames = sampleFrames(profile, track, from, from + 80, 12, 30, events)
    let previous,
      previousRate,
      headingChange = 0
    for (const f of frames) {
      const van = f.cars.find((c) => c.id === 2)
      assert.ok(van && van.opacity > 0.7, JSON.stringify([id, f.distanceM, van?.station, van?.opacity]))
      if (previous) {
        assert.ok(van.station >= previous.station)
        const delta = van.yaw - previous.yaw
        const rate = (Math.atan2(Math.sin(delta), Math.cos(delta)) * 30 * 180) / Math.PI
        headingChange += Math.abs(rate) / 30
        assert.ok(Math.abs(rate) < 85, 'abrupt turn at ' + van.station)
        if (previousRate !== undefined) assert.ok(Math.abs(rate - previousRate) < 14)
        previousRate = rate
      } else assert.ok(van.station < corner - 8)
      previous = van
    }
    assert.ok(previous.station > corner + 8 && headingChange > 55)
  }
})
