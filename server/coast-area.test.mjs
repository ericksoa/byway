import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { corridorAtlas, corridors } from './corridor-atlas.mjs'
import { trackFor } from '../src/trip.js'
import { offlineRoads } from '../src/offline-roads.js'
import { projection } from '../src/geography.js'
import { stopId } from '../src/overlooks.js'
import area from '../data/corridors/central-coast-area.json' with { type: 'json' }
import atlas from '../public/survey/coast/atlas.json' with { type: 'json' }
import fits from '../public/survey/coast/fits.json' with { type: 'json' }
import aerial from '../public/geography/12/coast-photos.json' with { type: 'json' }

const tiles = new Set()
for (const [y, left, right] of area.bands) for (let x = left; x <= right; x++) tiles.add(x + ',' + y)
function cell(lon, lat) {
  return [
    Math.floor(((lon + 180) * 65536) / 360),
    Math.floor((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 32768),
  ]
}

test('Central Coast coverage includes a full mile on both sides and around the ends of the three original drives', () => {
  assert.equal(tiles.size, area.cells)
  assert.deepEqual(new Set(atlas.cells.map(([x, y]) => x + ',' + y)), tiles)
  for (const route of corridors.filter((r) => area.drives.includes(r.corridor))) {
    const t = trackFor(route)
    for (let at = 0; at < route.distance + 40; at += 40) {
      const [x, y] = t.point(Math.min(route.distance, at))
      // Independent radial check in local metres. The actual selection
      // intersects whole cells with the continuous buffered centerline.
      for (let angle = 0; angle < 360; angle += 15) {
        const a = (angle * Math.PI) / 180
        const [u, v] = cell(
          x + (1609.344 * Math.cos(a)) / (111320 * Math.cos((y * Math.PI) / 180)),
          y + (1609.344 * Math.sin(a)) / 110950,
        )
        if (!tiles.has(u + ',' + v)) assert.fail(route.corridor + ' gap at ' + at + ' m')
      }
    }
  }
  for (const key of tiles) {
    const [x, y] = key.split(',').map(Number)
    assert.ok(aerial.tiles[(x >> 3) + '/' + (y >> 3)], key)
  }
  for (const item of atlas.routes) {
    const plan = corridors.find((r) => r.corridor === item.id)
    assert.deepEqual(
      plan.overlooks.map(stopId),
      item.stops.map((s) => s.slug),
    )
    for (const s of item.stops) assert.ok(tiles.has(s.point.map(Math.floor).join(',')))
  }
})

test('road data stay local off the original centerline and do not leak across a gap', async () => {
  const p = [-121.92218, 36.56194],
    w = [-121.73958, 36.4827]
  for (const [lon, lat] of [p, w]) {
    const local = await corridorAtlas(
      [
        [lon, lat],
        [lon + 0.00008, lat],
      ],
      [lon - 0.003, lat - 0.003, lon + 0.003, lat + 0.003],
    )
    assert.equal(local?.complete, true)
    assert.ok(local.osm.elements.some((q) => q.type === 'way'))
  }
  const outside = await corridorAtlas([[-121.7, 36.7]], [-121.71, 36.69, -121.69, 36.71])
  assert.equal(outside, null)
  const layer = {
    trails: [
      [
        45,
        0,
        [
          [p[0], p[1]],
          [p[0] + 0.001, p[1]],
        ],
        { path: true, dirt: true, width: 1.2 },
      ],
    ],
  }
  const roads = offlineRoads({ roads: [], ...projection(p[1], p[0]) }, [layer, layer])
  assert.equal(roads.length, 1)
  assert.equal(roads[0].path, true)
  assert.equal(roads[0].dirt, true)
})

test('every fitted roof belongs to the current footprint and has a held-out check', () => {
  const indexed = new Map(fits.map((f) => [f.id, f]))
  assert.equal(indexed.size, fits.length)
  let checked = 0,
    colors = 0,
    profiles = 0
  const chunks = new Set(atlas.cells.map(([x, y]) => (x >> 4) + '/' + (y >> 4)))
  for (const dir of chunks) {
    const p = JSON.parse(gunzipSync(readFileSync('public/geography/12/' + dir + '/landscape.json.gz')))
    for (const c of p.cells)
      for (const [id, line, { roofSurvey: roof, roofColor }] of c.buildings) {
        const color = roof?.tone ?? roofColor
        if (color) {
          assert.match(color, /^#[0-9a-f]{6}$/)
          colors++
        }
        if (!roof) continue
        const shown = indexed.get(id)
        assert.equal(shown.height, roof.height, id)
        assert.equal(shown.checks, roof.checks, id)
        assert.equal(shown.errorCm, roof.errorCm, id)
        assert.equal(shown.tone, roof.tone, id)
        assert.equal(shown.ring.length, line.length, id)
        indexed.delete(id)
        profiles++
        checked += roof.checks
        assert.equal(line.length, roof.vertices, id)
        assert.deepEqual(line[0], roof.anchor, id)
        assert.ok(roof.checks >= 16 && roof.errorCm <= 42 && roof.height >= 2.4, id)
        if (roof.rise) assert.ok(roof.rise <= 4 && [0, 1].includes(roof.turn) && !roof.flat, id)
      }
  }
  assert.equal(indexed.size, 0)
  assert.equal(colors, atlas.summary.colors)
  assert.equal(profiles, atlas.summary.roofs)
  assert.equal(checked, atlas.summary.checks)
})
