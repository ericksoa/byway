import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { highwayPlan, mile } from '../src/guides.js'
import { signsFor } from './signs.mjs'
import { roadsideFor } from './roadside.mjs'
import { applyIdentities, projector, photoFront } from '../src/storefronts.js'
import { Batch } from '../src/batch.js'

test('advance signs use the distance along a continuous controlled-access approach', () => {
  const road = { type: 'road', at: 0, until: 5200, highway: 'motorway', ref: 'I-4', sources: ['a'] }
  const exit = {
    type: 'exit',
    at: 5000,
    exit: '9',
    ref: 'I-5',
    dest: 'Main',
    side: 'right',
    sources: ['b'],
    exclusive: true,
  }
  for (const international of [true, false]) {
    const { boards } = highwayPlan([road, exit], [], (s) => ({ ...s, international }))
    const milePanel = boards.find((s) => s.advance === (international ? '1 km' : '1 MILE'))
    assert.ok(Math.abs(5000 - milePanel.at - (international ? 1000 : mile)) < 0.01)
    assert.equal(milePanel.exclusive, undefined)
    assert.ok(boards.find((s) => s.gore && s.side === 'right'))
    assert.ok(boards.find((s) => s.evidence === 'exit-direction' && s.exclusive))
    assert.deepEqual(milePanel.sources, ['b', 'a'])
  }
  const gap = highwayPlan([{ ...road, until: 4400 }, exit], [], (s) => s)
  assert.ok(!gap.boards.some((s) => s.advance))
})

test('Oakland gantry records override inferred distances and do not use mounting sides for arrows', async () => {
  const { boards } = highwayPlan(await signsFor('sf-oakland'), await roadsideFor('sf-oakland'), (s) => s)
  const panels = boards.filter((s) => s.evidence === 'mapped-panel')
  assert.equal(panels.length, 12)
  const cluster = panels.filter((s) => s.gantryId === 'way/1008269326')
  assert.equal(cluster.length, 4)
  const turn = cluster.find((s) => s.exit === '8B')
  assert.equal(turn.advance, '3/4 MILE')
  assert.equal(turn.side, undefined)
  assert.equal(turn.refTo, 'CA-24')
  assert.equal(cluster.find((s) => s.exit === '8A').symbol, 'airport')
  assert.ok(!cluster.find((s) => s.dest === 'Berkeley;Sacramento').side)
})

test('a photograph needs an exact identity and address; a matched photograph precedes any brand artwork', () => {
  const place = { id: 'n21', name: 'Coffee', address: '4 Main' }
  const impostor = { ...place, id: 'n18' },
    different = { ...place, address: '6 Main' }
  const records = new Map([[{}, [place, impostor, different]]])
  const photo = { ...place, image: '/storefronts/example.jpg' }
  applyIdentities(records, { n21: photo }, { n21: { name: 'Coffee', image: '/brands/example.svg' } })
  assert.equal(place.photo, photo)
  assert.equal(place.logo, undefined)
  assert.equal(impostor.photo, undefined)
  assert.equal(different.photo, undefined)
})

test('real storefronts match source records, retain their corners, and stay behind road clearance', async () => {
  const catalog = JSON.parse(await readFile('public/storefronts/index.json'))
  const records = []
  for (const name of ['san-francisco', 'seattle']) {
    const file = await readFile('public/businesses/us-' + name + '.json.gz')
    for (const [, , list] of JSON.parse(gunzipSync(file)).rows) records.push(...list)
  }
  assert.ok(Object.keys(catalog).length >= 7)
  for (const [id, photo] of Object.entries(catalog)) {
    const place = records.find((r) => r.id === id)
    assert.equal(photo.name, place.name)
    assert.equal(photo.address, place.address)
    assert.ok(photo.author && photo.date && photo.licenseUrl && photo.url)
    const source = await readFile('public' + photo.image)
    assert.equal(createHash('sha256').update(source).digest('hex'), photo.sha256)
    for (const quad of [photo.uv, photo.bladeUv].filter(Boolean)) {
      const map = projector(quad)
      for (const [i, [x, y]] of quad.entries()) {
        const [u, v] = map(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0)
        assert.ok(Math.hypot(u - x, v - (1 - y)) < 1e-6)
      }
    }
    const batch = new Batch(),
      trim = new Batch()
    photoFront({
      batch,
      trim,
      photo,
      x: 0,
      z: 0,
      nx: 0,
      nz: 1,
      width: photo.width,
      height: photo.height,
      ground: 0,
    })
    for (const b of [batch, trim])
      for (let i = 2; i < b.p.length; i += 3) assert.ok(b.p[i] >= 0 && b.p[i] < 1.2)
  }
})

test('live restaurant nodes identify brands beyond the six snapshots without reusing another branch’s exterior', async () => {
  const { extractRestaurants } = await import('./roadside.mjs')
  const { restaurantRecords } = await import('../src/restaurant-records.js')
  const node = (id, tags) => ({
    type: 'node',
    id,
    lon: 4,
    lat: 2,
    tags: { name: 'Cafe', amenity: 'cafe', ...tags },
  })
  const nodes = extractRestaurants({
    osm3s: { timestamp_osm_base: '2026-12-30T14:53:00Z' },
    elements: [
      node(7, {
        'brand:wikidata': 'Q12',
        'addr:street': 'Main',
        'addr:housenumber': '2',
        wikimedia_commons: 'File:Exterior.jpg',
        'contact:phone': 'private-data',
      }),
      node(8, { level: '2' }),
      node(9, { access: 'private' }),
      node(10, { disused: 'yes' }),
    ],
  })
  assert.equal(nodes.length, 1)
  assert.equal(nodes[0].address, '2 Main')
  assert.ok(!JSON.stringify(nodes).includes('private-data'))
  assert.match(nodes[0].photoUrl, /^https:\/\/commons\.wikimedia\.org\/wiki\//)
  const building = {
    height: 8,
    base: 0,
    outline: [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ],
  }
  const city = {
    tiled: true,
    project: (lat, lon) => [lon, lat],
    buildings: [building],
    roads: [
      {
        width: 8,
        line: [
          [-10, -5],
          [20, -5],
        ],
      },
    ],
  }
  const logos = { n23: { brandId: 'Q12', name: 'Cafe', image: '/brands/test.svg' } }
  const photos = { n23: { id: 'n23', name: 'Cafe', address: '2 Main', image: '/storefronts/test.jpg' } }
  const old = { name: 'Cafe', x: 4, z: 2 }
  const base = new Map([[building, [old]]])
  const mapped = restaurantRecords(city, base, nodes, photos, logos)
  const [cafe] = mapped.get(building)
  assert.equal(mapped.get(building).length, 1)
  assert.equal(cafe.id, 'n7')
  assert.equal(cafe.logo.osm, 'https://www.openstreetmap.org/node/7')
  assert.equal(cafe.logo.image, logos.n23.image)
  assert.equal(cafe.photo, undefined)
  assert.equal(old.logo, undefined)
  const changed = restaurantRecords(city, mapped, [{ ...nodes[0], brandId: undefined }], photos, logos)
  assert.equal(changed.get(building)[0].logo, undefined)
  const moved = restaurantRecords(city, mapped, [{ ...nodes[0], point: [40, 30] }], photos, logos)
  assert.equal(moved.get(building).length, 0)
})
