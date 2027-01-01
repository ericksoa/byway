import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projection } from '../src/geography.js'
import { roadProfile } from '../src/profile.js'
import { trackFor } from '../src/trip.js'
import { setCorridor } from '../src/carriageways.js'
import { roadPoints } from '../src/roadway.js'

function corridor({
  separation = 16.4,
  own = {},
  other = {},
  ambiguous = false,
  left = false,
  short = false,
  sameDirection = false,
} = {}) {
  const frame = projection(36, -117)
  const geo = (x, z) => frame.unproject(x, z).reverse()
  const route = {
    distance: 1500,
    coordinates: [geo(0, 0), geo(0, -1500)],
    roads: [{ name: 'Freeway', at: 0 }],
  }
  const track = trackFor(route)
  const named = { name: 'Freeway', highway: 'motorway', lanes: 5, ref: 'X-4', oneway: true, layer: 0 }
  const events = [
    { type: 'road', at: 0, until: 1500, id: 1, ...named, drivingSide: left ? 'left' : 'right', ...own },
  ]
  const x = left ? separation : -separation
  const line = short ? [geo(x, -740), geo(x, -660)] : [geo(x, -1100), geo(x, -350)]
  const way = { id: 2, ...named, ref: 'X 4', line: sameDirection ? line.toReversed() : line, ...other }
  setCorridor(track, { ways: ambiguous ? [way, { ...way, id: 3 }] : [way], lamps: [] })
  const profile = roadProfile(route, track)
  profile.setMap(null, frame.project)
  profile.events(events)
  return (at) => {
    profile.build(at)
    const points = roadPoints(track, profile.sample, at, { events, project: frame.project })
    return { points, own: profile.sample(700), opposite: points.opposite.flat() }
  }
}

test('the median and both centerlines survive tight measured two-way spacing, across rebuilds', () => {
  for (const left of [false, true]) {
    const build = corridor({ left })
    const { points, own, opposite } = build(510)
    const other = opposite.find((s) => s.d === 700)
    assert.ok(other)
    assert.ok(Math.abs(own.x) < 0.001 && Math.abs(Math.abs(other.x) - 16.4) < 0.001)
    assert.ok(own.half + other.half + 0.38 <= other.separation + 1e-6)
    assert.ok(own.lane >= 2.95 && other.lane >= 2.95)
    assert.equal(own.lanes, 5)
    assert.equal(other.lanes, 5)
    for (let i = 1; i < points.length; i++)
      assert.ok(Math.abs(points[i].half - points[i - 1].half) < 0.07)
    assert.ok(opposite.every((s) => s.id === 2 && s.lane >= 2.95 - 1e-6 && s.d >= 350 && s.d <= 1100))
    assert.deepEqual(own, build(684).own)
  }
})
test('never change road widths for unsupported, ambiguous or physically incompatible matches', () => {
  const original = corridor({ separation: 40 })(345).own.half
  for (const opts of [
    { separation: 13.4 },
    { ambiguous: true },
    { short: true },
    { sameDirection: true },
    { other: { tunnel: true } },
    { other: { oneway: false } },
    { other: { lanes: undefined } },
    { own: { width: 18.79 } },
    { other: { width: 18.8 } },
    { other: { layer: 1 } },
    { other: { bridge: true } },
    { own: { bridge: true } },
    { other: { ref: 'X-5' } },
    { other: { name: 'Other' } },
    { other: { highway: 'trunk' } },
    { other: { line: [] } },
  ]) {
    const { own } = corridor(opts)(420)
    assert.equal(own.half, original)
  }
})

test('a six-lane through driver stays in the same lane along both tapers', () => {
  const build = corridor({ separation: 19.2, own: { lanes: 6 }, other: { lanes: 6 } })
  const a = build(420),
    b = build(610)
  assert.ok(a.opposite.length)
  const compare = new Map(b.points.map((p) => [p.d, p]))
  for (const [i, p] of a.points.entries()) {
    if (!i || p.d < 300 || p.d > 1170) continue
    assert.ok(Math.abs(p.offset / p.lane - 0.5) < 1e-6)
    assert.ok(Math.abs(p.offset - a.points[i - 1].offset) < 0.012)
    assert.equal(p.half, compare.get(p.d).half)
  }
})
