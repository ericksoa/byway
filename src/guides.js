import { redwoodBoards } from './redwood-guides.js'
import { breezewoodBoards } from './breezewood-guides.js'
import { cityBoards, mappedLines } from './distance-boards.js'
import { signStandard } from './sign-standards.js'
import { normalizeRefs, routeMarkers } from './route-shields.js'
// Derive advance distances from a mapped exit's station along this route.
// A real guide sign always takes priority over a simulated advance board.
import { rowAt } from './profile.js'
export const mile = 1609.344
// The dedicated Golden Gate deck carries suspension cables and fixed
// walkway rails. Keep guessed gantries off it. Retain mapped sign records.
const clearOfStructure = (row) => !row?.tunnel && row?.name !== 'Golden Gate Bridge'
const through = (row) => row && clearOfStructure(row) && /^(motorway|trunk)$/.test(row.highway)
function connected(roads, start, end) {
  let covered = start
  for (const road of roads) {
    if (road.until < start) continue
    if (road.at >= end) break
    if (road.at > covered + 12 || !['motorway', 'trunk'].includes(road.highway)) return false
    covered = Math.max(road.until, covered)
  }
  return covered >= end - 12
}
function distanceLabel(value, us) {
  if (!us) return value < 1000 ? value + ' m' : value / 1000 + ' km'
  return (
    { 0.25: '1/4', 0.5: '1/2', 0.75: '3/4', 1: '1', 2: '2' }[value / mile] +
    ' MILE' +
    (value > mile ? 'S' : '')
  )
}
export function advanceLabel(raw) {
  const match = String(raw || '').match(/^([\d.]+)\s*(mi|km|m)$/i)
  if (!match) return raw || ''
  const n = match[1],
    u = match[2].toLowerCase()
  if (u === 'mi' && [0.25, 0.5, 0.75, 1, 2].includes(+n)) return distanceLabel(+n * mile, true)
  return n + ' ' + (u === 'mi' ? 'MILES' : u.toLowerCase())
}
// OpenFreeMap exposes numbered junctions in the same tiles used to draw
// streets. Match a real route vertex within tile rounding tolerance, never
// a nearest line, so a reference from the opposite deck can't jump across.
export function tileExits(nodes, route, track) {
  if (!nodes?.length) return []
  const junctions = []
  for (const entry of nodes) {
    const [x, y] = entry.point,
      scale = Math.cos((y * Math.PI) / 180)
    for (let i = 1; i < route.coordinates.length - 1; i++) {
      const [lon, lat] = route.coordinates[i]
      if (Math.abs(y - lat) > 0.000012 || Math.hypot((x - lon) * scale, y - lat) * 111320 > 1.25)
        continue
      const at = track.vertexAt(i)
      if (
        junctions.some((e) => Math.abs(e.at - at) < 4 && e.exit === entry.exit && e.name === entry.name)
      )
        continue
      junctions.push({ ...entry, type: 'exit', at, evidence: 'tile-junction' })
    }
  }
  return junctions
}

// Only assign a geometric arrow if a mapped, outbound branch actually
// separates from the through road on one consistent side. This tells us
// nothing about an exclusive lane or whether a specific panel was posted.
export function branchSide(e, track) {
  if (e.side || !track || e.taken !== false || !e.branch?.coordinates?.length) return
  const line = e.branch.coordinates
  const scale = 111320 * Math.cos((line[0][1] * Math.PI) / 180)
  const dist = (a, b) => Math.hypot((a[0] - b[0]) * scale, (a[1] - b[1]) * 111320)
  if (dist(line[0], track.point(e.at)) > 1.25) return
  let length = 0,
    prior = 0
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      step = dist(a, b)
    if (!step) continue
    for (let j = 1; j <= Math.ceil(step / 5); j++) {
      const f = j / Math.ceil(step / 5)
      const d = length + step * f
      if (d > 65 || e.at + d >= track.distance) return
      const [x, y] = track.point(e.at + d)
      const dx = (a[0] + (b[0] - a[0]) * f - x) * scale,
        dy = (a[1] + (b[1] - a[1]) * f - y) * 111320
      const angle = (track.bearing(e.at + d) * Math.PI) / 180
      if (Math.abs(dx * Math.sin(angle) + dy * Math.cos(angle)) > d * 0.3 + 1) return
      const shift = dx * Math.cos(angle) - dy * Math.sin(angle)
      if (Math.abs(shift) < 1.4) continue
      if (prior * shift < 0) return
      if (Math.abs(prior) > 2 && Math.abs(shift) > 3.6 && Math.abs(shift) > Math.abs(prior))
        return shift > 0 ? 'right' : 'left'
      prior = shift
    }
    length += step
  }
}

// OSRM's maneuver is available as soon as the route loads, even before the
// more detailed way inventory. A passed ramp must never inherit its arrows.
function routeExits(events, route, tiles, roads) {
  const rows = events.filter((e) => e.type === 'exit').map((e) => ({ ...e, sources: [...e.sources] }))
  for (const entry of route?.exits || []) {
    const nearby = rows.filter(
      (e) =>
        Math.abs(e.at - entry.at) <= 38 &&
        e.taken !== false &&
        (!e.exit || !entry.exit || e.exit === entry.exit),
    )
    const match =
      nearby.find((e) => e.exit && e.exit === entry.exit) ||
      nearby.find((e) => e.taken && Math.abs(e.at - entry.at) < 12) ||
      (nearby.length === 1 && Math.abs(nearby[0].at - entry.at) < 6 ? nearby[0] : null)
    if (!match) {
      rows.push({ ...entry, sources: [...entry.sources] })
      continue
    }
    if (!match.numberSuppressed) match.exit ||= entry.exit
    for (const key of ['ref', 'refTo', 'dest', 'name', 'side']) match[key] ||= entry[key]
    match.taken = true
    match.sources = [...new Set([...match.sources, ...entry.sources])]
  }
  for (const tile of tiles) {
    const road = rowAt(roads, tile.at - 3)
    if (road && !['motorway', 'trunk'].includes(road.highway)) continue
    // A vector-tile exit point is directionless on a shared centerline.
    if (
      tile.point &&
      road?.excludedJunctions?.some(
        ([x, y]) => Math.abs(x - tile.point[0]) < 0.000015 && Math.abs(y - tile.point[1]) < 0.000015,
      )
    )
      continue
    const near = rows.filter((e) => Math.abs(e.at - tile.at) < 12)
    if (!near.length) rows.push(tile)
    else if (
      near.length === 1 &&
      !near[0].exit &&
      !near[0].numberSuppressed &&
      tile.exit &&
      !tile.exit.includes(';') &&
      Math.abs(near[0].at - tile.at) < 3
    ) {
      near[0].exit = tile.exit
      near[0].sources.push(...tile.sources)
    }
  }
  return rows.sort((a, b) => a.at - b.at)
}
function sameExit(a, b) {
  if (a.exit && b.exit) return a.exit === b.exit
  return (!!a.dest && a.dest === b.dest) || (!!a.ref && a.ref === b.ref && !a.dest && !b.dest)
}

export function highwayPlan(events, roadside, localize, route, tiles = [], track) {
  const roads = events.filter((e) => e.type === 'road').sort((a, b) => a.at - b.at)
  const exits = routeExits(events, route, tiles, roads).map(localize)
  for (const e of exits) {
    const side = branchSide(e, track)
    if (side) {
      e.side = side
      e.sideSource = 'mapped-branch'
    }
  }
  const boards = roadside
    .filter(
      (e) => e.type === 'guide' && !mappedLines(e) && (e.exit || e.name || e.dest || e.ref || e.refTo),
    )
    .map((e) => {
      // A panel's offset on a truss does not tell us which way to turn.
      const exit = exits.find(
        (x) => sameExit(e, x) && x.at >= e.at - 35 && x.at - e.at < (e.distance ? 3350 : 160),
      )
      return {
        ...localize(e),
        type: 'exit',
        evidence: 'mapped-panel',
        advance: advanceLabel(e.distance),
        side: e.distance ? undefined : exit?.side,
        exclusive: !e.distance && e.kind !== 'US:CA:G85-11' && exit?.exclusive,
        // Never infer a lane restriction from the location of a sign.
        // An E11 advance needs its own matching outer-lane evidence.
        drop:
          e.distance &&
          !e.kind?.startsWith('US:CA:G83') &&
          exit?.exclusive &&
          !exits.some((other) => other.at > e.at && other.at < exit.at)
            ? exit.side
            : undefined,
        sideSource: e.distance ? undefined : exit?.sideSource,
        taken: exit?.taken,
        junctionAt: exit?.at,
        sources: [...new Set([...e.sources, ...(exit?.sources || [])])],
      }
    })

  for (const e of route?.distanceBoards || []) boards.push(localize(e))
  for (const e of roadside) {
    const lines = e.type === 'guide' && mappedLines(e)
    if (lines && !boards.some((b) => b.type === 'distanceBoard' && Math.abs(e.at - b.at) < 50))
      boards.push({ ...localize(e), type: 'distanceBoard', lines, evidence: 'mapped-panel' })
  }
  const isUS = (s) => (s.region || s.country ? signStandard(s).miles : !s.international)
  const placed = boards.map((b) => b.at)
  const clear = (at, space) => !placed.some((x) => Math.abs(x - at) < space)
  // Only a matching final panel can replace this junction's sign. Prefer
  // open sky just past a portal, with a ceiling mount inside long tunnels.
  // At a fork, mount simultaneous decisions together instead of discarding one.
  const final = []
  for (const e of exits) {
    if (
      boards.some(
        (s) =>
          s.evidence === 'mapped-panel' &&
          s.type === 'exit' &&
          !s.advance &&
          s.junctionAt === e.at &&
          sameExit(e, s) &&
          Math.abs(e.at - s.at) < 160,
      )
    )
      continue
    const pair = final.find((s) => Math.abs(s.junctionAt - e.at) < 4)
    const choices = [55, 38, 72, 25, 90, 18, 115].map((m) => Math.max(0, e.at - m))
    const open = choices.filter((d) => clearOfStructure(rowAt(roads, d)))
    const sites = open.length ? open : choices
    const at = pair?.at ?? sites.find((d) => clear(d, 36)) ?? sites.find((d) => clear(d, 12)) ?? sites[0]
    const site = localize({ ...e, point: undefined, at })
    const board = {
      ...site,
      junctionAt: e.at,
      evidence: ['routing', 'tile-junction'].includes(e.evidence) ? e.evidence : 'exit-direction',
    }
    if (pair) {
      const id = pair.gantryId ?? 'decision/' + pair.junctionAt
      pair.gantryId = board.gantryId = id
      const cluster = [...final.filter((s) => s.gantryId === id), board].sort(
        (a, b) => (({ left: -1, right: 1 })[a.side] || 0) - ({ left: -1, right: 1 }[b.side] || 0),
      )
      cluster.forEach((s, i) => (s.offset = (i - (cluster.length - 1) / 2) * 5))
    }
    boards.push(board)
    final.push(board)
    placed.push(at)
  }
  for (const fraction of [1, 0.5, 2, 0.25]) {
    for (const e of exits) {
      if (!e.exit && !e.ref && !e.refTo && !e.dest) continue
      if (fraction === 0.25 && ['mx', 'gb'].includes(signStandard(e).country)) continue
      const us = isUS(e)
      const dist = fraction * (us ? mile : 1000)
      const at = e.at - dist,
        road = rowAt(roads, at)
      if (at < 15 || !through(road) || !clear(at, 225) || !connected(roads, at, e.at)) continue
      if (
        fraction === 2 &&
        (!e.exit || (!e.ref && !e.refTo) || road.highway !== 'motorway' || !clear(at, 560))
      )
        continue
      if (fraction === 0.25 && (!e.exit || !clear(at, 325))) continue
      if (
        boards.some(
          (b) =>
            b.evidence === 'mapped-panel' && e.exit && b.exit === e.exit && Math.abs(b.at - at) < 550,
        )
      )
        continue
      const site = localize({ ...e, point: undefined, at })
      if (isUS(site) !== us) continue
      boards.push({
        ...site,
        at,
        exclusive: undefined,
        drop:
          e.exclusive && !exits.some((other) => other.at > at && other.at < e.at) ? e.side : undefined,
        advance: distanceLabel(dist, us),
        junctionAt: e.at,
        evidence: 'advance',
        sources: [...new Set([...e.sources, ...(road.sources || [])])],
      })
      placed.push(at)
    }
  }
  // The UK uses three, two and one bar countdowns at 300, 200 and
  // 100 yards. Leave them out where the exit side or approach is uncertain.
  for (const e of exits) {
    if (!e.side || signStandard(e).country !== 'gb') continue
    const series = [3, 2, 1].map((bars) => ({ at: e.at - bars * 91.44, bars }))
    if (
      !connected(roads, series[0].at, e.at) ||
      series.some(
        ({ at }) =>
          at < 0 ||
          rowAt(roads, at)?.highway !== 'motorway' ||
          rowAt(roads, at).tunnel ||
          !clear(at, 15),
      )
    )
      continue
    for (const { at, bars } of series) {
      const post = localize({
        type: 'countdown',
        side: e.side,
        at,
        bars,
        evidence: 'route-estimate',
        sources: e.sources,
      })
      if (signStandard(post).country !== 'gb') continue
      boards.push(post)
      placed.push(at)
    }
  }
  // The final roadside panel at a numbered exit is smaller than the overhead
  // guide, and carries an arrow only when the split side is known.
  for (const e of exits)
    if (
      e.exit &&
      e.side &&
      !rowAt(roads, e.at)?.tunnel &&
      exits.filter((other) => other.side === e.side && Math.abs(other.at - e.at) < 4).length === 1
    ) {
      boards.push({
        ...e,
        at: e.at,
        gore: true,
        exclusive: undefined,
        ref: null,
        refTo: null,
        dest: null,
        name: null,
        evidence: 'exit-marker',
      })
    }
  // Reassurance shields use the current road's own reference. No compass
  // direction, exit-only lane, speed or destination is guessed.
  let prev = -Infinity,
    ref
  for (const r of roads) {
    if (!through(r) || !r.ref || r.until - r.at < 20) continue
    const at = r.at + Math.min(86, (r.until - r.at) * 0.55)
    if (at < 35 || !clear(at, 160) || at - prev < 450) continue
    const board = localize({
      ...r,
      point: undefined,
      at,
      type: 'reassurance',
      ref: normalizeRefs(r.ref),
      evidence: 'route-ref',
    })
    const routes = routeMarkers(board)
    if (
      !routes.length ||
      (!routes.some((m) => m.kind !== 'text') &&
        !/^(?:[A-Z]{1,5}[- ]?\d|\d{1,4}[A-Z]?\b)/i.test(board.ref))
    )
      continue
    const signature = routes
      .map((m) => m.text + ' ' + (m.direction || ''))
      .sort()
      .join(';')
    if (signature === ref && at - prev < 4200) continue
    boards.push(board)
    ref = signature
    prev = at
  }
  breezewoodBoards(boards, roads, track, localize)
  redwoodBoards(boards, roads, track, localize)
  boards.push(...cityBoards(route, roads, boards, localize))
  return { boards: boards.sort((a, b) => a.at - b.at) }
}
