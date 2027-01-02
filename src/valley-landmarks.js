// Carmel Valley Library, the former Buckeye building. The origin is its west
// corner. The measured roof profile and the photographic sources are recorded
// in docs/field/carmel-valley.md. Local positive depth faces the road.
import { Batch } from './batch.js'
import { crown } from './vegetation.js'
import { box, hash, letters, mix, scale, stem, turn } from './peninsula-mesh.js'

const library = 'w624031801'
const wood = [0.16, 0.086, 0.052],
  trim = [0.2, 0.133, 0.096],
  dark = [0.044, 0.03, 0.024]
const ivory = [0.93, 0.88, 0.72],
  mortar = [0.73, 0.65, 0.56]
const stone = [0.265, 0.15, 0.105],
  light = [0.46, 0.328, 0.225]

// Course heights and staggering follow the stone courses visible beside
// the entrance. Exposed mortar is part of the front elevation.
function facing(m, P, x0, x1, depth, top) {
  for (let j = 0; j < 19; j++) {
    const y = -0.32 + j * 0.19
    const v = (x) => Math.min(y + 0.166, top(x))
    for (let x = x0 - (j % 2) * 0.22, k = 0; x < x1; k++) {
      const seed = j * 113 + k * 7 + depth
      const a = Math.max(x0, x + 0.021),
        b = Math.min(x1, x + 0.22 + hash(seed) * 0.364)
      x = b
      if (b - a < 0.05 || v(a) < y + 0.03 || v(b) < y + 0.03) continue
      const z = depth + 0.012 + hash(seed + 1) * 0.021
      const tone = scale(mix(stone, light, hash(seed + 2)), 0.61 + 0.35 * hash(seed + 4))
      const chip = 0.012 * hash(seed + 7)
      const h1 = y + 0.011 * hash(seed + 9),
        h2 = y + 0.016 * hash(seed + 19)
      const topA = v(a) - chip,
        topB = v(b) - 0.006
      m.solid.quad(
        P(a + chip, h1, z),
        P(b, h2, z + 0.005),
        P(b - chip, topB, z),
        P(a, topA, z),
        0.32,
        0.19,
        tone,
      )
      if (chip > 0.006)
        m.solid.quad(
          P(a, topA, z),
          P(b - chip, topB, z),
          P(b - 0.02, topB + 0.007, z - 0.008),
          P(a + 0.011, topA + 0.008, z - 0.008),
          0.25,
          0.06,
          scale(tone, 1.11),
        )
    }
  }
}

function shell(m, P) {
  // Four independent roof corners let the low canopy, clerestory, and
  // rear wing meet without inventing a single ridge over the whole lot.
  function section(l, r, f, b, lf, rf, lb = lf, rb = rf) {
    const rim = [
      [l, f, lf],
      [r, f, rf],
      [r, b, rb],
      [l, b, lb],
    ]
    const at = ([x, z, h], off = 0) => P(x, h + off, z)
    for (let i = 0; i < 4; i++) {
      const a = rim[i],
        c = rim[(i + 1) % 4]
      m.solid.quad(
        P(a[0], -1.5, a[1]),
        P(c[0], -1.5, c[1]),
        at(c),
        at(a),
        Math.hypot(c[0] - a[0], c[1] - a[1]) / 3,
        2,
        mortar,
      )
    }
    const apron = rim.map(([x, z, h]) => [
      x + (x === l ? -0.24 : f === 0 ? 1.12 : 0.24),
      z + (z === f ? 0.38 : -0.18),
      h + (x === r && f === 0 ? 0.12 : 0),
    ])
    const plan = apron.map((p) => at(p, 0.14))
    m.roof.quad(...plan, (r - l) / 3, (f - b) / 3, [0.43, 0.3, 0.24])
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      m.structure.quad(at(apron[i], -0.11), at(apron[j], -0.11), plan[j], plan[i], 2, 0.16, trim)
    }
    m.structure.quad(...apron.map((p) => at(p, -0.11)).reverse(), 2, 1, dark)
  }
  const shed = (x) => 2.07 + x * 0.14
  section(0, 8.24, 0, -6, shed(0), shed(8.24))
  section(0, 8.24, -6, -19, shed(0), 3.27, 2.24, 2.93)
  section(0, 8.81, -19, -28.9, 2.24, 4.14)
  section(8.81, 13.2, -19, -31.85, 3, 3)
  section(13.2, 22, -19, -23.3, 3, 3)
  section(8.24, 11, -8.9, -19, 3.04, 3.04)
  section(11, 22, -8.9, -18.2, 3.05, 3.05, 5.76, 5.76)
  section(11, 22, -18.2, -19.12, 5.76, 5.76, 4.95, 4.95)
  section(8.24, 15.73, -6, -8.9, 3.26, 3.26, 3.06, 3.06)
  section(15.73, 22, -4.15, -8.9, 2.89, 2.89, 3.05, 3.05)
  facing(m, P, 0, 8.24, 0, (x) => shed(x) - 0.12)
  facing(m, P, 8.24, 12.85, -6, () => 3.1)
  facing(m, P, 15.73, 22, -4.15, () => 2.76)
  facing(
    m,
    (a, h, z) => P(8.24 + z, h, -a),
    0,
    6,
    0,
    () => 3.1,
  )
  // Eave rafters and a compact floodlight at the raised end of the shed.
  for (let x = 0.12; x < 8.24; x += 0.49)
    box(m.structure, P, x, x + 0.07, shed(x) - 0.18, shed(x) - 0.1, 0.36, -0.04, dark)
  letters(
    m.solid,
    (x, h, z) => P(x, h + 0.146 * (x - 4.71), z),
    '65',
    4.71,
    2.66,
    0.41,
    0.36,
    0.166,
    ivory,
  )
  for (let d = 0.2; d <= 5.7; d += 0.54) box(m.structure, P, 8.2, 9.31, 3.02, 3.13, -d, -d - 0.075, dark)
  for (const x of [8.22, 8.45])
    stem(m.structure, P(8.33, 3.21, 0.42), P(x, 3.03, 0.65), 0.054, 0.084, [0.36, 0.35, 0.34])
}

function librarySign(m, P, x, y, z, w) {
  box(m.structure, P, x - w * 0.5, x + w * 0.5, y - w * 0.22, y + w * 0.22, z, z - 0.055, wood)
  box(m.solid, P, x - w * 0.485, x + w * 0.485, y - w * 0.207, y + w * 0.207, z + 0.005, z, ivory)
  box(m.solid, P, x - w * 0.475, x + w * 0.475, y - w * 0.196, y + w * 0.196, z + 0.01, z + 0.005, dark)
  letters(m.solid, P, 'Carmel Valley', x, y + w * 0.038, z + 0.015, w * 0.78, w * 0.125, ivory)
  letters(m.solid, P, 'LIBRARY', x, y - w * 0.15, z + 0.015, w * 0.841, w * 0.144, ivory)
}

function entrance(m, P) {
  const y = 0.17
  box(m.structure, P, 12.66, 15.49, y, 2.67, -5.92, -6.04, wood)
  box(m.solid, P, 12.78, 15.27, y + 0.04, 2.57, -5.89, -5.97, [0.013, 0.017, 0.018])
  for (const x of [12.85, 14.12]) {
    box(m.glazing, P, x, x + 1.04, 0.84, 2.41, -5.86, -5.9, [0.044, 0.071, 0.063])
    box(m.structure, P, x, x + 1.04, 0.24, 0.85, -5.82, -5.91, wood)
  }
  box(m.structure, P, 12.45, 15.69, 2.59, 2.75, -5.34, -6, wood)
  for (const x of [12.76, 14.05, 15.28]) box(m.structure, P, x, x + 0.084, y, 2.61, -5.79, -5.95, trim)
  for (const x of [13.89, 14.26])
    stem(m.structure, P(x, 0.96, -5.74), P(x, 1.32, -5.74), 0.019, 0.019, ivory)
  for (let x = 16.7; x < 21.5; x += 1.46) {
    box(m.structure, P, x - 0.65, x + 0.65, 0.69, 2.52, -4.07, -4.19, trim)
    box(m.glazing, P, x - 0.57, x + 0.57, 0.77, 2.43, -4.045, -4.1, [0.087, 0.134, 0.137])
  }
  librarySign(m, P, 5.54, 1.79, 0.125, 1.56)
  for (const x of [5.04, 6.04])
    stem(m.structure, P(x, 2.09, 0.082), P(x, 2.65, 0.082), 0.013, 0.013, dark)
  librarySign(m, P, 11.47, 2.02, -5.89, 1.33)
  box(m.concrete, P, 11.78, 15.61, -0.87, y, 1.6, -6, [0.61, 0.54, 0.45])
  // Blue placard and the painted wheelchair symbol beside the visitor entry.
  const A = (x, h, z) => P(12.27 + x, h, -1.29 + z)
  stem(m.structure, A(0, -0.24, 0), A(0, 1.87, 0), 0.023, 0.023, [0.54, 0.55, 0.55])
  box(m.solid, A, -0.202, 0.202, 0.92, 1.89, 0.053, 0.002, ivory)
  box(m.solid, A, -0.19, 0.19, 0.94, 1.87, 0.062, 0.055, [0.005, 0.135, 0.419])
  const line = (a, b, r = 0.011) => stem(m.solid, A(...a, 0.086), A(...b, 0.086), r, r, ivory, 5)
  const dot = (t) => [0.091 * Math.cos(t) - 0.029, 1.48 + 0.091 * Math.sin(t)]
  for (let i = 0; i < 12; i++) line(dot(1.94 + i * 0.36), dot(1.94 + (i + 1) * 0.36))
  line([-0.031, 1.73], [-0.031, 1.735], 0.036)
  line([-0.034, 1.68], [-0.016, 1.54])
  line([-0.02, 1.62], [0.07, 1.62])
  line([-0.016, 1.54], [0.064, 1.54])
  line([0.064, 1.54], [0.114, 1.43])
  line([0.114, 1.43], [0.151, 1.44])
  for (let i = 0; i < 4; i++) line([-0.134, 1.24 - i * 0.044], [0.134, 1.24 - i * 0.044], 0.008)
}

function garden(m, P) {
  box(m.concrete, P, 0.3, 11.64, -1, 0.08, 1.9, 0.4, stone)
  for (let i = 0; i < 15; i++) {
    const x = 0.29 + i * 0.76
    box(m.concrete, P, x, x + 0.744, 0.08, 0.14, 1.92, 1.64, light)
  }
  for (let i = 0; i < 212; i++) {
    const x = 0.52 + 10.8 * hash(13 * i),
      z = 0.59 + 1.22 * hash(13 * i + 1)
    const h = 0.46 + 0.21 * hash(13 * i + 2) + 0.16 * Math.cos(x * 2.4)
    const angle = turn * hash(i + 1)
    const tip = (r, y) => P(x + r * Math.cos(angle), y, z + r * Math.sin(angle))
    const red = i % 8 === 0
    m.boughs.quad(
      tip(-0.35, 0.06),
      tip(0.35, 0.06),
      tip(0.35, h + 0.1),
      tip(-0.35, h + 0.1),
      0.49,
      0.49,
      scale([0.32, 0.45, 0.21], 0.75 + 0.46 * hash(i)),
      0.006,
      0.505,
    )
    for (let k = 0; k < 5; k++) {
      const c = 0.25 * hash(k * 17 + i) - 0.125,
        d = h + 0.13 * hash(i * 8 + k),
        r = red ? 0.021 : 0.014
      m.solid.quad(
        P(x + c - r, d - r, z),
        P(x + c + r, d - r, z),
        P(x + c + r, d + r, z),
        P(x + c - r, d + r, z),
        1,
        1,
        red ? [0.65, 0.044, 0.032] : ivory,
      )
    }
  }
}

// Vegetation heights are local maxima of the returns outside the building.
// Defer to the mapped tree inventory and keep the road reservation intact.
function canopy(m, city, at, open) {
  for (const [a, v, h] of [
    [-15, -43.5, 15],
    [-13, -6.5, 10.3],
    [-13, -16.5, 10.6],
    [-11.5, 11, 13],
    [14.5, -34, 11.6],
    [18.5, -54, 8.7],
    [23.5, -10, 7.4],
    [25.5, -29.5, 11.1],
  ]) {
    const [x, z] = at(a, v)
    const y = city.ground(x, z)
    if (
      !Number.isFinite(y) ||
      !open(a, v, 0.7) ||
      city.trees?.some((t) => Math.hypot(t.x - x, t.z - z) < 3.5)
    )
      continue
    const r = h * 0.345
    stem(
      m.bark,
      [x, y - 0.4, z],
      [x + 0.23, y + h * 0.69, z - 0.17],
      r * 0.071,
      0.059,
      [0.32, 0.25, 0.19],
    )
    crown(m.canopies, x, y, z, h, r, true, hash(a + v), true)
  }
}

// The 2024 hanging sign is separate from the building. Only the permanent
// panel is modeled. Its position near the road is estimated from the photo.
function hanging(m, P) {
  box(m.structure, P, -0.95, -0.79, -0.53, 2.87, 0.08, -0.08, wood)
  box(m.structure, P, -1.06, 0.97, 2.27, 2.4, 0.076, -0.076, trim)
  stem(m.structure, P(-0.87, 2.74, 0), P(0.82, 2.36, 0), 0.012, 0.012, dark)
  for (const x of [-0.49, 0.49]) stem(m.structure, P(x, 2.32, 0), P(x, 2.01, 0), 0.013, 0.013, dark)
  librarySign(m, P, 0, 1.77, 0.023, 1.28)
}

export function valleyLandmarks(urban, city, p, skip, clearance) {
  if (!city?.project || skip?.has(library)) return
  const [x, z] = city.project(36.4805805, -121.73508)
  if (Math.hypot(p.x - x, p.z - z) > 385) return
  const b = city.buildings.find((q) => q.id === library)
  if (
    !b ||
    b.survey ||
    !b.outline.some(([a, c]) => Math.hypot(x - a, z - c) < 1.4) ||
    clearance.intersects(b)
  )
    return
  const at = (a, v) => [x + 0.720554 * a - 0.693399 * v, z + 0.693399 * a + 0.720554 * v]
  const y = city.ground(...at(9, 2))
  if (!Number.isFinite(y)) return
  const P = (a, h, v) => {
    const [u, w] = at(a, v)
    return [u, y + h, w]
  }
  const m = Object.fromEntries(
    ['roof', 'structure', 'concrete', 'solid', 'glazing', 'boughs', 'bark', 'canopies'].map((k) => [
      k,
      new Batch(),
    ]),
  )
  // The pad beside the entry is about 19 cm above the street-facing
  // foundation datum. Keep the roof planes relative to the lower datum.
  shell(m, (a, h, v) => P(a, h - 0.19, v))
  entrance(m, P)
  const open = (a, v, r) => {
    const [x, z] = at(a, v)
    return !clearance.point(x, z, city.ground(x, z), r, 4)
  }
  canopy(m, city, at, open)
  if (open(6, 1.4, 5.9)) garden(m, P)
  const end = city.ground(...at(13.5, 9)) - y + 0.06
  if (Number.isFinite(end) && open(13.5, 5, 4.8)) {
    m.concrete.quad(
      P(11.78, end, 9),
      P(15.61, end, 9),
      P(15.61, 0.17, 1.57),
      P(11.78, 0.17, 1.57),
      1.2,
      2.4,
      [0.68, 0.61, 0.52],
    )
  }
  if (open(18.5, 16.4, 1.4)) {
    const h = city.ground(...at(18.5, 16.4)) - y
    if (Number.isFinite(h)) hanging(m, (a, d, v) => P(18.5 - v, d + h, 16.4 + a))
  }
  for (const [name, batch] of Object.entries(m)) batch.draw(urban, name, name !== 'glazing')
  return { skip: new Set(skip).add(library), kinds: { carmelValleyLibrary: 1 } }
}
