import { test } from 'node:test'
import assert from 'node:assert/strict'
import { highwayPlan } from '../src/guides.js'
import { breezewoodPortal } from '../src/breezewood-guides.js'
import { projection } from '../src/geography.js'
import { roadProfile } from '../src/profile.js'
import { roadPoints } from '../src/roadway.js'
import { setCorridor } from '../src/carriageways.js'
import { corridorRoads } from './corridor-roads.mjs'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { installSurvey } from '../src/district-survey.js'
import { openRoof } from '../src/frontages.js'
import { Batch, polygon } from '../src/batch.js'
import { trackFor } from '../src/trip.js'
import { districtRoads } from './district-roads.mjs'
import { routeBetween } from './routes.mjs'
import { signsWindow } from './signs.mjs'
import west from '../data/corridors/breezewood.json' with { type: 'json' }
import east from '../data/corridors/breezewood-east.json' with { type: 'json' }

test('Breezewood follows distinct, connected, legal directed edges across the Turnpike in both directions', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Offline')
  })
  for (const [id, plan, edges] of [
    ['breezewood', west, 165],
    ['breezewood-east', east, 212],
  ]) {
    const route = await routeBetween(plan.from, plan.to)
    assert.equal(route.corridor, id)
    const { osm, complete } = await districtRoads(route)
    assert.ok(complete)
    const ways = new Map(osm.elements.filter((w) => w.type === 'way').map((w) => [w.id, w]))
    const { rows } = await signsWindow(route)
    const roads = rows.filter((r) => r.type === 'road')
    const track = trackFor(route)
    const at = (d) => roads.find((r) => r.at <= d && d < r.until)
    const same = (p, [x, y]) => p?.lon === x && p.lat === y
    assert.equal(route.coordinates.length, edges + 1)
    let prev
    for (let i = 0; i < edges; i++) {
      const row = at((track.vertexAt(i) + track.vertexAt(i + 1)) / 2)
      const way = ways.get(row.id)
      const step = row.dir === 'forward' ? 1 : -1
      const start = way.geometry.findIndex(
        (p, j) =>
          same(p, route.coordinates[i]) && same(way.geometry[j + step], route.coordinates[i + 1]),
      )
      assert.ok(start >= 0, id + ' edge ' + i)
      assert.ok(step === 1 ? way.tags.oneway !== '-1' : !['yes', '1', 'true'].includes(way.tags.oneway))
      if (prev) {
        assert.equal(way.nodes[start], prev.via)
        assert.ok(!prev.way.prohibitedTurns?.some((turn) => turn.via === prev.via && turn.to === way.id))
      }
      prev = { way, via: way.nodes[start + step] }
    }
    for (const stop of route.overlooks) {
      assert.equal(at(stop.at).id, stop.way)
      const [x, y] = track.point(stop.at)
      assert.ok(Math.hypot(x - stop.point[0], y - stop.point[1]) < 1e-7)
    }
    const view = route.overlooks.find((stop) => stop.name.startsWith('The Strip'))
    const sense = plan === west ? 1 : -1
    assert.ok((view.lookAt[0] - view.point[0]) * sense > 0.004)
    assert.ok(track.bearing(view.at) * sense > 75)
    assert.equal(at(plan === west ? 1200 : 5100).dir, plan === west ? 'backward' : 'forward')
  }
  assert.equal(network.mock.callCount(), 0)
})

test('Breezewood guides drivers through Exit 161 and only offers legal branches of the two-way strip', async () => {
  const { rows: out } = await signsWindow(west)
  const { rows: back } = await signsWindow(east)
  const exits = (rows) => rows.filter((q) => q.type === 'exit')
  const turns = (rows) => exits(rows).filter((q) => q.taken)
  assert.deepEqual(
    turns(out).map((q) => q.dest),
    ['Pittsburgh;Harrisburg', 'Pittsburgh'],
  )
  assert.deepEqual(
    turns(back).map((q) => q.dest),
    ['Breezewood;Baltimore;Washington DC', 'Breezewood;Baltimore', 'Baltimore;Washington DC'],
  )
  assert.deepEqual(
    exits(back)
      .map((q) => q.exit)
      .filter(Boolean),
    ['161'],
  )
  assert.deepEqual(
    exits(out)
      .map((q) => q.exit)
      .filter(Boolean),
    [],
  )
  // No-left-turn relation 5978269 applies on this approach only. The first
  // turnpike entrance is still valid for a westbound driver on US 30.
  const branch = (rows, id) =>
    exits(rows).find((q) => q.sources.includes('https://www.openstreetmap.org/way/' + id))
  assert.equal(branch(back, 19429176).taken, false)
  assert.equal(branch(back, 19409080), undefined)
  assert.equal(branch(out, 19409080).taken, true)
  // The turn lanes have no destination labels. The engine must still show
  // the signed ramp without assigning a speculative exit-only lane.
  assert.equal(branch(out, 19391678).ref, 'I-70 East')
  assert.equal(branch(out, 19391678).exclusive, undefined)
  assert.deepEqual(
    out.filter((q) => q.type === 'signal').map((q) => Math.round(q.at)),
    [849, 1021, 1103],
  )
  assert.deepEqual(
    back.filter((q) => q.type === 'signal').map((q) => Math.round(q.at)),
    [5211, 5292],
  )
})

test('each Lincoln Highway truss presents the photographed faces for the viewer’s direction and clears the road', async () => {
  for (const [route, expected] of [
    [west, ['straight', 'turnpike']],
    [east, ['through', 'left']],
  ]) {
    const { rows } = await signsWindow(route)
    const { boards } = highwayPlan(
      rows,
      [],
      (s) => ({ ...s, region: 'US-PA' }),
      route,
      [],
      trackFor(route),
    )
    const portals = boards.filter((q) => q.breezewood)
    assert.deepEqual(
      portals.map((q) => q.breezewood),
      expected,
    )
    for (const b of portals) {
      assert.ok(b.sources[0].includes('commons.wikimedia.org'))
      if (b.junctionAt)
        assert.equal(boards.filter((q) => !q.advance && q.junctionAt === b.junctionAt).length, 1)
      const facing = []
      breezewoodPortal(
        { x: 0, z: 0, dx: 1, dz: 0, dir: 0, half: 11.21 },
        b,
        (_, x, span) => assert.ok(span / 2 > 12.1),
        (p, q, x, y, w, h) => {
          assert.ok(y - h / 2 > 5.5)
          assert.equal(p.dx, q.rear ? -1 : 1)
          facing.push(q.breezewood)
        },
      )
      assert.equal(facing.length, 3)
      assert.equal(facing[0], b.breezewood)
      assert.ok(facing.includes('everett'))
    }
  }
})

test('I-70 keeps its opposing pavement across the wide median and the signed connectors', async () => {
  for (const [route, probes] of [
    [
      west,
      [
        [1544, 49582360],
        [1576, 49582360],
        [3896, 1487160157],
      ],
    ],
    [
      east,
      [
        [6000, 68578280],
        [6160, 68578280],
        [6320, 68578283],
      ],
    ],
  ]) {
    const { osm } = await districtRoads(route)
    const { rows: events } = await signsWindow(route)
    const track = trackFor(route)
    const { project } = projection(39.9995, -78.237)
    const profile = roadProfile(route, track)
    const index = corridorRoads(osm)
    setCorridor(track, index)
    profile.setMap(null, project)
    profile.events(events)
    for (const [d, id] of probes) {
      profile.build(d)
      const points = roadPoints(track, profile.sample, d, { events, project })
      const pair = points.opposite.flat().find((q) => Math.abs(q.d - d) < 0.01)
      assert.equal(pair?.id, id, d + ' m')
      assert.ok(pair.half + profile.sample(d).half < pair.separation)
      if (d === 6160) assert.ok(pair.separation > 120 && pair.separation < 122)
    }
    if (route === east) {
      const way = index.ways.find((q) => q.id === 68578280)
      for (const changed of [{ name: 'Unrelated road' }, { ref: 'I 76' }, { layer: 1 }]) {
        setCorridor(track, { lamps: [], ways: [{ ...way, ...changed }] })
        profile.build(6160)
        const points = roadPoints(track, profile.sample, 6160, { events, project })
        assert.ok(!points.opposite.flat().some((q) => q.d === 6160))
      }
    }
  }
})

test('the two untagged outer ways of the fuel station retain their parent and remain open underneath', () => {
  const { cells } = JSON.parse(
    gunzipSync(readFileSync('public/geography/12/1157/1550/landscape.json.gz')),
  )
  const cell = cells.find((c) => c.key === '16/18525/24810')
  const buildings = cell.buildings.filter(([, , p]) => p.osmRelation === 13196451)
  const lat = 39.9995,
    lon = -78.237
  const city = {
    ...projection(lat, lon),
    tiled: true,
    roads: [],
    buildings: [],
    trees: [],
    ground: () => 400,
  }
  const layer = {
    ...cell,
    area: 'corridor',
    buildings,
    trees: [],
    parkItems: [],
    roads: [],
    places: [],
    barriers: [],
    objects: [],
    sources: {},
  }
  const { city: survey } = installSurvey(city, new Map(), [layer], lat, lon, {})
  assert.deepEqual(survey.buildings.map((b) => b.id).sort(), ['w167177330', 'w314618541'])
  for (const b of survey.buildings) {
    assert.equal(b.use, 'roof')
    assert.equal(b.osmRelation, 13196451)
    const roofs = new Batch(),
      edges = new Batch()
    openRoof(b, survey, roofs, edges, polygon)
    assert.ok(roofs.p.length > 0 && edges.p.length > 0)
    const top = roofs.p[1]
    for (let i = 0; i < edges.p.length; i += 9) {
      // Any triangle below the soffit must belong to a narrow support.
      if (Math.min(edges.p[i + 1], edges.p[i + 4], edges.p[i + 7]) > top - 0.5) continue
      for (const j of [3, 6])
        assert.ok(Math.hypot(edges.p[i] - edges.p[i + j], edges.p[i + 2] - edges.p[i + j + 2]) < 0.2)
    }
  }
})
