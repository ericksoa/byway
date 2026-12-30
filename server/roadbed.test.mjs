import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DoubleSide, Group, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { districtRoads } from '../src/district-mesh.js'
import { loadCity } from '../src/cities.js'
import { roadProfile } from '../src/profile.js'
import { roadPoints } from '../src/roadway.js'
import { trackFor } from '../src/trip.js'
import { roadbed } from '../src/ramps.js'

const row = (z, y) => ({ x: 0, z, y, dx: 1, dz: 0, half: 3 })

test('a broad secondary street cannot span the graded lane even with all corners outside', () => {
  const lower = roadbed([row(0, 4), row(-20, 6)])
  const surface = [-9, 6, -6, 9, 6, -6, 9, 6, -14, 9, 6, -14, -9, 6, -14, -9, 6, -6]
  lower(surface)
  assert.ok(surface[1] <= 4.51)
  assert.equal(surface[1], surface[16])
  assert.equal(surface[7], surface[10])
  const bridge = [-9, 12, -6, 9, 12, -6, 9, 12, -14]
  lower(bridge)
  assert.equal(bridge[1], 12)
  const outside = [3.2, 6, -6, 5, 6, -6, 5, 6, -14]
  lower(outside)
  assert.equal(outside[1], 6)
})

test('indexed ground clears either diverging ramp without cutting the opposite shoulder', () => {
  for (const sign of [-1, 1]) {
    const points = [row(0, 5), row(-20, 5)]
    points.ramps = [{ rows: points.map((p) => ({ p, sign, inner: 8, outer: 12, gap: 5, y: 5 })) }]
    const lower = roadbed(structuredClone(points))
    const land = [
      7 * sign,
      6,
      -8,
      13 * sign,
      6,
      -8,
      10 * sign,
      6,
      -9,
      -7 * sign,
      6,
      -8,
      -13 * sign,
      6,
      -8,
      -10 * sign,
      6,
      -9,
    ]
    lower(land, [0, 1, 2, 3, 4, 5], true)
    assert.ok(land[1] < 4.9)
    assert.equal(land[10], 6)
  }
})

test('the actual Seattle and San Francisco cross streets stay below the lane at reported intersections', async (t) => {
  t.mock.method(globalThis, 'fetch', async (u) => new Response(await readFile('public' + u)))
  for (const [id, d] of [
    ['seattle-snoqualmie', 236],
    ['sf-oakland', 394],
  ]) {
    const route = JSON.parse(await readFile('data/routes/' + id + '.json'))
    const events = JSON.parse(await readFile('data/signs/' + id + '.json')).signs
    const track = trackFor(route)
    const [lon, lat] = track.point(0)
    const city = await loadCity(lat, lon)
    const profile = roadProfile(route, track)
    profile.setMap(city, city.project)
    profile.events(events)
    profile.build(15)
    const points = roadPoints(track, profile.sample, 15)
    const streets = districtRoads(city, profile.sample(15), points)
    const group = new Group()
    const mesh = streets.draw(group, new MeshBasicMaterial({ side: DoubleSide }))
    const p = profile.sample(d)
    const off = 0.05 - p.half
    const ray = new Raycaster(
      new Vector3(p.x + off * p.dx, p.y + 3, p.z + off * p.dz),
      new Vector3(0, -1, 0),
    )
    const hits = ray.intersectObject(mesh)
    assert.ok(hits.length, id + ' side street still present')
    assert.ok(hits[0].point.y < p.y - 0.08, id + ' roadway clearance')
  }
})
