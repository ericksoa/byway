// Surveyed civic spaces in Carmel. Local coordinates are east/up/south,
// or right/up/out on a wall. See docs/field/carmel-district.md.
import { Batch } from './batch.js'
import { box, stem, letters, hash, turn, mix, scale } from './peninsula-mesh.js'
import field from '../data/districts/carmel-district.json' with { type: 'json' }

const ivory = [0.91, 0.886, 0.782],
  claret = [0.368, 0.109, 0.075],
  cream = [0.814, 0.743, 0.58],
  plaster = [0.852, 0.797, 0.655],
  cap = [0.702, 0.56, 0.35]
const copper = [0.458, 0.172, 0.086],
  tile = [0.512, 0.201, 0.096],
  oak = [0.264, 0.119, 0.044]
const dark = [0.044, 0.032, 0.016],
  metal = [0.054, 0.067, 0.074],
  blue = [0.019, 0.164, 0.28]
const gold = [0.906, 0.677, 0.241],
  silver = [0.59, 0.576, 0.528]
const truss = [0.195, 0.092, 0.031],
  sage = [0.103, 0.186, 0.067]
const face = (P, u, d, a) => {
  const cos = Math.cos(a),
    sin = Math.sin(a)
  return (x, h, z) => P(u + cos * x - sin * z, h, d + sin * x + cos * z)
}
function tri(m, a, b, c, tone) {
  for (const p of [a, b, c]) m.vertex(p, p[0] / 3, p[2] / 3, tone)
}

// Each changing radius is a separate course, including the narrow returns
// under the ledges. UVs and tones remain continuous around every ring.
function lathe(m, axis, levels, tone, sides = 18) {
  const point = (j, [r, h]) =>
    axis(r * Math.cos((turn * j) / sides), h, r * Math.sin((turn * j) / sides))
  for (let k = 1; k < levels.length; k++) {
    const a = levels[k - 1],
      b = levels[k]
    for (let j = 0; j < sides; j++)
      m.quad(
        point(j, a),
        point(j, b),
        point(j + 1, b),
        point(j + 1, a),
        0.13,
        0.26,
        scale(tone, 0.94 + 0.06 * hash(k + j)),
      )
  }
}

// A pitch on either side of a surveyed ridge. Ridges and the half-round
// clay barrel ends cast real shadows beyond the plastered end walls.
function tileRoof(m, P, left, right, front, back, eave, ridge, wall = cream, x = (left + right) / 2) {
  const end = (d) => [P(left, eave, d), P(right, eave, d), P(x, ridge, d)]
  for (const z of [front, back]) tri(m.structure, ...end(z), wall)
  for (const sign of [-1, 1]) {
    const half = sign < 0 ? x - left : right - x
    const q = (r, z, h = 0) => P(x + sign * (half + 0.42) * r, ridge - (ridge - eave + 0.17) * r + h, z)
    const f = front + 0.34,
      b = back - 0.34
    m.structure.quad(q(0, f), q(1, f), q(1, b), q(0, b), 1, 1, tile)
    const n = Math.ceil((f - b) / 0.212)
    for (let i = 0; i < n; i++) {
      const z = f + ((b - f) * (i + 0.5)) / n
      const color = scale(tile, 0.77 + 0.37 * hash(i + 0.54 * left))
      const r = (f - b) / (n * 2)
      m.structure.quad(q(0.01, z - r), q(0.01, z, 0.079), q(1, z, 0.079), q(1, z - r), 1, 1, color)
      m.structure.quad(
        q(0.01, z, 0.079),
        q(0.01, z + r),
        q(1, z + r),
        q(1, z, 0.079),
        1,
        1,
        scale(color, 0.92),
      )
      if (i % 3 === 0) stem(m.structure, q(0.862, z, -0.15), q(1.005, z, -0.15), 0.073, 0.077, truss, 5)
    }
    stem(m.structure, q(1, f), q(1, b), 0.104, 0.115, oak, 7)
  }
  stem(
    m.structure,
    P(x, ridge + 0.08, front + 0.42),
    P(x, ridge + 0.08, back - 0.42),
    0.124,
    0.124,
    scale(tile, 1.25),
    7,
  )
}
function cross(m, P, x, h, z, r) {
  const arm = (u, v) => P(x + u * r, h + v * r, z)
  stem(m, arm(0, 0), arm(0, 1), 0.035, 0.025, metal, 7)
  stem(m, arm(-0.35, 0.706), arm(0.35, 0.706), 0.028, 0.028, metal, 7)
}

// Open stone belfry. Four pierced spandrels share corner posts. The bell
// and its yoke are visible through the arch from either road approach.
function tower(m, P, x, d, w, eave, high, big) {
  const r = w * 0.5,
    u = big ? 0.603 : 0.571,
    base = 8.52
  const start = base + 0.61,
    top = eave - 0.66,
    spring = top - u
  const C = face(P, x, d, 0)
  const shell = m.structure
  box(m.structure, C, -r, r, -2.26, base, r, -r, cream)
  for (const [level, size, thick, col] of [
    [base - 0.13, 0.19, 0.22, cap],
    [base + 0.1, 0.1, 0.15, plaster],
    [eave - 0.17, 0.09, 0.11, cream],
    [eave - 0.06, 0.17, 0.195, cap],
  ]) {
    box(shell, C, -r - size, r + size, level, level + thick, r + size, -r - size, col)
  }
  for (let j = 0; j < 4; j++) {
    const B = face(C, 0, 0, (j * turn) / 4)
    for (const s of [-1, 1]) {
      const l = s > 0 ? u : -r,
        R = s > 0 ? r : -u
      box(m.structure, B, l, R, base + 0.16, eave - 0.061, r, r - 0.39, cream)
      box(shell, B, l - 0.037, R + 0.037, spring - 0.084, spring + 0.012, r + 0.057, r - 0.15, cap)
    }
    box(shell, B, -u, u, base + 0.16, start, r, r - 0.45, cream)
    for (let i = 0; i < 17; i++) {
      const a = (Math.PI * i) / 17,
        b = (Math.PI * (i + 1)) / 17
      const point = (angle, radius, z) =>
        B(Math.cos(angle) * radius, spring + Math.sin(angle) * radius, z)
      const lintel = (angle) => B(Math.cos(angle) * u, eave - 0.06, r)
      shell.quad(point(a, u, r), point(b, u, r), lintel(b), lintel(a), 1, 1, cream)
      shell.quad(
        point(a, u, r),
        point(a, u, r - 0.39),
        point(b, u, r - 0.39),
        point(b, u, r),
        1,
        1,
        scale(cap, 0.72),
      )
      shell.quad(
        point(a, u, r + 0.018),
        point(b, u, r + 0.018),
        point(b, u + 0.118, r + 0.018),
        point(a, u + 0.118, r + 0.018),
        1,
        1,
        scale(cream, 0.8 + 0.22 * hash(i)),
      )
    }
  }
  const pivot = spring - 0.16
  // Set a dark recess behind the bells, as seen through the front arch.
  box(shell, C, -r + 0.36, r - 0.36, start, top, -r + 0.43, -r + 0.36, [0.018, 0.016, 0.012])
  box(shell, C, -r, r, pivot, pivot + 0.14, 0.089, -0.089, dark)
  lathe(
    m.trim,
    C,
    [
      [0.12, pivot],
      [0.216, pivot - 0.14],
      [0.239, pivot - 0.51],
      [0.334, pivot - 0.676],
      [0.356, pivot - 0.736],
      [0.298, pivot - 0.771],
      [0.09, pivot - 0.61],
    ],
    [0.283, 0.214, 0.102],
  )
  stem(shell, C(0, pivot, 0), C(0, pivot - 0.93, 0), 0.04, 0.071, dark)
  if (big) {
    const rise = high - eave
    box(shell, C, -r * 0.79, r * 0.79, eave + 0.08, eave + 0.65, r * 0.79, -r * 0.79, plaster)
    const rows = [
      [1.76, 0.59],
      [1.74, 0.72],
      [1.62, 1.17],
      [1.43, 1.71],
      [1.08, 2.26],
      [0.64, 2.69],
      [0.55, 2.74],
      [0.55, 2.92],
      [0.37, 2.98],
      [0.33, 3.24],
      [0.17, 3.39],
      [0.15, 3.52],
    ]
    lathe(
      shell,
      C,
      rows.map(([r, y]) => [r, eave + (rise * y) / 3.52]),
      plaster,
      36,
    )
    for (let q of [-1, 1])
      for (let t of [-1, 1]) {
        const F = face(C, q * (r - 0.172), t * (r - 0.172), 0)
        lathe(
          shell,
          F,
          [
            [0.22, eave + 0.04],
            [0.22, eave + 0.32],
            [0.13, eave + 0.4],
            [0.18, eave + 0.64],
            [0.032, eave + 1.01],
          ],
          cap,
          7,
        )
      }
  } else {
    box(shell, C, -r + 0.31, r - 0.31, eave + 0.13, eave + 0.79, r - 0.31, 0.31 - r, plaster)
    lathe(
      shell,
      C,
      [
        [0.398, eave + 0.79],
        [0.246, eave + 1.03],
        [0.071, high],
      ],
      cap,
      8,
    )
  }
  cross(shell, C, 0, high, 0, big ? 1.175 : 0.81)
}

function portal(m, P) {
  const s = m.structure,
    x = 7.25,
    w = 1.54,
    h = 2.94
  box(s, P, x - w, x + w, -0.026, h, 0.198, 0.054, dark)
  for (let i = 0; i < 12; i++) {
    const l = x - w + (i * w) / 6
    box(s, P, l + 0.011, l + w / 6 - 0.015, 0.021, h, 0.231, 0.19, scale(oak, 0.62 + 0.36 * hash(i)))
  }
  for (let i = 0; i < 4; i++) {
    const a = x - w + i * w * 0.5
    for (let j = 0; j < 3; j++) {
      const y = 0.22 + j * 0.86
      box(s, P, a, a + 0.07, y, y + 0.842, 0.291, 0.211, truss)
      for (const sign of [-1, 1])
        stem(
          s,
          P(a + 0.39, y + 0.04, 0.268),
          P(a + 0.37 + sign * 0.31, y + 0.45, 0.266),
          0.036,
          0.036,
          cap,
          5,
        )
    }
  }
  for (const y of [0.13, 1.015, 1.89, 2.79]) box(s, P, x - w, x + w, y, y + 0.086, 0.293, 0.226, oak)
  for (const sign of [-1, 1]) {
    const a = x + sign * 1.956
    box(s, P, a - 0.21, a + 0.21, -0.39, 4.74, 0.418, 0.163, cap)
    for (const y of [0.21, 2.84, 4.36, 4.58])
      box(s, P, a - 0.279, a + 0.279, y, y + 0.119, 0.481, 0.138, cream)
  }
  for (let j = 0; j < 30; j++) {
    const arch = (k, r, z) =>
      P(x + r * Math.cos((k * Math.PI) / 30), h + r * Math.sin((k * Math.PI) / 30), z)
    tri(s, P(x, h, 0.236), arch(j, w, 0.236), arch(j + 1, w, 0.236), oak)
    for (const r of [w, w + 0.111, w + 0.217])
      stem(s, arch(j, r, 0.32), arch(j + 1, r, 0.32), 0.051, 0.056, cream)
  }
  box(s, P, x - 2.39, x + 2.39, 4.72, 4.93, 0.522, 0.114, cap)
  box(s, P, x - 2.53, x + 2.53, 4.93, 5.052, 0.62, 0.109, cream)
  for (let i = 0; i < 9; i++)
    box(s, P, x - 2.19 + i * 0.5, x - 1.83 + i * 0.5, 5.11, 5.31, 0.399, 0.182, cap)
  // Quatrefoil with four long points, almond-colored trim and deeply
  // shaded reveal. The petals sit inside the arched front gable.
  const petal = (j, size, z) => {
    const a = (j * turn) / 96
    const r =
      (0.94 + 0.642 * Math.pow(Math.abs(Math.cos(2 * a)), 10) + 0.234 * Math.sin(2 * a) ** 2) * size
    return P(x + r * Math.cos(a), 7.32 + r * Math.sin(a), z)
  }
  for (let j = 0; j < 96; j++) {
    tri(s, P(x, 7.32, 0.209), petal(j, 0.78, 0.209), petal(j + 1, 0.78, 0.209), dark)
    s.quad(
      petal(j, 0.78, 0.21),
      petal(j + 1, 0.78, 0.21),
      petal(j + 1, 1.062, 0.37),
      petal(j, 1.062, 0.37),
      1,
      1,
      cap,
    )
    stem(s, petal(j, 1.064, 0.382), petal(j + 1, 1.064, 0.382), 0.071, 0.072, plaster, 5)
  }
  for (let j = 0; j < 34; j++) {
    const top = (i, d) =>
      P(x + 3.66 * Math.cos((i * Math.PI) / 34), 7.77 + 3.68 * Math.sin((i * Math.PI) / 34), d)
    tri(s, P(x, 7.77, 0.151), top(j, 0.151), top(j + 1, 0.151), cream)
    stem(s, top(j, 0.28), top(j + 1, 0.28), 0.126, 0.126, cap, 6)
  }
  for (const [y, w] of [
    [11.31, 0.94],
    [11.57, 0.76],
    [11.84, 0.52],
  ])
    box(s, P, x - w, x + w, y, y + 0.247, 0.35, -0.396, cream)
  lathe(
    s,
    face(P, x, 0, 0),
    [
      [0.42, 12.061],
      [0.389, 12.28],
      [0.27, 12.451],
      [0.022, 12.525],
    ],
    plaster,
    12,
  )
}

function church(m, P) {
  box(m.structure, P, 0.19, 14.63, -2.38, 8.18, 0.105, -48.92, cream)
  box(m.structure, P, 14.62, 22.21, -2.36, 4.85, -30.48, -48.94, cream)
  tileRoof(m, P, 0.16, 14.63, -0.365, -49.12, 8.17, 10.92)
  m.structure.quad(
    P(14.6, 8.18, -30.5),
    P(14.6, 8.18, -49.12),
    P(22.44, 4.87, -49.12),
    P(22.44, 4.87, -30.5),
    1,
    1,
    tile,
  )
  const upper = field.mission.returns
  tower(m, P, 0.68, -2.86, 4.975, 12.21, upper.belfry.top - upper.front.medianGround, true)
  tower(m, P, 13.07, -0.49, 3.17, 11.87, 13.442, false)
  portal(m, P)
  // Deep reveals, stone courses and iron grilles along the cemetery side.
  const side = face(P, 14.64, 0, -Math.PI / 2)
  for (const x of [10.6, 19.72, 26.2]) {
    box(m.structure, side, x - 0.48, x + 0.48, 4.29, 6.18, 0.047, -0.04, dark)
    for (let i = -2; i <= 2; i++)
      stem(
        m.structure,
        side(x + i * 0.183, 4.28, 0.071),
        side(x + i * 0.183, 6.18, 0.071),
        0.017,
        0.017,
        metal,
        4,
      )
    box(m.structure, side, x - 0.641, x + 0.641, 4.16, 4.31, 0.16, -0.11, cap)
  }
  for (let i = 0; i < 9; i++)
    box(
      m.structure,
      side,
      i * 3.12 + 0.12,
      i * 3.12 + 3.22,
      -0.89,
      0.34,
      0.082,
      -0.09,
      scale(cap, 0.61 + 0.23 * hash(i)),
    )
}

function fountain(m, P, r) {
  const stone = [0.546, 0.495, 0.366]
  lathe(
    m.structure,
    P,
    [
      [r, 0.015],
      [r, 0.364],
      [0.92 * r, 0.436],
      [0.84 * r, 0.436],
      [0.84 * r, 0.307],
      [0.012, 0.307],
    ],
    stone,
    24,
  )
  lathe(
    m.structure,
    P,
    [
      [0.51, 0.32],
      [0.31, 0.648],
      [0.17, 1.04],
      [0.62, 1.18],
      [0.68, 1.28],
      [0.13, 1.31],
      [0.11, 1.69],
      [0.25, 1.76],
      [0.028, 1.81],
    ],
    cap,
  )
  lathe(
    m.trim,
    P,
    [
      [0.13, 0.374],
      [r * 0.84, 0.374],
    ],
    [0.08, 0.247, 0.226],
    24,
  )
}
function rose(m, P, w, h) {
  // Low, tangled foliage with small flowers above the leaf line.
  hedge(m, P, w * 1.92, h, 0.52)
  for (let j = 0; j < 23; j++) {
    const a = j * 2.4,
      t = hash(j + 0.87)
    const u = Math.sin(a) * w * 0.78,
      z = Math.cos(a) * w * 0.57,
      y = h * (0.52 + 0.45 * t)
    const top = P(u, y, z)
    const size = 0.047 + 0.05 * t
    for (let k = 0; k < 5; k++) {
      const petal = (d) => P(u + size * Math.cos(d), y + size * 0.65 * Math.sin(d), z + 0.044)
      tri(
        m.structure,
        top,
        petal((k * turn) / 5),
        petal(((k + 1) * turn) / 5),
        scale([0.456, 0.031, 0.047], 0.61 + 0.55 * hash(j + k)),
      )
    }
  }
}
function palm(m, base, h) {
  const trunk = face(base, 0, 0, 0)
  stem(m.bark, trunk(0, -0.64, 0), trunk(0.18, h, 0), 0.223, 0.154, [1.32, 1.49, 1.46], 8)
  for (let j = 0; j < 28; j++) {
    const a = j * 2.397,
      r = 1.015 + 1.071 * hash(j)
    const F = face(trunk, 0.18, 0, a)
    const q = (t) => F(r * t, h + 1.07 * Math.sin(t * 2.49) - t * t * (0.21 + 2.4 * hash(j + 4)), 0)
    for (let k = 0; k < 3; k++) {
      const l = k / 3,
        u = (k + 1) / 3
      stem(m.structure, q(l), q(u), 0.044, 0.026, sage, 4)
      for (let i = 0; i < 6; i++) {
        const f = l + i / 18
        const a = q(f),
          b = q(f + 0.08)
        const x = q(f + 0.143),
          d = 0.26 * Math.sin((f + 0.01) * Math.PI)
        m.structure.quad(
          a,
          b,
          [x[0] + d * Math.sin(j * 2.397), x[1] - 0.48, x[2] - d * Math.cos(j * 2.397)],
          [x[0] - d * Math.sin(j * 2.397), x[1] - 0.48, x[2] + d * Math.cos(j * 2.397)],
          1,
          1,
          scale(sage, 0.57 + 0.54 * hash(j + i)),
        )
      }
    }
  }
}

function mission(m, F, build) {
  const site = field.mission.osm
  const angle = -2.0059
  if (build(site.basilica)) {
    const P = face(F, -3.69, -2.65, angle)
    church(m, P)
    for (const [x, z, h] of [
      [2.97, 10.89, 7.14],
      [3.72, 12.68, 5.29],
    ])
      palm(m, face(P, x, z, 0), h)
    rose(m, face(P, 3.52, 2.4, 0), 1.31, 2.3)
    liveOak(m, face(P, 19.45, 13.72, 0), 9.39, 4.75, 0.318)
    hedge(m, face(P, 12, 2, 0.1), 3.14, 0.89, 31)
    box(m.concrete, P, 2.73, 18.14, -0.65, 0.109, 16.62, 0.18, [1.72, 1.71, 1.52])
    for (let i = 0; i < 5; i++)
      box(m.structure, P, 2.81, 15.66, 0.106, 0.128, 2.9 + i * 3.2, 2.79 + i * 3.2, copper)
    box(m.structure, P, 7.13, 7.32, 0.09, 0.133, 16.66, 0.15, tile)
    fountain(m, face(F, ...site.plaza, 0), 1.8)
  }
  if (build(site.bethlehem)) {
    const P = face(F, -18.56, 4.74, angle)
    box(m.structure, P, -2.35, 2.35, -1.56, 6.04, 5.11, -5.11, plaster)
    tileRoof(m, P, -2.35, 2.35, 5.11, -5.11, 6.04, 7.46)
  }
  // The museum and chapels stand on individually mapped footprints.
  // Their ridges follow the long faces, across the slope of the court.
  for (const [id, u, v, a, w, len, b, h] of [
    [site.downie, -8.2, -32.9, angle, 9.67, 14.51, 4.44, 6.09],
    [site.museum, 22.16, -11.96, angle, 9.74, 54.13, 5.23, 6.77],
    [site.sacrament, 53.62, -5.21, -0.617, 12.98, 22.33, 4.23, 6.09],
  ]) {
    const bldg = build(id)
    if (!bldg) continue
    const P = face(F, u, v, a)
    box(m.structure, P, -w / 2, w / 2, -2.1, b, len / 2, -len / 2, plaster)
    tileRoof(m, P, -w / 2, w / 2, len / 2, -len / 2, b, h)
    for (const side of [-1, 1]) {
      const B = face(P, (side * w) / 2, 0, (-side * Math.PI) / 2)
      const count = Math.floor(len / 4.45)
      for (let j = 0; j < count; j++) {
        const x = ((j + 0.5) / count - 0.5) * len
        box(m.structure, B, x - 0.562, x + 0.562, 1.42, 3.02, 0.044, -0.075, dark)
        for (let i = -2; i <= 2; i++)
          stem(
            m.structure,
            B(x + i * 0.214, 1.39, 0.074),
            B(x + i * 0.214, 3.06, 0.074),
            0.021,
            0.019,
            oak,
            5,
          )
        for (const y of [1.34, 3.02])
          box(m.structure, B, x - 0.66, x + 0.66, y, y + 0.095, 0.157, -0.07, oak)
      }
    }
  }
  if (!build(site.cloister)) return
  fountain(m, face(F, ...site.garden, 0), 2.16)
  for (const [a, b, w, h] of [
    [[-43.11, 13.58], [4.85, 96.65], 13.38, 5.54],
    [[2.16, 82.63], [83.47, 29.17], 12.84, 5.33],
    [[61.27, 3.65], [81.55, 31.69], 11.23, 5.68],
    [[80.53, 34.93], [99.48, 20.86], 13.59, 5.62],
  ]) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1]
    const P = face(F, a[0], a[1], Math.atan2(-dx, dz))
    const length = Math.hypot(dx, dz)
    box(m.structure, P, -w * 0.28, w / 2, -2.7, 3.56, length, 0, plaster)
    tileRoof(m, P, -w * 0.5, w * 0.5, length, 0, 3.56, h)
    const n = Math.round(length / 3.55)
    for (let i = 0; i <= n; i++) {
      const d = (i * length) / n
      box(m.structure, P, -w * 0.481, -w * 0.481 + 0.269, -1.43, 3.65, d + 0.119, d - 0.119, truss)
      if (i < n) box(m.structure, P, -w * 0.47, -w * 0.29, -1.36, 0.31, d + length / n, d, cap)
    }
    box(m.structure, P, -w * 0.49, -w * 0.442, 3.17, 3.55, length + 0.12, -0.12, oak)
  }
}

function windowArc(m, P, x, w, b, head, rise, count) {
  const r = w / 2
  const q = (a) => P(x + Math.cos(a) * r, head + Math.sin(a) * rise, 0.107)
  const foot = (a) => P(x + Math.cos(a) * r, b, 0.107)
  const g = m.glazing
  for (let j = 0; j < 28; j++) {
    const a = (Math.PI * j) / 28,
      t = (Math.PI * (j + 1)) / 28
    const tint = [0.067, 0.137, 0.178]
    for (const [angle, cap] of [
      [a, false],
      [t, false],
      [t, true],
      [t, true],
      [a, true],
      [a, false],
    ]) {
      const v = (1 + Math.cos(angle)) / 2
      g.vertex(
        cap ? q(angle) : foot(angle),
        v + 6,
        2 + (cap ? (head - b + rise * Math.sin(angle)) / (head + rise - b) : 0),
        tint,
      )
    }
    stem(m.structure, q(a), q(t), 0.061, 0.061, blue, 6)
  }
  for (let i = 0; i <= count; i++) {
    const u = (2 * i) / count - 1
    stem(
      m.structure,
      P(x + r * u, b, 0.132),
      P(x + r * u, head + rise * Math.sqrt(1 - u * u), 0.132),
      0.031,
      0.031,
      blue,
      5,
    )
  }
  for (let j = 0; j < 6; j++) {
    const y = b + (j * (head - b + rise)) / 6
    const span = y < head ? r : r * Math.sqrt(1 - ((y - head) / rise) ** 2)
    stem(m.structure, P(x - span, y, 0.151), P(x + span, y, 0.151), 0.032, 0.032, blue, 6)
  }
}
function bench(m, P) {
  const timber = [0.412, 0.315, 0.194]
  for (let x of [-0.68, 0.68]) {
    for (const d of [-0.142, 0.166])
      box(m.structure, P, x - 0.036, x + 0.036, -0.34, 0.425, d + 0.04, d - 0.04, metal)
    stem(m.structure, P(x, 0.18, -0.131), P(x, 0.996, -0.284), 0.035, 0.035, metal)
  }
  for (let i = 0; i < 4; i++) {
    box(m.structure, P, -0.897, 0.897, 0.408, 0.462, 0.245 - 0.118 * i, 0.141 - 0.118 * i, timber)
    box(
      m.structure,
      P,
      -0.897,
      0.897,
      0.588 + 0.107 * i,
      0.679 + 0.107 * i,
      -0.186 - 0.024 * i,
      -0.232 - 0.024 * i,
      timber,
    )
  }
}
function flag(m, P, h) {
  const pole = m.structure
  stem(pole, P(0, -1.36, 0), P(0, h, 0), 0.064, 0.034, silver, 8)
  lathe(
    pole,
    P,
    [
      [0.031, h],
      [0.078, h + 0.065],
      [0.027, h + 0.122],
    ],
    gold,
    7,
  )
  const corner = (i, j) =>
    P(
      0.038 + i * 0.217,
      h - 0.28 - j * 0.101 - (0.28 * i) / 12 + 0.071 * Math.sin(i * 0.65),
      0.175 * Math.sin(i * 0.78 + j * 0.03),
    )
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 13; j++) {
      const col = i < 5 && j < 7 ? [0.027, 0.039, 0.112] : j % 2 ? ivory : [0.532, 0.029, 0.034]
      pole.quad(corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1), 0.25, 0.25, col)
    }
}
function agave(m, P, s, k) {
  for (let j = 0; j < 21; j++) {
    const a = k + j * 2.399,
      n = 1 - j / 22
    const L = face(P, 0, 0, a)
    const b = L(0, 0, 0),
      r = L(0.27 * s * n, 0.34 * s, 0.109 * s),
      l = L(0.27 * s * n, 0.34 * s, -0.109 * s),
      t = L(s * n, s * (1.03 - 0.67 * n), 0)
    const tone = scale([0.135, 0.269, 0.11], 0.71 + 0.55 * hash(k + j))
    tri(m.structure, b, r, l, tone)
    tri(m.structure, r, l, t, scale(tone, 1.16))
    stem(m.structure, r, t, 0.018, 0.004, scale([0.546, 0.645, 0.311], 0.97), 4)
  }
}

// Interleaved evergreen hedge cards under the shade of the live oaks.
function hedge(m, P, w, h, s) {
  for (let i = 0; i < w * 8; i++) {
    const u = w * (hash(i + s) - 0.5),
      v = 0.76 * (hash(23 * i + s) - 0.5),
      y = h * (0.77 + 0.27 * hash(i + 8))
    const a = 2.4 * i,
      r = 0.56 * h
    const q = (k, t) => P(u + k * r * Math.cos(a), t * y, v + k * r * Math.sin(a))
    m.broadleaf.quad(
      q(-1, -0.2),
      q(1, -0.2),
      q(1, 1.19),
      q(-1, 1.19),
      0.248,
      0.082,
      scale([0.436, 0.602, 0.34], 0.77 + 0.42 * hash(i)),
      0.001,
      0.419,
    )
  }
}
function library(m, F, clear, ground) {
  // The reading room is the south-facing gable with the tall blue window.
  // The shorter west wing on Lincoln carries an outside timber gallery.
  const P = face(F, -33.36, -24.43, -0.011)
  box(m.structure, P, -5.091, 4.916, -3.2, 5.71, 0, -29.73, plaster)
  tileRoof(m, P, -5.091, 4.916, 0.079, -29.73, 5.71, 7.72, plaster, 0.99)
  windowArc(m, P, -0.49, 3.52, 0.86, 3.91, 1.52, 6)
  const W = face(P, -5.091, 0, Math.PI / 2)
  for (const x of [-4.25, -10.05]) windowArc(m, W, x, 2.94, 0.68, 3.72, 1.43, 6)
  const wing = face(F, -49.18, -45.24, Math.PI / 2)
  box(m.structure, wing, -8.79, 8.85, -3.98, 4.72, 0.05, -11.36, plaster)
  tileRoof(m, wing, -8.79, 8.85, 0.095, -11.46, 4.72, 6.61, plaster)
  for (const B of [wing, face(wing, 8.85, 0, -Math.PI / 2)]) {
    const w = B === wing ? 8.34 : 5.53
    const mid = B === wing ? 0 : 5.56
    box(m.structure, B, mid - w, mid + w, 1.06, 1.31, 1.36, 0.04, blue)
    for (let n = 0; n <= 4; n++) {
      const u = mid - w + (2 * w * n) / 4
      box(m.structure, B, u - 0.072, u + 0.072, -1.26, 4.49, 1.19, 1.05, oak)
      if (n < 4) {
        const x = u + w * 0.25
        box(m.structure, B, x - 0.69, x + 0.69, 1.95, 3.67, 0.164, 0.05, dark)
        for (let j = -1; j <= 1; j++)
          box(
            m.structure,
            B,
            x + j * 0.41 - 0.024,
            x + j * 0.41 + 0.024,
            1.92,
            3.72,
            0.182,
            0.144,
            plaster,
          )
      }
    }
    for (let n = 0; n <= w * 11; n++) {
      const x = mid - w + n * 0.18
      box(m.structure, B, x - 0.021, x + 0.021, 1.27, 2.37, 1.17, 1.115, cream)
    }
    box(m.structure, B, mid - w, mid + w, 2.36, 2.44, 1.24, 1.078, truss)
  }
  const door = face(F, -40.41, -32.62, 0)
  box(m.structure, door, -1.59, 1.69, -2.6, 3.3, 0, -4.01, cream)
  tileRoof(m, door, -1.67, 1.79, 1.29, -3.95, 3.26, 4.22)
  windowArc(m, door, 0.1, 1.63, -0.12, 1.87, 0.81, 2)
  for (const x of [-1.48, 1.47])
    box(m.structure, door, x - 0.11, x + 0.11, -0.65, 3.41, 1.17, 0.92, claret)
  // Split the garden stair around two sloping stone landings. Rails,
  // treads, bench legs and the sign share the same entrance datum.
  const landing = (j) => 0.292 - 0.127 * Math.min(3, j) - 0.146 * Math.max(0, j - 12)
  const walk = (x, h, z) => door(x - 0.266 * (z - 1), h, z)
  for (let j = 0; j < 18; j++) {
    const level = Math.max(ground(-40.41 - 0.242 * j, -31.25 + j * 0.91) + 0.058, landing(j))
    box(m.sandstone, walk, -1.48, 1.48, -3.21, level, 1.92 + 0.91 * j, 1 + 0.91 * j, [1.14, 1.13, 1.09])
    if (j % 3 === 0) {
      for (const x of [-1.28, 1.28]) {
        const a = walk(x, 0.91 + landing(j), 1.08 + j * 0.91)
        stem(m.structure, walk(x, -0.74 + landing(j), 1.08 + j * 0.91), a, 0.038, 0.038, metal)
        stem(m.structure, a, walk(x, 0.91 + landing(j + 3), 3.81 + j * 0.91), 0.041, 0.041, metal)
      }
    }
  }
  for (const q of [-1, 1]) bench(m, face(F, -41.92 + q * 2.74, -27.1, (q * Math.PI) / 2))
  flag(m, face(F, -44.1, -28.1, 0), 5.79)
  const bed = (u, v) => {
    const y = ground(u, v) - 0.11
    return (x, h, z) => F(u + x, h + y, v + z)
  }
  // The reading room is approached through a planted stone garden.
  liveOak(m, bed(-39.31, -24.84), 5.37, 1.68, 7.19)
  liveOak(m, bed(-29.43, -20.14), 8.14, 2.4, 1.87)
  for (let i = 0; i < 54; i++) {
    const x = -48.79 + 18.62 * hash(i + 0.98),
      z = -26.61 + 11.46 * hash(i + 7)
    if (Math.abs(x + 40.41 + 0.266 * (z + 31.62)) < 1.76 || (x > -38.4 && z < -24.2)) continue
    const C = bed(x, z)
    agave(m, C, 0.32 + 0.52 * hash(i + 3.21), i)
    if (i % 9 === 1) rose(m, C, 0.39, 0.43)
  }
  for (let i = 0; i < 17; i++) {
    const c = bed(-37.86 + i * 0.57, -23.74)
    hedge(m, c, 0.83, 1.04, i * 2.33)
  }
  hedge(m, bed(-45.81, -26.73), 5.69, 1.66, 53.77)
  hedge(m, bed(-47.91, -18.36), 1.89, 1.06, 6.22)
  const Q = face(F, -38.84, -21.48, -0.18)
  const sign = (u, h, v) => Q(u, h + 0.841, v)
  if (clear(sign(0, 0, 0), 0.65)) {
    for (const x of [-0.79, 0.79])
      box(m.structure, sign, x - 0.078, x + 0.078, -2.66, -0.091, 0.011, -0.13, oak)
    box(m.structure, sign, -1.118, 1.118, -0.61, 0.18, 0.097, -0.086, [0.176, 0.108, 0.063])
    letters(m.structure, sign, 'HARRISON MEMORIAL', 0, -0.044, 0.102, 1.94, 0.146, gold)
    letters(m.structure, sign, 'LIBRARY', 0, -0.51, 0.103, 1.877, 0.376, gold)
  }
  for (const [x, z, h] of [
    [-35.51, -18.44, 0.82],
    [-37.99, -18.58, 1.26],
    [-40.2, -21.08, 0.71],
    [-46.7, -19.86, 1.23],
    [-36.24, -20.73, 0.74],
  ]) {
    const T = face(F, x, z, 0)
    agave(m, (u, y, v) => T(u, y + ground(x, z) - 0.194, v), h, x)
  }
}

// The live oaks are low spreading forks with several independent crowns.
// Tree positions are canopy observations, distinct from surveyed trunks.
function liveOak(m, P, h, r, seed) {
  const wood = [1.074, 0.97, 0.829]
  const limb = (a, b, r, t) => stem(m.bark, mix(a, b, -0.045), mix(a, b, 1.08), r, t, wood, 6)
  const knot = P(0.3, h * 0.193, -0.23)
  limb(P(0, -1.41, 0), knot, h * 0.031, h * 0.024)
  for (let i = 0; i < 10; i++) {
    const s = i * 2.4 + seed,
      x = Math.sin(s),
      z = Math.cos(s),
      d = r * (0.99 - 0.041 * i + 0.128 * hash(i + seed))
    const shoulder = P(
      x * d * 0.421 + 0.84 * z * hash(i + 3.88),
      h * (0.18 + 0.032 * i + 0.155 * hash(s)),
      z * d * 0.39 - 0.51 * x * hash(i),
    )
    const tip = P(x * d, h * (0.43 + 0.038 * i + 0.105 * hash(s)), z * d)
    limb(knot, shoulder, h * 0.013, h * 0.011)
    const elbow = mix(shoulder, tip, 0.56)
    elbow[0] += z * d * 0.23
    elbow[1] += (hash(s * 17) - 0.5) * 1.17
    elbow[2] -= x * d * 0.17
    limb(shoulder, elbow, h * 0.011, h * 0.0084)
    limb(elbow, tip, h * 0.0094, h * 0.0053)
    for (let j = 0; j < 7; j++) {
      const phi = s + 2.4 * j,
        w = r * (0.39 + 0.34 * hash(s + j))
      const q = [tip[0] + Math.sin(phi) * w * 0.68, tip[1] + w * 0.3, tip[2] + Math.cos(phi) * w * 0.68]
      limb(mix(elbow, tip, 0.59), q, 0.068, 0.024)
      for (let t = 0; t < 2; t++) {
        const a = phi + t * 1.57
        const leaf = (side, level) => [
          q[0] + side * w * Math.cos(a),
          q[1] + level * w * 0.72,
          q[2] + side * w * Math.sin(a),
        ]
        m.broadleaf.quad(
          leaf(-1, -0.63),
          leaf(1, -0.63),
          leaf(1, 0.94),
          leaf(-1, 0.94),
          0.248,
          0.081,
          scale([0.57, 0.693, 0.58], 0.61 + 0.49 * hash(phi)),
          0.001,
          0.419,
        )
      }
    }
  }
}
function park(m, origin, ground, clear) {
  const [x, z] = origin
  const at = (u, v) => [x + u, ground(x + u, z + v), z + v]
  const F = (u, v) => {
    const [a, b, c] = at(u, v)
    return (q, y, d) => [a + q, b + y, c + d]
  }
  const data = field.park.osm
  const [ne, se, sw] = data.outline
  for (let i = Math.ceil(sw[0]); i < Math.floor(se[0]); i += 2)
    for (let j = Math.ceil(ne[1]); j < Math.floor(sw[1]); j += 2) {
      const A = [at(i, j), at(i, j + 2), at(i + 2, j + 2), at(i + 2, j)]
      if (!clear(A[0], 0.93)) continue
      for (const k of [0, 1, 2, 2, 3, 0]) {
        const [u, h, v] = A[k]
        m.earth.vertex(
          [
            u,
            h -
              0.16 -
              0.18 *
                Math.max(
                  0,
                  1 -
                    Math.min(
                      Math.abs(u - x + 39),
                      Math.abs(u - x - 26),
                      Math.abs(v - z + 19),
                      Math.abs(v - z - 22),
                    ),
                ),
            v,
          ],
          u / 6,
          v / 6,
          scale([0.21, 0.48, 0.161], 0.91 + 0.11 * hash(k + i)),
        )
      }
    }
  for (const line of Object.values(data.paths))
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1],
        q = line[i]
      const dx = q[0] - p[0],
        dz = q[1] - p[1],
        length = Math.hypot(dx, dz)
      if (length < 0.1) continue
      const n = Math.ceil(length / 1.4)
      const sample = (k, s) => {
        const u = p[0] + (dx * k) / n + (s * 0.8 * dz) / length
        const v = p[1] + (dz * k) / n - (s * 0.8 * dx) / length
        const a = at(u, v)
        a[1] -= 0.123
        return a
      }
      for (let k = 0; k < n; k++) {
        const pts = [sample(k, -1), sample(k, 1), sample(k + 1, 1), sample(k + 1, -1)]
        if (pts.every((a) => clear(a, 0.09)))
          m.concrete.quad(...pts, 0.54, length / n / 3, [1.38, 1.318, 1.173])
      }
    }
  const trees = [
    [-32.81, 10.83, 23.8, 6.29],
    [23, 5, 17.9, 5.24],
    [20, 17, 14.9, 4.19],
    [-22, 12, 12.7, 7.3],
    [-16, 16, 10.72, 5.13],
    [-18, -16, 11.8, 4.76],
    [2, -15, 11.67, 5.81],
    [9, -11, 10.6, 4.19],
  ]
  for (const [u, v, h, r] of trees) {
    if (clear(at(u, v), 2.81)) liveOak(m, F(u, v), h, r, u + v)
  }
  flag(m, F(-21.22, 0.88), 12.16)
  liveOak(m, F(-19.2, 2.84), 6.92, 4.1, 2.772)
  for (let i = 0; i < 7; i++) hedge(m, F(-38.21 + i * 0.62, -0.65 - i * 0.89), 2.3, 0.9, i * 0.21)
  for (let i = 0; i < 9; i++) {
    hedge(m, F(-22.4 + i * 2.19, -1.37 - 0.15 * i), 2.25, 0.94, i + 0.72)
    if (i < 6) hedge(m, F(-35.96 + 1.25 * i, -10.14 - 0.38 * i), 1.56, 0.92, i * 2)
    hedge(m, F(11.24 + 1.59 * i, -5.61), 1.72, 0.91, i * 1.7)
  }
  for (let i = 0; i < 76; i++) {
    const x = -38 + 63 * hash(i),
      z = i % 2 ? -17 + 4 * hash(i + 11) : 19.54 + 1.13 * hash(i + 9)
    if (z > 18 && x > -19 && x < 16) continue
    const c = F(x, z)
    agave(m, (a, b, d) => c(a, b - 0.219, d), 0.46 + 0.33 * hash(i * 37), i * 0.68)
    if (i % 4 === 0) rose(m, c, 0.41, 0.52)
  }
  for (const [u, v, a] of [
    [-31, -0.2, -0.67],
    [15.9, 11, 0.43],
    [4, -12.72, 0.2],
    [-20.5, 3, -0.72],
  ])
    bench(m, face(F(u, v), 0, 0, a))
  // Bronze memorial plaques and boulders among the shrubs. Exact
  // inscriptions and names are omitted where the detail can't be resolved.
  for (const [u, v, a] of [
    [-33.6, -11.86, -1.24],
    [-34.4, -5.72, -1.31],
    [16.14, 8.19, 0.99],
    [-23.65, -10.16, -0.53],
  ]) {
    const b = face(F(u, v), 0, 0, a)
    lathe(
      m.sandstone,
      b,
      [
        [0.704, -0.391],
        [0.711, 0.618],
        [0.606, 1.029],
        [0.367, 1.246],
        [0.012, 1.28],
      ],
      [1.5, 1.381, 1.2],
      7,
    )
    box(m.trim, b, -0.312, 0.312, 0.241, 0.928, 0.735, 0.36, [0.155, 0.106, 0.051])
    box(m.structure, b, -0.274, 0.274, 0.297, 0.894, 0.741, 0.719, [0.042, 0.062, 0.044])
    rose(m, face(b, 0.78, -0.27, 0.3), 0.41, 0.74)
  }
}

export function carmelDistrict(group, city, p, skip, clearance) {
  if (!city?.project || !city.ground) return
  const center = (site) => city.project(...site.origin)
  const near = ([x, z], r) => Math.hypot(p.x - x, p.z - z) < r
  const basilica = center(field.mission),
    reading = center(field.library),
    square = center(field.park)
  if (!near(basilica, 546) && !near(reading, 432) && !near(square, 428)) return
  const m = Object.fromEntries(
    ['earth', 'structure', 'sandstone', 'glazing', 'bark', 'broadleaf', 'trim', 'concrete'].map((k) => [
      k,
      new Batch(),
    ]),
  )
  const kinds = {},
    taken = new Set(skip)
  const clear = ([x, y, z], r) => Number.isFinite(y) && !clearance.point(x, z, y, r, 16)
  const build = (id) => {
    const footprint = city.buildings?.find((b) => b.id === id)
    if (!footprint || footprint.survey || taken.has(id) || clearance.intersects(footprint)) return
    taken.add(id)
    return footprint
  }
  const openings = []
  if (near(basilica, 546)) {
    const [x, z] = basilica,
      y = city.ground(x - 3.77, z - 11.58)
    if (Number.isFinite(y)) {
      const F = (u, h, v) => [x + u, y + h, z + v]
      mission(m, F, build)
      if (!skip?.has(field.mission.osm.basilica) && taken.has(field.mission.osm.basilica)) {
        kinds.carmelMission = 1
        openings.push([x - 13, x + 35, z - 42, z + 5])
      }
    }
  }
  if (near(reading, 432)) {
    const [x, z] = reading,
      y = city.ground(x - 34, z - 23)
    if (Number.isFinite(y) && build(field.library.osm.building)) {
      library(
        m,
        (u, h, v) => [x + u, y + h, z + v],
        clear,
        (u, v) => city.ground(x + u, z + v) - y,
      )
      kinds.harrisonLibrary = 1
      openings.push([x - 49, x - 27, z - 38, z - 14])
    }
  }
  if (near(square, 428)) {
    const [x, z] = square
    if (clear([x, city.ground(x, z), z], 6)) {
      park(m, square, city.ground, clear)
      kinds.devendorfPark = 1
      openings.push([x - 39, x + 26, z - 19, z + 22])
    }
  }
  for (const [k, v] of Object.entries(m))
    v.draw(group, k, k !== 'glazing' && k !== 'concrete' && k !== 'earth')
  return {
    skip: taken,
    kinds,
    open: (x, z) => openings.some(([l, r, n, s]) => x >= l && x <= r && z >= n && z <= s),
  }
}
