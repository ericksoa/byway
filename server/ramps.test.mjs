import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { roadProfile } from '../src/profile.js'
import { projection } from '../src/geography.js'
import { trackFor } from '../src/trip.js'
import { exitRamp, districtGrade, rampGeometry } from '../src/ramps.js'
import { loadCity } from '../src/cities.js'
import { signsFor } from '../server/signs.mjs'
import { Batch } from '../src/batch.js'

test('verified non-taken branches open only the diverging barrier, in either direction', async (t) => {
  t.mock.method(globalThis, 'fetch', async (u) => new Response(await readFile('public' + u)))
  for (const [reverse, id, side] of [
    [false, '8A', 1],
    [true, '46A', -1],
  ]) {
    const file = 'sf-oakland' + (reverse ? '-reverse' : '')
    const route = JSON.parse(await readFile('data/routes/' + file + '.json'))
    const signs = await signsFor('sf-oakland', reverse)
    const track = trackFor(route),
      profile = roadProfile(route, track)
    profile.events(signs)
    const e = signs.find((s) => s.type === 'exit' && s.exit === id && s.taken === false)
    assert.equal(e.taken, false)
    assert.ok(e.sources.includes('https://www.openstreetmap.org/way/' + e.branch.id))
    const [lon, lat] = track.point(e.at)
    const city = await loadCity(lat, lon),
      { project } = city || projection(lat, lon)
    profile.setMap(city, project)
    profile.build(e.at)
    const sample = profile.sample
    const shape = exitRamp(e, sample, city, [], project)
    assert.equal(shape.sign, side)
    assert.equal(shape.rows[0].y, shape.rows[0].p.y)
    const ink = new Batch(),
      pavement = new Batch(),
      asphaltInfo = [],
      paintInfo = []
    const open = rampGeometry({
      events: [e],
      d: e.at,
      city,
      sample,
      project,
      pavement,
      ink,
      asphaltInfo,
      paintInfo,
    })
    assert.ok(shape.end > shape.start)
    for (const r of shape.rows) {
      if (!r.gap) assert.ok(open(r.p.d, side))
      assert.ok(!open(r.p.d, -side))
    }
    assert.ok(!open(shape.end + 3, side))
    assert.ok(ink.p.length > 0 && ink.p.length / 3 === paintInfo.length / 4)
    assert.ok(pavement.p.every(Number.isFinite) && pavement.p.length / 3 === asphaltInfo.length / 4)
  }
})

test('anonymous road rejects an exit through a building, across steep terrain or in the wrong direction', () => {
  const { project, unproject } = projection(39, -91)
  const route = {
    coordinates: [
      [0, 0],
      [0, -350],
    ].map((p) => unproject(...p).reverse()),
    distance: 350,
    roads: [{ at: 0, name: 'I-7' }],
  }
  const city = { project, ground: () => 5 }
  const profile = roadProfile(route, trackFor(route))
  profile.setMap(city, project)
  profile.build(0)
  const event = {
    taken: false,
    at: 30,
    side: 'right',
    branch: {
      lanes: 1,
      coordinates: [
        [0, -30],
        [8, -75],
        [17, -120],
        [28, -160],
      ].map((p) => unproject(...p).reverse()),
    },
  }
  const sample = profile.sample
  assert.ok(exitRamp(event, sample, city))
  assert.equal(exitRamp({ ...event, taken: true }, sample, city), undefined)
  assert.equal(exitRamp({ ...event, side: 'left' }, sample, city), undefined)
  const b = {
    base: 0,
    height: 12,
    outline: [
      [8, -80],
      [15, -80],
      [15, -96],
      [8, -96],
    ],
  }
  assert.equal(exitRamp(event, sample, city, [b]), undefined)
  assert.equal(exitRamp(event, sample, { ...city, ground: () => 69 }), undefined)
})

test('a local roadbed clamps overlapping side streets without lowering grade-separated decks', () => {
  const grade = districtGrade([{ x: 0, z: 0, dx: 1, dz: 0, half: 6, y: 4, grade: 0.03 }])
  assert.equal(grade(0, 0, 5), 3.81)
  assert.equal(grade(1, 1, 14), 14)
  assert.equal(grade(9, 0, 5), 5)
  assert.equal(grade(3, 1, 2), 2)
})
