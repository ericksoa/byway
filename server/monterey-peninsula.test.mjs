import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { projection } from '../src/geography.js'
import { carmel } from '../src/carmel.js'
import { pebbleBeach } from '../src/pebble-beach.js'
import { createClearance } from '../src/clearance.js'
import { trackFor } from '../src/trip.js'
import coast from '../data/corridors/pebble-beach.json' with { type: 'json' }
import village from '../data/corridors/carmel.json' with { type: 'json' }

function district(route, station, height) {
  const track = trackFor(route)
  const [lon, lat] = track.point(station)
  const city = { ...projection(lat, lon), ground: () => height, trees: [] }
  const lane = track
    .stations(Math.max(0, station - 240), Math.min(track.distance, station + 260), 2)
    .map((d) => {
      const [lon, lat] = track.point(d),
        [x, z] = city.project(lat, lon)
      const a = (track.bearing(d, 4) * Math.PI) / 180
      return { x, z, dx: Math.cos(a), dz: Math.sin(a), half: 4.05, y: height }
    })
  const clear = createClearance(lane, city)
  const p = { x: 0, z: 0 }
  const surface = {
    ground: city.ground,
    blocked: () => false,
    closest: () => lane[Math.floor(lane.length / 2)],
  }
  const parts = []
  const group = {
    add({ geometry, material }) {
      const { position, normal, uv, color } = geometry.attributes
      assert.ok(position.count > 0 && position.count % 3 === 0)
      for (const attr of [position, normal, uv, color]) {
        assert.equal(attr.count, position.count)
        assert.ok(attr.array.every(Number.isFinite), material)
      }
      parts.push({ material, position })
    },
  }
  return { group, city, p, clear, surface, parts }
}

test('The tagged Lone Cypress uses the laser-measured ledge and stays singular when a crown is inferred at the same spot', () => {
  const { group, city, p, clear, surface, parts } = district(coast, 20170.1, 24.4)
  const [x, z] = city.project(36.5687708, -121.9652689)
  const other = { x: x + 82, z: z + 175, height: 7, inferred: false }
  city.trees = [
    { x, z, height: 8, source: 'n1925901335' },
    { x: x + 4, z: z + 3, height: 10, inferred: true },
    other,
  ]
  const drawn = pebbleBeach(group, city, p, clear, surface)
  assert.equal(drawn.kinds.loneCypress, 1)
  assert.deepEqual(drawn.trees, [other])
  assert.equal(city.trees.length, 3)
  assert.ok(surface.blocked(x, z, 0, false))
  const { position } = parts.find((q) => q.material === 'canopies')
  let top = 0
  for (let i = 0; i < position.count; i++) {
    if (Math.hypot(position.getX(i) - x, position.getZ(i) - z) < 15)
      top = Math.max(top, position.getY(i))
  }
  assert.ok(top > 25 && top < 27.3, top)
  for (const name of ['bark', 'crags', 'structure', 'boughs', 'asphalt'])
    assert.ok(parts.some((q) => q.material === name))
})

test('Cliff stands, inland conifers and the bluff walk are selected by location, preserve measured trees, and stay local', () => {
  for (const [route, at, key] of [
    [coast, 14318, 'pointJoe'],
    [coast, 16480.2, 'birdRock'],
    [village, 1520, 'carmelBeachWalkM'],
  ]) {
    const { group, city, p, clear, surface } = district(route, at, 6)
    const { kinds } = pebbleBeach(group, city, p, clear, surface)
    assert.ok(kinds[key], key)
  }
  const { group, city, p, clear, surface, parts } = district(coast, 7364.2, 180)
  city.trees = Array.from({ length: 28 }, (_, i) => ({
    x: 8 + (i % 6) * 1.5,
    z: 8 + Math.floor(i / 6) * 3,
    height: i % 2 ? 25 : 9,
    canopy: true,
    inferred: true,
  }))
  const known = { x: 3, z: 2, height: 8, shape: 3, inferred: false }
  city.trees.push(known)
  const result = pebbleBeach(group, city, p, clear, surface)
  assert.ok(result.kinds.gowenCypress && result.kinds.montereyPine)
  assert.ok(result.trees.includes(known))
  const { position } = parts.find((p) => p.material === 'canopies')
  let maximum = 0
  for (let i = 0; i < position.count; i++) maximum = Math.max(maximum, position.getY(i))
  assert.ok(maximum > 203 && maximum < 209, maximum)
  const remote = { ...city, ...projection(45.519, -122.33) }
  assert.equal(pebbleBeach(group, remote, p, clear, surface), undefined)
})

test('Five photographed Ocean Avenue fronts and both parts of the Walker House bind to the actual Carmel corridor data', () => {
  const { cells } = JSON.parse(
    gunzipSync(readFileSync('public/geography/12/660/1600/landscape.json.gz')),
  )
  for (const [at, tile] of [
    [262, '16/10572/25609'],
    [2174, '16/10571/25612'],
  ]) {
    const { group, city, p, clear, surface } = district(village, at, at === 262 ? 69 : 7)
    city.buildings = cells
      .find((c) => c.key === tile)
      .buildings.map(([id, line, tags]) => ({
        id,
        base: 0,
        height: tags.height || 6,
        outline: line.map(([lon, lat]) => city.project(lat, lon)),
      }))
    const skip = new Set()
    const result = carmel(group, city, p, skip, clear)
    assert.equal(skip.size, 0)
    assert.equal(result.skip.size, at === 262 ? 5 : 2)
    if (at === 262) {
      assert.ok(result.kinds.carmelBakery && result.kinds.wilsonBuilding)
      city.buildings.find((q) => q.id === 'w576566327').survey = true
      assert.ok(!carmel(group, city, p, skip, clear).kinds.carmelBakery)
    } else {
      assert.ok(result.kinds.walkerHouse)
      city.trees = [{ x: 0, z: 0, source: 'n9070718235' }]
      const stand = pebbleBeach(group, city, p, clear, surface)
      assert.equal(stand.kinds.walkerCypress, 3)
      assert.ok(!stand.trees.some((t) => t.source === 'n9070718235'))
    }
    assert.equal(carmel(group, city, p, skip, { intersects: () => true }).skip.size, 0)
  }
})
