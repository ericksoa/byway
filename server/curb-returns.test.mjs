import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Group, DoubleSide, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { Batch } from '../src/batch.js'
import { projection } from '../src/geography.js'
import { trackFor } from '../src/trip.js'
import { regionalSides } from '../src/traffic-regions.js'
import { setCorridor } from '../src/carriageways.js'
import { roadProfile } from '../src/profile.js'
import { roadRibbon } from '../src/roadway.js'

async function fixture(id, at, side) {
  const read = async (key) => JSON.parse(await readFile('data/field-drives/' + id + '/' + key + '.json'))
  const route = await read('route')
  route.drivingSides = regionalSides(route)
  const { signs: events, supplemental } = await read('inventory')
  const track = trackFor(route)
  const profile = roadProfile(route, track)
  setCorridor(track, supplemental.highways)
  const city = {
    ...projection(...track.point(at).reverse()),
    roads: [],
    ground: (x, z) => 0.014 * x - 0.03 * z,
  }
  profile.setMap(city, city.project)
  profile.events(events)
  profile.build(at)
  const p = profile.sample(at)
  // Use an orthogonal arm at the mapped street on a controlled grade.
  const line = [0, 24].map((d) => [p.x + side * d * p.dx, p.z + side * d * p.dz])
  city.roads.push({ width: 6, line })
  const signs = {
    draw() {},
    junctions: () => events.filter((r) => ['street', 'signal', 'stop'].includes(r.type)),
  }
  const materials = Object.fromEntries(
    ['asphalt', 'paint', 'solid', 'trim', 'concrete'].map((k) => [
      k,
      new MeshBasicMaterial({ side: DoubleSide }),
    ]),
  )
  const group = new Group()
  const { points, lights } = roadRibbon({
    Batch,
    group,
    track,
    sample: profile.sample,
    events,
    city,
    d: at,
    signs,
    route,
    project: city.project,
    materials,
  })
  const mesh = (k) => group.children.find((m) => m.material === materials[k])
  const { position, roadSection } = mesh('asphalt').geometry.attributes
  assert.equal(roadSection.count, position.count)
  assert.ok(position.array.every(Number.isFinite))
  lights()
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  return {
    points,
    hit(which, q, s, w, advance = 0) {
      const off = s * (q.half + w)
      ray.ray.origin.set(q.x + off * q.dx + q.dz * advance, q.y + 1, q.z + off * q.dz - q.dx * advance)
      return ray.intersectObject(mesh(which))[0]?.point.y - q.y
    },
  }
}

test('Place de Ravenne keeps the open arm, rounds the corner and preserves the opposite curb', async () => {
  const { points, hit } = await fixture('chartres', 731.1, 1)
  const at = (d) => points.find((p) => p.d === d)
  const opening = at(732)
  assert.ok(Number.isNaN(hit('concrete', opening, 1, 1.4)))
  assert.ok(hit('concrete', opening, -1, 1.4) > 0.1)
  // A vertical square cap would span the full width at the first station.
  const corner = at(734)
  assert.ok(Number.isNaN(hit('concrete', corner, 1, 0.25, 0.35)))
  assert.ok(hit('asphalt', corner, 1, 0.25, 0.35) > -0.08)
  assert.ok(Number.isFinite(hit('concrete', corner, 1, 2.35, 0.35)))
  assert.ok(hit('concrete', at(738), 1, 0.25) > 0.13)
})

test('Ballarat turns both outside walks back at Mair Street and keeps the paved median intact', async () => {
  const { points, hit } = await fixture('ballarat', 526.2, -1)
  const corner = points.find((p) => p.d === 534)
  const block = points.find((p) => p.d === 542)
  assert.ok(corner.paired?.arterial)
  for (const side of [-1, 1]) {
    const near = side === 1 ? corner.paired : corner
    const far = side === 1 ? block.paired : block
    assert.ok(Number.isNaN(hit('concrete', near, side, 0.24, 0.35)))
    assert.ok(Number.isFinite(hit('asphalt', near, side, 0.24, 0.35)))
    assert.ok(hit('concrete', far, side, 1.6) > 0.13)
    assert.ok(Number.isNaN(hit('concrete', far, side, -0.24)))
  }
  assert.ok(Number.isFinite(hit('concrete', block, 1, 1)))
})
