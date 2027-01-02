import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import valley from '../data/corridors/carmel-valley.json' with { type: 'json' }
import village from '../data/corridors/carmel.json' with { type: 'json' }
import data from '../data/districts/carmel-district.json' with { type: 'json' }
import { carmelDistrict } from '../src/carmel-district.js'
import { createClearance } from '../src/clearance.js'
import { projection } from '../src/geography.js'
import { trackFor } from '../src/trip.js'

function fixture(route, d, tile, height) {
  const { cells } = JSON.parse(
    gunzipSync(readFileSync('public/geography/12/660/1600/landscape.json.gz')),
  )
  const track = trackFor(route)
  const [lon, lat] = track.point(d)
  const city = { ...projection(lat, lon), ground: () => height }
  city.buildings = cells
    .find((c) => c.key === tile)
    .buildings.map(([id, ring]) => ({
      id,
      base: 0,
      height: 10,
      outline: ring.map(([u, v]) => city.project(v, u)),
    }))
  const lane = track.stations(Math.max(0, d - 225), Math.min(track.distance, d + 225), 2).map((at) => {
    const [lon, lat] = track.point(at)
    const [x, z] = city.project(lat, lon)
    const heading = (track.bearing(at, 4) * Math.PI) / 180
    return { x, z, dx: Math.cos(heading), dz: Math.sin(heading), half: 3.65, y: height }
  })
  const parts = []
  const add = ({ geometry, material }) => {
    const { position, normal, uv, color } = geometry.attributes
    assert.ok(position.count > 0 && position.count % 3 === 0)
    for (const attr of [position, normal, uv, color]) {
      assert.equal(attr.count, position.count)
      assert.ok(attr.array.every(Number.isFinite), material)
    }
    geometry.computeBoundingBox()
    parts.push({ material, position, box: geometry.boundingBox })
  }
  const group = { add },
    p = { x: 0, z: 0 },
    skip = new Set()
  return { city, group, p, skip, parts, clearance: createClearance(lane, city) }
}

test('The Mission appears from the visitor aisle on the six surveyed ways with the laser-constrained bell dome', () => {
  const stop = valley.overlooks.find((p) => p.way === 289707338)
  const { city, p, group, skip, parts, clearance } = fixture(valley, stop.at, '16/10573/25612', 12.96)
  const result = carmelDistrict(group, city, p, skip, clearance)
  assert.ok(result.kinds.carmelMission)
  assert.deepEqual(
    [...result.skip].sort(),
    Object.values(data.mission.osm)
      .filter((v) => typeof v === 'string')
      .sort(),
  )
  assert.equal(skip.size, 0)
  const { position, box } = parts.find((p) => p.material === 'structure')
  assert.ok(Math.abs(box.max.y - 31.115) < 0.08)
  let close = false
  for (let j = 0; j < position.count; j++)
    if (Math.abs(position.getY(j) - data.mission.returns.belfry.top) < 0.02) close = true
  assert.equal(close, true)
  assert.equal(result.open(0, 0), false)
})

test('The library and park use the Carmel tile, retain surveyed replacements and stay clear of the route', () => {
  const { city, p, group, skip, parts, clearance } = fixture(village, 285, '16/10572/25609', 66.78)
  const drawn = carmelDistrict(group, city, p, skip, clearance)
  assert.ok(drawn.kinds.harrisonLibrary && drawn.kinds.devendorfPark)
  assert.deepEqual([...drawn.skip], ['w576570686'])
  assert.ok(parts.some((p) => p.material === 'glazing'))
  assert.ok(parts.some((p) => p.material === 'broadleaf'))
  assert.ok(drawn.open(...city.project(...data.park.origin)))
  assert.ok(!drawn.open(0, 0))
  city.buildings.find((b) => b.id === 'w576570686').survey = true
  assert.ok(!carmelDistrict(group, city, p, skip, clearance).kinds.harrisonLibrary)
  assert.equal(
    carmelDistrict(group, { ...city, ...projection(45, -122) }, p, skip, clearance),
    undefined,
  )
})
