import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { trackFor } from '../src/trip.js'
import { roadProfile } from '../src/profile.js'
import { districtSurvey, installSurvey } from '../src/district-survey.js'
import { loadNeighborhood } from '../src/geography.js'
import { signsWindow } from './signs.mjs'
import { stopId } from '../src/overlooks.js'
import main from '../data/corridors/redwood-highway.json' with { type: 'json' }
import scenic from '../data/corridors/redwood-avenue.json' with { type: 'json' }

const root = 'data/corridors'
function directedEdges() {
  const edges = new Map()
  const index = JSON.parse(readFileSync(root + '/index.json'))
  for (const {
    key,
    bbox: [x, y, u, v],
  } of index.chunks) {
    if (u < -124.3 || x > -122.4 || y > 40.82 || v < 37.8) continue
    const data = JSON.parse(gunzipSync(readFileSync(root + '/' + key + '/roads.json.gz')))
    for (const { id, type, geometry, tags: t } of data.elements) {
      if (type !== 'way' || !geometry) continue
      if (
        ['no', 'private', 'customers', 'agricultural', 'forestry'].includes(
          t.motorcar ?? t.motor_vehicle ?? t.vehicle ?? t.access,
        )
      )
        continue
      const one = t.oneway ?? (t.highway === 'motorway' ? 'yes' : 'no')
      for (let j = 1; j < geometry.length; j++) {
        const a = geometry[j - 1],
          b = geometry[j]
        const label = (a, b) => a.lon + ',' + a.lat + '/' + b.lon + ',' + b.lat
        const entry = { id, t }
        if (one !== '-1') edges.set(label(a, b), entry)
        if (!['yes', '1', 'true'].includes(one)) edges.set(label(b, a), entry)
      }
    }
  }
  return edges
}
test('both Redwood Highway routes use only mapped directed edges and share their public endpoints', () => {
  assert.deepEqual(main.from, scenic.from)
  assert.deepEqual(main.to, scenic.to)
  const edges = directedEdges()
  for (const route of [main, scenic]) {
    const track = trackFor(route)
    const p = route.coordinates
    assert.deepEqual(p[0], [route.from.lon, route.from.lat])
    assert.deepEqual(p.at(-1), [route.to.lon, route.to.lat])
    assert.equal(new Set(p.map(String)).size, p.length)
    const ids = new Set()
    const names = new Set()
    let lane254 = 0
    for (let i = 1; i < p.length; i++) {
      const key = p[i - 1] + '/' + p[i]
      const way = edges.get(key)
      if (!way) assert.fail('Missing directed edge ' + i + ' at ' + track.vertexAt(i - 1) + ' m')
      const { id, t } = way
      ids.add(id)
      const refs = t.ref?.split(';') ?? []
      if (refs.includes('CA 254')) lane254 += track.vertexAt(i) - track.vertexAt(i - 1)
      else if (!refs.includes('US 101')) {
        if (route === scenic && [10252976, 10257712, 10257718, 305169296].includes(id))
          assert.equal(t.highway, 'motorway_link')
        else assert.ok(['Bay Street', 'Van Ness Avenue', 'F Street'].includes(t.name), t.name)
      }
      for (const stop of route.overlooks) {
        if (track.vertexAt(i - 1) > stop.at || track.vertexAt(i) <= stop.at) continue
        assert.equal(stop.way, id, stop.name)
        const point = track.point(stop.at)
        assert.ok(Math.hypot(point[0] - stop.point[0], point[1] - stop.point[1]) < 1e-6)
        assert.match(stop.source, /^https:\/\/www\.openstreetmap\.org\/(way|node)\/\d+$/)
        names.add(stopId(stop))
      }
    }
    assert.ok(ids.has(595194543) && ids.has(452573312))
    assert.equal(names.size, route.overlooks.length)
    assert.ok(
      names.has('golden-gate-bridge') &&
        names.has('richardson-grove-state-park') &&
        names.has('old-town-eureka'),
    )
    if (route === scenic) assert.ok(lane254 > 50200 && lane254 < 50300)
    else assert.equal(lane254, 0)
  }
})

async function surveyedRoad(t, at) {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!String(url).startsWith('/')) throw Error('offline')
    return new Response(await readFile('public' + url))
  })
  const track = trackFor(main)
  const profile = roadProfile(main, track)
  profile.events((await signsWindow(main, at)).rows)
  return async (center, station = center) => {
    const [lon, lat] = track.point(center)
    const layers = await districtSurvey(lat, lon)
    const base = await loadNeighborhood(lat, lon, layers)
    const { city } = installSurvey(base, new Map(), layers, lat, lon, { publicFeatures: [] })
    profile.setMap(city, city.project)
    profile.build(station)
    return { profile, city }
  }
}

test('US 101 approaches span the riverbank beyond the mapped deck and retain the uphill grade', async (t) => {
  const visit = await surveyedRoad(t, 305000)
  for (const [way, end, rise] of [
    [172707050, 304936.5, 13],
    [965697082, 313652.1, 3],
  ]) {
    const heights = []
    for (const center of [end - 120, end + 170]) {
      const { profile, city } = await visit(center)
      const join = profile.sample(end - 1)
      assert.equal(join.row.id, way)
      assert.ok(join.y - city.ground(join.x, join.z) > rise)
      assert.ok(profile.height(end + 80) - join.y > 4)
      for (let d = end - 20; d <= end + 100; d++)
        assert.ok(Math.abs(profile.sample(d).grade) < 0.09, 'steep approach at ' + d)
      heights.push(join.y)
    }
    assert.ok(Math.abs(heights[0] - heights[1]) < 0.2, 'unstable deck at ' + end)
  }
})

test('Willits Bypass keeps both abutments fixed when the road crosses the terrain grid edge', async (t) => {
  const visit = await surveyedRoad(t, 217200)
  for (const center of [217200, 217800, 219600]) {
    const previous = await visit(center - 600, center)
    const height = previous.profile.height(center)
    const { profile } = await visit(center)
    assert.ok(profile.sample(center).row.bridge)
    assert.ok(Math.abs(profile.height(center) - height) < 0.03, 'height changed at ' + center)
  }
})

test('a narrow terrain trough leaves the surrounding US 101 climb continuous', async (t) => {
  const visit = await surveyedRoad(t, 244200)
  const { profile, city } = await visit(244200)
  const trough = profile.sample(244154)
  assert.ok(!trough.row.bridge && trough.highwayFit)
  assert.ok(trough.y - city.ground(trough.x, trough.z) > 9)
  for (let at = 244100; at <= 244220; at++) {
    const { grade } = profile.sample(at)
    assert.ok(grade > 0.01 && grade < 0.04, 'unsupported dip at ' + at)
  }
})

test('the local horizon covers all nine native tiles along both drives and stays inside the survey', async () => {
  const { reliefPath, coastalRelief } = await import('../src/regional-relief.js')
  const files = new Set()
  for (const drive of [main, scenic])
    for (const [lon, lat] of drive.coordinates) {
      assert.equal(coastalRelief(lat, lon), true)
      const u = Math.floor(((lon + 180) * 1024) / 360)
      const v = Math.floor((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 512)
      for (let x = u - 1; x <= u + 1; x++)
        for (let y = v - 1; y <= v + 1; y++) {
          const f = reliefPath(10, x, y)
          assert.ok(f)
          files.add(f)
        }
    }
  for (const file of files) assert.ok(readFileSync('public/' + file).length)
  assert.equal(coastalRelief(39.5, -122.55), false)
})
