import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { corridors } from './corridor-atlas.mjs'
import { trackFor } from '../src/trip.js'
import { treeForm, forest } from '../src/coastal-plants.js'
import { openingView, overlookAt, stopId } from '../src/overlooks.js'
import { districtSurvey, installSurvey } from '../src/district-survey.js'
import { loadNeighborhood } from '../src/geography.js'
import { offlineRoads } from '../src/offline-roads.js'
import { offlineWater } from '../src/offline-water.js'
import { naturalVerge } from '../src/roadway.js'

const highway = corridors.find((r) => r.corridor === 'highway-1-south')
const track = trackFor(highway)

test('direct links select a mapped departure, never an off-road viewpoint', () => {
  for (const route of corridors.filter((r) => r.overlooks?.length)) {
    const ids = new Set()
    for (const stop of route.overlooks) {
      assert.equal(overlookAt(route, stop.at), stop)
      assert.ok(!ids.has(stopId(stop)))
      ids.add(stopId(stop))
      assert.equal(overlookAt(route, -1), undefined)
    }
  }
  const ranch = highway.overlooks.find((s) => s.name === 'Spooner Ranch House')
  const map = { project: (y, x) => [x, y], ground: () => 0 }
  assert.deepEqual(openingView(highway, ranch.at, map), {
    position: [ranch.lookAt[0], ranch.targetElevationM, ranch.lookAt[1]],
    fov: 44,
  })
  assert.equal(openingView(highway, 0, map), undefined)
  assert.equal(openingView(highway, ranch.at + 2, map), undefined)
})

test('coast tiles alone provide roads, relief and distinct plant communities', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!String(url).startsWith('/')) throw Error('external maps offline')
    return new Response(await readFile('public' + url))
  })
  async function at(d) {
    const [lon, lat] = track.point(d)
    const survey = await districtSurvey(lat, lon)
    const base = await loadNeighborhood(lat, lon, survey)
    base.roads = offlineRoads(base, survey)
    offlineWater(base, survey)
    const { city } = installSurvey(base, new Map(), survey, lat, lon, { publicFeatures: [] })
    assert.ok(city.elevated && city.roads.length)
    assert.ok(city.districtGrid.canopy && city.districtGrid.habitat)
    assert.ok(Number.isFinite(city.ground(0, 0)))
    return city
  }
  const forestRoad = await at(42680)
  assert.ok(forestRoad.trees.some((t) => t.canopy && t.community === forest.redwood && t.height > 20))
  const hill = await at(206725)
  assert.ok(hill.trees.some((t) => t.canopy && t.community === forest.eucalyptus && t.height >= 10))
  const open = await at(84400)
  const point = { x: 0, z: 0, dx: 0, dz: 1, half: 4, row: { ref: 'CA-1', highway: 'primary' } }
  assert.equal(naturalVerge(open, point, 1), true)
  point.row.sidewalk = 'right'
  assert.equal(naturalVerge(open, point, 1), false)
  assert.ok(open.ocean)
})

test('redwoods keep a narrow crown, oaks spread and the eucalyptus stands have a separate form', () => {
  const seed = 0.47
  const redwood = treeForm(forest.redwood, 36, seed)
  const oak = treeForm(forest.oak, 12, seed)
  assert.ok(redwood.redwood && oak.radius > redwood.radius)
  assert.ok(treeForm(forest.eucalyptus, 20, seed).gum)
  assert.equal(treeForm(forest.grass, 6, seed, 2).shape, 2)
  assert.equal(treeForm(0, 4, seed), undefined)
})

test('both coast horizons cover the drive and the low ridge off Piedras Blancas stays low', async (t) => {
  const { exportHorizon } = await import('../scripts/native-horizon.mjs')
  const { mkdtemp, rm } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const { default: sharp } = await import('sharp')
  const { reliefPath, coastalRelief } = await import('../src/regional-relief.js')
  for (const r of corridors.filter((r) => r.overlooks))
    for (const [x, y] of r.coordinates) {
      assert.ok(coastalRelief(y, x))
      for (const zoom of [9, 10]) {
        const n = 2 ** zoom,
          fold = zoom === 9 ? Math.round : Math.floor
        const a = fold((n * (x + 180)) / 360),
          b = fold(n * 0.5 * (1 - Math.asinh(Math.tan((y * Math.PI) / 180)) / Math.PI))
        for (let i = -1; i <= zoom - 9; i++)
          for (let j = -1; j <= zoom - 9; j++) assert.ok(reliefPath(zoom, a + i, b + j))
      }
    }
  const out = await mkdtemp(join(tmpdir(), 'coast-test-'))
  t.after(() => rm(out, { recursive: true, force: true }))
  const web = t.mock.method(globalThis, 'fetch', () => {
    throw Error('offline')
  })
  const [lon, lat] = track.point(138000)
  const info = await exportHorizon(lat, lon, out)
  assert.match(info.source, /USGS 3DEP/)
  assert.equal(web.mock.callCount(), 0)
  const b = await sharp(join(out, 'horizon.png')).removeAlpha().raw().toBuffer()
  // This line of sight used to contain a 991 m point on a coastal bluff.
  for (let x = 326; x <= 328; x++)
    for (let y = 348; y <= 350; y++) {
      const offset = (y * 768 + x) * 3
      assert.ok((b[offset] * 256 + b[offset + 1]) / 4 - 512 < 250)
    }
})
