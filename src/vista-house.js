// Original geometry from the 1918 building, OSM w145892556, Oregon 2024
// orthophotos and DOGAMI terrain and height samples. See docs/field/vista-house.md.
import { Batch } from './batch.js'

const lat = 45.5395671,
  lon = -122.24437835
const tau = Math.PI * 2,
  oct = Math.PI / 4,
  offset = 0.0435
const base = 1.36
const stone = [0.799, 1.064, 1.322],
  cap = [0.527, 0.506, 0.445],
  iron = [0.039, 0.044, 0.048]
const steel = [0.082, 0.092, 0.099],
  glass = [0.079, 0.128, 0.138],
  bronze = [0.45, 0.348, 0.196]
const scale = (c, k) => c.map((x) => x * k)
const hash = (i) => Math.abs(Math.sin(i * 33.211) * 3525.216) % 1

// Local tangent, height, and radial setback. Give each surface its own
// axes so the courses, reveals, arch stones and leads turn with the wall.
function facade(P, angle, depth) {
  const x = Math.cos(angle),
    z = Math.sin(angle)
  return (u, h, d = 0) => P(u * x + (depth + d) * z, h, -u * z + (depth + d) * x)
}
function box(batch, F, l, r, b, t, front, back, tone) {
  const ring = (h) => [F(l, h, front), F(r, h, front), F(r, h, back), F(l, h, back)]
  const low = ring(b),
    high = ring(t)
  const wide = (r - l) / 3,
    thin = (front - back) / 3
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    batch.quad(
      low[i],
      low[j],
      high[j],
      high[i],
      i % 2 ? thin : wide,
      (t - b) / 3,
      i % 2 ? scale(tone, 0.84) : tone,
    )
  }
  batch.quad(...high, wide, thin, tone)
  batch.quad(...low.reverse(), wide, thin, scale(tone, 0.68))
}
function tube(batch, a, b, r, tone) {
  let length = Math.hypot(...a.map((x, i) => x - b[i]))
  if (length < 0.001) return
  const axis = b.map((x, i) => (x - a[i]) / length)
  const sideways = Math.hypot(axis[0], axis[2])
  const tangent = sideways > 0.001 ? [axis[2] / sideways, 0, -axis[0] / sideways] : [1, 0, 0]
  const radial = [
    axis[1] * tangent[2],
    axis[2] * tangent[0] - axis[0] * tangent[2],
    -axis[1] * tangent[0],
  ]
  const rim = (p, theta) =>
    p.map((x, i) => x + r * (tangent[i] * Math.cos(theta) + radial[i] * Math.sin(theta)))
  for (let i = 0; i < 7; i++) {
    const s = (i * tau) / 7,
      t = ((i + 1) * tau) / 7
    batch.quad(rim(a, s), rim(a, t), rim(b, t), rim(b, s), r, length, tone)
  }
}
function polar(P, r, h, a) {
  return P(r * Math.sin(a), h, r * Math.cos(a))
}
function band(batch, P, r, bottom, top, color, inner = 0, n = 80) {
  for (let i = 0; i < n; i++) {
    const q = (size, h, k) => polar(P, size, h, ((i + k) * tau) / n)
    batch.quad(
      q(r, bottom, 0),
      q(r, bottom, 1),
      q(r, top, 1),
      q(r, top, 0),
      (r * tau) / n / 3,
      (top - bottom) / 3,
      color,
    )
    if (r > inner)
      batch.quad(
        q(r, top, 0),
        q(r, top, 1),
        q(inner, top, 1),
        q(inner, top, 0),
        (r * tau) / n / 3,
        (r - inner) / 3,
        scale(color, 1.08),
      )
  }
}

// An enamelled octagonal dome with staggered seams, glazed olive, green
// and ochre tile. The steel vent sits above the last course.
function dome(m, P, close) {
  const palette = [
    [0.08, 0.15, 0.121],
    [0.122, 0.194, 0.143],
    [0.19, 0.215, 0.134],
    [0.09, 0.182, 0.161],
    [0.153, 0.185, 0.117],
    [0.214, 0.222, 0.143],
    [0.089, 0.142, 0.118],
  ]
  for (let face = 0; face < 8; face++) {
    const F = facade(P, face * oct + offset, 0)
    const arc = (u, v, extra = 0) => {
      const a = v * Math.PI * 0.5
      const r = 0.17 + 3.81 * Math.cos(a)
      return F(u * r * Math.tan(oct / 2), 10.61 + 1.88 * Math.sin(a) + extra, r)
    }
    for (let j = 0; j < 16; j++) {
      const n = Math.max(2, Math.round(17 * Math.cos((j * Math.PI) / 32)))
      const a = j / 16,
        b = (j + 1) / 16
      const tile = (l, r, lo, hi, extra, tone) =>
        m.structure.quad(
          arc(l, lo, extra),
          arc(r, lo, extra),
          arc(r, hi, extra),
          arc(l, hi, extra),
          1,
          1,
          tone,
        )
      tile(-1, 1, a, b, 0, close ? [0.128, 0.125, 0.081] : palette[(face + j) % 5])
      if (close)
        for (let i = 0; i < n + 1; i++) {
          const l = Math.max(-1, -1 + (2 * (i - (j % 2) * 0.5)) / n),
            r = Math.min(1, l + (i === 0 && j % 2 ? 1 : 2) / n)
          if (r - l < 0.02) continue
          const tone = palette[Math.floor(hash(i + j * 41 + face * 773) * palette.length)]
          tile(l + 0.064 / n, r - 0.064 / n, a + 0.002, b - 0.002, 0.019, scale(tone, 1.12))
        }
    }
  }
  band(m.aluminum, P, 0.29, 12.445, 12.661, iron, 0, 20)
  band(m.aluminum, P, 0.34, 12.66, 12.723, steel, 0, 20)
}

// Incised bronze plaque above the southern entrance, in two rows.
const glyphs = {
  V: [0, 0, 0.5, 1, 0.5, 1, 1, 0],
  I: [0.5, 0, 0.5, 1],
  S: [1, 0, 0, 0, 0, 0, 0, 0.5, 0, 0.5, 1, 0.5, 1, 0.5, 1, 1, 1, 1, 0, 1],
  T: [0, 0, 1, 0, 0.5, 0, 0.5, 1],
  A: [0, 1, 0.5, 0, 0.5, 0, 1, 1, 0.2, 0.6, 0.8, 0.6],
  H: [0, 0, 0, 1, 1, 0, 1, 1, 0, 0.5, 1, 0.5],
  O: [0, 0, 1, 0, 1, 0, 1, 1, 1, 1, 0, 1, 0, 1, 0, 0],
  U: [0, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 0],
  E: [0, 0, 0, 1, 0, 0, 1, 0, 0, 0.5, 0.8, 0.5, 0, 1, 1, 1],
}
function plaque(m, F) {
  box(m.aluminum, F, -0.419, 0.419, 4.992, 5.346, 0.126, 0.08, [0.074, 0.066, 0.058])
  for (let line of ['VISTA', 'HOUSE']) {
    const y = line === 'VISTA' ? 5.3 : 5.154
    for (let c = 0; c < line.length; c++) {
      const g = glyphs[line[c]]
      for (let j = 0; j < g.length; j += 4) {
        const p = (i) => F((c - 2) * 0.135 + (g[i] - 0.5) * 0.077, y - g[i + 1] * 0.116, 0.139)
        tube(m.aluminum, p(j), p(j + 2), 0.006, bronze)
      }
    }
  }
}

// Slightly varied bevels leave the shadows of recessed joints visible under
// the eaves. Rough-faced blocks contrast with the smooth jambs and lintels.
function block(m, F, left, right, low, high, depth, seed, value) {
  const front = depth + 0.016 + hash(seed + 169) * 0.026
  const light = 0.74 + 0.36 * hash(seed)
  const tone = scale(stone, light * value)
  const rim = (lip, d) => [
    F(left + lip, low + lip, d),
    F(right - lip, low + lip, d),
    F(right - lip, high - lip, d),
    F(left + lip, high - lip, d),
  ]
  const back = rim(0, depth - 0.01),
    top = rim(0.013, front)
  const w = (right - left) / 2.2,
    h = (high - low) / 2.2
  m.sandstone.quad(...top, w, h, tone, hash(seed + 15), hash(seed + 77))
  for (let j = 0; j < 4; j++) {
    const k = (j + 1) % 4
    m.sandstone.quad(
      back[j],
      back[k],
      top[k],
      top[j],
      j % 2 ? h : w,
      0.02,
      scale(tone, j === 2 ? 1.07 : 0.56),
    )
  }
}

function windows(m, P, F, face, upper, close) {
  const sill = upper ? 5.82 : base,
    arch = upper ? 9.1 : 4.87,
    span = upper ? 1.006 : 1.635,
    pier = upper ? 0.081 : 0.131
  const extent = upper ? 4.05 : 6.69
  const wide = Math.tan(oct * 0.5) * extent
  const top = upper ? 10.67 : 6.61
  const curve = (x) => arch - (upper ? 0.25 : 0.447) * (x / span) ** 2
  const door = !upper && face % 2 === 0
  const cut = arch - (upper ? 0.83 : 1.028)
  const mortar = [0.23, 0.216, 0.194]
  const jamb = span * 0.349
  // Structural backing and a dark reveal behind the glass.
  box(m.concreteWall, F, -wide, wide, sill, top, -0.32, -0.48, mortar)
  for (const side of [-1, 1]) {
    const j = side * jamb
    box(m.structure, F, j - pier, j + pier, sill, curve(j) + 0.04, 0.008, -0.286, scale(cap, 1.08))
    const ends = [span * side, wide * side].sort((a, b) => a - b)
    box(m.sandstone, F, ...ends, sill, top, 0, -0.39, stone)
    if (close) {
      const count = upper ? 11 : 13
      const row = ((upper ? 9.46 : 5.41) - sill) / count
      const narrow = [side * (span + 0.09), side * wide].sort((a, b) => a - b)
      for (let n = 0; n < count; n++)
        block(
          m,
          F,
          ...narrow,
          sill + n * row,
          sill + (n + 1) * row,
          0.008,
          face * 19 + n + 81 * side,
          n === 0 ? 0.74 : 1,
        )
    }
  }
  const glassSpans = [
    [-span, -jamb - pier],
    [-jamb + pier, jamb - pier],
    [jamb + pier, span],
  ]
  for (const [i, [x, y]] of glassSpans.entries()) {
    const l = x + 0.033,
      r = y - 0.033,
      entry = i === 1 && door
    const hue = [0.147, 0.183, 0.117]
    box(m.aluminum, F, x, y, sill, cut, -0.119, -0.29, iron)
    const floor = sill + (entry ? 0.055 : upper ? 0.1 : 0.298)
    m.glazing.quad(
      F(l, floor, -0.092),
      F(r, floor, -0.092),
      F(r, cut, -0.092),
      F(l, cut, -0.092),
      1,
      1,
      entry ? [0.057, 0.071, 0.077] : glass,
    )
    if (entry) {
      const t = (l + r) / 2
      box(m.aluminum, F, t - 0.025, t + 0.025, sill, cut, -0.075, -0.129, iron)
      box(m.aluminum, F, l, r, sill, sill + 0.22, -0.068, -0.129, iron)
      box(m.aluminum, F, l, r, cut - 0.14, cut + 0.02, -0.07, -0.132, steel)
      if (close)
        for (const u of [t - 0.064, t + 0.064])
          tube(m.aluminum, F(u, sill + 1.1, -0.044), F(u, sill + 0.81, -0.044), 0.018, bronze)
    }
    // Opalescent stained-glass lights under the radial arch. Straight
    // lead strips turn to chevrons where the panels meet the clear panes.
    const count = upper ? 3 : 5
    for (let k = 0; k < count; k++) {
      const a = l + ((r - l) * k) / count,
        b = l + ((r - l) * (k + 1)) / count,
        c = (a + b) * 0.5
      const h = (u) => curve(u) - 0.05
      const v = scale(hue, 0.91 + 0.49 * hash(k + face * 213 + i * 8))
      const v2 = [v[0] * 1.6, v[1] * 1.21, v[2] * 0.91]
      for (let [p, q, s, t] of [
        [a, c, cut - 0.042, cut + 0.024],
        [c, b, cut + 0.024, cut - 0.042],
      ]) {
        m.structure.quad(
          F(p, s, -0.083),
          F(q, t, -0.083),
          F(q, h(q), -0.083),
          F(p, h(p), -0.083),
          1,
          1,
          k % 3 === 0 ? v2 : v,
        )
        if (close) tube(m.aluminum, F(p, s, -0.069), F(q, t, -0.069), 0.009, iron)
      }
      if (close && k)
        tube(m.aluminum, F(a, entry ? cut - 0.04 : floor, -0.073), F(a, h(a), -0.073), 0.008, iron)
    }
    for (let u of [x, y]) box(m.aluminum, F, u - 0.03, u + 0.03, sill, curve(u), -0.091, -0.31, steel)
  }
  // Dressed voussoirs. Use the same analytic curve for the pane edge,
  // the arch soffit and each radial joint.
  const segments = close ? 19 : 9
  for (let i = 0; i < segments; i++) {
    const x = span * ((i * 2) / segments - 1),
      y = x + (2 * span) / segments
    const foot = arch + (upper ? 0.42 : 0.54)
    const l = x * 1.093,
      r = y * 1.093
    const tone = scale(stone, 0.86 + 0.21 * hash(i + face * 37))
    const front = 0.058
    m.sandstone.quad(
      F(x, curve(x), front),
      F(y, curve(y), front),
      F(r, foot, front),
      F(l, foot, front),
      0.15,
      0.25,
      tone,
      0.13 * i,
    )
    m.concreteWall.quad(
      F(x, curve(x), -0.279),
      F(y, curve(y), -0.279),
      F(y, curve(y), front),
      F(x, curve(x), front),
      1,
      0.13,
      cap,
    )
    m.aluminum.quad(
      F(x, curve(x) - 0.054, -0.049),
      F(y, curve(y) - 0.054, -0.049),
      F(y, curve(y), -0.049),
      F(x, curve(x), -0.049),
      1,
      1,
      iron,
    )
    if (close && i) tube(m.structure, F(x, curve(x), 0.062), F(l, foot, 0.062), 0.006, mortar)
  }
  box(m.sandstone, F, -wide, wide, arch + (upper ? 0.4 : 0.51), top, 0.018, -0.33, stone)
  box(
    m.structure,
    F,
    -wide - 0.015,
    wide + 0.015,
    arch + (upper ? 0.36 : 0.54),
    arch + (upper ? 0.535 : 0.71),
    0.083,
    -0.1,
    scale(cap, 0.91),
  )
  box(m.structure, F, -wide - 0.04, wide + 0.04, top - 0.152, top, 0.079, -0.33, cap)
  // Buttresses deepen towards the ground. The face's right-hand pier
  // wraps the corner as one battered mass shared by its two neighbors.
  const J = facade(P, (face + 0.5) * oct + offset, 0)
  const R = extent / Math.cos(oct / 2)
  const course = upper ? 0.305 : 0.311
  const shift = upper ? 0.17 : 0.33
  const at = (u, h, d) => J(u, h, d + R + shift * (1 - (h - sill) / (top - sill)))
  const lift = top + 0.145
  const rows = close ? Math.ceil((lift - sill) / course) : 2
  for (let i = 0; i < rows; i++) {
    const low = sill + ((lift - sill) * i) / rows,
      high = sill + ((lift - sill) * (i + 1)) / rows
    const side = upper ? 0.362 : 0.432
    const tone = scale(stone, 0.88 + 0.29 * hash(i + face * 117))
    box(m.sandstone, at, -side, side, low, high - 0.008, 0.145, -0.345, tone)
    if (close) block(m, at, -0.22, 0.22, low, high, 0.148, i + face * 117, 0.95)
  }
  box(m.structure, at, -0.458, 0.458, lift - 0.108, lift, 0.229, -0.39, scale(cap, 1.05))
  if (close) {
    const bottom = arch + (upper ? 0.535 : 0.71)
    const edge = wide - 0.275
    for (let j = 0; j < 2; j++) {
      const y = bottom + (j * (top - 0.152 - bottom)) / 2
      const tiles = (upper ? 4 : 6) + j
      for (let i = 0; i < tiles; i++) {
        block(
          m,
          F,
          -edge + (2 * edge * i) / tiles,
          -edge + (2 * edge * (i + 1)) / tiles,
          y,
          y + (top - 0.152 - bottom) / 2,
          0.028,
          face * 41 + j * 13 + i,
          0.94,
        )
      }
    }
  }
  if (close && face % 2 === 0) {
    const x = upper ? -wide + 0.56 : wide - 0.56
    tube(m.aluminum, F(x, sill, 0.117), F(x, top, 0.117), 0.051, iron)
    box(m.aluminum, F, x - 0.094, x + 0.094, top - 0.407, top - 0.169, 0.214, 0.032, steel)
    for (let i = 0; i < 4; i++)
      box(
        m.aluminum,
        F,
        x - 0.068,
        x + 0.068,
        sill + 0.64 + i * 0.95,
        sill + 0.691 + i * 0.95,
        0.18,
        0.024,
        steel,
      )
  }
  if (close && face === 0 && !upper) plaque(m, F)
}

function buildings(m, P, close) {
  for (const upper of [false, true]) {
    const extent = upper ? 4.05 : 6.69
    for (let i = 0; i < 8; i++) {
      const F = facade(P, i * oct + offset, extent)
      windows(m, P, F, i, upper, close)
      const side = extent * Math.tan(oct / 2)
      if (!upper) {
        m.concrete.quad(
          F(-side, 5.87),
          F(side, 5.87),
          F(0, 5.87, -extent),
          F(0, 5.87, -extent),
          2,
          2,
          cap,
        )
        box(m.sandstone, F, -side, side, 5.88, 6.56, -0.18, -0.23, stone)
      }
    }
  }
  dome(m, P, close)
}

function steps(m, P, size, close) {
  const stair = [0.51, 0.488, 0.45],
    lip = [0.295, 0.275, 0.242]
  const run = 0.356
  for (let i = 0; i < 8; i++) {
    const r = size - i * run
    const h = (base * (i + 1)) / 8
    band(m.concrete, P, r, h - base / 8 - (i ? 0.01 : 0.37), h - 0.032, stair, i === 7 ? 0 : r - run, 96)
    band(m.structure, P, r + 0.012, h - 0.032, h, lip, i === 7 ? 0 : r - run, 96)
  }
  const rail = (a, b) => tube(m.aluminum, a, b, 0.031, steel)
  for (let side of [0, Math.PI]) {
    const F = facade(P, side + offset, 0)
    const at = (u, y) => F(side ? 0 : -1.17, base - (u * base) / 8 + y, size - 7 * run + u * run)
    for (let h of [0.57, 0.93]) rail(at(0, h), at(8, h))
    for (let i of [0, 4, 8]) rail(at(i, 0), at(i, 0.93))
  }
  // The accessible entrance on the east side of the stair has a curved
  // rail and raised landing rather than a gap filled with extra planting.
  if (close) {
    const A = (i, h, r) => polar(P, r, h + 0.09 + (1.27 * i) / 20, 0.68 + i * 0.073)
    for (let i = 0; i < 20; i++) {
      for (const r of [size + 0.04, size + 0.73]) {
        rail(A(i, 0.91, r), A(i + 1, 0.91, r))
        if (i % 2 === 0) rail(A(i, 0, r), A(i, 0.91, r))
      }
      m.concrete.quad(
        A(i, 0, size + 0.73),
        A(i + 1, 0, size + 0.73),
        A(i + 1, 0, size - 2.61),
        A(i, 0, size - 2.61),
        0.43,
        1.09,
        lip,
      )
      m.concrete.quad(
        A(i, -1.59, size + 0.73),
        A(i + 1, -1.59, size + 0.73),
        A(i + 1, 0, size + 0.73),
        A(i, 0, size + 0.73),
        0.37,
        0.5,
        stair,
      )
    }
  }
}

// One pair of tangent arcades surrounds the elevated parking circle.
function terrace(m, P, clearance, lower) {
  // Hold the apron just below the active road. Fine concentric strips
  // let roadbed() lower only affected cells on sloping fallback maps.
  const pavement = new Batch()
  const pavementTone = [0.34, 0.34, 0.349]
  for (let r = 9.4; r < 22; r += 1)
    band(pavement, P, r + 0.97, -0.22, -0.097, pavementTone, r - 0.03, 96)
  lower(pavement.p)
  m.asphalt = pavement
  // Stall dividers are outside the service roadway on the 2024 orthophoto.
  for (let i = 0; i < 23; i++) {
    const angle = 1.276 + i * 0.163
    if (Math.abs(angle - Math.PI) < 0.17 || Math.abs(angle - 1.8) < 0.14) continue
    const R = facade(P, angle, 20.7)
    const [x, , z] = R(0, 0, -0.8)
    if (clearance.point(x, z, undefined, 0.32)) continue
    m.structure.quad(
      R(-0.045, -0.081, -0.9),
      R(0.045, -0.081, -0.9),
      R(-0.415, -0.081, 1.37),
      R(-0.505, -0.081, 1.37),
      1,
      1,
      [0.59, 0.588, 0.545],
    )
  }
  const top = [0.4, 0.376, 0.343],
    dark = [0.303, 0.378, 0.443],
    r = 22.4
  for (let i = 0; i < 80; i++) {
    const a = (tau * i) / 80
    const pos = (h, d, t) => polar(P, r + d, h, a + (t * tau) / 80)
    // The entry throat comes up from the south.
    if (i < 8 || i > 71) continue
    const [x, , z] = pos(0, 0, 0.5)
    if (clearance.point(x, z, undefined, 1.34)) continue
    for (let j = 0; j < 7; j++) {
      const l = j / 7,
        b = (j + 1) / 7
      const h = (t) => 0.24 + 0.393 * Math.sin(t * Math.PI)
      const B = (side, t, y) => pos(y, side, t * 0.65 + 0.175)
      for (const side of [-0.21, 0.21])
        m.sandstone.quad(
          B(side, l, h(l)),
          B(side, b, h(b)),
          B(side, b, 0.845),
          B(side, l, 0.845),
          0.12,
          0.39,
          dark,
        )
      m.sandstone.quad(
        B(-0.21, l, h(l)),
        B(-0.21, b, h(b)),
        B(0.21, b, h(b)),
        B(0.21, l, h(l)),
        0.12,
        0.14,
        dark,
      )
    }
    for (let [l, h, b, t, d, mat, col] of [
      [0, 1, -6.7, 0.24, 0.21, m.sandstone, dark],
      [0, 0.176, 0.24, 0.847, 0.21, m.sandstone, dark],
      [0.824, 1, 0.24, 0.847, 0.21, m.sandstone, dark],
      [0, 1, 0.844, 0.98, 0.246, m.structure, top],
    ]) {
      const A = (u, y) => pos(y, -d, u),
        B = (u, y) => pos(y, d, u)
      mat.quad(A(l, b), A(h, b), A(h, t), A(l, t), 0.57, 0.4, col)
      mat.quad(B(h, b), B(l, b), B(l, t), B(h, t), 0.57, 0.4, col)
      mat.quad(A(l, t), A(h, t), B(h, t), B(l, t), 0.57, 0.17, col)
      mat.quad(A(l, b), A(l, t), B(l, t), B(l, b), 0.17, 0.37, col)
      mat.quad(A(h, t), A(h, b), B(h, b), B(h, t), 0.17, 0.37, col)
    }
  }
}

export function vistaHouse(group, city, p, skip, clearance, lower) {
  if (!city.project) return
  const [x, z] = city.project(lat, lon)
  const d = Math.hypot(p.x - x, p.z - z)
  if (d > 505) return
  const y = city.ground(x, z)
  if (!Number.isFinite(y)) return
  const P = (u, h, v) => [x + u, y + h, z + v]
  const clear = (r) =>
    !clearance.intersects({
      base: 0,
      height: 14,
      outline: Array.from({ length: 32 }, (_, i) => {
        const [a, , b] = polar(P, r, 0, (tau * i) / 32)
        return [a, b]
      }),
    })
  if (!clear(8)) return
  const m = Object.fromEntries(
    ['structure', 'sandstone', 'glazing', 'concrete', 'concreteWall', 'aluminum'].map((k) => [
      k,
      new Batch(),
    ]),
  )
  const size = [13.32, 12.84, 11.95, 10.95].find((r) => clear(r + 0.84))
  if (!size) return
  const close = d < 260
  buildings(m, P, close)
  steps(m, P, size, close)
  terrace(m, P, clearance, lower)
  const taken = new Set(skip)
  for (const b of city.buildings) {
    if (
      b.id === 'w145892556' ||
      (b.outline?.length && b.outline.every(([a, b]) => Math.hypot(a - x, b - z) < 10))
    )
      taken.add(b.id)
  }
  for (const [id, parts] of Object.entries(m)) parts.draw(group, id, id !== 'glazing')
  return { skip: taken, x, z }
}
