import assert from 'node:assert/strict'
import test from 'node:test'
import { trackFor } from '../src/trip.js'
import { roadProfile } from '../src/profile.js'
import { roadPoints } from '../src/roadway.js'
import { projection } from '../src/geography.js'
import highway from '../data/corridors/redwood-highway.json' with { type: 'json' }
import scenic from '../data/corridors/redwood-avenue.json' with { type: 'json' }

function direction(a, b) {
  return Math.atan2(b.x - a.x, a.z - b.z)
}
const change = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const xy = (frame, [lon, lat]) => {
  const [x, z] = frame.project(lat, lon)
  return { x, z }
}
test('road interpolation follows unequal chords through every control point without displacing the map', () => {
  const f = projection(40, 179.9996)
  // Cross the antimeridian on one arc. Another vertex lands at exactly
  // the same chainage as its predecessor, then the drive ends in a turn.
  const raw = [
    [0, 0],
    [14, -1],
    [51, -8],
    [78, -17],
    [78, -17],
    [104, -17],
    [104, -60],
  ]
  const coordinates = raw.map(([x, z]) => {
    let [lat, lon] = f.unproject(x, z)
    if (lon > 180) lon -= 360
    return [lon, lat]
  })
  const track = trackFor({ coordinates, distance: 150 })
  for (const [j, source] of coordinates.entries()) {
    const at = track.vertexAt(j)
    assert.deepEqual(track.point(at), source)
    assert.deepEqual(track.pavement.point(at), source)
  }
  const at = track.vertexAt(2)
  const atEdge = (d) => xy(f, track.pavement.point(d))
  assert.ok(
    change(direction(atEdge(at - 0.02), atEdge(at)), direction(atEdge(at), atEdge(at + 0.02))) < 0.002,
  )
  const mid = (track.vertexAt(1) + at) * 0.5
  assert.ok(Math.abs(xy(f, track.point(mid)).x - 32.5) < 1e-6)
  assert.ok(Math.abs(atEdge(mid).z + 4.5) > 0.18)
  // A square turn at the last junction keeps its two straight legs.
  for (const d of [track.vertexAt(5) - 7, track.vertexAt(5) + 7])
    assert.deepEqual(track.pavement.point(d), track.point(d))
})

test('both northern routes retain every vertex and bend less than half a metre from its chord', () => {
  for (const route of [highway, scenic]) {
    const t = trackFor(route)
    let maximum = 0
    for (let i = 1; i < route.coordinates.length; i++) {
      assert.deepEqual(t.pavement.point(t.vertexAt(i)), route.coordinates[i])
      for (const f of [0.125, 0.25, 0.5, 0.75, 0.875]) {
        const d = t.vertexAt(i - 1) * (1 - f) + t.vertexAt(i) * f
        const [lon, lat] = t.point(d)
        const [x, z] = projection(lat, lon).project(...t.pavement.point(d).reverse())
        maximum = Math.max(maximum, Math.hypot(x, z))
      }
    }
    assert.ok(maximum > 0.4 && maximum < 0.421, maximum)
  }
})

test('Richardson Grove has smoother shoulders and steering across district rebuilds', () => {
  const station = 313120
  const track = trackFor(highway)
  const frame = projection(...track.point(station).reverse())
  function measure(path, linear) {
    const profile = roadProfile(highway, path)
    profile.setMap(null, frame.project)
    profile.events([{ type: 'road', at: 0, until: highway.distance, lanes: 2, highway: 'trunk' }])
    profile.build(station)
    const samples = linear
      ? track.stations(station - 315, station + 890, 2).map(profile.sample)
      : roadPoints(track, profile.sample, station)
    const p = profile.pose(station + 93.17)
    profile.build(station + 350)
    assert.deepEqual(profile.pose(station + 93.17), p)
    const shoulder = samples.map((q) => ({ x: q.x + q.half * q.dx, z: q.z + q.half * q.dz }))
    const kinks = []
    for (let i = 2; i < shoulder.length; i++)
      kinks.push(
        change(direction(shoulder[i - 2], shoulder[i - 1]), direction(shoulder[i - 1], shoulder[i])),
      )
    const jerks = []
    for (let at = station; at < station + 700; at++) {
      const a = profile.pose(at - 1),
        b = profile.pose(at),
        c = profile.pose(at + 1)
      jerks.push(change(a.dir - b.dir, b.dir - c.dir))
    }
    const p99 = (values) => values.sort((a, b) => a - b)[Math.floor(0.99 * (values.length - 1))]
    return [p99(kinks), p99(jerks)]
  }
  const before = measure({ ...track, pavement: undefined }, true)
  const after = measure(track, false)
  assert.ok(after[0] < before[0] * 0.55, JSON.stringify({ after, before }))
  assert.ok(after[1] < before[1] * 0.8, JSON.stringify({ after, before }))
})
