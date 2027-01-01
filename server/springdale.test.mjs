import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { projection } from '../src/geography.js'
import { createClearance } from '../src/clearance.js'
import { springdale } from '../src/springdale.js'
import { trackFor } from '../src/trip.js'
import gorge from '../data/corridors/columbia-gorge.json' with { type: 'json' }

function district() {
  const city = { ...projection(45.5192354, -122.32986), ground: () => 95 }
  const { cells } = JSON.parse(
    gunzipSync(readFileSync('public/geography/12/656/1465/landscape.json.gz')),
  )
  const tile = cells.find((c) => c.key === '16/10498/23440')
  city.buildings = tile.buildings.map(([id, line, tags]) => ({
    id,
    base: 0,
    height: tags.height,
    outline: line.map(([lon, lat]) => city.project(lat, lon)),
  }))
  return city
}

test('Springdale replaces only the observed footprints on the mapped highway and renders both faces', () => {
  const city = district(),
    track = trackFor(gorge)
  const [x, z] = city.project(45.5191451, -122.3296922)
  city.trees = [
    { x, z, inferred: true },
    { x, z, inferred: false },
    { x: x + 5, z, inferred: true },
  ]
  const lane = track.stations(8110, 8460, 2).map((d) => {
    const [lon, lat] = track.point(d),
      [x, z] = city.project(lat, lon),
      dir = (track.bearing(d, 4) * Math.PI) / 180
    return { x, z, dx: Math.cos(dir), dz: Math.sin(dir), half: 4.2, y: 95 }
  })
  const parts = [],
    skip = new Set(),
    group = { add: (m) => parts.push(m) }
  const result = springdale(group, city, lane[60], skip, createClearance(lane, city))
  assert.deepEqual([...result.skip], ['w368868833', 'w368869308', 'w368868828', 'w368868825'])
  assert.equal(skip.size, 0)
  assert.deepEqual(result.trees, city.trees.slice(1))
  assert.equal(city.trees.length, 3)
  for (const name of ['roofSlates', 'structure', 'glazing', 'timber'])
    assert.ok(parts.some((m) => m.material === name))
  for (const m of parts) {
    const { position, color, uv } = m.geometry.attributes
    assert.equal(position.count, color.count)
    assert.equal(position.count, uv.count)
    assert.ok(position.array.every(Number.isFinite))
  }
})

test('Springdale respects later photo surveys and suppresses a replacement that would block travel', () => {
  const city = district(),
    skip = new Set(['w368868825'])
  const group = { add() {} }
  city.buildings.find((b) => b.id === 'w368868828').survey = {}
  const points = [-15, 25].map((x) => ({ x, z: 2, dx: 0, dz: 1, half: 3, y: 95 }))
  const clearance = createClearance(points, city)
  assert.equal(springdale(group, city, { x: 810, z: 35 }, skip, clearance), undefined)
  const result = springdale(group, city, points[0], skip, clearance)
  assert.ok(!result.school && !result.pub && !result.shop)
  assert.ok(result.wing)
  assert.equal(skip.size, 1)
})
