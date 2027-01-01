import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  nearbyChunks,
  installBuildings,
  retainedWall,
  wallSpans,
  wallProjector,
  applyContext,
} from '../src/building-atlas.js'
import { loadCity, findCity } from '../src/cities.js'
import { loadBusinesses } from '../src/businesses.js'
import { loadTracks } from '../src/railways.js'
import { roadProfile, section } from '../src/profile.js'
import { trackFor } from '../src/trip.js'
import { regionalSides, vanSlot } from '../src/traffic-regions.js'
import { installFacilities } from '../src/building-atlas.js'
import { arrivalDeck, terminalWall } from '../src/terminal.js'
import { Batch } from '../src/batch.js'
import { tunnelFixtures } from '../src/native-export.js'
const json = async (path) => JSON.parse(await readFile(path))
const local = (t) =>
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
const square = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
]
const blank = { buildings: [], trees: [], project: (lat, lon) => [lon, lat], tiled: true }
test('photo panels follow reversed and divided edges, and end at the surveyed cut', () => {
  const ring = [
    [0, 0],
    [3, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ]
  const spans = wallSpans(ring, [
    [10, 0],
    [0, 0],
  ])
  assert.deepEqual(spans, [
    { edge: 1, start: 0.7, end: 0 },
    { edge: 0, start: 1, end: 0.7 },
  ])
  assert.deepEqual(
    wallSpans(ring, [
      [0, 0],
      [10, 10],
    ]),
    [],
  )
  const original = { outline: square, survey: { walls: { 0: { start: 1, end: 0 } } } }
  const part = retainedWall(
    original,
    {
      outline: [
        [1, 0],
        [4, 0],
        [2, 4],
      ],
    },
    0,
  )
  assert.deepEqual([part.start, part.end], [0.9, 0.6])
  for (const outline of [
    [
      [0, 1],
      [10, 1],
    ],
    [
      [0, 0],
      [10, 2],
    ],
    [
      [-3, 0],
      [4, 0],
    ],
  ])
    assert.equal(retainedWall(original, { outline }, 0), undefined)
})
test('every mapped photo reaches all four corners on the source image and matches the intended wall', async () => {
  const dir = 'public/geography/',
    index = await json(dir + 'index.json')
  assert.deepEqual(nearbyChunks(index, [0, 0], 1200), [])
  const formats = new Set()
  for (const { key } of index.chunks) {
    const { features } = await json(dir + key + '/buildings.geojson'),
      media = await json(dir + key + '/sources.json')
    for (const feature of features) {
      const [lon, lat] = feature.geometry.coordinates[0][0]
      assert.ok(nearbyChunks(index, [lat, lon], 1).some((c) => c.key === key))
      const result = installBuildings(
        {
          ...blank,
          project: (y, x) => [(x - lon) * 111320 * Math.cos((lat * Math.PI) / 180), (lat - y) * 111320],
        },
        [{ key, media, features: [feature] }],
      )
      if (feature.properties.placement === 'inferred') {
        assert.equal(result.buildings.length, 0)
        continue
      }
      const walls = Object.values(result.buildings[0]?.survey.walls || {})
      for (const obs of feature.properties.observations.filter((o) => o.use === 'texture')) {
        const face = walls.find((f) => f.id === obs.id)
        assert.ok(face, obs.id)
        const project = wallProjector(face)
        formats.add(face.projection === 'panorama' ? 'panorama' : 'flat')
        for (const [i, [u, v]] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ].entries()) {
          const [x, y] = project(u, v)
          assert.ok(Math.hypot(x - face.uv[i][0], 1 - y - face.uv[i][1]) < 1e-8, obs.id)
        }
      }
    }
  }
  assert.equal(formats.size, 2)
})
test('a neighboring footprint, a duplicate source and a reference without media cannot claim a wall or its height', () => {
  const shape = (ring) => ({ type: 'Polygon', coordinates: [[...ring, ring[0]]] })
  const feature = {
    id: 'w7',
    geometry: shape(square),
    properties: { height: 10, name: 'Bank', observations: [{ source: 'bank', use: 'reference' }] },
  }
  const packet = {
    key: '16/1/2',
    features: [feature],
    media: { bank: { file: 'bank.jpg', size: [20, 30] } },
  }
  assert.equal(installBuildings(blank, [{ ...packet, media: {} }]).buildings.length, 0)
  const original = { id: 'tile-7', outline: square, base: 0, height: 4 }
  const city = { ...blank, buildings: [original] }
  const overlap = square.map(([x, y]) => [x + 4, y])
  assert.deepEqual(
    installBuildings({ ...city, buildings: [{ ...original, outline: overlap }] }, [packet]).observations,
    [],
  )
  const measured = { ...feature, properties: { source: 'ign', height: 24 } }
  const layer = (features) => ({ features, sources: { ign: {} } })
  assert.equal(applyContext(city, [layer([measured])]).buildings[0].height, 24)
  assert.equal(
    applyContext(city, [layer([{ ...measured, geometry: shape(overlap) }])]).contextStats.matches,
    0,
  )
  assert.equal(
    applyContext(city, [layer([measured, { ...measured, id: 'w8' }])]).contextStats.matches,
    0,
  )
  const atlas = installBuildings(city, [packet])
  assert.equal(atlas.buildings.length, 1)
  assert.equal(applyContext(atlas, [layer([measured])]).buildings[0].height, 10)
})
test('local building additions preserve San Francisco shop indices and the two Powell cable tracks retain clearance', async (t) => {
  local(t)
  const city = await loadCity(37.79, -122.404),
    shops = await loadBusinesses(city)
  assert.equal(
    [...city.buildings, ...shops.additionalBuildings].filter((b) => b.id === 'w260282398').length,
    1,
  )
  assert.ok(shops.size >= 11887)
  assert.ok([...shops.values()].some((rows) => rows.some((r) => r.name === '34 Trinity Arts & News')))
  const route = await json('data/routes/sf-oakland.json'),
    track = trackFor(route)
  const { signs } = await json('data/signs/sf-oakland.json')
  const road = (tramways) => {
    const p = roadProfile(route, track)
    p.setMap({ ...city, tramways }, city.project)
    p.events(signs)
    p.build(300)
    return p
  }
  const paved = road(await loadTracks(city, 37.79, -122.404)),
    plain = road(new Map())
  for (let d = 300; d <= 375; d += 5) {
    const a = paved.sample(d),
      b = plain.sample(d)
    assert.ok(a.half >= 4.2)
    assert.ok(Math.abs(a.half + a.bedShift - b.half) < 1e-6)
    assert.equal(a.lanes, b.lanes)
    for (const k of ['x', 'z', 'dir']) assert.equal(paved.pose(d)[k], plain.pose(d)[k])
  }
  assert.equal(paved.sample(90).bedShift, 0)
})
test('regional road side and vehicle art work on public routes outside OpenCities', async (t) => {
  local(t)
  const leftDriving = ['ballarat', 'alfredton', 'hamilton', 'leicester']
  for (const name of [...leftDriving, 'calgary', 'chartres', 'puebla', 'leadville', 'queen-anne']) {
    const r = await json('data/field-drives/' + name + '/route.json')
    const track = trackFor(r)
    const [x, y] = track.point(100)
    assert.equal(Boolean(await findCity(y, x)), name === 'queen-anne')
    r.drivingSides = regionalSides(r)
    const left = leftDriving.includes(name)
    assert.equal(section(r, 100, { highway: 'tertiary' }, false).left, left)
    assert.equal(
      section(r, 100, { highway: 'tertiary', drivingSide: left ? 'right' : 'left' }, false).left,
      !left,
    )
    assert.equal(vanSlot(track, 0, 100) >= 0, ['queen-anne', 'leadville'].includes(name))
    r.drivingSides = [
      { at: 0, side: 'left' },
      { at: 250, side: 'right' },
    ]
    assert.deepEqual(regionalSides(r), r.drivingSides)
  }
})

test('airport structures and overhead lights stay on observed ways and use mapped terminal identities', async () => {
  const site = await json('public/geography/16/10488/25367/facilities.json')
  const building = { id: 'w23654700' }
  assert.equal(installFacilities(blank, site), blank)
  const city = installFacilities({ ...blank, buildings: [building, { id: 'w91111' }] }, site)
  assert.equal(city.buildings[0].facility.name, 'Terminal 3')
  assert.equal(city.buildings[1].facility, undefined)
  const row = { id: 701476987, at: 0, until: 120 }
  const points = Array.from({ length: 41 }, (_, i) => ({
    d: i * 2,
    x: 0,
    y: 4,
    z: -2 * i,
    dx: 1,
    dz: 0,
    half: 3.5,
    row: i < 23 ? row : { ...row, id: 100 },
  }))
  const lights = tunnelFixtures(points, 0, 80, city)
  assert.deepEqual(
    lights.map((f) => f.at),
    [10, 20, 30, 40],
  )
  assert.ok(lights.every((f) => f.mount > 5 && f.mount < 5.85))
  const curb = new Batch(),
    slices = []
  arrivalDeck({
    points,
    city,
    curb,
    rails: new Batch(),
    structure: new Batch(),
    clear: () => true,
    pos: (p, x, h) => [x, h, p.z],
    quad: (a, b, batch, l, r, h) => {
      slices.push(a.d)
      assert.ok(h >= 5.7)
    },
  })
  assert.equal(Math.max(...slices), 44)
  assert.ok(curb.p.length > 0)
  for (let i = 0; i < curb.p.length; i += 3) assert.ok(curb.p[i] < -3.5)
  const materials = Object.fromEntries(
    ['aluminum', 'structure', 'glazing', 'shadow'].map((k) => [k, new Batch()]),
  )
  const legends = []
  for (const id of ['w23654700', 'r2920181']) {
    terminalWall({
      facility: site.buildings[id],
      materials,
      pt: (x, y, z) => [x * 26, y, z],
      ground: 4,
      top: 24,
      bottom: 2,
      width: 26,
      near: true,
      sign: (q) => legends.push(q),
    })
  }
  assert.equal(legends.length, 1)
  for (const batch of Object.values(materials))
    assert.ok(batch.p.length && batch.p.every(Number.isFinite))
})
