// Measured frontage lengths on the north and south sides of Ocean Avenue.
// Local x increases to a viewer's right, depth projects toward the street.
// Photos, survey assumptions and uncertainties are in the field notes.
import { CatmullRomCurve3, Vector3 } from 'three'
import { Batch, polygon } from './batch.js'
import { box, hash, letters, mix, scale, stem, turn } from './peninsula-mesh.js'

const cream = [0.85, 0.773, 0.619],
  ivory = [0.88, 0.826, 0.72],
  ochre = [0.55, 0.423, 0.284]
const claret = [0.383, 0.091, 0.057],
  redwood = [0.295, 0.106, 0.061],
  dark = [0.031, 0.024, 0.019],
  brass = [0.86, 0.512, 0.132]
const slate = [0.71, 0.58, 0.48],
  glass = [0.102, 0.167, 0.19]
function shell(m, footprint, floor, top, tone) {
  const ring = footprint.outline
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i],
      [u, v] = ring[(i + 1) % ring.length]
    const y = floor - 4,
      t = floor + top
    m.paintedPlaster.quad(
      [x, y, z],
      [u, y, v],
      [u, t, v],
      [x, t, z],
      Math.hypot(u - x, v - z) / 3,
      (t - y) / 3,
      tone,
    )
  }
  polygon(m.roof, ring, floor + top, [0.29, 0.262, 0.218])
}
function pane(m, P, l, r, b, t, d, trim, cols = 1, rows = 1, shop = false) {
  const w = r - l,
    h = t - b
  box(m.structure, P, l - 0.063, r + 0.063, b - 0.067, t + 0.067, d, d - 0.086, trim)
  const v = (x, y) => P(x, y, d + 0.012)
  const frame = shop ? [0.095, 0.117, w / h / 10] : glass
  m.glazing.quad(
    v(l, b),
    v(r, b),
    v(r, t),
    v(l, t),
    1,
    1,
    frame,
    2 * Math.floor(12 * hash(l + b)),
    shop === true ? 10 : shop || 2,
  )
  for (let i = 1; i < cols; i++) {
    const x = l + (i * w) / cols
    box(m.structure, P, x - 0.019, x + 0.019, b, t, d + 0.042, d, trim)
  }
  for (let i = 1; i < rows; i++) {
    const y = b + (i * h) / rows
    box(m.structure, P, l, r, y - 0.018, y + 0.018, d + 0.043, d, trim)
  }
  box(m.structure, P, l - 0.087, r + 0.087, b - 0.09, b - 0.031, d + 0.074, d - 0.024, trim)
}

function gable(m, P, x, w, low, high, depth, tone) {
  const a = P(x - w / 2, low, 0.05),
    b = P(x + w / 2, low, 0.05),
    c = P(x, high, 0.05)
  for (const p of [a, b, c]) m.structure.vertex(p, 0, 0, tone)
  for (let dir of [-1, 1]) {
    const roof = (u, z) => P(x + dir * u * w * 0.535, high + 0.09 - u * (high - low + 0.31), z)
    m.roofSlates.quad(
      roof(0, 0.35),
      roof(1, 0.35),
      roof(1, -depth),
      roof(0, -depth),
      w * 0.19,
      depth / 3,
      slate,
    )
    for (const h of [0.22, 0.34])
      stem(m.structure, roof(0, h), roof(1, h), 0.115, 0.115, scale(tone, 0.89), 6)
  }
}

function flower(m, P, x, h, d, w) {
  const red = [0.39, 0.12, 0.055],
    leaf = [0.052, 0.178, 0.042]
  box(m.structure, P, x, x + w, h, h + 0.33, d + 0.31, d, red)
  for (let j = 0; j < 3; j++)
    box(
      m.structure,
      P,
      x - 0.02,
      x + w + 0.02,
      h + 0.112 * j,
      h + 0.112 * j + 0.089,
      d + 0.344,
      d + 0.29,
      scale(red, 1 + 0.19 * j),
    )
  for (let i = 0; i < 13 * w; i++) {
    const u = x + hash(i + 0.78) * w,
      j = h + 0.4 + 0.28 * hash(41 * i)
    const a = P(u, h + 0.3, d + 0.16),
      b = P(u + 0.26 * (hash(i) - 0.5), j, d + 0.34)
    stem(m.structure, a, b, 0.058, 0.088, scale(leaf, 0.73 + hash(i + 7)), 5)
    if (i % 3 === 0)
      stem(m.structure, b, P(u, j + 0.072, d + 0.31), 0.045, 0.013, i % 2 ? ivory : claret, 5)
  }
}

// The bakery's hanging pretzel has two interlocking loops and a sign
// ribbon on each side. The hanging arm and scrolls are visible in profile.
function pretzel(m, P) {
  const board = (u, h, v) => P(6.22 + v, 2.96 + h, 1.11 - u)
  const frame = m.structure
  const darkIron = [0.035, 0.026, 0.018]
  stem(frame, board(1.04, 0.57, 0), board(-0.79, 0.57, 0), 0.029, 0.031, darkIron, 9)
  for (let n of [-1, 1]) {
    let prev = board(n * 0.51, 0.57, 0)
    for (let j = 0; j <= 19; j++) {
      const a = (turn * j) / 19,
        r = 0.107 - (0.079 * j) / 19
      const point = board(n * (0.51 + 0.23 * Math.sin(a)), 0.677 - r * Math.cos(a), 0)
      stem(frame, prev, point, 0.015, 0.015, darkIron, 5)
      prev = point
    }
    stem(frame, board(n * 0.29, 0.57, 0), board(n * 0.29, 0.36, 0), 0.018, 0.018, darkIron, 6)
  }
  const loop = new CatmullRomCurve3(
    [
      [-0.41, -0.32, 0.027],
      [0.11, 0.07, 0.049],
      [0.32, 0.273, 0.02],
      [0.558, 0.204, 0],
      [0.61, -0.05, 0],
      [0.29, -0.317, 0],
      [0, -0.381, -0.018],
      [-0.29, -0.317, 0],
      [-0.61, -0.05, 0],
      [-0.558, 0.204, 0],
      [-0.32, 0.273, 0],
      [-0.11, 0.07, -0.064],
      [0.41, -0.32, -0.066],
    ].map((v) => new Vector3(...v)),
  )
  const line = loop.getPoints(67).map((v) => board(v.x, v.y, v.z))
  for (let i = 1; i < line.length; i++)
    stem(frame, line[i - 1], line[i], 0.119, 0.119, [0.485, 0.106, 0.024], 10)
  for (let n of [-1, 1]) {
    const face = (u, h, v) => board(n * u, h, n * v)
    for (const [a, b, label] of [
      [-0.738, -0.102, 'CARMEL'],
      [0.102, 0.738, 'BAKERY'],
    ]) {
      box(frame, face, a, b, -0.146, 0.026, 0.188, 0.142, brass)
      letters(frame, face, label, (a + b) * 0.5, -0.118, 0.192, b - a - 0.042, 0.125, dark)
    }
    box(frame, face, -0.26, 0.26, -0.458, -0.36, 0.14, 0.1, brass)
    letters(frame, face, 'EST. 1899', 0, -0.438, 0.144, 0.415, 0.061, dark)
    for (let j = 2; j < line.length; j += 3) {
      const v = loop.getPoint(j / 68),
        p = board(v.x, v.y, v.z + n * 0.116)
      stem(frame, p, [p[0] + 0.008, p[1] + 0.007, p[2] + 0.007], 0.011, 0.007, cream, 5)
    }
  }
}

function bakery(m, P) {
  const wood = [0.54, 0.403, 0.281]
  const frame = m.structure
  box(frame, P, -0.023, 7.15, -0.4, 0.68, 0.074, -0.1, ochre)
  box(frame, P, 0.41, 1.36, 0.04, 2.51, 0.119, 0.001, claret)
  pane(m, P, 0.5, 1.28, 0.89, 2.39, 0.135, claret, 3, 3)
  pane(m, P, 1.67, 2.89, 0.2, 2.51, 0.141, dark, 1, 1, 14)
  pane(m, P, 3.06, 6.69, 0.58, 2.51, 0.14, wood, 3, 1, 14)
  // Splayed bay windows, a narrow strip of red siding and the cornice.
  for (let x of [1.95, 5.15]) {
    for (let i = 0; i < 3; i++) {
      const points = [
        [-0.82, 0],
        [-0.52, 0.55],
        [0.52, 0.55],
        [0.82, 0],
      ]
      const [a, b] = points[i],
        [u, v] = points[i + 1]
      const w = Math.hypot(u - a, v - b)
      const L = (q, h, d) =>
        P(x + a + (q * (u - a) - d * (v - b)) / w, h, b + (q * (v - b) + d * (u - a)) / w)
      box(frame, L, 0, w, 3.599, 6.27, 0.068, -0.16, ivory)
      pane(m, L, 0.113, w - 0.113, 4.23, 6.04, 0.094, claret, 1, 2)
      box(frame, L, 0.095, w - 0.095, 3.83, 4.01, 0.091, 0.066, wood)
      for (const h of [3.67, 4.09]) box(frame, L, -0.03, w + 0.03, h, h + 0.068, 0.153, 0.082, cream)
    }
  }
  for (let j = 0; j < 12; j++) {
    const x = 0.14 + j * 0.616
    box(frame, P, x, x + 0.081, 6.48, 6.72, 0.19, -0.015, redwood)
  }
  for (let x of [0.07, 6.83])
    for (let j = 0; j < 12; j++)
      box(frame, P, x, x + 0.24, 3.31 + j * 0.267, 3.56 + j * 0.267, 0.102, -0.09, ochre)
  box(frame, P, 0, 7.1, 3.6, 3.81, 0.084, -0.02, claret)
  box(frame, P, -0.04, 7.18, 6.71, 6.95, 0.39, -0.041, wood)
  box(frame, P, -0.076, 7.19, 6.96, 7.23, 0.44, -0.063, ivory)
  box(frame, P, -0.04, 7.15, 2.59, 2.92, 0.91, -0.027, claret)
  m.structure.quad(P(0, 3.11, 0), P(7.15, 3.11, 0), P(7.15, 2.92, 0.91), P(0, 2.92, 0.91), 1, 1, claret)
  // Slated canopy slopes over the two bays.
  m.roofSlates.quad(
    P(0.65, 6.32, 0.85),
    P(6.46, 6.32, 0.85),
    P(6.12, 6.7, 0.066),
    P(0.96, 6.7, 0.066),
    1.93,
    0.25,
    slate,
  )
  stem(frame, P(3.58, 4, 0.09), P(3.57, 6, 0.832), 0.023, 0.021, ivory, 7)
  // A narrow folded flag, hanging nearly still against the facade.
  for (let j = 0; j < 13; j++) {
    const q = (t, n) =>
      P(
        3.58 - 0.34 * t - 0.009 * n,
        5.92 - t * 0.59 - 0.069 * n,
        0.804 + 0.36 * t + 0.06 * Math.sin(t * 5 + 0.22 * n),
      )
    for (let i = 0; i < 7; i++)
      frame.quad(
        q(i / 7, j),
        q((i + 1) / 7, j),
        q((i + 1) / 7, j + 1),
        q(i / 7, j + 1),
        1,
        1,
        i < 4 && j < 7 ? [0.026, 0.043, 0.113] : j % 2 ? ivory : claret,
      )
  }
  pretzel(m, P)
}

function derLing(m, P) {
  const timber = [0.71, 0.529, 0.331]
  gable(m, P, 4.99, 5.15, 3.24, 6.42, 7.65, cream)
  for (let i = 0; i < 13; i++) {
    const x = 2.53 + i * 0.384
    const top = 6.11 - 1.236 * Math.abs(x + 0.186 - 4.99)
    if (top <= 3.21) continue
    const L = x,
      R = x + 0.37
    const height = (u) => 6.294 - 1.213 * Math.abs(u - 4.99)
    m.structure.quad(
      P(L, 3.15, 0.15),
      P(R, 3.15, 0.15),
      P(R, height(R), 0.15),
      P(L, height(L), 0.15),
      1,
      1,
      scale(timber, 0.91 + 0.18 * hash(i)),
    )
    stem(
      m.structure,
      P(x + 0.18, 3.133, 0.14),
      P(x + 0.18, 3.176, 0.14),
      0.16,
      0.162,
      scale(timber, 0.95),
      8,
    )
    box(m.structure, P, x + 0.342, x + 0.381, 3.29, top + 0.116, 0.177, 0.137, ochre)
  }
  box(m.kilnRed, P, 0.036, 7.52, -0.69, 0.69, 0.079, -0.098, [0.86, 0.72, 0.61])
  for (const [l, r] of [
    [0.16, 2.54],
    [4.95, 7.38],
  ])
    pane(m, P, l, r, 0.75, 3.01, 0.114, ivory, 4, 3, true)
  box(m.structure, P, 3.34, 4.57, 0.09, 2.64, 0.086, -0.03, ivory)
  pane(m, P, 3.42, 4.49, 1.32, 2.59, 0.114, ochre, 3, 2)
  for (let i = 0; i < 7; i++)
    box(m.structure, P, 3.4 + i * 0.156, 3.425 + i * 0.156, 0.14, 1.28, 0.11, 0.07, ochre)
  box(m.kilnRed, P, 3.19, 4.71, 2.67, 3.24, 0.083, -0.03, [0.92, 0.75, 0.68])
  flower(m, P, 0.15, 0.43, 0.24, 2.2)
  flower(m, P, 5.03, 0.43, 0.24, 2.26)
}

function dummage(m, front) {
  const P = (x, h, z) => front(0.665 * x, h, z)
  for (const [l, r] of [
    [0.77, 2.02],
    [2.35, 5.42],
    [5.75, 6.75],
  ])
    pane(m, P, l, r, 3.88, 5.71, 0.156, ivory, r - l > 2 ? 3 : 1, 2)
  box(m.structure, P, 0.4, 7.08, 3.55, 3.83, 0.57, -0.06, ivory)
  for (let x of [0.63, 2.48, 4.88, 6.63])
    box(m.structure, P, x, x + 0.181, 3.39, 3.64, 0.43, 0.11, cream)
  pane(m, P, 0.59, 1.92, 0.16, 2.95, 0.084, redwood, 1, 2, true)
  pane(m, P, 2.61, 6.93, 0.54, 3.04, 0.134, ivory, 3, 2, true)
}

function wilson(m, P) {
  const wall = [0.493, 0.466, 0.345]
  const beams = scale(redwood, 0.65)
  gable(m, P, 3.94, 8.03, 6.25, 9.72, 9.78, wall)
  const side = (x, y, z) => P(7.88 + z, y, -x)
  gable(m, side, 13.9, 7.83, 6.12, 9.22, 7.94, wall)
  for (let i = 0; i < 36; i++) {
    const y = 3.09 + 0.177 * i,
      span = Math.min(3.94, Math.max(0.1, (9.61 - y) * 1.06))
    box(
      m.structure,
      P,
      3.94 - span,
      3.94 + span,
      y,
      y + 0.156,
      0.079,
      -0.061,
      scale(wall, 0.86 + 0.14 * hash(i)),
    )
  }
  for (const F of [P, (u, h, v) => side(u + 9.99, h, v)]) {
    box(m.timber, F, -0.03, 7.94, 3.26, 3.48, 0.497, -0.11, beams)
    for (let j = 0; j < 4; j++) {
      const l = 1.56 + j * 1.2
      pane(m, F, l, l + 1.048, 4.12, 5.64, 0.158, dark, 2, 3)
    }
    for (let j = 0; j < 4; j++) {
      const l = 0.45 + 1.72 * j
      pane(m, F, l, l + 1.56, 0.68, 2.84, 0.177, dark, 2, 2, 6)
      stem(m.timber, F(l, 2.74, 0.21), F(l, 3.32, 0.83), 0.082, 0.073, redwood, 6)
    }
  }
  for (let j = 0; j < 3; j++) {
    const l = 0.43 + 3.25 * j
    box(m.timber, side, l, l + 3.06, 3.53, 5.97, 0.129, -0.06, [1.48, 0.95, 0.59])
    pane(m, side, l + 0.37, l + 2.52, 3.85, 5.72, 0.194, dark, 3, 3)
    box(m.structure, side, l + 0.15, l + 2.79, 5.82, 6.01, 0.37, -0.04, beams)
    pane(m, side, l + 0.23, l + 2.77, 0.49, 2.85, 0.124, dark, 3, 2, 6)
    flower(m, side, l + 0.173, 0.01, 0.316, 2.49)
  }
  box(m.timber, P, 6.37, 7.72, -0.37, 2.81, 0.226, 0.14, [1.4, 0.68, 0.39])
  pane(m, P, 6.49, 7.61, 1.69, 2.57, 0.232, dark, 3, 1)
  // Photograph and mapped business n14404846243 both identify the tenant.
  box(m.structure, P, 6.4, 7.65, 2.89, 3.69, 0.591, 0.477, [0.51, 0.012, 0.018])
  letters(m.structure, P, 'Agency', 7.019, 3.164, 0.597, 1.037, 0.235, ivory)
  for (const u of [1.52, 6.26]) flower(m, P, u, -0.21, 0.281, 1.21)
  for (let j = 0; j < 3; j++)
    box(m.structure, P, 6.21, 7.79, -1.3, -0.16 - 0.129 * j, 0.59 + 0.24 * j, 0.04, ochre)
  for (let j = 0; j < 7; j++) {
    const a = 17.9 + j * 3.02
    pane(m, side, a, a + 1.75, 4.18, 5.52, 0.18, dark, 2, 2)
    pane(m, side, a, a + 1.75, 1.09, 2.65, 0.18, dark, 2, 2)
  }
}

function fee(m, P) {
  const clay = [0.382, 0.152, 0.073]
  for (const x of [0.92, 2.21]) pane(m, P, x, x + 0.75, 4.64, 6.25, 0.116, dark, 2, 3)
  box(m.structure, P, -0.016, 3.8, 6.56, 6.77, 0.463, -0.097, ochre)
  for (let i = 0; i < 20; i++) {
    const x = i * 0.2
    stem(m.structure, P(x, 7.1, -1.74), P(x, 6.77, 0.48), 0.103, 0.106, clay, 7)
  }
  pane(m, P, 0.64, 3.13, 0.23, 2.31, 0.145, redwood, 2, 1, true)
  for (let j = 0; j < 24; j++) {
    const a = (j * Math.PI) / 24,
      b = ((j + 1) * Math.PI) / 24
    const q = (t, r) => P(1.878 + Math.cos(t) * r, 2.301 + Math.sin(t) * r, 0.162)
    for (const v of [q(a, 1.26), q(b, 1.26), P(1.878, 2.301, 0.162)]) m.structure.vertex(v, 0, 0, dark)
    stem(m.structure, q(a, 1.29), q(b, 1.29), 0.093, 0.094, cream, 5)
  }
}

// The sea-facing bow and living room are mapped as separate polygons.
// Keep the hexagonal room on the same datum as the low eastern wings.
function walker(m, city, x, z, house, bow) {
  const floor = city.ground(x + 11, z + 6) + 0.2
  if (!Number.isFinite(floor)) return false
  const P = (u, h, v) => [x + u, floor + h, z + v]
  const gold = [0.61, 0.475, 0.303],
    red = [0.33, 0.052, 0.024],
    roof = [0.167, 0.302, 0.282]
  function courses(a, b, t, base) {
    const w = Math.hypot(a[0] - b[0], a[1] - b[1])
    if (w < 0.28) return
    const ca = (b[0] - a[0]) / w,
      sa = (b[1] - a[1]) / w
    const F = (u, h, v) => P(a[0] + ca * u - sa * v, h, a[1] + sa * u + ca * v)
    // Split horizontal Carmel stone into bands with staggered pale joints.
    box(m.structure, F, 0, w, base, t, 0.036, -0.036, scale(gold, 0.55))
    for (let j = 0; t - j * 0.229 > base; j++) {
      const h = t - j * 0.229
      const n = Math.ceil(w / (0.65 + 0.44 * hash(j)))
      for (let i = 0; i < n; i++) {
        const k = i + 13 * j + w
        box(
          m.structure,
          F,
          (i * w) / n,
          ((i + 1) * w) / n - 0.017,
          h - 0.216,
          h,
          0.064 + 0.024 * hash(k),
          -0.061,
          scale(gold, 0.64 + 0.57 * hash(k + 4)),
        )
      }
    }
  }
  const ring = house.outline.map(([u, v]) => [u - x, v - z])
  const low = bow.outline.map(([u, v]) => [u - x, v - z])
  for (const [shape, h] of [
    [ring, 2.83],
    [low, 0.52],
  ]) {
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i],
        b = shape[(i + 1) % shape.length]
      const sea = h === 0.52 || i === 0 || i >= 12
      courses(a, b, sea ? 0.52 : h, sea ? -4.93 : -1.93)
      if (h < 1 || (!sea && Math.hypot(a[0] - b[0], a[1] - b[1]) < 3.21)) continue
      const w = Math.hypot(a[0] - b[0], a[1] - b[1])
      const ca = (b[0] - a[0]) / w,
        sa = (b[1] - a[1]) / w
      const F = (u, h, v) => P(a[0] + ca * u + sa * v, h, a[1] + sa * u - ca * v)
      // Reverse-stepped horizontal panes below the deep cantilever.
      for (let j = 0; j < 3; j++) {
        const bottom = (sea ? 0.57 : 1.15) + j * (sea ? 0.74 : 0.55)
        pane(
          m,
          F,
          0.092,
          w - 0.092,
          bottom,
          bottom + (sea ? 0.69 : 0.51),
          0.11 + 0.083 * j,
          red,
          Math.max(1, Math.round(w / 1.94)),
          1,
        )
      }
    }
  }
  polygon(m.roof, bow.outline, floor + 0.52, gold)
  polygon(m.roof, house.outline, floor + 2.75, dark)
  function copper(ring, cx, cz, high, low) {
    const apex = P(cx, high, cz)
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length]
      const q = P(a[0], low, a[1]),
        r = P(b[0], low, b[1])
      for (let j = 0; j < 6; j++) {
        const base = j / 6,
          t = (j + 1) / 6
        const color = scale(roof, 0.83 + 0.17 * hash(j + i))
        if (j === 5) {
          for (const v of [mix(q, apex, base), mix(r, apex, base), apex])
            m.structure.vertex(v, 0, 0, color)
        } else
          m.structure.quad(
            mix(q, apex, base),
            mix(r, apex, base),
            mix(r, apex, t),
            mix(q, apex, t),
            1,
            1,
            color,
          )
        stem(m.structure, mix(q, apex, base), mix(r, apex, base), 0.026, 0.022, scale(roof, 0.61), 5)
      }
      m.structure.quad(q, r, P(b[0], low - 0.169, b[1]), P(a[0], low - 0.169, a[1]), 1, 1, red)
      for (const v of [r, q, P(cx, low - 0.169, cz)]) m.structure.vertex(v, 0, 0, scale(red, 0.44))
    }
  }
  copper(
    [
      [-5.03, -4.08],
      [3.75, -6.92],
      [10.11, -1.3],
      [8.77, 7.2],
      [0.12, 10.03],
      [-6.39, 4.24],
    ],
    2.71,
    0.89,
    4.38,
    2.94,
  )
  copper(
    [
      [1.1, -1.43],
      [6.19, -4.41],
      [17, 5.4],
      [22.53, 3.13],
      [26.36, 6.3],
      [25.34, 12.1],
      [15.12, 15.07],
    ],
    13.92,
    7.96,
    3.98,
    2.99,
  )
  copper(
    [
      [10.2, 10.81],
      [18.8, 9.6],
      [19.98, 14.86],
      [18.59, 20.47],
      [13.81, 21.98],
      [8.77, 18.79],
    ],
    14.1,
    15.5,
    3.83,
    2.92,
  )
  for (const [u, v, w, h] of [
    [3.37, 0.78, 2.12, 5.01],
    [18.96, 7.81, 1.6, 4.61],
  ]) {
    const points = [
      [u, v],
      [u + w, v - 0.64],
      [u + w + 0.46, v + 0.82],
      [u + 0.4, v + 1.45],
    ]
    for (let i = 0; i < 4; i++) courses(points[i], points[(i + 1) % 4], h, 3)
    polygon(
      m.structure,
      points.map(([a, b]) => [x + a, z + b]),
      floor + h,
      gold,
    )
  }
  return true
}

// Local frames correspond to the photographed first walls of each way.
// Keep the complete original, often irregular, footprint behind them.
const shops = [
  ['w576566327', 'carmelBakery', -20.72, 15.54, -1, 7.12, cream, bakery],
  ['w576566324', 'derLingShop', -13.1, 15.57, -1, 3.29, [0.741, 0.64, 0.488], derLing],
  ['w576566321', 'firstDummage', 7.71, 14.91, -1, 6.63, ivory, dummage],
  ['w576570679', 'wilsonBuilding', 2.35, -14.72, 1, 6.23, [0.467, 0.448, 0.355], wilson],
  ['w576570685', 'feeBuilding', -24.26, -14.13, 1, 6.66, ivory, fee],
]

export function carmel(group, city, p, skip, clearance) {
  if (!city?.project || !city?.buildings?.length) return
  const [x, z] = city.project(36.5551, -121.9229)
  const [cx, cz] = city.project(36.5449, -121.93156)
  const inTown = Math.hypot(p.x - x, p.z - z) <= 426
  const atPoint = Math.hypot(p.x - cx, p.z - cz) < 449
  if (!inTown && !atPoint) return
  const m = Object.fromEntries(
    ['structure', 'glazing', 'paintedPlaster', 'timber', 'kilnRed', 'roofSlates', 'roof'].map((k) => [
      k,
      new Batch(),
    ]),
  )
  const taken = new Set(skip),
    kinds = {}
  if (atPoint) {
    const parts = ['w604053812', 'w980587463'].map((id) => city.buildings.find((b) => b.id === id))
    if (
      parts.every((b) => b && !taken.has(b.id) && !b.survey && !clearance.intersects(b)) &&
      walker(m, city, cx, cz, ...parts)
    ) {
      for (const b of parts) taken.add(b.id)
      kinds.walkerHouse = 1
    }
  }
  if (inTown)
    for (const [id, key, u, d, sign, top, wall, place] of shops) {
      const b = city.buildings.find((q) => q.id === id)
      if (!b || taken.has(id) || b.survey || clearance.intersects(b)) continue
      const y = city.ground(x + u + 3 * sign, z + d)
      const P = (a, h, v) => [x + u + sign * a, y + h, z + d + v * sign]
      if (!Number.isFinite(y) || !b.outline.some(([a, c]) => Math.hypot(a - x - u, c - z - d) < 1.6))
        continue
      if (clearance.point(x + u + 3 * sign, z + d, y, 2.1, 10)) continue
      shell(m, b, y, top, wall)
      place(m, P)
      taken.add(id)
      kinds[key] = 1
    }
  for (const [k, v] of Object.entries(m)) v.draw(group, k, k !== 'glazing')
  return { skip: taken, kinds }
}
