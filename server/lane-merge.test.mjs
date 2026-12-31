import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group, MeshStandardMaterial } from 'three'
import { Batch } from '../src/batch.js'
import { projection } from '../src/geography.js'
import { roadProfile } from '../src/profile.js'
import { roadRibbon } from '../src/roadway.js'
import { trackFor } from '../src/trip.js'

function motorway(side, counts, mergeSide) {
  const frame = projection(41, -89)
  const road = { type: 'road', highway: 'motorway', oneway: true }
  const distance = counts.length * 240
  const route = {
    from: { name: 'Origin' },
    roads: [{ at: 0, name: 'Motorway' }],
    drivingSides: [{ at: 0, side }],
    distance,
    coordinates: [0, 147.2, 243.7, distance].map((d) => frame.unproject(0, -d).reverse()),
  }
  const track = trackFor(route)
  const profile = roadProfile(route, track)
  const events = counts.map((lanes, i) => ({
    ...road,
    lanes,
    mergeSide,
    at: i * 240,
    until: (i + 1) * 240,
  }))
  profile.events(events)
  profile.setMap(null, frame.project)
  profile.build(240)
  return { profile, track, route, events }
}

// Distance in lane widths from the edge that is not gaining or losing a lane.
const index = (p, side) => (p.half - 0.24 + (side === 'right' ? p.offset : -p.offset)) / p.lane - 0.5

test('both traffic conventions hold a through lane across additions and drops without moving the map', () => {
  for (const side of ['left', 'right']) {
    const { profile } = motorway(side, [3, 4, 3])
    let last
    for (let d = 120; d <= 600; d += 0.5) {
      const p = profile.sample(d)
      assert.ok(Math.abs(index(p, side) - 1) < 1e-5)
      assert.ok(Math.abs(p.x) < 1e-5 && Math.abs(p.z + d) < 1e-5)
      if (last) assert.ok(Math.abs(p.offset - last.offset) < 0.015)
      last = p
    }
    const merge = profile.pose(240.75)
    profile.build(554)
    assert.deepEqual(profile.pose(240.75), merge)
  }
})

test('a mapped left drop supersedes the default for right-hand traffic', () => {
  const { profile } = motorway('right', [4, 3], 'left')
  for (let d = 120; d <= 360; d++) assert.ok(Math.abs(index(profile.sample(d), 'left') - 1) < 1e-5)
})

test('real motorway exit branches retain through lanes when an auxiliary lane leaves', () => {
  for (const [id, at] of [
    ['sf-monterey', 8007.8],
    ['seattle-snoqualmie', 13034.3],
    ['sf-oakland', 10384.8],
  ]) {
    const route = JSON.parse(readFileSync('data/routes/' + id + '.json'))
    const { signs } = JSON.parse(readFileSync('data/signs/' + id + '.json'))
    const exit = signs.find((s) => s.type === 'exit' && s.at === at)
    assert.ok(exit.branch && exit.taken === false && exit.side === 'right')
    const track = trackFor(route)
    const profile = roadProfile(route, track)
    profile.setMap(null, projection(...track.point(at).reverse()).project)
    profile.events(signs)
    profile.build(at)
    const before = profile.sample(at - 50)
    assert.equal(profile.sample(at + 50).lanes, before.lanes - 1)
    for (let d = at - 50; d < at + 50; d++)
      assert.ok(Math.abs(index(profile.sample(d), exit.side) - index(before, exit.side)) < 1e-4)
  }
})

test('opening and closing lane lines use shorter, tapering marks and never cross the shoulder', () => {
  const { route, track, profile, events } = motorway('right', [3, 4, 3])
  const group = new Group()
  const materials = Object.fromEntries(
    ['asphalt', 'paint', 'solid', 'trim', 'concrete'].map((key) => [key, new MeshStandardMaterial()]),
  )
  const { lights } = roadRibbon({
    Batch,
    group,
    track,
    sample: profile.sample,
    events,
    d: 240,
    materials,
    route,
    signs: { draw() {}, junctions: () => [] },
  })
  const { position, uv, roadSection } = group.children.find((m) => m.material === materials.paint)
    .geometry.attributes
  assert.equal(roadSection.count, position.count)
  const tips = [0, 0]
  for (let i = 0; i < position.count; i += 6) {
    const x = position.getX(i),
      width = position.getX(i + 1) - x
    assert.ok(Math.abs(x) < roadSection.getX(i))
    if (width > 0.002 && width < 0.128) {
      const d = uv.getY(i) * 6
      assert.ok(x > 0)
      assert.ok((uv.getY(i + 2) - uv.getY(i)) * 6 < 2.001)
      tips[Number(d >= 360)]++
    }
  }
  assert.ok(tips.every((n) => n > 2))
  lights()
})
