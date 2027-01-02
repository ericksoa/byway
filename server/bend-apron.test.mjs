import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { Batch } from '../src/batch.js'
import { projection } from '../src/geography.js'
import { roadProfile } from '../src/profile.js'
import { roadRibbon } from '../src/roadway.js'
import { trackFor } from '../src/trip.js'

// A service drive meets a through street. Turning north suppresses the
// inside sidewalk for several metres, exposing the outer pavement skirts.
function corner(reverse) {
  const map = projection(48, 3)
  const ground = (x, z) => 100 + x * 0.01 + z * 0.04
  const drive = [
    [80, 0],
    [0, 0],
    [0, -58],
  ]
  const city = {
    ...map,
    ground,
    buildings: [],
    trees: [],
    roads: [
      {
        line: [
          [0, 0],
          [80, 0],
        ],
        width: 3,
      },
      {
        line: [
          [0, -58],
          [0, 30],
        ],
        width: 3,
      },
    ],
  }
  const route = {
    from: { detail: 'Campus' },
    distance: 138,
    coordinates: (reverse ? drive.toReversed() : drive).map(([x, z]) => map.unproject(x, z).reverse()),
    roads: [{ at: 0, name: 'Service' }],
  }
  const events = [{ type: 'road', id: 1, highway: 'service', at: 0, until: 138 }]
  return pavement(city, route, events, 70).hit
}

function pavement(city, route, events, d) {
  const track = trackFor(route)
  const profile = roadProfile(route, track)
  profile.setMap(city, city.project)
  profile.events(events)
  profile.build(d)
  const group = new Group()
  const materials = Object.fromEntries(
    ['trim', 'solid', 'asphalt', 'paint', 'concrete'].map((k) => [k, new MeshBasicMaterial()]),
  )
  const result = roadRibbon({
    Batch,
    track,
    city,
    project: city.project,
    route,
    d,
    sample: profile.sample,
    signs: {
      draw() {},
      junctions() {
        return []
      },
    },
    events,
    materials,
    group,
  })
  result.lights()
  const road = group.children.find((m) => m.material === materials.asphalt)
  const { position, roadSection } = road.geometry.attributes
  assert.equal(position.count, roadSection.count)
  assert.ok(position.array.every(Number.isFinite))
  const down = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  return {
    driver: profile.pose(d),
    hit(x, z) {
      down.ray.origin.set(x, 104, z)
      return down.intersectObject(road)[0]?.point.y
    },
  }
}

test('both approaches seal the clipped inside curb without raising the lane', () => {
  const forward = corner(false),
    back = corner(true)
  for (let x = 2.5; x <= 4.5; x += 0.25)
    for (let z = -2.5; z >= -4.5; z -= 0.25) {
      const a = forward(x, z),
        b = back(x, z)
      assert.ok(a > 99.7 && a < 100.12, 'forward at ' + [x, z, a])
      assert.ok(b > 99.7 && b < 100.12, 'reverse at ' + [x, z, b])
      assert.ok(Math.abs(a - b) < 0.04)
    }
})

test('Lincoln Street starts under the driver without extending beyond the mapped endpoint', () => {
  // First bend of OSM way 10448713. With only two vertices the Float32
  // pavement edge rounds the other way and the original miss disappears.
  const coordinates = [
    [-121.9236137, 36.5618692],
    [-121.9235799, 36.5617633],
    [-121.9235655, 36.5616602],
  ]
  const [lon, lat] = coordinates[0]
  const map = projection(lat, lon)
  const line = coordinates.map(([x, y]) => map.project(y, x))
  const city = { ...map, roads: [{ line, width: 6 }], buildings: [], trees: [], ground: () => 100 }
  const from = { name: 'Lincoln Street' }
  const route = { from, coordinates, distance: 23.719, roads: [{ at: 0, name: from.name }] }
  const events = [{ type: 'road', at: 0, until: route.distance, id: 10448713, highway: 'residential' }]
  const { driver: p, hit } = pavement(city, route, events, 0)
  assert.ok(Math.abs(hit(p.x, p.z) - p.y) < 0.0001, 'asphalt at station zero')
  assert.equal(hit(p.x - 0.01 * p.dz, p.z + 0.01 * p.dx), undefined, 'no street a centimetre behind')
})
