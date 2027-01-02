// Read local Byway review artifacts. Never contact a map or photo service.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import assert from 'node:assert/strict'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { inventory: { type: 'string' } },
})
const [current, prior] = positionals
if (!current || positionals.length > 2)
  throw Error('Usage: node review.mjs CURRENT [BEFORE] [--inventory inventory.json]')
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
function read(dir) {
  const report = json(join(dir, 'coverage.json'))
  const frames = json(join(dir, 'frames.json'))
  assert.equal(frames.length, report.totals.samples)
  assert.ok(
    frames.length && frames.every((r, i) => Number.isFinite(r.at) && (!i || r.at > frames[i - 1].at)),
  )
  const available = (file) => !!file && !!statSync(join(dir, file), { throwIfNoEntry: false })?.isFile()
  const saved = frames.filter((r) => available(r.file))
  const motion = (report.motion ?? []).map((clip) => ({ ...clip, available: available(clip.file) }))
  return { report, frames, saved, motion }
}
const { report, frames, saved, motion } = read(current)
const before = prior ? read(prior) : null
if (before) {
  for (const k of ['routeHash', 'distance']) assert.equal(before.report[k], report[k], k + ' changed')
  assert.ok(report.routeHash)
  for (const k of ['start', 'end', 'hour', 'width', 'height', 'stage', 'step', 'speed', 'offline'])
    assert.equal(report.settings[k], before.report.settings[k], k + ' changed')
  assert.deepEqual(
    frames.map((f) => f.at),
    before.frames.map((f) => f.at),
    'Compare the same stations',
  )
}

const start = frames[0].at,
  end = frames.at(-1).at
// A sign center can project into the camera bounds even when foliage
// obscures the letters. Screenshots are sparse and may be missing on disk.
const key = (b) => JSON.stringify([b.at, b.type, b.ref, b.exit, b.name, b.dest, b.advance, b.gore])
const nearest = (rows, at) =>
  rows.reduce((best, r) => (!best || Math.abs(r.at - at) < Math.abs(best.at - at) ? r : best), null)
const shots = new Map()
for (const r of saved)
  for (const b of r.boards ?? []) {
    const id = key(b)
    if (!shots.has(id)) shots.set(id, [])
    shots.get(id).push({ file: r.file, at: r.at, screen: b.screen })
  }
const seen = new Set(),
  queue = []
let next = -Infinity
for (const [i, row] of frames.entries()) {
  const fresh = []
  for (const board of row.boards ?? []) {
    const id = key(board)
    if (seen.has(id)) continue
    seen.add(id)
    fresh.push({
      ...board,
      savedProjection: nearest(shots.get(id) ?? [], row.at),
      legibility: 'unchecked',
    })
  }
  const previous = before?.frames[i].flags ?? []
  const added = before ? row.flags.filter((f) => !previous.includes(f)) : []
  const cleared = previous.filter((f) => !row.flags.includes(f))
  const context = row.at >= next || i === frames.length - 1
  if (context) next = row.at + 1000
  if (!context && !row.flags.length && !fresh.length && !cleared.length) continue
  const projection = nearest(fresh.map((b) => b.savedProjection).filter(Boolean), row.at)
  const image = projection ?? nearest(saved, row.at)
  queue.push({
    at: row.at,
    point: row.point,
    way: row.way,
    road: row.road,
    view: image?.file ?? null,
    viewAt: image?.at ?? null,
    viewKind: projection ? 'projection' : image ? 'context' : 'unavailable',
    ...(before && { previousView: before.saved.find((r) => r.at === image?.at)?.file ?? null }),
    flags: row.flags,
    added,
    cleared,
    firstProjected: fresh,
    evidence: [],
    decision: 'review',
  })
}

// Follow the 160 m upstream / 35 m downstream final-panel association
// in src/guides.js. Keep ambiguities instead of selecting a nearest number.
function exitReview(path) {
  const inventory = json(path)
  assert.ok(Array.isArray(inventory.signs), 'Expected the original inventory.json')
  if (createHash('sha256').update(JSON.stringify(inventory)).digest('hex') !== report.inventoryHash)
    throw Error(
      'Inventory differs from this review. Supply the original snapshot or render a new review.',
    )
  const decision = (s) => s.type === 'exit' && !s.advance && !s.gore
  const expected = inventory.signs.filter((s) => decision(s) && s.at >= start && s.at <= end)
  const projected = queue.flatMap((q) => q.firstProjected).filter(decision)
  const matches = (s, b) => {
    if (b.at < s.at - 160 || b.at > s.at + 35) return false
    if (s.exit || b.exit) return s.exit === b.exit
    const dest = s.dest || s.name
    return dest ? dest === (b.dest || b.name) : !!s.ref && s.ref === b.ref
  }
  const label = ({ at, exit, ref, name, dest }) => ({ at, exit, ref, name, dest })
  const unmatched = [],
    ambiguous = [],
    unsaved = []
  let matched = 0
  for (const s of expected) {
    const choices = projected.filter((b) => matches(s, b))
    if (!choices.length) unmatched.push(label(s))
    else if (choices.length !== 1 || expected.filter((other) => matches(other, choices[0])).length !== 1)
      ambiguous.push({ ...label(s), candidates: choices.map(label) })
    else {
      matched++
      if (!choices[0].savedProjection) unsaved.push(label(s))
    }
  }
  return {
    expected: expected.length,
    projected: projected.length,
    matched,
    unmatched,
    ambiguous,
    unsaved,
    unassigned: projected.filter((b) => !expected.some((s) => matches(s, b))).map(label),
    note: 'Final exit panels only. Sparse samples and interval edges can miss a sign or include one for a later exit. Check standalone guides and companion panels manually. A projected center does not establish readability, installation or agreement with the entire legend.',
  }
}
console.log(
  JSON.stringify(
    {
      route: report.routeHash,
      distance: report.distance,
      start,
      end,
      settings: report.settings,
      motion,
      inventory: report.inventoryHash,
      previousInventory: before?.report.inventoryHash,
      previousMotion: before?.motion,
      previousErrors: before?.report.errors,
      errors: report.errors,
      totals: report.totals,
      exitReview: values.inventory ? exitReview(values.inventory) : undefined,
      queue,
    },
    null,
    2,
  ),
)
