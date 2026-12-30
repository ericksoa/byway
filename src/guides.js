// Derive advance distances from a mapped exit's station along this route.
// A real guide sign always takes priority over a simulated advance board.
import { rowAt } from './profile.js'
export const mile = 1609.344
const through = (row) => row && !row.tunnel && /^(motorway|trunk)$/.test(row.highway)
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
  const [, n, u] = match
  if (u === 'mi' && [0.25, 0.5, 0.75, 1, 2].includes(+n)) return distanceLabel(+n * mile, true)
  return n + ' ' + (u === 'mi' ? 'MILES' : u.toLowerCase())
}
export function highwayPlan(events, roadside, localize) {
  const roads = events.filter((e) => e.type === 'road').sort((a, b) => a.at - b.at)
  const exits = events.filter((e) => e.type === 'exit').map(localize)
  const boards = roadside
    .filter((e) => e.type === 'guide' && (e.exit || e.name || e.dest || e.ref))
    .map((e) => {
      // A panel's offset on a truss does not tell us which way to turn.
      const exit = exits.find(
        (x) => e.exit && x.exit === e.exit && x.at >= e.at - 35 && x.at - e.at < 3350,
      )
      return {
        ...localize(e),
        type: 'exit',
        evidence: 'mapped-panel',
        advance: advanceLabel(e.distance),
        side: e.distance ? undefined : exit?.side,
        exclusive: !e.distance && exit?.exclusive,
        taken: exit?.taken,
        junctionAt: exit?.at,
        sources: [...new Set([...e.sources, ...(exit?.sources || [])])],
      }
    })

  const isUS = (s) => !s.international
  const placed = boards.map((b) => b.at)
  const clear = (at, space) => !placed.some((x) => Math.abs(x - at) < space)
  // First reserve room for the last sign before each decision point. Avoid
  // duplicates when multiple OSM nodes describe the same interchange.
  for (const e of exits) {
    const at = Math.max(0, e.at - 55)
    if (e.at < 10 || rowAt(roads, at)?.tunnel) continue
    if (boards.some((s) => Math.abs(s.at - e.at) < 160 && s.evidence === 'mapped-panel')) continue
    if (!clear(at, 45)) continue
    boards.push({ ...e, at, junctionAt: e.at, evidence: 'exit-direction' })
    placed.push(at)
  }
  for (const fraction of [1, 0.5, 2, 0.25]) {
    for (const e of exits) {
      if (!e.exit && !e.ref && !e.dest) continue
      const us = isUS(e)
      const dist = fraction * (us ? mile : 1000)
      const at = e.at - dist,
        road = rowAt(roads, at)
      if (at < 15 || !through(road) || !clear(at, 225) || !connected(roads, at, e.at)) continue
      if (fraction === 2 && (!e.exit || !e.ref || road.highway !== 'motorway' || !clear(at, 560)))
        continue
      if (fraction === 0.25 && (!e.exit || !clear(at, 325))) continue
      if (
        boards.some(
          (b) =>
            b.evidence === 'mapped-panel' && e.exit && b.exit === e.exit && Math.abs(b.at - at) < 550,
        )
      )
        continue
      boards.push({
        ...e,
        at,
        exclusive: undefined,
        advance: distanceLabel(dist, us),
        junctionAt: e.at,
        evidence: 'advance',
        sources: [...new Set([...e.sources, ...(road.sources || [])])],
      })
      placed.push(at)
    }
  }
  // The final roadside panel at a numbered exit is smaller than the overhead
  // guide, and carries an arrow only when the split side is known.
  for (const e of exits)
    if (e.exit && e.side && !rowAt(roads, e.at)?.tunnel) {
      boards.push({
        ...e,
        at: e.at,
        gore: true,
        exclusive: undefined,
        ref: null,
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
    if (at < 35 || !clear(at, 160) || at - prev < (r.ref === ref ? 4200 : 450)) continue
    if (!/^(I-|US-|CA-|SR-|[ABEM]\d)/.test(r.ref)) continue
    boards.push({
      ...localize(r),
      at,
      type: 'reassurance',
      ref: r.ref.split(';')[0],
      evidence: 'route-ref',
    })
    ref = r.ref
    prev = at
  }
  return { boards: boards.sort((a, b) => a.at - b.at) }
}
