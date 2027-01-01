// Spooner Ranch House, Montaña de Oro State Park. Measurements and imagery
// in docs/field/los-osos.md. All dimensions are in metres from the NW corner.
import { Batch } from './batch.js'
import { cypress } from './pebble-beach.js'
import { box, stem, hash, scale, turn } from './peninsula-mesh.js'

const timber = [0.833, 0.829, 0.786],
  white = [0.97, 0.953, 0.897],
  weather = [0.569, 0.547, 0.51]
const dark = [0.077, 0.073, 0.069],
  glass = [0.093, 0.151, 0.168]
const siding = [0.71, 0.699, 0.646]

function windowBay(m, F, x, b, w, h, door = false) {
  const l = x - w * 0.5,
    r = x + w * 0.5,
    t = b + h
  box(m.structure, F, l - 0.09, r + 0.09, b - 0.07, t + 0.094, 0.091, -0.04, white)
  box(m.structure, F, l - 0.032, r + 0.032, b - 0.02, t + 0.02, 0.103, 0.078, dark)
  box(m.glazing, F, l, r, b, t, 0.112, 0.095, door ? [0.073, 0.102, 0.087] : glass)
  for (const u of [l, x, r]) box(m.structure, F, u - 0.016, u + 0.016, b, t, 0.137, 0.107, timber)
  for (const y of [b, b + h * 0.49, t])
    box(m.structure, F, l, r, y - 0.024, y + 0.024, 0.14, 0.103, timber)
  if (door) box(m.structure, F, l, r, b, b + h * 0.4, 0.15, 0.11, weather)
  else box(m.structure, F, l - 0.144, r + 0.144, b - 0.081, b - 0.01, 0.183, 0.01, white)
}

function wing(m, P, width, length, eave, ridge) {
  // P looks along the ridge from one gable to the other.
  const half = width / 2
  const end =
    (s) =>
    (u, h, v = 0) =>
      P(s < 0 ? u : width - u, h, s < 0 ? length + v : -v)
  const side =
    (s) =>
    (u, h, v = 0) =>
      P(s < 0 ? -v : width + v, h, s < 0 ? u : length - u)
  function wall(F, w) {
    box(m.concrete, F, 0, w, -2.4, 0.337, 0, -0.19, weather)
    box(m.structure, F, 0, w, 0.332, eave, 0.009, -0.15, timber)
    const n = Math.ceil(w / 0.365)
    for (let i = 0; i < n; i++) {
      const x = (w * i) / n
      box(
        m.structure,
        F,
        x,
        x + 0.031,
        0.39,
        eave,
        0.044,
        0.005,
        scale(siding, 0.92 + 0.16 * hash(i * 5)),
      )
    }
    for (const h of [0.38, eave - 0.164]) box(m.structure, F, 0, w, h, h + 0.149, 0.071, -0.081, white)
    for (const x of [0.088, w - 0.088])
      box(m.structure, F, x - 0.104, x + 0.104, 0.28, eave, 0.072, -0.099, white)
  }
  for (let s of [-1, 1]) {
    const front = end(s)
    wall(front, width)
    wall(side(s), length)
    m.structure.quad(
      front(0, eave),
      front(width, eave),
      front(half, ridge),
      front(half, ridge),
      width / 3,
      1,
      timber,
    )
    box(m.structure, front, half - 0.27, half + 0.27, eave + 0.313, eave + 0.661, 0.052, -0.054, dark)
    for (let j = 0; j < 4; j++)
      box(
        m.structure,
        front,
        half - 0.25,
        half + 0.25,
        eave + 0.32 + 0.082 * j,
        eave + 0.355 + 0.082 * j,
        0.06,
        0.035,
        weather,
      )
    const roofPoint = (x, y, d = 0) => P(half + s * x, ridge - ((ridge - eave) * x) / half + d, y)
    const edge = half + 0.366
    for (let j = 0; j < 17; j++) {
      const run = (j * edge) / 17,
        next = run + edge / 17
      const at = (u, v) => roofPoint(u, v, u === run ? 0.011 : 0.04)
      const color = scale([0.427, 0.396, 0.33], 0.82 + 0.25 * hash(j + 30 * s))
      m.roof.quad(
        at(run, -0.35),
        at(next, -0.35),
        at(next, length + 0.35),
        at(run, length + 0.35),
        0.18,
        length / 4,
        color,
        j * 0.093,
      )
    }
    for (let v of [-0.35, length + 0.35]) {
      m.structure.quad(
        roofPoint(0, v, 0.04),
        roofPoint(edge, v, 0.04),
        roofPoint(edge, v, -0.13),
        roofPoint(0, v, -0.13),
        2,
        0.12,
        white,
      )
    }
    m.structure.quad(
      roofPoint(edge, -0.35, 0.04),
      roofPoint(edge, length + 0.35, 0.04),
      roofPoint(edge, length + 0.35, -0.128),
      roofPoint(edge, -0.35, -0.128),
      length / 4,
      0.18,
      white,
    )
  }
  box(
    m.structure,
    P,
    half - 0.087,
    half + 0.087,
    ridge - 0.035,
    ridge + 0.058,
    length + 0.379,
    -0.376,
    weather,
  )
  return { north: end(1), south: end(-1), west: side(-1), east: side(1) }
}

function farmhouse(m, P) {
  const long = wing(m, P, 10.422, 20.38, 3.91, 6.6)
  const east = wing(m, (u, h, v) => P(23.23 - v, h, 9.64 + u), 10.74, 18.02, 3.5, 5.94)
  for (let x of [2.13, 5.86, 7.85]) windowBay(m, long.north, x, 1.25, 0.82, 1.56)
  for (let x of [3.02, 8.89, 14.47, 18.12]) windowBay(m, long.west, x, 1.15, 0.98, 1.67)
  for (let x of [2.34, 7.82]) windowBay(m, long.south, x, 1.04, 0.92, 1.67)
  for (let x of [13.48, 17.16]) windowBay(m, long.east, x, 1.27, 0.79, 1.47)
  for (let x of [3.78, 6.53]) windowBay(m, east.west, x, 1.17, 0.843, 1.47)
  for (let x of [2.1, 4.76, 8.01]) windowBay(m, east.north, x, 1.17, 0.775, 1.44)
  for (let x of [3.24, 7.67, 11.05])
    windowBay(m, east.east, x, x === 7.67 ? 0.43 : 1.12, 0.94, x === 7.67 ? 2.21 : 1.5, x === 7.67)
  // Covered porch and the red chimney visible between the cypress trunks.
  const porch = east.east
  box(m.concrete, porch, 2.02, 11.93, -0.91, 0.412, 1.88, -0.08, weather)
  for (let u of [2.18, 5.31, 9.19, 11.81])
    box(m.structure, porch, u - 0.079, u + 0.079, 0.4, 2.96, 1.72, 1.56, white)
  box(m.structure, porch, 1.89, 12.07, 2.81, 2.98, 1.89, 1.477, white)
  m.roof.quad(
    porch(1.85, 3.46, -0.07),
    porch(12.11, 3.46, -0.07),
    porch(12.11, 2.91, 2.06),
    porch(1.85, 2.91, 2.06),
    3.41,
    0.75,
    [0.27, 0.23, 0.194],
  )
  for (let j = 0; j < 3; j++)
    box(
      m.concrete,
      porch,
      6.77,
      8.79,
      -0.63,
      0.39 - 0.139 * j,
      2.28 + 0.38 * j,
      1.78 + 0.38 * j,
      weather,
    )
  box(m.brick, P, 12.05, 12.72, 3.36, 6.386, 17.05, 16.28, [0.699, 0.45, 0.352])
  box(m.structure, P, 11.972, 12.8, 6.361, 6.47, 17.13, 16.203, weather)
}

// A small wildlife sighting in the brush. The animal is an illustration,
// unrelated to the measurements used to register the ranch itself.
function raccoon(m, foot) {
  const point = (x, y, z) => [foot[0] + x, foot[1] + y, foot[2] + z]
  const fur = [0.191, 0.173, 0.157],
    buff = [0.533, 0.496, 0.424],
    black = [0.022, 0.019, 0.016]
  function oval(x, y, z, w, h, d, c, tilt = 0) {
    const at = (i, j) => {
      const angle = (i * turn) / 12,
        phi = (j / 7 - 0.5) * Math.PI
      const u = w * Math.cos(angle) * Math.cos(phi),
        v = h * Math.sin(phi)
      return point(
        x + u * Math.cos(tilt) - v * Math.sin(tilt),
        y + u * Math.sin(tilt) + v * Math.cos(tilt),
        z + d * Math.sin(angle) * Math.cos(phi),
      )
    }
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 12; i++)
        m.structure.quad(
          at(i, j),
          at(i + 1, j),
          at(i + 1, j + 1),
          at(i, j + 1),
          0.05,
          0.05,
          scale(c, 0.84 + 0.23 * hash(i + j * 38 + x)),
        )
  }
  const T = (i) =>
    point(0.195 + i * 0.039, 0.214 - 0.028 * i + 0.0014 * i * i, 0.07 * Math.sin(i * 0.48))
  for (let i = 0; i < 10; i++)
    stem(m.structure, T(i), T(i + 1), 0.074 - 0.003 * i, 0.071 - 0.003 * i, i % 2 ? buff : black, 9)
  oval(0, 0.253, 0, 0.293, 0.154, 0.149, fur, -0.09)
  for (const s of [-1, 1]) {
    oval(s * 0.168, 0.111, 0.089, 0.047, 0.135, 0.041, black)
    oval(s * 0.168 - 0.023, 0.033, 0.099, 0.071, 0.037, 0.051, black)
    oval(s * 0.153, 0.11, -0.076, 0.041, 0.133, 0.04, black)
  }
  oval(-0.238, 0.325, 0.08, 0.142, 0.126, 0.113, fur)
  for (const s of [-1, 1]) {
    oval(-0.238 + s * 0.093, 0.411, 0.08, 0.052, 0.062, 0.039, buff, -s * 0.23)
    oval(-0.238 + s * 0.093, 0.416, 0.105, 0.036, 0.046, 0.026, black, -s * 0.23)
    oval(-0.238 + s * 0.067, 0.318, 0.157, 0.076, 0.059, 0.035, buff, s * 0.384)
    oval(-0.238 + s * 0.064, 0.333, 0.174, 0.067, 0.03, 0.025, black, s * 0.34)
    oval(-0.238 + s * 0.046, 0.337, 0.197, 0.012, 0.013, 0.009, [0.006, 0.004, 0.003])
    oval(-0.241 + s * 0.046, 0.34, 0.206, 0.003, 0.003, 0.003, white)
  }
  oval(-0.238, 0.293, 0.188, 0.052, 0.036, 0.055, buff)
  oval(-0.238, 0.303, 0.237, 0.025, 0.016, 0.015, black)
}

export function losOsos(group, city, p, skip, clearance) {
  if (!city?.project) return
  const [x, z] = city.project(35.2743833, -120.8870059)
  if (Math.hypot(x - p.x, z - p.z) > 444) return
  const at = (u, v) => [x + 0.99661 * u - 0.08224 * v, z + 0.08224 * u + 0.99661 * v]
  const outline = [
    [0, 0],
    [10.42, 0],
    [10.42, 9.64],
    [23.23, 9.64],
    [23.23, 20.38],
    [0, 20.38],
  ].map((q) => at(...q))
  if (clearance.intersects({ outline, base: 0, height: 7 })) return
  const y = city.ground(...at(9, 12))
  if (!Number.isFinite(y)) return
  const P = (u, h, v) => {
    const [a, b] = at(u, v)
    return [a, y + h, b]
  }
  const m = Object.fromEntries(
    ['roof', 'concrete', 'glazing', 'structure', 'brick', 'bark', 'boughs', 'canopies'].map((k) => [
      k,
      new Batch(),
    ]),
  )
  farmhouse(m, P)
  const spot = (u, v, r) => {
    const [a, b] = at(u, v),
      h = city.ground(a, b)
    if (!Number.isFinite(h) || clearance.point(a, b, h, r)) return
    return [a, h, b]
  }
  // Canopy peaks come from the laser returns. The trunk sites of crowns
  // overhanging the house are moved to the nearest open edge of the grove.
  for (const [u, v, h] of [
    [7, -10, 19.5],
    [8, -3.1, 22.4],
    [-18, 3, 22.6],
    [-29, 11, 20.1],
    [-3, 17, 24.6],
    [20, 24.4, 21.4],
    [-20, 24, 18],
    [12, 25, 23.7],
    [-36, 39, 12.3],
    [16, 51, 21.4],
  ]) {
    const root = spot(u, v, 2.15)
    if (root) cypress(m, root, h, hash(u * 19 + v))
  }
  // The narrow building by the turnout is a low park restroom.
  // Laser returns above the low roof are from the canopy above it.
  const utility = spot(5.16, 52.35, 3.23)
  if (utility) {
    const wall = (u, h, v) => [
      utility[0] + u * 0.999 - v * 0.02,
      utility[1] + h,
      utility[2] + v * 0.999 + u * 0.02,
    ]
    box(m.structure, wall, -1.7, 1.7, -1.8, 2.39, 1.86, -1.86, [0.282, 0.223, 0.136])
    for (const u of [-0.751, 0.751]) {
      box(m.structure, wall, u - 0.423, u + 0.423, 0.019, 2.01, 1.9, 1.82, [0.148, 0.152, 0.111])
      box(m.structure, wall, u - 0.487, u + 0.487, 2.023, 2.18, 1.94, 1.76, dark)
    }
    for (let s of [-1, 1]) {
      m.roof.quad(
        wall(0, 3.08, -2.1),
        wall(0, 3.08, 2.1),
        wall(s * 1.95, 2.36, 2.1),
        wall(s * 1.95, 2.36, -2.1),
        1.33,
        1,
        [0.284, 0.256, 0.224],
      )
      m.structure.quad(
        wall(-1.7, 2.39, s * 1.86),
        wall(1.7, 2.39, s * 1.86),
        wall(0, 3.08, s * 1.86),
        wall(0, 3.08, s * 1.86),
        1,
        1,
        [0.212, 0.193, 0.162],
      )
    }
  }
  const rail = [0.278, 0.21, 0.129]
  for (let i = 0; i < 10; i++) {
    const roots = [spot(-6.15, 2 + 2.28 * i, 0.32), spot(-6.15, 4.28 + 2.28 * i, 0.32)]
    if (!roots[0] || !roots[1]) continue
    const [a, b] = roots
    const lift = (p, h) => [p[0], p[1] + h, p[2]]
    stem(m.structure, lift(a, -0.22), lift(a, 1.067), 0.083, 0.071, rail, 5)
    for (const h of [0.45, 0.92]) stem(m.structure, lift(a, h), lift(b, h), 0.061, 0.059, rail, 6)
  }
  const foot = spot(-41.22, 74.1, 2.2)
  if (foot) {
    raccoon(m, foot)
    for (let i = 0; i < 25; i++) {
      const angle = i * 2.39996,
        u = 0.94 * Math.sin(angle),
        v = 0.76 * Math.cos(angle) - 0.39
      if (v > 0.055 && u < 0.19) continue
      const h = 0.45 + 0.61 * hash(i * 31)
      const point = (q, b) => [foot[0] + u + q, foot[1] + b, foot[2] + v + 0.45 * q]
      m.boughs.quad(
        point(-0.45, -0.12),
        point(0.45, -0.12),
        point(0.45, h),
        point(-0.45, h),
        0.49,
        0.49,
        scale([0.382, 0.458, 0.193], 0.77 + 0.39 * hash(i)),
        0.006,
        0.505,
      )
    }
  }
  const taken = new Set(skip)
  if (utility) taken.add('w316464933')
  for (const b of city.buildings || [])
    if (
      b.id === 'w122390931' ||
      (b.outline?.length && b.outline.every(([a, c]) => Math.hypot(a - x - 9, c - z - 11) < 19))
    )
      taken.add(b.id)
  for (const [kind, batch] of Object.entries(m)) batch.draw(group, kind, kind !== 'glazing')
  const trees = city.trees?.filter((t) => !t.inferred || Math.hypot(t.x - x - 2, t.z - z - 10) > 36)
  return { skip: taken, trees }
}
