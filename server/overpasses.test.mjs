import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Mesh } from 'three'
import { corridorRoads } from './corridor-roads.mjs'
import { districtRoads } from './district-roads.mjs'
import { extractSigns } from './signs.mjs'
import { trackFor } from '../src/trip.js'
import { corridorSurvey } from '../src/corridor-survey.js'
import { offlineRoads } from '../src/offline-roads.js'
import { installSurvey } from '../src/district-survey.js'
import { createClearance } from '../src/clearance.js'
import { projection } from '../src/geography.js'
import { setCorridor } from '../src/carriageways.js'
import { roadProfile } from '../src/profile.js'
import { roadPoints } from '../src/roadway.js'
import { fitSpan, overpasses } from '../src/overpasses.js'
import route from '../data/corridors/redwood-highway.json' with { type: 'json' }

test('the CA 12 overpass reaches the far abutment across both US 101 carriageways in Santa Rosa', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => new Response(await readFile('public' + url)))
  const track = trackFor(route),
    d = 83900
  const [lon, lat] = track.point(d)
  const city = { ...projection(lat, lon), ground: () => 47 }
  const layers = await corridorSurvey(lat, lon)
  city.roads = offlineRoads(city, layers)
  const raw = layers.flatMap((r) => r.spans || []).find((s) => s.id === 31706224)
  const span = { ...raw, line: raw.line.map(([x, y]) => city.project(y, x)) }
  city.overpasses = [span]
  const continuation = city.roads.find((w) => w.id === 840553238)
  assert.deepEqual(span.line[1], continuation.line[0])
  // Native capture can have vector roads already. Their geometry covers
  // the same pavement but their simplification drops bridge IDs and joints.
  const simplified = city.roads
    .filter((w) => w.id === span.id || w.id === continuation.id)
    .map(({ line, width }) => ({ line: [line[0], line.at(-1)], width }))
  const roads = offlineRoads({ ...city, roads: simplified }, layers)
  assert.ok(!roads.some((w) => w.id === span.id || w.id === continuation.id))
  const { city: mixed } = installSurvey(
    { ...city, roads, buildings: [], trees: [], center: [lat, lon], tiled: true },
    new Map(),
    layers,
    lat,
    lon,
    { publicFeatures: [] },
  )
  assert.deepEqual(
    mixed.bridgeWays.find((w) => w.id === continuation.id),
    continuation,
  )
  const { osm } = await districtRoads({ coordinates: [track.point(d - 400), track.point(d + 400)] })
  setCorridor(track, corridorRoads(osm))
  const profile = roadProfile(route, track)
  profile.setMap(null, city.project)
  const events = extractSigns(route, osm)
  profile.events(events)
  for (const station of [83800, d]) {
    profile.build(station)
    const points = roadPoints(track, profile.sample, station, { events, project: city.project })
    assert.ok(points.opposite.flat().some((p) => p.id === 620247520))
    const clearance = createClearance(points, city)
    // The old west end is in the opposing road and cannot hold an abutment.
    assert.ok(clearance.point(...span.line[1]))
    const fit = fitSpan(span, points, city, clearance)
    const mixedFit = fitSpan(span, points, mixed, clearance)
    assert.equal(mixedFit.len, fit.len)
    assert.deepEqual(mixedFit.cuts, fit.cuts)
    const controls = [...fit.cuts, fit.len]
    assert.equal(controls.length, continuation.line.length)
    for (const [i, t] of controls.entries()) {
      const [x, , z] = fit.point(t, 0)
      const [a, b] = continuation.line[i]
      assert.ok(Math.hypot(x - a, z - b) < 0.001)
    }
    assert.ok(fit.clear(fit.len, fit.half + 1))
    const meshes = []
    const group = { add: ({ geometry }) => meshes.push(new Mesh(geometry)) }
    assert.equal(overpasses(group, city, profile.sample(station), points, clearance, city), 1)
    for (const mesh of meshes) assert.equal(clearance.landmark(mesh), false)
    const vertices = meshes[0].geometry.getAttribute('position')
    for (const end of [0, fit.len]) {
      // Concrete reaches the ground on both sides of each end wall.
      for (const side of [-fit.half, fit.half]) {
        const [x, , z] = fit.point(end, side)
        assert.ok(
          Array.from({ length: vertices.count }, (_, i) => i).some(
            (i) => vertices.getY(i) < 47 && Math.hypot(x - vertices.getX(i), z - vertices.getZ(i)) < 1,
          ),
        )
      }
    }
  }
})

test('a split at the start follows only one compatible, connected upper way', () => {
  const span = {
    id: 1,
    width: 8,
    line: [
      [-32, 0],
      [24, 0],
    ],
    crosses: [[9, 32 / 56]],
  }
  const source = {
    id: 1,
    line: span.line,
    bridge: true,
    layer: 1,
    oneway: true,
    class: 'motorway',
    ref: 'A',
  }
  const next = {
    ...source,
    id: 2,
    line: [
      [-64, -3],
      [-46, -2],
      [-32, 0],
    ],
  }
  const lower = { x: 0, y: 0, z: 0, dx: 1, dz: 0, half: 5, row: { id: 9 }, freeway: true }
  const check = (...roads) =>
    fitSpan(
      span,
      [lower],
      { roads: [source, ...roads], ground: () => 0 },
      { point: (x) => Math.abs(x + 32) < 5 },
    )
  assert.equal(check(next).len, 88)
  assert.deepEqual(check(next).point(0, 0), [-64, 7.55, -3])
  assert.equal(check(next, { ...next, id: 3 }).len, 56)
  for (const changes of [
    { layer: 2 },
    { class: 'motorway_link' },
    { bridge: false },
    { ref: 'B' },
    { line: next.line.toReversed() },
    {
      line: [
        [-60, 0],
        [-33, 0],
      ],
    },
    {
      line: [
        [-63, 42],
        [-32, 0],
      ],
    },
    {
      line: [
        [-270, 0],
        [-32, 0],
      ],
    },
  ])
    assert.equal(check({ ...next, ...changes }).len, 56)
})
