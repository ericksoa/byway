// Whalers Cabin, Point Lobos. See docs/field/point-lobos.md for the measured
// roof section, access limitations and photos. All distances are metres.
import { Batch } from './batch.js'
import { cypress } from './pebble-beach.js'
import { box, hash, scale, stem, turn } from './peninsula-mesh.js'

const bright = [0.79, 0.762, 0.68],
  soot = [0.033, 0.029, 0.026],
  silver = [0.375, 0.339, 0.302]
const rust = [0.233, 0.113, 0.053],
  shade = [0.119, 0.091, 0.065]
const W = 11.67,
  D = 4.25,
  eave = 2.84,
  crown = 3.87
const tone = (i) =>
  scale(
    [0.42 + 0.05 * hash(i + 5), 0.367 + 0.033 * hash(i + 8), 0.25 + 0.032 * hash(i + 17)],
    0.65 + 0.85 * hash(i),
  )

function sash(m, F, x, short) {
  const l = x - 0.408,
    r = x + 0.408,
    b = short ? 1.44 : 0.862,
    t = 2.213
  box(m.structure, F, l - 0.099, r + 0.099, b - 0.083, t + 0.097, 0.071, 0.009, tone(x + 88))
  box(m.structure, F, l - 0.052, r + 0.052, b - 0.044, t + 0.041, 0.081, 0.022, soot)
  const rows = short ? 2 : 4
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < 3; i++) {
      const u = l + ((r - l) * i) / 3,
        v = u + (r - l) / 3
      const s = b + ((t - b) * j) / rows,
        h = s + (t - b) / rows
      const hue = scale([0.182, 0.195, 0.203], 0.57 + hash(x + 7 * i + 13 * j) * 0.65)
      m.glazing.quad(F(u, s, 0.087), F(v, s, 0.087), F(v, h, 0.087), F(u, h, 0.087), 1, 1, hue)
    }
  for (let i = 0; i <= 3; i++) {
    const u = l + ((r - l) * i) / 3,
      w = i === 0 || i === 3 ? 0.025 : 0.011
    box(m.structure, F, u - w, u + w, b - 0.02, t + 0.024, 0.116, 0.08, bright)
  }
  for (let j = 0; j <= rows; j++) {
    const y = b + ((t - b) * j) / rows,
      w = j === 0 || j === rows || j === 2 ? 0.024 : 0.013
    box(m.structure, F, l, r, y - w, y + w, 0.12, 0.08, bright)
  }
  box(m.structure, F, l - 0.141, r + 0.141, b - 0.091, b - 0.043, 0.16, 0.017, scale(bright, 0.58))
}

function shed(m, P, detail) {
  const rear = (x, y, z = 0) => P(W - x, y, -D - z)
  const left = (x, y, z = 0) => P(-z, y, x - D),
    right = (x, y, z = 0) => P(W + z, y, -x)
  for (const [index, F] of [P, rear, left, right].entries()) {
    const w = index < 2 ? W : D,
      n = Math.round(w / 0.232)
    box(m.structure, F, 0, w, -1.23, 0.414, 0.018, -0.136, [0.58, 0.482, 0.335])
    box(m.structure, F, 0, w, 0.413, eave, -0.026, -0.179, shade)
    if (index > 1)
      m.structure.quad(F(0, eave), F(w, eave), F(w * 0.5, crown), F(w * 0.5, crown), 1, 1, shade)
    for (let j = 0; j < n; j++) {
      const seed = index * 67 + j
      const l = (j * w) / n,
        r = ((j + 1) * w) / n - 0.005
      const top = eave + (index > 1 ? (crown - eave) * (1 - Math.abs((2 * j) / n - 1)) : 0)
      const d = 0.01 + 0.015 * hash(seed + 3)
      const col = tone(seed)
      box(m.structure, F, l, r, 0.417, top, d, -0.032, col)
      const face = d + 0.001
      m.bark.quad(
        F(l, 0.417, face),
        F(r, 0.417, face),
        F(r, top, face),
        F(l, top, face),
        0.19,
        0.815,
        scale([1.96, 1.59, 1.75], 0.728 + 0.67 * hash(seed)),
        hash(seed + 31),
        hash(seed + 50),
      )
      // A sun-bleached vertical grain, seams and nail heads along the skirting.
      if (detail && index !== 1) {
        for (let k = 0; k < 5; k++) {
          const u = l + 0.02 + hash(seed * 43 + k + 9) * (r - l - 0.035)
          const low = 0.42 + (top - 0.84) * hash(seed * 31 + k)
          const high = Math.min(top, low + 0.179 + 1.57 * hash(seed * 17 + k))
          const gap = 0.002 + 0.009 * hash(k + seed * 11)
          m.structure.quad(
            F(u, low, d + 0.002),
            F(u + gap, low, d + 0.002),
            F(u + gap * 0.45, high, d + 0.002),
            F(u, high, d + 0.002),
            0.01,
            0.25,
            scale(col, k % 2 ? 0.42 : 1.81),
          )
        }
        for (const y of [0.525, eave - 0.128]) {
          const u = l + 0.05
          m.structure.quad(
            F(u, y, d + 0.004),
            F(u + 0.018, y, d + 0.004),
            F(u + 0.018, y + 0.021, d + 0.004),
            F(u, y + 0.021, d + 0.004),
            1,
            1,
            soot,
          )
        }
      }
    }
  }
  for (const [x, small] of [
    [1.384, true],
    [3.752, false],
    [7.646, false],
    [10.386, true],
  ])
    sash(m, P, x, small)
  sash(m, right, D * 0.53, true)
  box(m.structure, P, 5.034, 6.462, 0.36, 2.265, 0.083, 0.014, shade)
  for (let i = 0; i < 6; i++)
    box(m.structure, P, 5.077 + i * 0.222, 5.294 + i * 0.222, 0.378, 2.197, 0.094, 0.073, tone(265 + i))
  box(m.structure, P, 5.051, 6.427, 2.143, 2.294, 0.114, 0.066, silver)
  for (let i = 0; i < 2; i++)
    box(m.structure, P, 6.264, 6.51, 1.024 + i * 0.613, 1.065 + i * 0.613, 0.138, 0.081, rust)
  for (const side of [-1, 1]) {
    // Staggered courses of wooden shakes. Keep the two pitched surfaces
    // beneath them so the fine cracks never expose the inside of the cabin.
    const roof = (x, u, h = 0) => P(x, crown - (crown - eave) * u + h, -D * 0.5 + side * u * D * 0.5)
    const tile = (a, b, l, r, h, color) =>
      m.structure.quad(
        roof(l, a, h),
        roof(r, a, h),
        roof(r, b, h - 0.011),
        roof(l, b, h - 0.011),
        (r - l) / 2,
        0.142,
        color,
      )
    tile(0, 1.05, -0.059, W + 0.059, 0.005, soot)
    for (let j = 0; j < 5; j++) {
      const n = detail ? 53 : 10
      for (let i = -1; i < n; i++) {
        const left = ((i + 0.5 * (j % 2)) * (W + 0.12)) / n - 0.06
        const right = left + (W + 0.12) / n - 0.005
        if (right <= -0.06 || left >= W + 0.06) continue
        tile(
          0.21 * j,
          0.21 * (j + 1) - 0.003,
          Math.max(left, -0.06),
          Math.min(right, W + 0.06),
          0.048,
          [0.412, 0.315, 0.22].map((t) => t * (0.68 + 0.63 * hash(29 * j + 7 * i + side))),
        )
      }
    }
  }
  box(
    m.structure,
    P,
    -0.094,
    W + 0.094,
    crown + 0.024,
    crown + 0.107,
    -D * 0.5 + 0.079,
    -D * 0.5 - 0.079,
    scale(silver, 1.62),
  )
  for (const [x, b, t, r, color] of [
    [1.006, 3.015, 4.046, 0.122, [0.557, 0.584, 0.586]],
    [1.006, 3.333, 3.433, 0.139, rust],
    [1.006, 3.94, 4.085, 0.136, soot],
  ])
    stem(m.aluminum, P(x, b, -1.3), P(x, t, -1.3), r, r, color, 13)
}

function exhibits(m, P) {
  // The pale whale bones on the door and the low grouping to its right.
  const bone = scale(bright, 0.94)
  for (let i = 0; i < 11; i++) {
    const x = 8.35 + 0.109 * i,
      v = 0.57 + hash(i * 31) * 0.39
    const r = 0.115 + 0.05 * hash(i * 27),
      y = 0.215 + 0.075 * Math.cos(i)
    stem(
      m.structure,
      P(x, y - 0.058, v - 0.085),
      P(x + 0.08, y + 0.012, v + 0.083),
      r,
      r * 0.79,
      scale(bone, 0.74 + hash(i) * 0.25),
      7,
    )
    stem(m.structure, P(x, y, v), P(x - 0.071, y + 0.174, v + 0.135), r * 0.62, 0.035, bone, 6)
  }
  for (let i = 0; i < 8; i++) {
    const pt = (j) => P(4.546 + j * 0.071, 1.792 - 0.088 * Math.sin((j * Math.PI) / 8), 0.196)
    stem(m.structure, pt(i), pt(i + 1), 0.027, 0.023, bone, 6)
    const x = 4.546 + i * 0.071,
      y = 1.974 + 0.072 * Math.sin(((i + 0.5) * Math.PI) / 8)
    stem(m.structure, P(x, 1.93, 0.194), P(x, y, 0.2), 0.048, 0.036, bone, 6)
  }
  // Two offset entry stones, a small marker, and the dark plate at the door.
  for (let i = 0; i < 3; i++)
    box(
      m.concrete,
      P,
      5.074 + i * 0.063,
      6.475 - i * 0.063,
      -0.62,
      0.363 - 0.105 * i,
      0.697 + i * 0.546,
      0.022 + i * 0.539,
      scale(silver, 3.11),
    )
  box(m.structure, P, 6.864, 7.289, -0.34, 0.528, 1.239, 0.973, [0.412, 0.355, 0.284])
  box(m.aluminum, P, 6.903, 7.253, 0.12, 0.427, 1.254, 1.179, [0.113, 0.085, 0.068])
  for (let i = 0; i < 13; i++)
    box(
      m.aluminum,
      P,
      6.951,
      7.21,
      0.159 + 0.017 * i,
      0.16 + 0.017 * i,
      1.256,
      1.249,
      [0.442, 0.365, 0.227],
    )
}

export function pointLobos(urban, city, p, skip, clearance) {
  if (!city?.project) return
  const [x, z] = city.project(36.5189916, -121.940398)
  if (Math.hypot(x - p.x, z - p.z) > 390) return
  // Rotate the OSM facade by the measured ridge slope. The near corner then
  // moves 0.18 m and the far one about 1.6 m toward the visitor road.
  const pose = (u, v) => {
    const a = u - 0.12 * v,
      b = v + 0.18 + 0.12 * u
    return [x - 0.699793 * a + 0.714346 * b, z - 0.714346 * a - 0.699793 * b]
  }
  const outline = [
    [0, 0],
    [W, 0],
    [W, -D],
    [0, -D],
  ].map(([a, b]) => pose(a, b))
  if (clearance.intersects({ outline, base: 0, height: 4.2 })) return
  const ground = city.ground(...pose(5.6, 0.38))
  if (!Number.isFinite(ground)) return
  const P = (u, h, v = 0) => {
    const [a, b] = pose(u, v)
    return [a, ground + h, b]
  }
  const m = Object.fromEntries(
    ['structure', 'concrete', 'glazing', 'aluminum', 'canopies', 'boughs', 'bark'].map((k) => [
      k,
      new Batch(),
    ]),
  )
  shed(m, P, Math.hypot(x - p.x, z - p.z) < 147)
  const ahead = (u, v, r) => {
    const [a, b] = pose(u, v),
      y = city.ground(a, b)
    return Number.isFinite(y) && !clearance.point(a, b, y, r) ? [a, y, b] : null
  }
  if (ahead(6, 1.75, 0.87)) exhibits(m, P)
  let count = 0
  for (const [u, v, h] of [
    [13.11, -2, 14.6],
    [-1.64, -3.7, 12.2],
    [7, -12, 20.1],
    [14, -16, 18.7],
    [-11, -17, 16.8],
    [21, -7.3, 15.05],
    [-12, -4, 14.3],
  ]) {
    const at = ahead(u, v, 2.1)
    if (at) {
      cypress(m, at, h, hash(u + v * 7))
      count++
    }
  }
  // Broken tree litter and short granite markers in the unpaved apron.
  for (let i = 0; i < 28; i++)
    for (let j = 0; j < 8; j++) {
      const x = -1.63 + i * 0.54,
        z = -0.56 + j * 0.478
      const corners = [
        [x, z],
        [x + 0.54, z],
        [x + 0.54, z + 0.478],
        [x, z + 0.478],
      ].map(([u, v]) => {
        const a = ahead(u, v, 0.17)
        if (!a) return
        const edge = Math.min(u + 1.63, 13.49 - u, v + 0.56, 3.264 - v)
        const fade = Math.max(0, 1 - edge / 0.92)
        a[1] -= 0.09 + 0.63 * fade + 0.04 * hash(3 * u + v)
        return a
      })
      if (corners.every(Boolean)) {
        const ring = corners
        m.concrete.quad(
          ...ring,
          0.27,
          0.239,
          scale([0.93, 0.685, 0.46], 0.955 + 0.09 * hash(i * 19 + j)),
          i * 0.27,
          j * 0.239,
        )
      }
    }
  for (let i = 0; i < 20; i++) {
    if (i % 3 === 1) continue
    const u = i * 0.795 - 1.8 + 0.29 * hash(i * 13),
      v = 2.42 + 0.348 * hash(i * 28)
    if (Math.abs(u - 5.81) < 1.11) continue
    const F = ahead(u, v, 0.47)
    if (!F) continue
    const r = 0.147 + hash(i * 8 + 13) * 0.138
    F[1] -= 0.14 + 0.53 * Math.max(0, (v - 2.35) / 0.92)
    const side = (j, h, s) => [
      F[0] + Math.cos((j * turn) / 6 + i) * s * r * (0.99 + 0.58 * hash(i * 41 + (j % 6))),
      F[1] + h * r * (0.6 + 0.57 * hash(i * 31 + (j % 6))),
      F[2] + Math.sin((j * turn) / 6 + i) * s * r,
    ]
    for (let j = 0; j < 6; j++) {
      const tone = scale([1.635, 1.501, 1.21], 0.8 + 0.5 * hash(i * 11 + j))
      const a = side(j, 0.48, 0.74),
        b = side(j + 1, 0.48, 0.74)
      m.concrete.quad(side(j, -2.96, 1.43), side(j + 1, -2.96, 1.43), b, a, 0.25, 0.25, tone)
      m.concrete.quad(a, b, side(0, 0.67, 0), side(0, 0.67, 0), 0.21, 0.23, tone)
    }
  }
  // Small plants grow along the sill, below the windows in the 2026 view.
  for (const u of [1.28, 1.84, 2.36, 3.19, 4.69, 6.587, 9.85]) {
    if (!ahead(u, 0.41, 0.51)) continue
    for (let n = 0; n < 8; n++) {
      const a = (n * turn) / 8
      const root = P(u, 0.05, 0.41)
      const tip = P(u + Math.cos(a) * 0.177, 0.22 + 0.28 * hash(u * n + 7), 0.41 + Math.sin(a) * 0.13)
      stem(m.structure, root, tip, 0.012, 0.005, shade, 4)
      for (let j = 0; j < 2; j++) {
        const q = 0.089 * (j ? 1 : -1)
        const f = (d, h) => [tip[0] + q * d, tip[1] + h, tip[2] + q * d * 0.41]
        m.structure.quad(
          tip,
          f(0.53, 0.068),
          f(1, 0.095),
          f(0.7, 0.017),
          0.15,
          0.12,
          scale([0.106, 0.129, 0.044], 0.7 + 0.63 * hash(u * n + j)),
        )
      }
    }
  }
  for (const [k, b] of Object.entries(m)) b.draw(urban, k, k !== 'glazing')
  const taken = new Set(skip)
  for (const b of city.buildings || [])
    if (
      b.id === 'w214418282' ||
      (b.outline?.length && b.outline.every(([a, b]) => Math.hypot(a - x, b - z) < 14))
    )
      taken.add(b.id)
  const trees = city.trees?.filter((t) => !t.inferred || Math.hypot(t.x - x, t.z - z) > 21)
  return { skip: taken, kinds: { whalersCabin: 1, lobosCypress: count }, trees }
}
