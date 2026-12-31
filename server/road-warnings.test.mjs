import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { warningKind, warningFromTags } from '../src/road-warnings.js'
import { loadCity } from '../src/cities.js'
import { cityControls, citySigns } from '../src/city-signs.js'
import { matchSigns } from '../src/sign-match.js'
import { trackFor } from '../src/trip.js'
import { extractSigns } from './signs.mjs'

test('directional warning and regulatory signs preserve side and national variant', () => {
  for (const [code, right, left] of [
    ['US:W1-8', 'chevron_right', 'chevron_left'],
    ['US:W4-1', 'merge_right', 'merge_left'],
    ['US:W4-2', 'lane_ends_right', 'lane_ends_left'],
    ['US:W4-3', 'added_lane_right', 'added_lane_left'],
    ['US:OM3-', 'obstruction_right', 'obstruction_left'],
    ['MX:SP-17', 'merge_right', 'merge_left'],
    ['MX:SP-19', 'exit_branch_right', 'exit_branch_left'],
    ['MX:SP-21', 'lane_ends_right', 'lane_ends_left'],
  ]) {
    const mx = code.startsWith('MX')
    assert.equal(warningKind(code + (mx ? '' : 'R')), right)
    assert.equal(warningKind(code + (mx ? 'A' : 'L')), left)
    if (!mx) assert.equal(warningKind(code), undefined)
  }
  assert.equal(warningKind('US:OM3-C'), 'obstruction_both')
  assert.equal(warningKind('US:R4-8'), 'keep_left')
  assert.equal(warningKind('US:W6-1'), 'divided_start')
  assert.equal(warningKind('MX:SP-38B'), 'divided_end')
  assert.equal(warningKind('MX:SP-38C'), 'island_end')
  assert.equal(warningKind('US:W4-1R;US:W4-1L'), undefined)
  assert.equal(warningKind('US:W999'), undefined)
})

test('only a single explicit grade on a mapped hill sign can become a percentage', () => {
  const grade = (tags, code = 'US:W7-1a') => warningFromTags(tags, code)?.grade
  assert.equal(grade({}, 'US:W7-1a[7%]'), 7)
  assert.equal(grade({}, 'US:W7-1;US:W7-3P[6%]'), 6)
  assert.equal(grade({ inscription: '8.5 %' }, 'MX:SP-29B2'), 8.5)
  assert.equal(grade({ incline: '7%', maxspeed: '60', inscription: '7' }), undefined)
  assert.equal(grade({ inscription: '8%' }, 'US:W7-1a[7%]'), undefined)
  assert.equal(grade({ inscription: '8%' }, 'US:W4-2R'), undefined)
  assert.equal(grade({ inscription: '8%', 'traffic_sign:backward': 'US:W7-1a[8%]' }), undefined)
  assert.equal(grade({}, 'MX:SP-29B2;US:W7-3P[6%]'), undefined)
})

const coordinates = [
  [0, 0],
  [0, 0.001],
  [0, 0.002],
]
const road = {
  type: 'way',
  id: 7,
  nodes: [1, 2, 3],
  geometry: coordinates.map(([lon, lat]) => ({ lon, lat })),
  tags: { highway: 'primary' },
}
function warnings(tags, { reverse = false, oneway = 'no', extra = [] } = {}) {
  return extractSigns(
    { coordinates: reverse ? [...coordinates].reverse() : coordinates, distance: 222.39 },
    {
      osm3s: { timestamp_osm_base: 'test', copyright: 'openstreetmap.org ODbL' },
      elements: [
        { ...road, tags: { ...road.tags, oneway } },
        { type: 'node', id: 2, lon: 0, lat: 0.001, tags },
        ...extra,
      ],
    },
  ).filter((s) => s.type === 'warning')
}

test('match the incoming road and face, skipping junctions, opposite or unknown directions', () => {
  const t = { traffic_sign: 'US:W4-2R' }
  assert.deepEqual(warnings(t), [])
  assert.deepEqual(warnings({ railway: 'level_crossing', direction: 'forward' }), [])
  assert.deepEqual(warnings({ ...t, direction: '90' }), [])
  assert.deepEqual(warnings({ ...t, direction: 'S' }, { reverse: true }), [])
  assert.deepEqual(warnings({ ...t, direction: 'backward' }, { oneway: 'yes' }), [])
  const cross = {
    ...road,
    id: 8,
    nodes: [4, 2, 5],
    geometry: [{ lon: -0.001, lat: 0.001 }, road.geometry[1], { lon: 0.001, lat: 0.001 }],
  }
  assert.deepEqual(warnings({ ...t, direction: 'forward' }, { extra: [cross] }), [])
  assert.equal(
    warnings({ 'traffic_sign:backward': 'MX:SP-17A' }, { reverse: true })[0].kind,
    'merge_left',
  )
  assert.equal(warnings(t, { oneway: '-1', reverse: true })[0].kind, 'lane_ends_right')
  const [sign] = warnings({ ...t, direction: '180' })
  assert.equal(sign.kind, 'lane_ends_right')
  assert.equal(sign.at, 111.2)
  assert.deepEqual(sign.sources, [
    'https://www.openstreetmap.org/node/2',
    'https://www.openstreetmap.org/way/7',
  ])
})

test('two recorded Seattle warning faces match a northbound custom route and keep their own inventory links', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  // OSRM driving geometry, © OpenStreetMap contributors, ODbL. Both pins
  // are ordinary intersections and are independent of the featured drives.
  const route = {
    distance: 264.6,
    roads: [{ at: 0, name: 'Queen Anne Avenue North' }],
    coordinates: [
      [-122.356697, 47.628062],
      [-122.356694, 47.628354],
      [-122.356692, 47.628472],
      [-122.356691, 47.628589],
      [-122.356679, 47.628667],
      [-122.356672, 47.628726],
      [-122.356664, 47.628772],
      [-122.356651, 47.62887],
      [-122.356639, 47.629523],
      [-122.356639, 47.629575],
      [-122.356637, 47.62962],
      [-122.356637, 47.629696],
      [-122.356635, 47.629808],
      [-122.356625, 47.63044],
    ],
  }
  const city = await loadCity(47.628062, -122.356697)
  const [controls, crossings] = await Promise.all([cityControls(city), citySigns(city)])
  const survey = controls.filter((c) => c.kind === 'warning')
  assert.ok(survey.length > 1000 && survey.every((c) => warningKind('US:' + c.code)))
  const matched = (drive, faces = controls) =>
    matchSigns({ city, controls: faces, crossings, route: drive, track: trackFor(drive), d: 0 }).filter(
      (s) => s.type === 'warning',
    )
  const north = matched(route)
  assert.deepEqual(
    north.map((s) => [s.id, s.kind, Math.round(s.at)]),
    [
      ['SGN-179762', 'signal', 84],
      ['SGN-61070', 'lane_ends_right', 172],
    ],
  )
  for (const face of north) {
    assert.equal(face.evidence, 'inventory')
    assert.equal(face.bearing, 180)
    assert.equal(new URL(face.sources[0]).searchParams.get('where'), "UNITID='" + face.id + "'")
  }
  assert.equal(north[0].height, 0.762)
  assert.equal(north[1].height, null)
  const conflict = { ...controls.find((s) => s.id === 'SGN-61070'), id: 'SGN-999999', code: 'W4-2L' }
  assert.deepEqual(
    matched(route, [...controls, conflict]).map((s) => s.id),
    ['SGN-179762'],
  )
  const reverse = matched({ ...route, coordinates: route.coordinates.toReversed() })
  assert.ok(!reverse.some((s) => north.some((n) => n.id === s.id)))
  assert.deepEqual(matched({ ...route, roads: [{ at: 0, name: 'Unrelated road' }] }), [])
})
