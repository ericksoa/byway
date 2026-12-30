import { Color, ShapeUtils, Vector2 } from 'three'
import clipping from 'polygon-clipping'

// OpenCities stores a roof code per mapped part. All heights here are metres;
// x points east, z south. The roof and its trim share the wall footprint and
// stay below the supplied crown so they cannot undo street clearance.
const tiles = [0x744838, 0x6a4034, 0x495059, 0x504640, 0x614f46, 0x464c50]
const decks = [0x89877e, 0x736f69, 0x64696f, 0x697477]
const xyz = ([x, z], h) => [x, h, z]
const dist = ([x, z], [u, v]) => Math.hypot(x - u, z - v)
const between = ([x, z], [u, v], t) => [x + (u - x) * t, z + (v - z) * t]
const rgb = (code, fallback) =>
  new Color(/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(code) ? code : fallback).toArray()

function metrics(ring) {
  let x = 0,
    z = 0,
    area = 0,
    longest = 0,
    axis = [1, 0]
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = ring[i],
      [c, d] = ring[(i + 1) % ring.length]
    area += a * d - b * c
    x += a
    z += b
    const len = Math.hypot(c - a, d - b)
    if (len > longest) {
      longest = len
      axis = [(c - a) / len, (d - b) / len]
    }
  }
  function span([dx, dz]) {
    let lo = Infinity,
      hi = -Infinity
    const project = ([u, v]) => dx * u + dz * v
    for (const p of ring) {
      const value = project(p)
      lo = Math.min(lo, value)
      hi = Math.max(hi, value)
    }
    const width = hi - lo
    return { width, fraction: (p) => (project(p) - lo) / (width || 1) }
  }
  const a = span(axis),
    b = span([-axis[1], axis[0]])
  return {
    center: [x / ring.length, z / ring.length],
    area: Math.abs(area) / 2,
    winding: Math.sign(area),
    span,
    along: a.width >= b.width ? a : b,
    across: a.width >= b.width ? b : a,
  }
}
function convex(ring, dir) {
  return ring.every(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length],
      [s, t] = ring[(i + 2) % ring.length]
    return ((u - x) * (t - z) - (v - z) * (s - x)) * dir >= -1e-7
  })
}
function triangle(batch, a, b, c, color) {
  for (const p of [a, b, c]) batch.vertex(p, p[0] / 4, p[2] / 4, color)
}
function band(batch, from, to, low, high, color, facade = false) {
  for (let i = 0; i < from.length; i++) {
    const j = (i + 1) % from.length
    batch.quad(
      xyz(from[i], low),
      xyz(from[j], low),
      xyz(to[j], high),
      xyz(to[i], high),
      dist(from[i], from[j]) / (facade ? 15 : 4),
      facade ? (high - low) / 17.5 : 1,
      color,
    )
  }
}

// Generate a proper ridge even across a concave wall. Splitting each source
// triangle independently prevents spanning a courtyard with a single face.
function slopes(ring, project, gable, low, high, roofs, color, tint) {
  const height = (p) => low + (high - low) * (gable ? 1 - Math.abs(2 * project(p) - 1) : 1 - project(p))
  function segments(a, b) {
    const x = project(a) - 0.5,
      y = project(b) - 0.5
    return gable && x * y < 0 ? [a, between(a, b, x / (x - y))] : [a]
  }
  for (const face of ShapeUtils.triangulateShape(
    ring.map(([x, z]) => new Vector2(x, z)),
    [],
  )) {
    const edges = face.flatMap((ix, i) => segments(ring[ix], ring[face[(i + 1) % 3]]))
    for (const side of gable ? [1, -1] : [1]) {
      const list = gable ? edges.filter((p) => (project(p) - 0.5) * side >= -1e-9) : edges
      for (let i = 1; i + 1 < list.length; i++) {
        const a = list[0],
          b = list[i],
          c = list[i + 1]
        triangle(roofs, xyz(a, height(a)), xyz(b, height(b)), xyz(c, height(c)), color)
      }
    }
  }
  const outline = ring.flatMap((p, i) => segments(p, ring[(i + 1) % ring.length]))
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i],
      b = outline[(i + 1) % outline.length]
    const r = height(a),
      s = height(b)
    if (r > low + 0.001) triangle(roofs, xyz(a, low), xyz(a, r), xyz(b, s), tint)
    if (s > low + 0.001) triangle(roofs, xyz(a, low), xyz(b, s), xyz(b, low), tint)
  }
}

// Many small mapped houses have an L-shaped footprint or a recessed
// entrance. Project the height of shared triangle midpoints from distance
// to the closest outside edge. Adjacent triangles meet at the same altitude.
function pitchedWings(ring, shape, low, high, roofs, tone) {
  const faces = ShapeUtils.triangulateShape(
    ring.map((p) => new Vector2(...p)),
    [],
  )
  const sections = []
  let max = 0
  function sample([x, z]) {
    let best = Infinity
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = ring[i],
        [u, v] = ring[(i + 1) % ring.length],
        dx = u - a,
        dz = v - b
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)))
      best = Math.min(best, (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2)
    }
    const inset = Math.sqrt(best)
    max = Math.max(max, inset)
    return [x, inset, z]
  }
  for (const face of faces) {
    const pts = face.map((i) => ring[i])
    const center = sample(between(between(pts[0], pts[1], 0.5), pts[2], 1 / 3))
    for (let i = 0; i < 3; i++) {
      const a = pts[i],
        b = pts[(i + 1) % 3],
        mid = sample(between(a, b, 0.5))
      sections.push([xyz(a, 0), mid, center], [mid, xyz(b, 0), center])
    }
  }
  if (max < 0.01) return false
  const lift = ([x, inset, z]) => {
    const t = inset / max
    const pitch = shape === 2 ? Math.sqrt(t * (2 - t)) : shape === 5 ? Math.min(1, 2.8 * t) : t
    return [x, low + (high - low) * pitch, z]
  }
  for (const [a, b, c] of sections) triangle(roofs, lift(a), lift(b), lift(c), tone)
  return true
}

const checkedTapers = new WeakMap()
// The source mast or tower is a sequence of corresponding rings. Fall back
// to a plain cap if the base was clipped or an upper section is out of bounds.
function tower({ b, base, top, tint, wall, polygon, roofs }, color) {
  const levels = b.tapers,
    ring = b.outline
  const same = (points) =>
    points.length === ring.length && ring.every((p, i) => dist(p, points[i]) < 0.00001)
  if (!same(levels[0].outline)) return
  let lower = 0
  const validated = checkedTapers.get(levels) === ring
  try {
    for (let i = 1; i < levels.length; i++) {
      const current = levels[i]
      if (current.outline.length !== ring.length || !(current.height > levels[i - 1].height)) return
      if (same(current.outline) && lower === i - 1) lower = i
      else if (!validated && clipping.difference([current.outline], [ring]).length) return
    }
  } catch {
    return
  }
  if (Math.abs(base + levels.at(-1).height - top) > 0.0001) return
  checkedTapers.set(levels, ring)
  for (let i = lower + 1; i < levels.length; i++) {
    const a = levels[i - 1],
      b = levels[i]
    band(wall, a.outline, b.outline, base + a.height, Math.min(top, base + b.height), tint, true)
  }
  polygon(roofs, levels.at(-1).outline, top, color)
  return base + levels[lower].height
}

export function roofline(options) {
  const { b, meta, seed = 0, base, top, roofs, polygon, edges, tint, distance = 0 } = options
  const ring = b.outline
  const gray = rgb(b.roofColor, decks[seed % decks.length])
  if (b.tapers?.length > 1) {
    const eave = tower(options, gray)
    if (eave != null) return eave
  }
  const floor = base + (b.base || 0),
    height = top - floor
  const use = meta?.use || ''
  let shape = b.roofShape,
    rise = Math.min(b.rise || 0, height)
  const home =
    !b.base &&
    height >= 4 &&
    height <= 11.5 &&
    ring.length <= 9 &&
    (/^(?:house|detached|residential|terrace|semidetached_house|cabin|bungalow|farmhouse)$/.test(use) ||
      (!use && ring.length === 4 && height <= 8.4 && !b.tapers))
  const coping =
    distance < 290 &&
    height >= 7 &&
    ring.length <= 14 &&
    b.look !== 3 &&
    (/^(?:office|hotel|retail|commercial|industrial|apartments|warehouse|school)$/.test(use) ||
      (!use && height >= 14))
  if ((shape == null && home) || shape > 0 || coping) {
    const m = metrics(ring),
      narrow = m.across.width,
      long = m.along.width
    const regular = m.area > 0.89 * long * narrow
    const safe = convex(ring, m.winding)
    if (
      shape == null &&
      home &&
      regular &&
      safe &&
      m.area >= 25 &&
      m.area < 360 &&
      narrow > 3.6 &&
      narrow < 16 &&
      long < 32
    ) {
      shape = seed % 4 === 0 ? 1 : 3
      rise = Math.min(narrow * 0.19, 2.2, height * 0.28)
    }
    const low = top - rise
    if (shape > 0 && rise > 0.01 && narrow > 0.25) {
      const tone = rgb(b.roofColor, tiles[seed % tiles.length])
      if (shape === 3 || shape === 4) {
        // Slope bearing is clockwise from north; turn=1 swaps a gable's
        // ridge to the shorter axis.
        const angle = ((b.turn || 0) * Math.PI) / 180
        const span =
          shape === 4 ? m.span([Math.sin(angle), -Math.cos(angle)]) : b.turn === 1 ? m.along : m.across
        slopes(ring, span.fraction, shape === 3, low, top, roofs, tone, tint)
        return low
      }
      const radial =
        safe ||
        ring.every(([x, z], i) => {
          const [u, v] = ring[(i + 1) % ring.length]
          return ((u - x) * (m.center[1] - z) - (v - z) * (m.center[0] - x)) * m.winding >= -1e-7
        })
      if (radial && (shape === 1 || shape === 2)) {
        const steps = shape === 1 ? 1 : distance < 300 ? 7 : 4
        let prev = ring,
          y = low
        for (let j = 1; j < steps; j++) {
          const theta = (j * Math.PI) / (2 * steps)
          const next = ring.map((p) => between(m.center, p, Math.cos(theta))),
            h = low + rise * Math.sin(theta)
          band(roofs, prev, next, y, h, tone)
          prev = next
          y = h
        }
        for (let i = 0; i < prev.length; i++)
          triangle(roofs, xyz(prev[i], y), xyz(prev[(i + 1) % prev.length], y), xyz(m.center, top), tone)
        return low
      }
      if (
        !safe &&
        ring.length < 96 &&
        [1, 2, 5].includes(shape) &&
        pitchedWings(ring, shape, low, top, roofs, tone)
      )
        return low
      if (shape === 5 && safe) {
        const free = (i) => !Math.floor(((b.turn || 0) / 2 ** i) % 2)
        const deck = ring.map((p, i) =>
          free(i) && free((i + ring.length - 1) % ring.length)
            ? between(p, m.center, Math.min(0.44, (rise * 0.9) / narrow))
            : p,
        )
        band(roofs, ring, deck, low, top, tone)
        polygon(roofs, deck, top, tone)
        return low
      }
    }
    if (shape === 6 && b.base > 0) polygon(roofs, ring, floor, [0.28, 0.25, 0.22])
    if (!shape && coping && narrow > 6 && safe) {
      const deck = top - 0.39,
        lips = ring.map((p) => between(p, m.center, 0.35 / narrow))
      band(roofs, ring, ring, deck, top, tint)
      band(edges, ring, lips, top, top, [0.21, 0.195, 0.18])
      band(roofs, lips, lips, top, deck, gray)
      polygon(roofs, lips, deck, gray)
      return deck
    }
  }
  polygon(roofs, ring, top, gray)
  return top
}
