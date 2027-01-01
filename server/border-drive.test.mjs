import assert from 'node:assert/strict'
import test from 'node:test'
import archive from '../data/border-archive.json' with { type: 'json' }
import catalog from '../data/border-drives.json' with { type: 'json' }
import { createCrossings } from '../src/crossings.js'
import { regionAt } from '../src/regions.js'
import { trackFor } from '../src/trip.js'
import { borderDrive } from './border-drive.mjs'
import { routeInventory } from './native-route.mjs'
import { roadsideWindow } from './roadside.mjs'
import { signsWindow } from './signs.mjs'

test('the archived drive follows directional road geometry and its own boundary in either direction', async (t) => {
  const network = t.mock.fn(() => {
    throw Error('Unexpected live lookup')
  })
  t.mock.method(globalThis, 'fetch', network)
  for (const [a, b, key] of [
    ['Russian Federation', 'Ukraine', 'RUUA'],
    ['UA', 'Russia', 'UARU'],
  ]) {
    const route = await borderDrive(a, b, network)
    const { border } = route,
      track = trackFor(route)
    const record = archive.routes[key]
    assert.equal(border.mode, 'historical')
    assert.equal(border.snapshot, '2021-01-01T00:00:00Z')
    assert.match(border.notice, /Do not use.*travel/i)
    assert.ok(route.attribution.some((s) => s.name.includes('OpenStreetMap')))
    assert.ok(record.versions.length >= 10 && route.coordinates.length > 100)
    assert.deepEqual(route.coordinates, record.line)
    assert.equal(border.at, track.vertexAt(record.crossing))
    assert.deepEqual(track.point(border.at), record.line[record.crossing])
    const events = await createCrossings(route, track)
    assert.equal(events.update(0), null)
    assert.equal(events.update(border.at - 1), null)
    assert.deepEqual(events.update(border.at), {
      kind: 'country',
      name: border.to,
      country: border.toCode,
      region: border.toCode,
      at: border.at,
    })
    assert.equal(events.update(route.distance), null)
    assert.equal(events.update(0, true), null)
    assert.equal(events.update(route.distance, true), null)
    assert.equal(events.update(0), null)
    assert.equal(events.update(route.distance).country, border.toCode)
  }
  assert.equal(network.mock.callCount(), 0)
})

test('historical drives skip contemporary signs and roadside inventory in both players', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Unexpected contemporary inventory request')
  })
  const route = await borderDrive('Russia', 'Ukraine')
  const empty = { start: 0, end: route.distance, rows: [] }
  for (const load of [signsWindow, roadsideWindow]) {
    assert.deepEqual(await load(route, route.border.at), empty)
    await assert.rejects(load(route, NaN), /Invalid road position/)
  }
  const inventory = routeInventory(route)
  assert.deepEqual(await inventory(0, route.distance), { signs: [], supplemental: empty })
  assert.equal(network.mock.callCount(), 0)
})

test('every atlas pair has offline geometry on both sides', async () => {
  const offline = () => {
    throw Error('Road routing is unavailable.')
  }
  for (const key of Object.keys(catalog)) {
    const a = key.slice(0, 2),
      b = key.slice(2)
    const route = await borderDrive(a, b, offline)
    const { at, mode } = route.border
    assert.equal(mode, 'historical', key)
    assert.equal(regionAt(...route.coordinates[0]).slice(0, 2), a, key)
    assert.equal(regionAt(...route.coordinates.at(-1)).slice(0, 2), b, key)
    assert.ok(at > 0 && at < route.distance, key)
  }
})

test('a road route takes priority over atlas geometry only for the requested crossing', async () => {
  const line = catalog.CAUS[0].line.toReversed()
  const mapped = {
    distance: 14500,
    roads: [{ at: 0, name: 'I-5' }],
    coordinates: line,
    attribution: [{ name: 'OSRM', url: 'https://project-osrm.org/' }],
  }
  const route = await borderDrive('U.S.A.', 'Canada', async (from, to) => ({ ...mapped, from, to }))
  assert.equal(route.border.mode, 'mapped')
  assert.deepEqual(route.coordinates, line)
  assert.equal(route.attribution[0].name, 'OSRM')
  assert.match(route.border.notice, /unverified/)
  for (const change of [
    { roads: [{ at: 0, name: 'Pacific', ferry: true }] },
    { coordinates: line.slice(0, 2) },
    { coordinates: [line[0], [-117.03, 32.5], line.at(-1)] },
    { coordinates: [line[0], line.at(-1), ...line] },
    { distance: 200000 },
    { snaps: [{ meters: 4200 }] },
  ]) {
    const rejected = await borderDrive('US', 'CA', async () => ({ ...mapped, ...change }))
    assert.equal(rejected.border.mode, 'historical')
  }
})

test('unsupported requests never send arbitrary place strings or request a detour', async (t) => {
  const lookup = t.mock.fn()
  await assert.rejects(borderDrive('Atlantis', 'US', lookup), /country names/)
  await assert.rejects(borderDrive('UK', 'Britain', lookup), /different countries/)
  await assert.rejects(borderDrive('Japan', 'South Korea', lookup), /No mapped land-border/)
  assert.equal(lookup.mock.callCount(), 0)
})
