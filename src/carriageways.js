import { surveyedBoulevard } from './headlands.js'
// The routed polyline describes only the deck under the driver. Intersect
// each of its station normals with directed ways from the same corridor.
// All offsets, grades and clearances below are in metres.
const datasets = new WeakMap()
export function setCorridor(track, data) {
  datasets.set(track, { data, projections: new WeakMap() })
}
export function corridorWays(track) {
  return datasets.get(track)?.data.ways || []
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const cell = (x) => Math.floor(x / 90)
const key = (x, z) => cell(x) * 65536 + cell(z)
const refs = (s) =>
  (s || '')
    .toUpperCase()
    .split(';')
    .map((t) => t.replace(/[ -]/g, ''))
    .filter(Boolean)
// On a split river crossing the bridge decks can bow away from one
// another and start or end at different stations. Require opposed headings,
// both pairs of abutments, identical route and level, and an unambiguous
// match before including a deck and its immediate mapped approaches.
function splitCrossings(ways, project) {
  const ends = new Map(),
    spans = [],
    pairs = new Map()
  for (const w of ways) {
    if (
      !['trunk', 'motorway'].includes(w.highway) ||
      !w.lanes ||
      !w.name ||
      !w.ref ||
      !w.id ||
      w.oneway === false ||
      w.tunnel ||
      w.line.length < 2
    )
      continue
    const points = [w.line[0], w.line.at(-1)]
    for (const pt of points) {
      const k = pt.join(',')
      if (!ends.has(k)) ends.set(k, [])
      ends.get(k).push(w)
    }
    if (!w.bridge) continue
    const [a, b] = points.map(([lon, lat]) => project(lat, lon))
    const x = b[0] - a[0],
      z = b[1] - a[1],
      length = Math.hypot(x, z)
    if (length > 180) spans.push({ w, points, a, b, dx: x / length, dz: z / length })
  }
  const same = (a, b) => a.highway === b.highway && a.ref === b.ref && a.name === b.name
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 190
  const peers = (s) =>
    spans.filter(
      (t) =>
        t !== s &&
        same(s.w, t.w) &&
        s.w.layer === t.w.layer &&
        s.dx * t.dx + s.dz * t.dz < -0.95 &&
        near(s.a, t.b) &&
        near(s.b, t.a),
    )
  const group = (s) => [
    s.w,
    ...s.points.flatMap((pt) =>
      ends.get(pt.join(',')).filter((w) => !w.bridge && !w.layer && same(s.w, w)),
    ),
  ]
  for (const a of spans) {
    const candidates = peers(a)
    if (candidates.length !== 1 || peers(candidates[0]).length !== 1) continue
    const other = group(candidates[0])
    for (const w of group(a)) {
      if (!pairs.has(w.id)) pairs.set(w.id, new Set())
      for (const v of other) pairs.get(w.id).add(v.id)
    }
  }
  return pairs
}
function projected(track, project) {
  const entry = datasets.get(track)
  if (!entry || !project) return
  if (entry.projections.has(project)) return entry.projections.get(project)
  const grid = new Map()
  for (const way of entry.data.ways) {
    const codes = refs(way.ref)
    let prior
    for (const [lon, lat] of way.line) {
      const next = project(lat, lon),
        a = prior
      prior = next
      if (!a) continue
      const [x, z] = a,
        u = next[0] - x,
        v = next[1] - z
      const length = Math.hypot(u, v)
      if (length < 0.02 || length > 10000) continue
      const segment = { x, z, u, v, length, way, codes }
      const n = Math.ceil(length / 40)
      const touched = new Set()
      for (let i = 0; i <= n; i++) {
        const k = key(x + (u * i) / n, z + (v * i) / n)
        if (!touched.has(k)) {
          if (!grid.has(k)) grid.set(k, [])
          grid.get(k).push(segment)
          touched.add(k)
        }
      }
    }
  }
  const lamps = entry.data.lamps.map(({ point, ...row }) => {
    const [x, z] = project(point[1], point[0])
    return { ...row, x, z }
  })
  const result = { grid, lamps, crossings: splitCrossings(entry.data.ways, project) }
  entry.projections.set(project, result)
  return result
}
function match(p, { grid, crossings }, measure = false) {
  const arterial = !p.freeway && ['primary', 'secondary', 'tertiary'].includes(p.row?.highway)
  if (
    !p.oneway ||
    (!p.freeway && !arterial) ||
    p.bay ||
    p.gate ||
    p.row?.tunnel ||
    p.row?.highway?.endsWith('_link')
  )
    return
  if (arterial && (!p.row.oneway || !p.row.lanes || p.row.bridge || !p.row.id)) return
  const expected = refs(p.row?.ref)
  const center = key(p.x, p.z)
  const motorway = p.row?.highway === 'motorway' && expected.length > 0
  // Search one extra row of cells for wide, wooded motorway medians.
  // Ordinary pairings and lane-width fits keep the local search.
  const crossing = measure ? undefined : crossings.get(p.row?.id)
  const radius = crossing ? 3 : !measure && motorway && p.row.name ? 2 : 1
  let best,
    score = Infinity
  for (let a = -radius; a <= radius; a++)
    for (let b = -radius; b <= radius; b++) {
      for (const e of grid.get(center + a * 65536 + b) || []) {
        if (e.way.id === p.row?.id) continue
        const dot = e.u * p.dz - e.v * p.dx
        const companion = crossing?.has(e.way.id)
        if (dot > (companion ? -0.84 : -0.91) * e.length) continue
        const t = ((p.x - e.x) * p.dz - (p.z - e.z) * p.dx) / dot
        if (t < 0 || t > 1) continue
        const x = e.x + e.u * t,
          z = e.z + e.v * t
        const separation = -p.direction * ((x - p.x) * p.dx + (z - p.z) * p.dz)
        const road = e.way
        if (arterial) {
          if (
            road.highway !== p.row.highway ||
            !road.oneway ||
            !road.lanes ||
            road.bridge ||
            (road.layer ?? 0) !== (p.row.layer ?? 0) ||
            dot > -0.965 * e.length
          )
            continue
          const sameName = !!p.row.name && p.row.name === road.name
          const sameRoute =
            expected.length > 0 &&
            expected.length === e.codes.length &&
            expected.every((r) => e.codes.includes(r))
          if (!sameName && !sameRoute) continue
          if (
            (road.name && p.row.name && !sameName) ||
            (expected.length && e.codes.length && !sameRoute)
          )
            continue
        } else if (['primary', 'secondary', 'tertiary'].includes(road.highway)) continue
        const link = road.highway === 'motorway_link'
        if (link || (separation > 83 && !companion)) {
          // The widened search requires identical route sets, compatible
          // directions and matching levels. Only through lanes on the
          // same named highway can qualify across an unusually wide gap.
          if (
            measure ||
            !motorway ||
            !road.lanes ||
            road.oneway === false ||
            dot > -0.97 * e.length ||
            expected.length !== e.codes.length ||
            !expected.every((code) => e.codes.includes(code)) ||
            (p.row.layer ?? 0) !== road.layer ||
            !!p.row.bridge !== !!road.bridge
          )
            continue
          if (
            link
              ? separation > 45
              : road.highway !== 'motorway' || !road.name || road.name !== p.row.name
          )
            continue
        }
        if (
          separation > (companion ? 190 : 160) ||
          separation < p.half + 2 ||
          (!companion && p.row?.layer != null && road.layer !== p.row.layer)
        )
          continue
        const shared = expected.some((r) => e.codes.includes(r))
        if (expected.length && e.codes.length && !shared) continue
        if (!shared && separation > 45) continue
        if (!companion && p.row?.layer == null && road.layer !== 0 && !!p.row?.bridge !== !!road.bridge)
          continue
        if (!shared && p.row?.highway && road.highway !== p.row.highway) continue
        if (!shared && p.row?.name && road.name && road.name !== p.row.name) continue
        if (measure) {
          // A tight median only justifies adjusting estimates when exactly
          // one opposed through way identifies the same route and level.
          if (best && best.id !== road.id) return
          if (
            !shared ||
            dot > -0.985 * e.length ||
            road.highway !== 'motorway' ||
            !road.id ||
            road.oneway === false ||
            road.tunnel ||
            road.layer ||
            road.bridge ||
            !road.lanes ||
            road.width ||
            road.name !== p.row.name ||
            expected.length !== e.codes.length ||
            !expected.every((code) => e.codes.includes(code))
          )
            return
          best = { id: road.id, lanes: road.lanes, separation }
          continue
        }
        const lanes = road.lanes || clamp(p.lanes, 1, 6)
        const width = road.width || (arterial ? lanes * 3.17 + 0.64 : lanes * 3.61 + 0.7)
        if (
          arterial &&
          (separation > 22 ||
            Math.abs(separation - p.half - width / 2) > 10 ||
            separation < p.half + width / 2 + 0.38)
        )
          continue
        const half = Math.min(width / 2, separation - p.half - 0.38)
        if (p.fittedPair && p.fittedPair !== road.id) continue
        const minimum = p.fittedPair ? 2.95 : 2.62
        // A centerline need not bisect a motorway while an auxiliary lane
        // opens. Only a supported pinch in fitMotorways can move the far
        // pavement. Never narrow either fitted lane below the minimum.
        const shift = Math.max(0, (lanes * minimum + 0.48) / 2 - half)
        if (shift > 2.6 || (!p.fittedPair && shift > 1e-6) || half > 22) continue
        const cost = separation + 18 * (1 + dot / e.length) + (shared ? 0 : 13) + (link ? 85 : 0)
        if (cost >= score) continue
        score = cost
        best = {
          x,
          z,
          half,
          lanes,
          separation,
          id: road.id,
          minimum,
          shift,
          arterial: arterial || (surveyedBoulevard(p.row) && surveyedBoulevard(road)),
          bridge: !!road.bridge,
          concrete: road.surface?.startsWith('concrete'),
          lit: road.lit,
        }
      }
    }
  return best
}

// A nominal 3.63 m lane on the active road can leave too little space
// for the opposing road even when both fit at a realistic common width.
// Preserve the driver's route, all lanes, tagged widths and explicit
// merges. Keep the opposing centerline except for bounded divergences.
export function fitMotorways(samples, track, project) {
  const index = projected(track, project)
  if (!index) return
  const trims = new Float64Array(samples.length)
  const constrained = new Uint8Array(samples.length)
  for (const [i, p] of samples.entries()) {
    const { row, cs } = p
    if (
      !row?.lanes ||
      !row.id ||
      row.highway !== 'motorway' ||
      !row.ref ||
      !row.name ||
      !row.oneway ||
      row.width ||
      row.bridge ||
      row.tunnel ||
      row.layer ||
      cs.bay ||
      cs.gate ||
      (p.paintOffset != null && p.paintOffset !== p.offset) ||
      !(p.lane >= 2.95)
    )
      continue
    const m = match({ ...cs, x: p.x, z: p.z, dx: p.dx, dz: p.dz }, index, true)
    if (!m) continue
    // Two 0.48 m edge allowances plus at least 0.38 m between pavements.
    // Preserve the eased cross-section through lane changes.
    const count = (2 * p.half - 0.48) / p.lane
    const lane = (2 * (m.separation - 0.48 - 0.38)) / (count + m.lanes)
    if (lane < 2.45 || lane >= p.lane || ((2.95 - lane) * (count + m.lanes)) / 2 > 2.6) continue
    p.fittedPair = m.id
    constrained[i] = lane < 2.95 ? 1 : 0
    trims[i] = ((p.lane - Math.max(2.95, lane)) * count) / 2
  }
  // Require compatible measurements on both sides of a short
  // disputed stretch. A sustained conflict, a map gap or incompatible
  // grade never licenses extrapolation. The sample interval is 2 metres.
  let first = 0
  for (let i = 0; i <= samples.length; i++) {
    if (constrained[i]) continue
    if (i - first > 260 || !trims[first - 1] || !trims[i]) trims.fill(0, first, i)
    first = i + 1
  }
  // Ignore isolated dips: a short correction can leave only a few
  // metres of oncoming traffic after the narrowing and widening tapers.
  let start = 0
  for (let i = 0; i <= samples.length; i++) {
    if (trims[i]) continue
    if (i - start < 60) trims.fill(0, start, i)
    start = i + 1
  }
  // Bound the change to 6 cm per two-metre station on both approaches.
  for (let i = 1; i < trims.length; i++) trims[i] = Math.min(trims[i], trims[i - 1] + 0.06)
  for (let i = trims.length - 1; i >= 0; i--) {
    if (i < trims.length - 1) trims[i] = Math.min(trims[i], trims[i + 1] + 0.06)
    if (!trims[i]) {
      samples[i].fittedPair = undefined
      continue
    }
    const p = samples[i]
    const ratio = (p.half - 0.24 - trims[i]) / (p.half - 0.24)
    p.half -= trims[i]
    p.offset *= ratio
    if (p.paintOffset != null) p.paintOffset *= ratio
    p.lane *= ratio
  }
}

export function oppositeSections(track, points, project, city) {
  const index = projected(track, project)
  if (!index || !points.length) return
  const mid = points[points.length >> 1]
  points.lamps = index.lamps.filter((l) => Math.hypot(l.x - mid.x, l.z - mid.z) < 920)
  const runs = []
  let run = []
  function finish() {
    if (run.length > 1 && run.at(-1).d - run[0].d >= 14) runs.push(run)
    run = []
  }
  for (const [i, p] of points.entries()) {
    let m = match(p, index)
    // A retained OSM vertex can fall between two profile samples exactly
    // where the active way ID changes. Revalidate its own opposing way.
    const pair = points[i - 1]?.fittedPair
    if (
      !m &&
      !p.fittedPair &&
      pair &&
      pair === points[i + 1]?.fittedPair &&
      p.row?.highway === 'motorway' &&
      !p.row.width &&
      !p.row.bridge &&
      !p.row.layer &&
      match(p, index, true)?.id === pair
    )
      m = match({ ...p, fittedPair: pair }, index)
    if (!m) {
      finish()
      continue
    }
    const prev = run.at(-1)
    if (prev) {
      const dx = m.x - prev.x,
        dz = m.z - prev.z
      if (
        prev.arterial !== m.arterial ||
        dx * p.dz - dz * p.dx <= 0 ||
        Math.hypot(dx, dz) > (p.d - prev.d) * 1.7 + 0.85
      )
        finish()
    }
    const delta = city && !p.row?.bridge && !m.bridge ? city.ground(m.x, m.z) - city.ground(p.x, p.z) : 0
    run.push({
      ...m,
      d: p.d,
      y: p.y + clamp(delta, -2, 2),
      direction: p.direction,
      maxWidth: m.separation - p.half - 0.38,
      fitted: m.minimum === 2.95,
      dx: p.dx,
      dz: p.dz,
    })
  }
  finish()
  for (const seq of runs) {
    // Ease an outer lane in and out even when the tagged lane count
    // jumps at a node. Keep the driven path fixed. The unshifted map
    // intersection remains recoverable as separation minus shift.
    for (let i = 1; i < seq.length; i++) {
      const p = seq[i],
        prev = seq[i - 1]
      if (p.fitted) p.shift = Math.max(p.shift, prev.shift - 0.04 * (p.d - prev.d))
    }
    for (let i = seq.length - 1; i >= 0; i--) {
      const p = seq[i],
        next = seq[i + 1]
      if (p.fitted && next) p.shift = Math.max(p.shift, next.shift - 0.04 * (next.d - p.d))
      if (!p.shift) continue
      p.x -= p.direction * p.dx * p.shift
      p.z -= p.direction * p.dz * p.shift
      p.separation += p.shift
      p.maxWidth += p.shift
      p.half = Math.max(p.half, (p.lanes * p.minimum + 0.48) / 2)
    }
    // Use the paired way's own tangent on bends. Ease width changes over
    // the neighboring stations without increasing the measured median gap.
    const widths = seq.map((p) => p.half),
      elevations = seq.map((p) => p.y)
    for (let i = 0; i < seq.length; i++) {
      const p = seq[i],
        lo = seq[Math.max(i - 2, 0)],
        hi = seq[Math.min(i + 2, seq.length - 1)]
      const l = Math.hypot(hi.x - lo.x, hi.z - lo.z)
      if (l > 0.01) {
        p.dx = (lo.z - hi.z) / l
        p.dz = (hi.x - lo.x) / l
      }
      let height = 0,
        w = 0,
        weight = 0
      for (let j = Math.max(0, i - 15); j <= Math.min(i + 15, seq.length - 1); j++) {
        const f = 16 - Math.abs(i - j)
        height += f * elevations[j]
        w += f * widths[j]
        weight += f
      }
      p.half = Math.min(p.maxWidth, Math.max(w / weight, (p.lanes * p.minimum + 0.48) / 2))
      p.y = height / weight
    }
    // Spread an extra lane into the adjacent pavement without crossing
    // the surveyed median. Finish the width before computing lane offsets.
    const ease = (p, q) => {
      if (!p.fitted || !q.fitted) return
      p.half = Math.min(p.maxWidth, Math.max(p.half, q.half - 0.05 * Math.abs(p.d - q.d)))
    }
    for (let i = 1; i < seq.length; i++) ease(seq[i], seq[i - 1])
    for (let i = seq.length - 1; i >= 0; i--) {
      const p = seq[i]
      if (i + 1 < seq.length) ease(p, seq[i + 1])
      p.lane = clamp((2 * p.half - 0.48) / p.lanes, 2.62, 3.83)
      p.offset = p.direction * (p.half - 0.24 - p.lane / 2)
    }
  }
  // Reject any fold on the inside of a bend. A backwards edge would
  // generate overlapping triangles and let a car drive through a barrier.
  points.opposite = []
  for (const seq of runs) {
    let start = 0
    for (let i = 1; i <= seq.length; i++) {
      const a = seq[i - 1],
        b = seq[i]
      const forward = b && (b.x - a.x) * a.dz - (b.z - a.z) * a.dx
      const rotation = b && Math.abs((b.dx * a.dz - b.dz * a.dx) * b.half)
      if (b && forward > rotation) continue
      if (a.d - seq[start].d >= (a.arterial ? 30 : 14)) points.opposite.push(seq.slice(start, i))
      start = i
    }
  }
  const urban = new Map()
  for (const run of points.opposite) if (run[0].arterial) for (const p of run) urban.set(p.d, p)
  if (urban.size) for (const p of points) if (urban.has(p.d)) p.paired = urban.get(p.d)
}

// The opposing road uses a smoothed grade, while the lower-resolution
// hillside can fall far below it. Raise the terrain itself into a sloped
// embankment. Keep the existing grass/rock shading, triangle normals and
// tree grounding, and let roadbed() enforce final clearance on both decks.
export function embankOpposite(runs, axis, pos, x, z, land) {
  const n = axis.length
  function lowerBound(value) {
    let lo = 0,
      hi = n
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (axis[mid] < value) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  const step = axis.map((v, i) => Math.max(v - (axis[i - 1] ?? v), (axis[i + 1] ?? v) - v))
  for (const run of runs || [])
    for (let k = 0; k < run.length; k++) {
      const p = run[k]
      if (p.bridge) continue
      const a = run[k - 1] ?? p,
        b = run[k + 1] ?? p
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      if (length < 0.01) continue
      const grade = clamp((b.y - a.y) / length, -0.22, 0.22)
      const radius = p.half + 48
      const col = lowerBound(p.x - x - radius),
        row = lowerBound(p.z - z - radius)
      for (let j = row; j < n && axis[j] <= p.z - z + radius; j++) {
        const v = z + axis[j] - p.z
        for (let i = col; i < n && axis[i] <= p.x - x + radius; i++) {
          const u = x + axis[i] - p.x
          const along = u * p.dz - v * p.dx
          if (Math.abs(along) > 3) continue
          const side = u * p.dx + v * p.dz
          if (side * p.direction > p.maxWidth) continue
          // The transition starts one terrain cell beyond the shoulder so
          // coarse triangles still support the full width of the asphalt.
          const shoulder = Math.min(12, Math.max(step[i], step[j]) * 1.2)
          const outside = Math.max(0, Math.abs(side) - p.half - shoulder)
          const target = p.y + grade * along - 0.22 - outside * 0.58
          const at = (j * n + i) * 3
          if (target > pos[at + 1] && land(pos[at], pos[at + 2])) pos[at + 1] = target
        }
      }
    }
}

// Reuse the same pavement and markings as the driven side. Both edges and
// each lane stripe are generated in that road's coordinate frame.
export function drawOpposite({
  points,
  quad,
  pavement,
  ink,
  structure,
  rails,
  white,
  yellow,
  us,
  drawWalk,
  opening,
}) {
  const sidewalks = []
  for (const run of points.opposite || [])
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1],
        b = run[i]
      const sides = [(p) => -p.half, (p) => p.half]
      const deck = a.concrete || b.concrete
      quad(
        a,
        b,
        pavement,
        ...sides,
        0,
        deck ? [0.6, 0.6, 0.6] : [0.4, 0.4, 0.4],
        0,
        deck ? 2 : b.arterial ? 1 : 0,
      )
      const open = b.arterial && opening?.((a.d + b.d) / 2)
      for (const side of [-1, 1]) {
        const edge = (n) => (p) => side * (p.half - n)
        const inner = side === b.direction
        if (b.arterial) {
          // The centre strip spans both road edges in the primary ribbon.
          // Keep the opposite footway on the outside, clear of intersections.
          if (!inner && open) {
            quad(a, b, pavement, edge(0), edge(-2.65), -0.01, [0.39, 0.39, 0.39], -0.035)
          } else if (!inner) {
            const previous = sidewalks.at(-1)
            if (!previous || previous.at(-1).b !== a) sidewalks.push([])
            sidewalks.at(-1).push({ a, b, edge: edge(0), side })
          }
          continue
        }
        quad(a, b, ink, edge(0.26), edge(0.125), 0.019, inner && us ? yellow : white)
        if (!inner || b.bridge) {
          quad(a, b, rails, edge(0), edge(0), 0.34, [0.39, 0.41, 0.42], 0.69)
          quad(a, b, rails, edge(0), edge(0.14), 0.69, [0.59, 0.6, 0.62])
          if (Math.floor(a.d / 4) !== Math.floor(b.d / 4))
            structure.quad(
              [b.x + side * b.dx * b.half, b.y, b.z + side * b.dz * b.half],
              [b.x + side * b.dx * b.half + 0.14 * b.dz, b.y, b.z + side * b.dz * b.half - 0.14 * b.dx],
              [
                b.x + side * b.dx * b.half + 0.14 * b.dz,
                b.y + 0.53,
                b.z + side * b.dz * b.half - 0.14 * b.dx,
              ],
              [b.x + side * b.dx * b.half, b.y + 0.53, b.z + side * b.dz * b.half],
              1,
              1,
              [0.33, 0.34, 0.35],
            )
        }
        quad(a, b, structure, edge(0), edge(0), b.bridge ? -0.85 : -0.57, [0.26, 0.26, 0.26], 0)
      }
      if (b.bridge) quad(a, b, structure, ...sides, -0.8, [0.22, 0.22, 0.22])
      if (open || Math.floor((a.d + b.d) / 2) % 12 >= 4) continue
      for (let j = 1; j <= Math.min(a.lanes, b.lanes) - 1; j++) {
        const line = (p, n) => p.direction * (p.half - 0.24 - p.lane * j + n)
        if (Math.abs(line(a, 0)) >= a.half - 0.42 || Math.abs(line(b, 0)) >= b.half - 0.42) continue
        quad(
          a,
          b,
          ink,
          (p) => line(p, -0.066),
          (p) => line(p, 0.066),
          0.021,
          white,
        )
      }
    }
  for (const path of sidewalks) drawWalk(path, path[0].side)
}

function at(run, d) {
  let lo = 0,
    hi = run.length - 1
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (run[m].d < d) lo = m
    else hi = m
  }
  const a = run[lo],
    b = run[hi],
    f = (d - a.d) / (b.d - a.d || 1)
  const mix = (k) => a[k] + f * (b[k] - a[k])
  return {
    x: mix('x'),
    y: mix('y'),
    z: mix('z'),
    dx: mix('dx'),
    dz: mix('dz'),
    half: mix('half'),
    lane: mix('lane'),
    lanes: Math.min(a.lanes, b.lanes),
    direction: a.direction,
  }
}
const colors = [0xb1b4ae, 0x242a2e, 0x304b67, 0xf1f0eb, 0x722327, 0x858987]
export function oncoming(runs, d) {
  const cars = []
  for (const run of runs || []) {
    const start = run[0].d,
      end = run.at(-1).d
    if (end < d - 48 || start > d + 170) continue
    for (let j = 0; j < 3; j++) {
      const speed = 0.93 - j * 0.08,
        spacing = 85 + j * 19,
        phase = 51 + j * 36
      for (let n = Math.ceil(((1 + speed) * d - 46 - phase) / spacing); ; n++) {
        const intercept = n * spacing + phase,
          station = intercept - speed * d
        if (station > d + 165) break
        const opacity = clamp(
          Math.min(
            (station - start - 4) / 18,
            (end - station - 4) / 18,
            (d + 165 - station) / 36,
            (station - d + 46) / 18,
          ),
          0,
          1,
        )
        if (!opacity) continue
        const p = at(run, station),
          a = at(run, station - 2.5),
          b = at(run, station + 2.5)
        const off = p.direction * (p.half - 0.24 - (j + 0.5) * p.lane)
        if (Math.min(a.lanes, b.lanes, p.lanes) <= j || Math.abs(off) > Math.min(a.half, b.half) - 1.14)
          continue
        const yaw = Math.atan2(a.x - b.x, b.z - a.z)
        const id = 20000000 + j * 1000000 + n,
          seed = Math.imul(id, 2654435761) >>> 0
        cars.push({
          id,
          station,
          originStation: intercept - speed * Math.max(0, (intercept - 165) / (speed + 1)),
          against: true,
          index: -j - 1,
          x: p.x + p.dx * off,
          z: p.z + p.dz * off,
          y: p.y + 0.023,
          yaw,
          dx: Math.cos(yaw),
          dz: Math.sin(yaw),
          pitch: Math.atan2(a.y - b.y, 5),
          steer: 0,
          brake: 0,
          kind: ['sedan', 'wagon', 'crossover', 'sedan'][seed % 4],
          tint: colors[(seed >>> 12) % colors.length],
          opacity,
          width: 1.14,
          length: 2.52,
        })
      }
    }
  }
  return cars
}
