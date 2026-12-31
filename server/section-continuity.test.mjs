import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { promisify } from 'node:util'
import { nativeExecutable } from './native.mjs'
import { sidewalkPaths, tunnelFixtures } from '../src/native-export.js'
import { projection } from '../src/geography.js'
import { roadProfile } from '../src/profile.js'
import { roadPoints } from '../src/roadway.js'
import { trackFor } from '../src/trip.js'

test('neighbouring exports keep whole walks across nine handoffs on a dense commercial street', () => {
  const track = trackFor({
    distance: 3000,
    coordinates: [
      [0, 0],
      [0, 0.027],
    ],
  })
  const sample = (d) => ({ x: 0, y: 0, z: -d, d, dx: 1, dz: 0, half: 4, grade: 0 })
  const city = { ground: () => 0, trees: [], buildings: [] }
  const shops = Array.from({ length: 150 }, (_, i) => ({ name: 'Shop', frontX: 9, frontZ: -i * 20 }))
  const records = new Map([[{}, shops]])
  const concrete = {}
  function section(start) {
    const points = roadPoints(track, sample, start + 150)
    const array = []
    for (const p of points) {
      // A missing strip of pavement must break the walk even if the
      // underlying map still describes a complete sidewalk.
      if (p.d >= 618 && p.d <= 636) continue
      for (const side of [-1, 1]) {
        const a = [4 * side, 0.143, p.z],
          b = [6.65 * side, 0.143, p.z],
          c = [6.65 * side, 0.143, p.z - 2],
          d = [4 * side, 0.143, p.z - 2]
        array.push(...a, ...b, ...c, ...c, ...d, ...a)
      }
    }
    const walk = { material: concrete, geometry: { attributes: { position: { array } } } }
    return sidewalkPaths(
      {
        city,
        points,
        records,
        profile: { sample },
        materials: { concrete },
        road: { children: [walk] },
      },
      null,
      start,
      start + 300,
    )
  }
  let previous = section(0)
  assert.ok(previous.length > 24)
  assert.ok(previous.some((p) => p.startM > 450))
  for (let boundary = 300; boundary < 3000; boundary += 300) {
    const next = section(boundary)
    const overlap = (paths) =>
      paths.filter((p) => p.startM >= boundary - 72 && p.startM <= boundary + 160)
    assert.ok(overlap(next).length > 0)
    assert.deepEqual(overlap(next), overlap(previous))
    for (const person of next) assert.ok(person.endM <= 618 || person.startM >= 638)
    previous = next
  }
})

test('approaches and tunnel interiors share the sampled road centre and fixtures across regions', async () => {
  for (const [id, boundary] of [
    ['sf-oakland', 1500],
    ['seattle-snoqualmie', 3300],
    ['sf-monterey', 30900],
  ]) {
    const route = JSON.parse(await readFile('data/routes/' + id + '.json'))
    const { signs } = JSON.parse(await readFile('data/signs/' + id + '.json'))
    const track = trackFor(route),
      profile = roadProfile(route, track)
    const [lon, lat] = track.point(boundary)
    profile.setMap({ ground: (x, z) => 10 + x * 0.02 + z * 0.01 }, projection(lat, lon).project)
    profile.events(signs)
    function fixtures(start) {
      profile.build(start + 150)
      const points = roadPoints(track, profile.sample, start + 150)
      return tunnelFixtures(points, start, start + 300).filter((r) => Math.abs(r.at - boundary) <= 150)
    }
    const incoming = fixtures(boundary - 300)
    assert.ok(incoming.length >= 5)
    assert.deepEqual(incoming, fixtures(boundary))
    if (id === 'sf-oakland')
      assert.deepEqual(
        incoming.map((r) => r.at),
        [1530, 1540, 1550, 1560, 1570],
      )
    assert.ok(incoming.every((f) => f.width > 0 && f.forward.every(Number.isFinite)))
  }
  assert.deepEqual(
    tunnelFixtures([{ d: 250, row: { at: 200, until: 380, tunnel: true, lit: 'no' } }], 0, 300),
    [],
  )
})

test(
  'headless player preserves the hidden HUD, clock and walking phase across a change of projection',
  { skip: !nativeExecutable() },
  async () => {
    const { stdout, stderr } = await promisify(execFile)(
      nativeExecutable(),
      ['--headless', '--path', 'native', '--script', 'res://continuity_test.gd'],
      { timeout: 15000, env: { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR } },
    )
    assert.doesNotMatch(stderr, /ERROR/)
    const row = stdout.split('\n').find((s) => s.startsWith('CONTINUITY '))
    assert.ok(row)
    assert.deepEqual(JSON.parse(row.slice(11)), {
      hidden: 9,
      routePoints: 2,
      sampleCount: 2,
      walker: true,
      retired: true,
      fixtures: 6,
    })
  },
)
