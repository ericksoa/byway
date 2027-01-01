import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { routeBetween } from './routes.mjs'
import { districtRoads } from './district-roads.mjs'
import { signsWindow } from './signs.mjs'
import { roadsideWindow } from './roadside.mjs'
import { projection } from '../src/geography.js'
import { districtSurvey, installSurvey } from '../src/district-survey.js'
import { trackFor } from '../src/trip.js'
import { curbSide } from '../src/roadway.js'
import { roadProfile } from '../src/profile.js'

test('Gorge drive matches every directed OSM edge offline, including the Vista House loop', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Offline')
  })
  const route = await routeBetween('Troutdale, Oregon', 'Vista House, OR')
  assert.equal(route.corridor, 'columbia-gorge')
  assert.equal(route.vehicle, 'torino-74')
  const { complete, osm } = await districtRoads(route)
  assert.ok(complete)
  const { rows, end } = await signsWindow(route, 0)
  assert.equal(end, route.distance)
  assert.equal((await roadsideWindow(route, 0)).end, route.distance)
  assert.equal(network.mock.callCount(), 0)
  const ways = new Map(osm.elements.filter((o) => o.type === 'way').map((o) => [o.id, o.geometry]))
  const track = trackFor(route),
    shape = route.coordinates,
    roads = rows.filter((s) => s.type === 'road')
  assert.equal(roads.length, 38)
  assert.equal(roads[0].at, 0)
  for (let i = 1; i < roads.length; i++) assert.equal(roads[i - 1].until, roads[i].at)
  const same = ([x, y], p) => p && Math.max(Math.abs(p.lon - x), Math.abs(p.lat - y)) < 1e-6
  for (let i = 1; i < shape.length; i++) {
    const d = (track.vertexAt(i - 1) + track.vertexAt(i)) / 2
    const row = roads.find((r) => d >= r.at && d <= r.until),
      way = ways.get(row.id)
    const step = row.dir === 'forward' ? 1 : -1
    assert.ok(
      way.some((p, k) => same(shape[i - 1], p) && same(shape[i], way[k + step])),
      'edge ' + i,
    )
  }
  assert.ok(roads.find((r) => r.id === 32075933)?.bridge)
  const circle = roads.at(-1)
  assert.equal(circle.id, 145892558)
  assert.ok(circle.oneway && circle.dir === 'forward')
  assert.equal(circle.until, route.distance)
  assert.ok(same(circle.point, route.to) && same(shape.at(-1), route.to))
  assert.ok(!curbSide(circle, -1) && !curbSide(roads.at(-2), 1))
  const reversedApproach = roads.find((r) => r.id === 1196981301)
  assert.equal(reversedApproach.sidewalk, 'left')
  assert.ok(curbSide(reversedApproach, 1) && !curbSide(reversedApproach, -1))
  assert.ok(
    !curbSide(
      roads.find((r) => r.id === 5542705),
      1,
    ),
  )
})

test('road-only district cells retain the lidar along the Sandy and the arrival stays level', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => new Response(await readFile('public' + url)))
  const route = await routeBetween('Troutdale, OR', 'Vista House, Oregon'),
    track = trackFor(route)
  const profile = roadProfile(route, track)
  profile.events((await signsWindow(route, 0)).rows)
  async function visit(at) {
    const center = track.point(at).reverse()
    const base = {
      ...projection(...center),
      center,
      tiled: true,
      buildings: [],
      roads: [],
      trees: [],
      parks: [],
      ground: () => 42,
    }
    const layers = await districtSurvey(...center)
    const { city } = installSurvey(base, new Map(), layers, ...center, { publicFeatures: [] })
    profile.setMap(city, city.project)
    profile.build(at)
    return layers
  }
  const river = await visit(3840)
  const edge = river.filter((row) => row.key === '16/10491/23440')
  assert.equal(edge.length, 1)
  assert.notEqual(edge[0].area, 'corridor')
  assert.match(edge[0].sources.terrain, /DOGAMI lidar/)
  assert.ok(edge[0].trees.length > 0)
  for (let at = 3700; at <= 4140; at += 5) {
    const { y, grade } = profile.sample(at)
    assert.ok(y > 17 && y < 21 && Math.abs(grade) < 0.08, 'river ' + at)
  }
  await visit(16790)
  for (let at = 16784; at <= route.distance; at += 2)
    assert.ok(Math.abs(profile.height(at) - 224.94) < 0.25, 'circle ' + at)
})
