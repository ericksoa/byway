import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extractSigns, querySigns, signsWindow } from './signs.mjs'
import { withCitySigns } from './route-cities.mjs'
import { districtRoads } from './district-roads.mjs'
import { highwayPlan, tileExits } from '../src/guides.js'
import { trackFor } from '../src/trip.js'
import main from '../data/corridors/redwood-highway.json' with { type: 'json' }
import scenic from '../data/corridors/redwood-avenue.json' with { type: 'json' }
import agency from '../data/districts/redwood-signs.json' with { type: 'json' }

const localize = (e) => ({ ...e, region: 'US-CA' })
const decisions = (events) => events.filter((e) => e.type === 'exit' && !e.gore && !e.advance)

test('US 101 and CA 254 use the correct northbound ramps, field panels and mileage sources', async () => {
  for (const drive of [main, scenic]) {
    const detour = drive === scenic
    const route = withCitySigns({ ...drive, corridor: detour ? 'redwood-avenue' : 'redwood-highway' })
    await assert.rejects(querySigns(route), /250 km/)
    const { osm, complete } = await districtRoads(route)
    assert.ok(complete)
    const events = extractSigns(route, osm)
    const exits = decisions(events)
    const byNumber = new Map(exits.filter((e) => e.exit).map((e) => [e.exit, e]))
    assert.equal(byNumber.size, exits.filter((e) => e.exit).length)
    assert.equal(byNumber.get('645').taken, detour)
    assert.equal(byNumber.get('685').ref, 'CA-36 East')
    assert.equal(exits.find((x) => x.dest === 'Willits').ref, 'CA-20 West')
    const expected = agency.exits.filter((x) => !detour || !(+x.number >= 650 && +x.number < 676))
    for (const row of expected) {
      const e = exits.find((x) => x.sources.includes('https://www.openstreetmap.org/node/' + row.node))
      assert.ok(e?.sources.includes('https://www.openstreetmap.org/way/' + row.branch), row.number)
      assert.ok(e.sources.includes(agency.source + '#page=' + row.page))
      assert.equal(e.exit, row.mappedUnsigned ? undefined : (row.mapped ?? row.number))
    }
    const track = trackFor(route)
    // Model a directionless basemap tile trying to reintroduce wrong-way
    // exits and numbers absent from the travel-direction survey.
    const rejected = events.flatMap((e) => e.excludedJunctions || [])
    const nodes = [...rejected, ...exits.filter((e) => e.numberSuppressed).map((e) => e.point)]
    const tiles = tileExits(
      nodes.map((point) => ({ point, exit: '999', sources: [] })),
      route,
      track,
    )
    assert.ok(tiles.length > 5)
    const { boards } = highwayPlan(events, [], localize, route, tiles, track)
    assert.ok(!boards.some((b) => b.exit === '999'))
    assert.ok(!boards.some((b) => b.at > 5362 && b.at < 8102 && b.evidence === 'advance'))
    assert.ok(boards.some((b) => b.exit === '441' && b.at > 8102 && !b.gore))
    assert.equal(decisions(boards).length, exits.length + 1)
    assert.ok(
      exits.every((e) => decisions(boards).some((b) => b.junctionAt === e.at && b.exit === e.exit)),
    )
    const photos = boards.filter((b) => b.evidence === 'redwood-photo')
    assert.equal(photos.length, 3)
    assert.equal(photos[0].redwood, 'mill-valley')
    assert.equal(photos[1].side, 'left')
    assert.deepEqual(photos[2].lines, [{ name: 'Fortuna', value: 3, unit: 'mi' }])
    assert.ok(Math.abs(photos[2].at - (detour ? 405760 : 400334)) < 1)
    const guides = boards.filter((b) => b.evidence === 'route-estimate' && b.type === 'distanceBoard')
    assert.ok(
      guides.some(
        (b) =>
          b.lines.some((l) => l.name === 'Leggett') &&
          b.sources.some((url) => url.includes('openstreetmap.org/node/')),
      ),
    )
    assert.equal(
      guides.some((b) => b.at < byNumber.get('645').at && b.lines.some((l) => l.name === 'Eureka')),
      !detour,
    )
  }
})

test('Leggett signage survives a bounded playback window and never faces a reversed approach', async () => {
  const { rows, start, end } = await signsWindow(main, 288800)
  assert.ok(start > 0 && end - start < 48000)
  const track = trackFor(main)
  const guide = () =>
    highwayPlan(rows, [], localize, main, [], track).boards.find((b) => b.redwood === 'leggett')
  assert.ok(Math.abs(guide().at - 288820) < 1)
  rows.find((r) => r.id === 557162814).dir = 'forward'
  assert.equal(guide(), undefined)
})
