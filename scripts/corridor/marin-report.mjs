// Check a saved Marin replay against the current public route, including
// the special bridge deck that bypasses the general opposing-road matcher.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { trackFor } from '../../src/trip.js'
import { goldenGateHeight } from '../../src/golden-gate.js'
import { corridors } from '../../server/corridor-atlas.mjs'
import { withCitySigns } from '../../server/route-cities.mjs'
import { districtRoads } from '../../server/district-roads.mjs'
import { extractSigns } from '../../server/signs.mjs'

const root = process.argv[2] || 'previews/Marin/complete'
const json = async (name) => JSON.parse(await readFile(join(root, name + '.json')))
const coverage = await json('coverage')
const rows = await json('frames')
const route = withCitySigns(corridors.find((r) => r.corridor === 'us-101-marin'))
if (
  coverage.routeHash !== createHash('sha256').update(JSON.stringify(route)).digest('hex') ||
  rows[0]?.at !== 0 ||
  rows.at(-1)?.at !== route.distance ||
  coverage.errors.length
)
  throw Error('Incomplete replay or route mismatch')
const track = trackFor(route)
const local = await districtRoads(route)
if (!local?.complete) throw Error('Incomplete road source')
const signs = extractSigns(route, local.osm)
const roads = signs.filter((s) => s.type === 'road')
const exits = signs.filter((s) => s.type === 'exit' && s.exit)
const report = {
  route: route.corridor,
  routeHash: coverage.routeHash,
  inventoryHash: coverage.inventoryHash,
  distanceM: route.distance,
  samples: rows.length,
  views: rows.filter((r) => r.file).length,
  clips: coverage.motion.length,
  directedWayRuns: roads.length,
  mappedMetres: +roads.reduce((m, r) => m + (r.until - r.at), 0).toFixed(1),
  numberedExits: exits.map((e) => ({
    at: e.at,
    exit: e.exit,
    source: e.sources[0],
    inFrame: rows.some((r) =>
      r.boards.some((b) => b.type === 'exit' && b.exit === e.exit && Math.abs(b.at - e.at) < 150),
    ),
  })),
  dedicatedDeck: 0,
  unmatchedOutsideDeck: 0,
  largestStepM: 0,
  largestDeltaAt: 0,
  crossing: roads
    .filter((r) => r.id === 23781511 || r.id === 595194543 || r.id === 537838948)
    .map(({ id, dir, at, until }) => ({ way: id, dir, at, until })),
  flags: coverage.totals.flags,
}
for (const [i, row] of rows.entries()) {
  if (i && (row.at <= rows[i - 1].at || row.at - rows[i - 1].at > coverage.settings.step + 0.01))
    throw Error('Missing distance sample')
  if (
    !row.way ||
    !row.map ||
    !row.survey ||
    !row.elevation ||
    !Number.isFinite(row.surface) ||
    !Number.isFinite(row.intrusion)
  )
    throw Error('Missing road or terrain at ' + row.at)
  if (row.stepUp > report.largestStepM) {
    report.largestStepM = row.stepUp
    report.largestDeltaAt = row.at
  }
  if (!row.flags.includes('opposite-unmatched')) continue
  const gate = goldenGateHeight(...row.point, track.bearing(row.at, 3), row.road)
  if (gate != null && Math.abs(gate - row.altitude) < 1.25) report.dedicatedDeck++
  else report.unmatchedOutsideDeck++
}
console.log(JSON.stringify(report, null, 2))
