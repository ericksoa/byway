import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Group, MeshStandardMaterial } from 'three'
import { Batch } from '../src/batch.js'
import { setCorridor } from '../src/carriageways.js'
import { createClearance } from '../src/clearance.js'
import { projection } from '../src/geography.js'
import { sidewalkPaths } from '../src/native-export.js'
import { walkingPaths } from '../src/pedestrians.js'
import { roadProfile } from '../src/profile.js'
import { roadRibbon } from '../src/roadway.js'
import { regionalSides } from '../src/traffic-regions.js'
import { trackFor } from '../src/trip.js'

test('both Ballarat sidewalks stay outside the divided road, even where the median is concrete', async () => {
  const read = async (file) => JSON.parse(await readFile('data/field-drives/ballarat/' + file + '.json'))
  const route = await read('route')
  route.drivingSides = regionalSides(route)
  const { signs: events, supplemental } = await read('inventory')
  const city = {
    ...projection(route.from.lat, route.from.lon),
    roads: [],
    buildings: [],
    trees: [],
    ground: (x, z) => 0.018 * x - 0.004 * z,
  }
  const track = trackFor(route)
  setCorridor(track, supplemental.highways)
  const profile = roadProfile(route, track)
  profile.setMap(city, city.project)
  profile.events(events)
  profile.build(440)
  const signs = { draw() {}, junctions: () => [] }
  const materials = Object.fromEntries(
    ['asphalt', 'paint', 'solid', 'trim', 'concrete'].map((k) => [k, new MeshStandardMaterial()]),
  )
  const road = new Group()
  const { points, lights } = roadRibbon({
    Batch,
    group: road,
    track,
    sample: profile.sample,
    signs,
    d: 440,
    materials,
    city,
    route,
    events,
    project: city.project,
  })
  const records = new Map([
    [
      {},
      Array.from({ length: 12 }, (_, i) => {
        const p = profile.sample(300 + i * 16)
        return { name: 'Shop', frontX: p.x + 10, frontZ: p.z }
      }),
    ],
  ])
  const paths = sidewalkPaths({ points, city, records, profile, road, materials }, signs, 290, 590)
  const sides = new Set()
  const sample = paths.filter((w) => w.startM >= 340 && w.endM <= 480)
  assert.ok(sample.length > 1)
  for (const walker of sample) {
    for (const [i, [x, y, z]] of walker.path.entries()) {
      const d = walker.startM + i
      const p = points.find((q) => Math.abs(q.d - d) <= 1 && q.paired?.arterial)
      assert.equal(p.paired.id, 506658036)
      const side = Math.sign((x - p.x) * p.dx + (z - p.z) * p.dz)
      const street = side === -1 ? p : p.paired
      const away = side * ((x - street.x) * street.dx + (z - street.z) * street.dz)
      assert.ok(away > street.half + 1.35 && away < street.half + 1.9)
      assert.ok(Math.abs(y - street.y - 0.14) < 0.08)
      sides.add(side)
    }
  }
  assert.deepEqual(sides, new Set([-1, 1]))
  lights()
})

test('the outer footway mirrors for right-hand traffic and skips surface lots and access aisles', () => {
  const points = Array.from({ length: 301 }, (_, d) => {
    const own = { x: 0, y: 0, z: -d, dx: 1, dz: 0, d, half: 3, grade: 0, direction: 1 }
    const paired = { ...own, x: -11, y: 0.22, arterial: true }
    return { ...own, paired }
  })
  points.opposite = [points.map((p) => p.paired)]
  const city = {
    buildings: [],
    trees: [],
    ground: () => 0,
    parkingLots: [
      [
        [-19, -80],
        [-14, -80],
        [-14, -138],
        [-19, -138],
      ],
    ],
    roads: [
      {
        class: 'service',
        service: 'parking_aisle',
        width: 4,
        line: [
          [4, -180],
          [5, -234],
        ],
      },
    ],
  }
  const records = new Map([
    [{}, Array.from({ length: 20 }, (_, i) => ({ name: 'Shop', frontX: 0, frontZ: -i * 16 }))],
  ])
  const input = { points, city, records, clearance: createClearance(points, city), p: points[100] }
  const paths = walkingPaths(input)
  assert.ok(paths.some((w) => w.side === -1) && paths.some((w) => w.side === 1))
  for (const { side, path } of paths)
    for (const p of path) {
      if (side === -1) {
        assert.ok(p.x < -15 && Math.abs(p.y - 0.36) < 1e-6)
        assert.ok(p.d < 79 || p.d > 139)
      } else {
        assert.ok(p.x > 4)
        assert.ok(p.d < 178 || p.d > 236)
      }
    }
})
