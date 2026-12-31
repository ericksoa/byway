import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { surveyCorridor, exportQueue, reviewedBuildings } from '../scripts/survey-route.mjs'

const ll = (x, y) => [x / 111320, y / 111320]
const packet = (elements) => ({
  osm3s: { timestamp_osm_base: '2026-10-12T10:00:00Z', copyright: 'openstreetmap.org ODbL' },
  elements,
})
function way(id, x, y, tags = {}, len = 24) {
  return {
    type: 'way',
    id,
    tags: { building: 'retail', ...tags },
    geometry: [
      [x, y],
      [x + 6, y],
      [x + 6, y + len],
      [x, y + len],
      [x, y],
    ].map(([x, y]) => ({ lon: x / 111320, lat: y / 111320 })),
  }
}
const route = {
  distance: 200,
  coordinates: [ll(0, 0), ll(0, 200)],
  from: { name: 'Do not publish an origin' },
}
const survey = (elements, photos = [], catalog) =>
  surveyCorridor({ area: 'Commercial corridor', route, inputs: [packet(elements)], photos }, catalog)
const read = async (f) => JSON.parse(await readFile(f))
test('survey only returns outward-facing public walls and respects occlusion by private buildings', () => {
  const front = way(1, 12, 50, {
    name: 'Town market',
    'addr:street': 'Secret',
    'contact:phone': 'Secret',
  })
  const result = survey([
    front,
    way(2, -15, 90, { access: 'private' }),
    way(3, -10, 144, { building: 'house', shop: 'bakery' }),
    way(4, -20, 24, { building: 'yes' }),
  ])
  assert.equal(result.rows.length, 1)
  const { properties: p, geometry } = result.rows[0]
  assert.equal(p.way, 1)
  assert.equal(p.roadHeading, 0)
  assert.ok(p.lookBearing > 0 && p.lookBearing < 57)
  assert.ok(p.stationM > 0 && p.stationM < 62)
  assert.ok(geometry.coordinates.every(([x]) => x === 12 / 111320))
  assert.doesNotMatch(JSON.stringify(result), /Secret|Do not publish/)
  assert.deepEqual(survey([front, way(5, 3, 0, { building: 'apartments' }, 130)]).rows, [])
  assert.deepEqual(survey([front], [], new Map([[1, { need: 'covered' }]])).rows, [])
  assert.throws(() =>
    surveyCorridor({ route, area: 'Area', inputs: [{ ...packet([]), remark: 'timeout' }] }),
  )
})
test('photo suggestions must face the target and be nearby, public, licensed, unverified links', () => {
  const shot = {
    id: 'abc',
    geometry: { type: 'Point', coordinates: ll(1, 62) },
    properties: {
      datetime: '2025-02-10T10:30:00Z',
      'view:azimuth': 90,
      'geovisio:visibility': 'anyone',
      'geovisio:status': 'ready',
      'pers:interior_orientation': { field_of_view: 75 },
      license: 'CC-BY-SA-4.0',
      exif: { private: 'sensitive' },
    },
    providers: [{ roles: ['producer'], name: 'Author' }],
    links: [
      { rel: 'license', href: 'https://creativecommons.org/licenses/by-sa/4.0/' },
      { rel: 'self', href: 'https://api.panoramax.xyz/api/collections/fed/items/abc' },
    ],
    assets: { hd: { href: 'sensitive.jpg' } },
  }
  const candidate = (photo) => survey([way(1, 12, 50)], [photo]).rows[0].properties.candidate
  assert.equal(candidate(shot).status, 'unverified')
  assert.equal(candidate(shot).author, 'Author')
  assert.doesNotMatch(JSON.stringify(candidate(shot)), /sensitive/)
  assert.equal(candidate({ ...shot, links: [] }), undefined)
  assert.equal(candidate({ ...shot, geometry: { type: 'Point', coordinates: ll(4, 144) } }), undefined)
  for (const variant of [{ 'view:azimuth': 270 }, { 'geovisio:visibility': 'private' }])
    assert.equal(candidate({ ...shot, properties: { ...shot.properties, ...variant } }), undefined)
})
test('the best view of a repeated footprint wins across corridors', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'byway-survey-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const one = survey([way(1, 12, 50), way(2, 11, 150, {}, 4)]),
    two = survey([way(1, 12, 50)])
  const queue = await exportQueue([one, two], folder)
  assert.equal(queue.length, 2)
  assert.equal(queue[0].id, 'w1')
  const index = await read(join(folder, 'index.json'))
  assert.deepEqual(index.queue, queue)
  assert.equal(
    index.chunks.reduce((n, c) => n + c.buildings, 0),
    2,
  )
})
test('the published survey keeps verified textures and models out and flags remaining references', async () => {
  const catalog = await reviewedBuildings()
  const root = 'data/building-survey/'
  const { chunks, queue } = await read(root + 'index.json')
  const seen = new Set()
  for (const c of chunks) {
    assert.match(c.path, /^16\/\d+\/\d+\.geojson$/)
    const { features, attribution } = await read(root + c.path)
    assert.match(attribution, /OpenStreetMap.*ODbL/)
    assert.equal(features.length, c.buildings)
    for (const { id, properties: p } of features) {
      assert.ok(!seen.has(id))
      seen.add(id)
      assert.equal(queue[p.rank - 1].id, id)
      assert.equal(p.tile, c.tile)
      assert.notEqual(catalog.get(p.way)?.need, 'covered')
      assert.equal(p.need, catalog.get(p.way)?.need ?? 'missing')
      if (p.candidate) {
        assert.equal(p.candidate.status, 'unverified')
        assert.match(p.candidate.record, /^https:\/\/api\.panoramax\.xyz\//)
        assert.ok(p.candidate.licenseURL && p.candidate.author)
      }
    }
  }
  assert.equal(seen.size, queue.length)
  for (const id of ['w319511155', 'w480819325', 'w527070648'])
    if (catalog.get(+id.slice(1))?.need !== 'covered') assert.ok(seen.has(id))
})
