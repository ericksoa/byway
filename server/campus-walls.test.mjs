import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Batch, polygon } from '../src/batch.js'
import { campusLookup, campusRoof, campusWall } from '../src/campus.js'
import { projection } from '../src/geography.js'
import { installBuildings, nearbyChunks } from '../src/building-atlas.js'

const json = async (path) => JSON.parse(await readFile('public/geography/' + path))

// The campuses have several public-facing walls. A matching footprint alone
// would still allow the sign to appear backwards or on the wrong frontage.
// Use points on the entrance lanes, OSM ways 128545662 and 5510866.
test('campus signs face the entrance lanes and cover only the photographed parts of their walls', async () => {
  const catalog = await json('index.json')
  for (const [id, wall, lat, lon] of [
    ['w80676489', 'reynolds-high-school', 45.5290406, -122.401847],
    ['w80676489', 'reynolds-raiders-reader-board', 45.5289939, -122.4013612],
    ['w110161812', 'yoshida-event-center', 45.5116721, -122.395822],
  ]) {
    const packets = await Promise.all(
      nearbyChunks(catalog, [lat, lon], 300).map(async ({ key }) => ({
        key,
        media: await json(key + '/sources.json'),
        features: (await json(key + '/buildings.geojson')).features,
      })),
    )
    const city = installBuildings({ tiled: true, buildings: [], ...projection(lat, lon) }, packets)
    const school = city.buildings.find((b) => b.id === id)
    assert.ok(school?.survey, id)
    const face = Object.values(school.survey.walls).find((f) => f.id === wall)
    assert.ok(
      face?.relief.bands.some((b) => b.kind === 'sign'),
      wall,
    )
    const [[x, z], [u, v]] = face.wall
    const width = Math.hypot(u - x, v - z)
    const distance = (x * v - z * u) / width
    const along = -(x * (u - x) + z * (v - z)) / width
    assert.ok(distance > 3 && distance < 22 && along >= 0 && along <= width, wall)
    assert.ok(width < 21 && face.wallFraction[1] - face.wallFraction[0] < 1, wall)
  }
})

test('classroom inference respects parcel holes and more specific use tags', () => {
  const outer = [
    [-25, -25],
    [25, -25],
    [25, 25],
    [-25, 25],
  ]
  const hole = [
    [-24, -24],
    [-24, 0],
    [0, 0],
    [0, -24],
  ]
  const wing = {
    outline: [
      [2, 2],
      [2, 22],
      [22, 22],
      [22, 2],
    ],
  }
  const lookup = campusLookup({ landUses: [{ use: 'college', rings: [outer, hole] }] })
  assert.equal(lookup(wing).use, 'college')
  assert.equal(lookup(wing, { use: 'retail' }), undefined)
  assert.equal(lookup({ outline: hole.map(([x, z]) => [x + 1, z + 1]) }), undefined)
  assert.equal(lookup({ outline: wing.outline.map(([x, z]) => [x + 5, z]) }), undefined)
  assert.equal(campusLookup({})(wing), undefined)
  assert.equal(campusLookup({})(wing, { use: 'school' }).material, 'brick')
  const materials = Object.fromEntries(
    ['kilnRed', 'concreteWall', 'glazing', 'aluminum', 'structure'].map((k) => [k, new Batch()]),
  )
  campusWall({
    campus: lookup(wing),
    pt: (t, h, d) => [20 * t, h, d],
    width: 20,
    bottom: -1,
    top: 7,
    ground: 0,
    levels: 2,
    materials,
    near: true,
    seed: 31,
  })
  assert.ok(materials.concreteWall.p.length > 0 && materials.glazing.p.length > 0)
  for (let i = 1; i < materials.glazing.uv.length; i += 2)
    assert.ok(materials.glazing.uv[i] >= 2 && materials.glazing.uv[i] <= 3)
  for (const batch of Object.values(materials))
    for (let i = 0; i < batch.p.length; i += 3) {
      assert.ok(batch.p[i] >= 0 && batch.p[i] <= 20)
      assert.ok(batch.p[i + 1] >= -1 && batch.p[i + 1] <= 7)
      assert.ok(batch.p[i + 2] >= 0 && batch.p[i + 2] <= 0.26)
    }
})

test('the surveyed gym cap stays within the footprint and height and is suppressed on a road cut', async () => {
  const lat = 45.5116721,
    lon = -122.395822
  const catalog = await json('index.json')
  const [{ key }] = nearbyChunks(catalog, [lat, lon], 30)
  const features = (await json(key + '/buildings.geojson')).features
  const media = await json(key + '/sources.json')
  const city = installBuildings({ tiled: true, buildings: [], ...projection(lat, lon) }, [
    { key, features, media },
  ])
  const b = city.buildings.find((o) => o.id === 'w110161812')
  for (const intact of [true, false]) {
    const roofs = new Batch()
    const { eave } = campusRoof({ b, roofs, polygon, top: b.height, groundMax: 0, intact })
    const heights = roofs.p.filter((_, i) => i % 3 === 1)
    assert.ok(Math.abs(eave - 6.7) < 0.01)
    assert.ok(Math.abs(Math.max(...heights) - (intact ? b.height : eave)) < 0.001)
    for (let i = 0; i < roofs.p.length; i += 3) {
      const [x, y, z] = roofs.p.slice(i, i + 3)
      if (y <= eave + 0.001) continue
      for (const [k, [a, c]] of b.outline.entries()) {
        const [u, v] = b.outline[(k + 1) % b.outline.length]
        assert.ok((u - a) * (z - c) - (v - c) * (x - a) > 0)
      }
    }
  }
})
