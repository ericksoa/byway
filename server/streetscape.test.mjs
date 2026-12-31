import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { streetObjects } from './street-objects.mjs'
import { applyContext } from '../src/building-atlas.js'
import { combineFurniture, loadFurniture } from '../src/furniture.js'
import { projection } from '../src/geography.js'
import { observedParking, parkingPlan, parkingWidth, parkingApron } from '../src/parking.js'
import { shoulderClearance } from '../src/roadway.js'

const read = async (path) => JSON.parse(await readFile(path, 'utf8'))
test('the same street object survives a tile transition and live update exactly once', async () => {
  const node = (id, tags) => ({ type: 'node', id, lat: 48.443, lon: 1.485, tags })
  const objects = streetObjects({
    elements: [
      node(1, { amenity: 'bench', direction: 'SSW', backrest: 'no', name: 'ignore', phone: 'ignore' }),
      node(2, { amenity: 'bicycle_parking', bicycle_parking: 'building' }),
      node(3, { emergency: 'fire_hydrant', 'fire_hydrant:type': 'underground' }),
      node(4, { barrier: 'bollard', bollard: 'rising' }),
      node(5, { amenity: 'bench', indoor: 'yes' }),
      node(6, { amenity: 'bench', access: 'private' }),
      node(7, { amenity: 'bicycle_parking', bicycle_parking: 'stands' }),
      node(8, { highway: 'bus_stop' }),
    ],
  })
  assert.deepEqual(
    objects.map((o) => o.kind),
    ['bench', 'rack'],
  )
  assert.deepEqual(objects[0], {
    id: 'n1',
    kind: 'bench',
    lat: 48.443,
    lon: 1.485,
    bearing: 202.5,
    back: false,
  })
  for (const lon of [1.484, 1.4855]) {
    const frame = { ...projection(48.442, lon), buildings: [], trees: [], tiled: true }
    const city = applyContext(frame, [
      {
        sources: { osm: {} },
        features: [
          {
            id: 'n1',
            geometry: { type: 'Point', coordinates: [1.485, 48.443] },
            properties: { kind: 'bench', source: 'osm' },
          },
        ],
      },
    ])
    assert.equal(city.trees.length, 0)
    const merged = combineFurniture(city, await loadFurniture(city), objects)
    assert.deepEqual(
      merged.map((o) => o.id),
      ['n1', 'n7'],
    )
    for (const o of merged) assert.deepEqual([o.x, o.z], city.project(o.lat, o.lon))
  }
})

test('cataloged map objects remain separate from trees and retain a public node ID', async () => {
  const catalog = await read('public/geography/context.json')
  const ids = new Set()
  for (const { key, objects, trees } of catalog.chunks) {
    const layer = await read('public/geography/' + key + '/context.geojson')
    const points = layer.features.filter((o) => o.geometry.type === 'Point')
    const items = points.filter((o) => o.properties.kind)
    assert.equal(items.length, objects || 0)
    assert.equal(points.length - items.length, trees)
    for (const { id, properties: p } of items) {
      assert.match(id, /^n[1-9]\d*$/)
      assert.ok(!ids.has(id))
      assert.ok(layer.sources[p.source]?.retrieved)
      ids.add(id)
    }
  }
  assert.ok(ids.size > 0)
})

test('dated parking observations stay on the correct side, within photographed bounds and below mapped restrictions', () => {
  const near = {
    way: 7,
    building: 'w9',
    wall: [
      [13, -11],
      [13, -35],
    ],
  }
  const far = {
    way: 7,
    building: 'w10',
    wall: [
      [13, -35],
      [13, -60],
    ],
  }
  const city = { observedCurbs: [near, far], buildings: [], ground: () => 0 }
  const row = { id: 7, highway: 'primary', name: 'Example Street', dir: 'forward' }
  const sample = (d) => ({
    d,
    x: 0,
    y: 0,
    z: -d,
    dx: 1,
    dz: 0,
    half: 3.5,
    dir: 0,
    grade: 0,
    direction: 1,
    row,
  })
  const points = Array.from({ length: 40 }, (_, i) => sample(2 * i))
  const args = { city, points, d: 0, sample, clear: shoulderClearance(points) }
  assert.equal(observedParking(city, sample(23), 1), near)
  assert.equal(observedParking(city, { ...sample(23), dx: -1 }, -1), near)
  assert.equal(observedParking(city, sample(23), -1), undefined)
  assert.equal(observedParking(city, { ...sample(23), row: { id: 2 } }, 1), undefined)
  assert.equal(observedParking(city, sample(61), 1), undefined)
  const slots = parkingPlan(args)
  assert.ok(slots.length > 3 && slots.every((s) => s.side === 1 && s.d > 11 && s.d < 60))
  assert.equal(parkingWidth(slots, 35, 1), parkingWidth(slots, 28, 1))
  assert.equal(parkingWidth(slots, 35, -1), 0)
  assert.equal(parkingPlan({ ...args, crossings: [{ at: 35, half: 35 }] }).length, 0)
  row.parking = [0, -1]
  assert.deepEqual(parkingPlan(args), [])
})

test('the window atlas packs eighteen licensed panoramas with matching Metal and WebGL sampling', async () => {
  const { assets } = await read('public/architecture/interiors.json')
  assert.equal(new Set(assets.map((a) => a.sha256)).size, 18)
  for (const a of assets) assert.ok(a.authors.length && a.url === 'https://polyhaven.com/a/' + a.id)
  const { width, height } = await sharp('public/architecture/rooms.webp').metadata()
  assert.deepEqual([width, height], [3 * 1344, 6 * 672])
  const optics = async (path) =>
    (await readFile(path, 'utf8')).match(/float roomIndex[\s\S]*?vec4 displayCrop/)?.[0]
  const code = await optics('native/glass.gdshader')
  assert.ok(code)
  assert.equal(await optics('src/finishes.js'), code)
})

test('the back of the walk holds its line beside stalls and has no step at the end of a row', () => {
  const slots = [
    { side: 1, d: 34 },
    { side: 1, d: 41 },
  ]
  const total = (at) => parkingApron(slots, at, 1) + parkingWidth(slots, at, 1)
  for (let d = 1; d < 74; d++) {
    assert.ok(Math.abs(total(d) - total(d - 1)) < 0.22)
    if (d >= 24 && d <= 51) assert.equal(total(d), 2.85)
    assert.equal(parkingApron(slots, d, -1), 0)
  }
})
