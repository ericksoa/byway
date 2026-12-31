import assert from 'node:assert/strict'
import test from 'node:test'
import { branchSide, highwayPlan, tileExits } from '../src/guides.js'
import { trackFor } from '../src/trip.js'
import { signsFor } from './signs.mjs'
import { roadsideFor } from './roadside.mjs'

const us = (s) => ({ ...s, region: 'US-CA' })
const exit = { type: 'exit', at: 500, exit: '8A', dest: 'Harbor', sources: ['OSM'] }
const decisions = (boards) => boards.filter((b) => b.type === 'exit' && !b.gore && !b.advance)
test('every bundled exit has its own decision panel, including closely spaced junctions beyond tunnels', async () => {
  for (const id of ['sf-oakland', 'sf-monterey', 'seattle-rainier', 'seattle-snoqualmie'])
    for (const reverse of [true, false]) {
      const events = await signsFor(id, reverse)
      const { boards } = highwayPlan(events, await roadsideFor(id, reverse), us)
      for (const e of events.filter((e) => e.type === 'exit')) {
        const sign = decisions(boards).find(
          (b) => b.junctionAt === e.at && (!e.exit || b.exit === e.exit),
        )
        assert.ok(sign, [id, reverse, e.at, e.exit].join(' '))
        if (sign.evidence === 'exit-direction') assert.ok(sign.at >= 0 && sign.at < e.at)
        if (
          !reverse &&
          ((id === 'sf-oakland' && e.exit === '4B') || (id === 'seattle-snoqualmie' && e.exit === '7A'))
        )
          assert.ok(!events.some((r) => r.tunnel && r.at <= sign.at && r.until > sign.at))
      }
    }
})
test('a mapped sign cannot suppress a neighboring ramp, and simultaneous exits share a gantry', () => {
  const mapped = { ...exit, type: 'guide', at: 445, exit: '7', dest: 'Airport' }
  const fork = [
    { ...exit, side: 'left' },
    { ...exit, side: 'right', exit: '8B', dest: 'Marina' },
  ]
  const records = decisions(highwayPlan(fork, [mapped], us).boards)
  assert.equal(records.length, 3)
  const [a, b] = records.filter((r) => r.junctionAt === 500)
  assert.ok(a.gantryId && a.gantryId === b.gantryId)
  assert.equal(a.at, b.at)
  assert.ok(a.offset < b.offset)
  assert.notEqual(a.at, mapped.at)
  const [exact] = decisions(highwayPlan([exit], [{ ...mapped, exit: exit.exit }], us).boards)
  assert.equal(exact.evidence, 'mapped-panel')
  assert.equal(exact.junctionAt, 500)
})
test('the renderer can start with OSRM and tile data, then replace it with detailed signs without duplicates', () => {
  const route = {
    distance: 1000,
    coordinates: [
      [0, 0],
      [0, 0.0045],
      [0, 0.0063],
      [0, 0.009],
    ],
    exits: [{ ...exit, taken: true, evidence: 'routing', sources: ['router'] }],
  }
  const at = trackFor(route)
  const tiles = tileExits(
    [
      { point: [0, 0.0045], exit: '8A', sources: ['map'] },
      { point: [0.000004, 0.0063], exit: '9', sources: ['map'] },
      { point: [0.00016, 0.0063], exit: 'opposite', sources: ['map'] },
      { point: [0, 0.0054], exit: 'nearby', sources: ['map'] },
    ],
    route,
    at,
  )
  assert.equal(tiles.length, 2)
  const plan = (rows) => decisions(highwayPlan(rows, [], us, route, tiles).boards)
  assert.deepEqual(
    plan([]).map((s) => [s.exit, s.evidence]),
    [
      ['8A', 'routing'],
      ['9', 'tile-junction'],
    ],
  )
  const [first, next] = plan([{ ...exit, side: 'right', at: 502, taken: true }])
  assert.deepEqual(first.sources, ['OSM', 'router'])
  assert.equal(first.side, 'right')
  assert.equal(next.exit, '9')
})
test('exit arrows from mapped branches require sustained separation on the correct side', () => {
  const road = trackFor({
    distance: 222.64,
    coordinates: [
      [0, 0],
      [0, 0.002],
    ],
  })
  const e = { at: 0, taken: false }
  for (const side of [-1, 1]) {
    const branch = {
      coordinates: [
        [0, 0],
        [side * 0.00008, 0.0004],
      ],
    }
    assert.equal(branchSide({ ...e, branch }, road), side > 0 ? 'right' : 'left')
    assert.equal(branchSide({ ...e, branch, taken: true }, road), undefined)
  }
  for (const coordinates of [
    [
      [0, 0],
      [0, 0.0004],
    ],
    [
      [0.00012, 0],
      [0.001, 0.0004],
    ],
    [
      [0, 0],
      [0.0004, -0.0004],
    ],
  ])
    assert.equal(branchSide({ ...e, branch: { coordinates } }, road), undefined)
})
test('only a freeway hint widens the fallback and more detailed records take precedence', async () => {
  const { section } = await import('../src/profile.js')
  const route = {
    roads: [
      { at: 0, name: 'US-101', freeway: true },
      { at: 900, name: 'US-101' },
    ],
  }
  assert.equal(section(route, 100).freeway, true)
  assert.equal(section(route, 100).oneway, true)
  assert.equal(section(route, 950).freeway, false)
  assert.equal(section(route, 100, { highway: 'primary', lanes: 2, oneway: false }).oneway, false)
})

test('UK countdown bars follow an uninterrupted motorway and a known diverging side', () => {
  const gb = (s) => ({ ...s, region: 'GB' })
  const m = { at: 0, until: 2000, type: 'road', highway: 'motorway', sources: ['m'] }
  const marks = (road, side) =>
    highwayPlan([road, { ...exit, side }], [], gb).boards.filter((s) => s.type === 'countdown')
  assert.deepEqual(
    marks(m, 'left').map((s) => [s.bars, Math.round(s.at)]),
    [
      [3, 226],
      [2, 317],
      [1, 409],
    ],
  )
  assert.equal(marks(m).length, 0)
  assert.equal(marks({ ...m, tunnel: true }, 'left').length, 0)
})
test('California panel records do not inherit an exit-only arrow across a different split', async () => {
  const { boards } = highwayPlan(await signsFor('sf-oakland'), await roadsideFor('sf-oakland'), us)
  const one = boards.find((b) => b.id === 'node/11079740536')
  assert.equal(one.advance, '3/4 MILE')
  assert.equal(one.drop, undefined)
  const two = boards.find((b) => b.id === 'node/11079740535')
  assert.equal(two.side, 'right')
  assert.ok(!two.exclusive)
  const { goreSize } = await import('../src/freeway-guides.js')
  assert.equal(goreSize({ exit: '8A' })[0], 90 * 0.0254)
  assert.equal(goreSize({ exit: '423A' })[0], 126 * 0.0254)
})
