import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { atTramTrack, cableDivider, embedTracks, projectTracks, regions } from '../src/railways.js'
import { projection } from '../src/geography.js'
import { Batch } from '../src/batch.js'

test('every way in the street-rail inventory has an OSM source and track gauge', async () => {
  for (const [id] of regions) {
    const { ways, source } = JSON.parse(await readFile('public/tracks/' + id + '.json'))
    assert.match(source, /OpenStreetMap/)
    assert.ok(ways.length > 0)
    assert.equal(new Set(ways.map((w) => w.way)).size, ways.length)
    for (const line of ways) {
      assert.ok(Number.isSafeInteger(line.way) && line.points.length >= 2)
      assert.ok([900, 1067, 1435, 1495].includes(line.gauge))
      if (id !== 'sf') assert.equal(line.cable, false)
    }
  }
})

test('Powell has two mapped cable slots on a sloping road, no invented railway warning', async () => {
  const p = [-122.4082287, 37.7873737]
  const city = projection(p[1], p[0])
  const { ways } = JSON.parse(await readFile('public/tracks/sf.json'))
  city.tramways = projectTracks(ways, city.project)
  assert.ok(atTramTrack(city, p))
  assert.ok(!atTramTrack(city, [-122.407, 37.787]))
  assert.ok(!atTramTrack({}, p))
  const batch = new Batch()
  const plane = [-5, -1, -5, 5, -1, -5, 5, 1, 5, -5, -1, -5, 5, 1, 5, -5, 1, 5]
  const ids = embedTracks(batch, plane, city.tramways)
  assert.deepEqual([...ids].sort(), [144344606, 144344607])
  const center = cableDivider(
    { x: -1.5, z: 0, dx: 0.987, dz: -0.16, half: 6, divider: -1.8 },
    city.tramways,
  )
  assert.ok(Math.abs(center) < 0.3)
  for (let i = 0; i < batch.p.length; i += 3) {
    const [x, y, z] = batch.p.slice(i, i + 3)
    assert.ok(Math.abs(x) <= 5.001 && Math.abs(z) <= 5.001)
    assert.ok(y - 0.2 * z >= 0.0039 && y - 0.2 * z < 0.0121)
  }
  const blank = new Batch()
  embedTracks(blank, plane, new Map())
  assert.equal(blank.p.length, 0)
})
