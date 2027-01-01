import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group } from 'three'
import { routeBetween } from './routes.mjs'
import { signsWindow } from './signs.mjs'
import { projection } from '../src/geography.js'
import { tunnelFixtures } from '../src/native-export.js'
import { batteryRathbone } from '../src/rathbone.js'
import { trackFor } from '../src/trip.js'
import { headlandShoulder, railSurvey, surveyedBoulevard, tunnelSection } from '../src/headlands.js'
import loop from '../data/corridors/us-101-marin.json' with { type: 'json' }

test('Marin crosses each directed bridge way, exits at Alexander and takes the legal downhill segment', async (t) => {
  t.mock.method(globalThis, 'fetch', () => {
    assert.fail('Road controls should load locally')
  })
  const route = await routeBetween(loop.from, loop.to)
  assert.equal(route.corridor, 'us-101-marin')
  const { rows } = await signsWindow(route)
  const roads = rows.filter((r) => r.type === 'road')
  assert.equal(roads[0].at, 0)
  for (let i = 1; i < roads.length; i++) assert.equal(roads[i].at, roads[i - 1].until)
  assert.equal(roads.at(-1).until, route.distance)
  assert.equal(
    rows.find((r) => r.type === 'exit' && r.taken && r.exit === '442').dest,
    'Alexander Avenue',
  )
  assert.deepEqual(
    roads.filter((r) => r.id === 595194543 || r.id === 537838948).map((r) => r.id),
    [595194543, 537838948],
  )
  const hill = roads.filter((r) => r.id === 12171160)
  assert.ok(hill.length && hill.every((r) => headlandShoulder(r) && r.oneway && r.dir === 'forward'))
  assert.ok(surveyedBoulevard(roads[0]) && !surveyedBoulevard({ ...roads[0], id: 44 }))
  const tunnels = roads.filter((r) => r.id === 23781511)
  assert.deepEqual(
    tunnels.map((r) => r.dir),
    ['backward', 'forward'],
  )
  assert.equal(tunnelSection({ ...tunnels[0], lanes: 2 }), undefined)
  const [lamp] = tunnelFixtures(
    [{ row: tunnels[0], d: 7600, x: 1, y: 3, z: 4, dx: 1, dz: 0, grade: 0.02, half: 1.9 }],
    7500,
    7700,
  )
  assert.ok(
    lamp.centered &&
      lamp.mount > 4.11 &&
      lamp.mount < tunnelSection(tunnels[0]).rise + tunnelSection(tunnels[0]).spring,
  )
})
test('the measured rail moves to the opposite side when the heading is reversed', () => {
  const track = trackFor(loop),
    at = 11720
  const [lon, lat] = track.point(at),
    angle = (track.bearing(at, 3) * Math.PI) / 180
  const rail = railSurvey(projection(lat, lon).project)
  const p = { row: { id: 12171160 }, half: 1.905, x: 0, z: 0, dx: Math.cos(angle), dz: Math.sin(angle) }
  const m = rail(p, -1)
  assert.equal(m.id, 1560296880)
  assert.ok(m.offset < -p.half)
  assert.equal(rail(p, 1), undefined)
  assert.equal(rail({ ...p, dx: -p.dx, dz: -p.dz }, 1).offset, -m.offset)
  assert.equal(rail({ ...p, row: { id: 110 } }, -1), undefined)
})
test('the battery replaces its own mapped footprint and keeps the courts open', () => {
  const id = 'w422270508',
    city = {
      center: [37.8267, -122.518],
      ...projection(37.8267, -122.518),
      ground: () => 108,
      buildings: [
        { id },
        {
          id: 'tile-1',
          outline: [
            [112, 96],
            [14, 66],
            [55, 88],
          ],
        },
      ],
    }
  const skip = new Set()
  const model = batteryRathbone(city, new Group(), skip)
  assert.deepEqual([...skip], [id])
  assert.equal(model.userData.id, id)
  model.geometry.computeBoundingBox()
  assert.ok(model.geometry.boundingBox.max.y < 114)
  const x = model.geometry.attributes.position
  assert.ok(x.count > 400 && x.array.every(Number.isFinite))
  assert.equal(batteryRathbone({ ...city, buildings: [] }, new Group(), skip), undefined)
})
