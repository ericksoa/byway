// The US 30 strip, east and south from a fixed origin. The recorded roof
// percentiles are relative to each site's own median ground elevation.
import { measuredStrip } from './breezewood-roofs.js'
import { ShapeUtils, Vector2 } from 'three'
import { Batch } from './batch.js'
import { box, stem, scale, mix } from './peninsula-mesh.js'
import field from '../data/districts/breezewood-buildings.json' with { type: 'json' }

const white = [0.94, 0.92, 0.83],
  pale = [0.76, 0.73, 0.64],
  gray = [0.33, 0.34, 0.36],
  black = [0.024, 0.027, 0.034],
  metal = [0.44, 0.49, 0.53],
  red = [1.12, 0.015, 0.02],
  wine = [0.46, 0.024, 0.048],
  blue = [0.016, 0.077, 0.36],
  gold = [1.44, 0.86, 0.04],
  green = [0.019, 0.19, 0.102],
  cream = [0.843, 0.711, 0.533],
  brown = [0.22, 0.101, 0.047],
  orange = [1.04, 0.225, 0.023]
const glyphs = new Map()
function label(m, P, text, x, y, z, w, h, tone, italic = 0) {
  if (!glyphs.has(text)) {
    const points = []
    let advance = 0
    for (const ch of text) {
      if (ch === ' ') {
        advance += 54
        continue
      }
      const [pitch, rings] = field.letters[ch]
      const shapes = rings.map((r) => r.map(([u, v]) => new Vector2(u + advance, v)))
      const outer = shapes.filter(ShapeUtils.isClockWise)
      const holes = shapes.filter((r) => !ShapeUtils.isClockWise(r))
      for (const contour of outer) {
        const faces = ShapeUtils.triangulateShape(contour, holes)
        const vertices = [contour, ...holes].flat()
        for (const face of faces) for (const i of face) points.push(vertices[i])
      }
      advance += pitch
    }
    glyphs.set(
      text,
      points.map((v) => [v.x / advance - 0.5, v.y / 140]),
    )
  }
  for (const [u, v] of glyphs.get(text))
    m.lightbox.vertex(P(x + u * w + v * italic, y + v * h, z), u, v, tone)
}

function frame(P, x, z, angle = 0) {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  return (u, h, d) => P(x + c * u - s * d, h, z + s * u + c * d)
}
const turn = Math.PI / 2
function hip(m, P, w, d, y, h, topW, topD, tone) {
  const ring = (x, z, k) => [P(-x, k, z), P(x, k, z), P(x, k, -z), P(-x, k, -z)]
  const low = ring(w, d, y),
    high = ring(topW, topD, h)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    m.structure.quad(low[i], low[j], high[j], high[i], w / 3, 1, scale(tone, i % 2 ? 0.81 : 1))
  }
  m.structure.quad(...high, 1, 1, tone)
}
function facade(m, P, w, top, tone, bays) {
  const span = (2 * w) / bays
  for (let i = 0; i < bays; i++) {
    const l = i * span - w + 0.08,
      r = l + span - 0.16
    const door = i === Math.floor(bays * 0.5)
    box(m.trim, P, l, r, door ? 0.03 : 0.63, top, 0.08, 0, black)
    box(
      m.glazing,
      P,
      l + 0.08,
      r - 0.08,
      door ? 0.14 : 0.71,
      top - 0.09,
      0.115,
      0.08,
      [0.21, 0.29, 0.345],
    )
    box(m.trim, P, l, r, top - 0.55, top - 0.49, 0.14, 0.09, tone)
    if (door) {
      box(m.trim, P, -0.026 + (l + r) / 2, 0.026 + (l + r) / 2, 0.05, top - 0.52, 0.16, 0.12, metal)
      box(m.trim, P, l + 0.13, r - 0.13, 1.05, 1.12, 0.19, 0.12, metal)
    }
  }
}

const fuel = {
  shell: [4, white, red, 'SHELL'],
  sheetz: [5, red, gold, 'SHEETZ'],
  sunoco: [2, blue, gold, 'SUNOCO'],
  marathon: [3, white, red, 'MARATHON'],
  mobil: [4, white, blue, 'MOBIL'],
  exxon: [3, white, red, 'EXXON'],
  vacant: [4, gray, pale, ''],
}

function fascia(m, P, k, w, h, marked = true) {
  const [_, body, line, text] = fuel[k]
  const strip = (l, r, a, b, d, t) =>
    box(k === 'vacant' ? m.solid : m.lightbox, P, l, r, h + a, h + b, d, 0, t)
  strip(-w, w, -0.84, 0.05, 0.039, body)
  strip(-w, w, -0.84, -0.746, 0.055, line)
  if (!text) return
  if (k === 'sheetz') {
    for (let j = 0; j < 5; j++) {
      const a = (j * Math.PI) / 10,
        b = ((j + 1) * Math.PI) / 10
      const arc = (u, t) => P(u, h - 0.27 + 0.335 * Math.sin(t), 0.05 + 0.26 * Math.cos(t))
      m.tube.quad(arc(-w, a), arc(w, a), arc(w, b), arc(-w, b), 1, 1, scale(red, 1 - j * 0.08))
    }
    strip(-w, w, -0.73, -0.68, 0.072, orange)
    if (!marked) return
    strip(-3.24, 3.24, -0.65, -0.065, 0.34, wine)
    label(m, P, text, 0, h - 0.6, 0.355, 5.15, 0.456, white, 0.045)
  } else if (k === 'sunoco') {
    for (let i = 0; i < 10; i++) {
      const u = -w + i * w * 0.078,
        v = u + 0.078 * w
      const col = i < 5 ? mix(red, gold, i / 5) : mix(gold, blue, (i - 5) / 5)
      m.tube.quad(
        P(u, h - 0.74, 0.065),
        P(v, h - 0.74, 0.065),
        P(v + 0.8, h + 0.04, 0.065),
        P(u + 0.8, h + 0.04, 0.065),
        1,
        1,
        col,
      )
    }
    label(m, P, text, 0, h - 0.62, 0.095, 4.45, 0.51, gold, 0.18)
  } else if (k === 'shell') {
    strip(-w, w, -0.732, -0.47, 0.057, gold)
    strip(-w, w, -0.46, -0.39, 0.063, red)
    strip(-2.29, 2.29, -0.78, 0.051, 0.073, white)
    label(m, P, text, 0, h - 0.62, 0.109, 3.45, 0.537, red)
  } else if (k === 'mobil') {
    label(m, P, 'M', -1.58, h - 0.647, 0.08, 0.98, 0.55, blue)
    label(m, P, 'O', -0.61, h - 0.647, 0.08, 0.92, 0.55, red)
    label(m, P, 'BIL', 0.92, h - 0.647, 0.08, 2.07, 0.55, blue)
  } else {
    const t = Math.min(w * 0.55, 3.15)
    if (k === 'marathon') {
      strip(-w, w, -0.67, -0.18, 0.055, blue)
      strip(-t, t, -0.72, 0.04, 0.07, white)
      label(m, P, text, 0, h - 0.58, 0.085, 1.88 * t, 0.453, blue)
    } else {
      strip(-w, w, -0.55, 0.05, 0.055, red)
      strip(-t, t, -0.73, 0.06, 0.07, white)
      label(m, P, text, 0, h - 0.552, 0.09, 1.68 * t, 0.458, red, 0.066)
    }
  }
}

// Curved fuel hoses follow individual pump heads. Their feet land at
// the apron, independently of the canopy's common roof datum.
function island(m, P, base, k, h, num) {
  const dz = k === 'sheetz' ? 1.59 : 1.13
  const main = k === 'sheetz' ? wine : k === 'sunoco' ? blue : white
  const post = (x, y, z) => P(x, base + y, z)
  box(m.concrete, post, -0.74, 0.74, -0.53, 0.16, dz + 0.56, -dz - 0.56, pale)
  for (const sign of [-1, 1]) {
    const z = sign * dz
    box(m.structure, P, -0.235, 0.235, base + 0.16, h - 0.53, z + 0.236, z - 0.236, main)
    box(m.trim, post, -0.33, 0.33, 0.16, 0.31, z + 0.32, z - 0.32, gray)
    if (k !== 'vacant') {
      box(m.solid, post, -0.33, 0.33, 1.6, 1.97, z + 0.251, z - 0.251, blue)
      const Q = frame(post, 0, z, sign > 0 ? 0 : 2 * turn)
      label(m, Q, String(num), 0, 1.645, 0.265, 0.24, 0.252, white)
    }
  }
  if (k === 'vacant') return
  for (const sign of [-1, 1]) {
    const z = sign * (dz + 0.44)
    for (const u of [-0.458, 0.458]) {
      stem(m.trim, post(u, 0.16, z), post(u, 0.97, z), 0.084, 0.078, gold)
      stem(m.trim, post(u, 0.855, z), post(u, 0.917, z), 0.082, 0.082, black)
    }
    if (k === 'sheetz' || k === 'mobil') {
      box(m.structure, post, -0.238, 0.238, 0.16, 0.87, z + 0.145, z - 0.145, gray)
      box(m.trim, post, -0.264, 0.264, 0.87, 0.998, z + 0.153, z - 0.153, black)
    }
  }
  box(m.structure, post, -0.32, 0.32, 0.16, 1.69, 0.68, -0.68, gray)
  box(m.solid, post, -0.43, 0.43, 1.63, 1.93, 0.81, -0.81, fuel[k][1])
  for (const dir of [-1, 1]) {
    const Q = frame(post, 0, 0, dir * turn)
    box(m.solid, Q, -0.658, 0.658, 0.23, 0.78, 0.333, 0.31, fuel[k][2])
    box(m.trim, Q, -0.337, 0.337, 0.85, 1.48, 0.35, 0.3, black)
    box(m.solid, Q, -0.243, 0.243, 1.12, 1.39, 0.364, 0.344, [0.36, 0.59, 0.58])
    for (const s of [-1, 1]) {
      const hose = [
        [0.6, 1.55],
        [0.79, 1.74],
        [0.909, 1.17],
        [0.875, 0.48],
        [0.735, 0.34],
        [0.57, 0.58],
        [0.54, 1.07],
      ]
      for (let i = 1; i < hose.length; i++) {
        const H = (j) => Q(s * hose[j][0], hose[j][1], 0.377)
        stem(m.trim, H(i - 1), H(i), 0.025, 0.025, black, 4)
      }
      box(m.solid, Q, s * 0.53 - 0.046, s * 0.53 + 0.046, 1, 1.28, 0.41, 0.35, s > 0 ? green : black)
    }
  }
}
function canopy(m, P, rec, ground, close) {
  const k = rec.kind,
    n = fuel[k][0],
    w = rec.size[0] / 2,
    d = rec.size[1] / 2,
    h = rec.rise[1]
  const edge = k === 'sheetz' ? d - 2.96 : d
  box(m.structure, P, -w, w, h - 0.72, h, edge, -d, white)
  if (k === 'sheetz') {
    // Bent leading edge is visible in the mapped outline and overhead view.
    const nodes = [
      [-w, edge],
      [-14.2, 4.6],
      [-4.9, d],
      [4.6, d],
      [14.1, 4.6],
      [w, edge],
    ]
    for (let i = 1; i < nodes.length; i++) {
      const [a, b] = nodes[i - 1],
        [x, z] = nodes[i]
      const A = frame(P, (a + x) * 0.5, (b + z) * 0.5, Math.atan2(z - b, x - a))
      const r = Math.hypot(x - a, z - b) / 2
      for (const y of [h, h - 0.72])
        m.structure.quad(P(a, y, b), P(x, y, z), P(x, y, edge - 0.03), P(a, y, edge - 0.03), 1, 1, white)
      fascia(m, A, k, r, h, i === 3)
    }
  } else fascia(m, frame(P, 0, d), k, w, h)
  fascia(m, frame(P, 0, -d, 2 * turn), k, w, h)
  for (const side of [-1, 1])
    fascia(m, frame(P, side * w, (edge - d) * 0.5, -side * turn), k, (d + edge) / 2, h)
  for (let i = 0; i < n; i++) {
    const x = 2 * w * ((i + 0.5) / n - 0.5)
    const rows = k === 'sunoco' ? [-3.6, 3.6] : [0]
    for (const z of rows) {
      const F = frame(P, x, z)
      const base = ground(x, z)
      if (close) island(m, F, base, k, h, 1 + i + (z > 0 ? n : 0))
      else
        box(m.structure, F, -0.33, 0.33, base - 0.6, h - 0.6, 0.32, -0.32, k === 'sheetz' ? wine : white)
      for (const side of [-1, 1]) {
        const a = side * 2.41
        box(m.structure, F, -0.31, 0.31, h - 0.888, h - 0.713, a + 0.29, a - 0.29, pale)
        if (k !== 'vacant') {
          const h0 = h - 0.899
          m.forecourtLamp.quad(
            F(-0.268, h0, a - 0.26),
            F(0.268, h0, a - 0.26),
            F(0.268, h0, a + 0.26),
            F(-0.268, h0, a + 0.26),
            1,
            1,
            [1, 0.927, 0.82],
          )
        }
      }
    }
  }
}

function diner(m, P) {
  const steel = [0.56, 0.627, 0.674]
  box(m.structure, P, -9.46, 9.43, -1.6, 3.18, 3.8, -7.19, metal)
  box(m.structure, P, -1.77, 3.74, -1.3, 3.52, 7.09, 3.68, gray)
  for (const [x, z, w, angle] of [
    [0, 3.82, 9.39, 0],
    [-9.48, -1.7, 5.41, turn],
    [9.45, -1.7, 5.41, -turn],
    [1, 7.1, 2.61, 0],
  ]) {
    const F = frame(P, x, z, angle)
    facade(m, F, w, 2.67, metal, Math.round(w / 1.17))
    for (let i = 0; i < 6; i++)
      box(m.trim, F, -w, w, 0.07 + i * 0.089, 0.117 + i * 0.089, 0.167, 0.12, steel)
    for (const y of [2.75, 2.91, 3.09])
      box(m.trim, F, -w, w, y, y + 0.069, 0.162, 0.05, y === 2.91 ? green : steel)
    box(m.trim, F, -w - 0.15, w + 0.15, 3.14, 3.28, 0.329, -0.25, gray)
  }
  // A short stoop and light metal rails at the retired entrance.
  box(m.concrete, P, -1.68, 3.64, -0.95, 0.079, 7.69, 7.09, pale)
  for (const [a, b] of [
    [-1.63, -0.09],
    [1.94, 3.61],
  ]) {
    for (let j = 0; j < 2; j++)
      box(m.trim, P, a, b, 0.132 + j * 0.86, 0.183 + j * 0.86, 7.63, 7.58, steel)
    for (let i = 0; i <= 11; i++) {
      const x = a + ((b - a) * i) / 11
      box(m.trim, P, x - 0.022, x + 0.022, 0.112, 1.036, 7.612, 7.568, steel)
    }
  }
  // Rolled stainless perimeter and narrow fluorescent trim survive
  // without claiming the former diner still serves customers.
  for (let j = 0; j < 14; j++) {
    const arc = (x, i) =>
      P(x, 3.21 + 0.52 * Math.sin((i * Math.PI) / 14), 5.73 * Math.cos((i * Math.PI) / 14) - 1.75)
    m.trim.quad(
      arc(-9.64, j),
      arc(9.64, j),
      arc(9.64, j + 1),
      arc(-9.64, j + 1),
      6,
      1,
      scale(steel, 0.8 + (j % 3) * 0.06),
    )
  }
  for (let j = 0; j < 18; j++) {
    const arc = (z, i) =>
      P(0.96 + 2.78 * Math.cos((i * Math.PI) / 18), 3.22 + 1.48 * Math.sin((i * Math.PI) / 18), z)
    m.trim.quad(arc(7.41, j), arc(7.41, j + 1), arc(2.93, j + 1), arc(2.93, j), 1, 1, steel)
    for (const pt of [P(0.96, 3.2, 7.38), arc(7.38, j), arc(7.38, j + 1)])
      m.structure.vertex(pt, 0, 0, black)
  }
  for (const x of [-6, -3.8, 6.43]) box(m.structure, P, x - 1, x + 1, 3.5, 4.18, -1.31, -3.21, gray)
}

// The hotel includes two lower wings around the taller road-facing
// pavilion. Align gable and dormer axes separately from nearby US 30.
function inn(m, P) {
  function wing(F, w, d, h, floors) {
    box(m.structure, F, -w, w, -2, h, d, -d, cream)
    for (const [side, r] of [
      [frame(F, 0, d), w],
      [frame(F, -w, 0, turn), d],
      [frame(F, w, 0, -turn), d],
      [frame(F, 0, -d, 2 * turn), w],
    ]) {
      box(m.stone, side, -r, r, -0.6, 1.5, 0.085, 0.01, brown)
      const count = Math.floor((2 * r) / 3.71)
      for (let i = 0; i < count; i++) {
        const x = ((i + 0.5) * 2 * r) / count - r
        for (let l = 0; l < floors; l++) {
          const y = 0.99 + (l * h) / floors
          box(m.solid, side, x - 0.825, x + 0.825, y - 0.11, y + 1.7, 0.116, 0.033, pale)
          box(m.glazing, side, x - 0.72, x + 0.72, y, y + 1.58, 0.145, 0.109, [0.17, 0.227, 0.26])
          box(m.trim, side, x - 0.027, x + 0.027, y, y + 1.58, 0.163, 0.121, gray)
        }
      }
    }
    hip(
      m,
      F,
      w + 0.43,
      d + 0.43,
      h,
      h + (floors === 4 ? 6.06 : 3.38),
      w * 0.91,
      0.05,
      [0.219, 0.392, 0.289],
    )
  }
  // A north–south ridge west of the low conference wing. Distinguish
  // its cross-gable and the shallow lower roof from a second hotel block.
  wing(frame(P, -18.3, -7, turn), 30.53, 10.51, 13.88, 4)
  wing(frame(P, -26.6, -7.11), 5.44, 8.65, 13.64, 4)
  box(m.structure, P, -7.82, 24.15, -1.62, 4.69, 17.16, -22.47, cream)
  wing(frame(P, 10.14, 4.63), 12.73, 6.6, 5.73, 1)
  box(m.structure, P, 23.31, 32, -1.55, 4.74, -1.45, -11.54, cream)
  wing(frame(P, -17.27, 20.69, turn), 7.72, 6.85, 13.55, 4)
  wing(frame(P, 0.0, 22.54, turn), 6.58, 11.17, 3.67, 1)
  box(m.structure, P, -11.3, 4.58, 3.41, 3.96, 37.04, 28.94, cream)
  for (const x of [-10.43, 3.71]) {
    box(m.stone, P, x - 0.62, x + 0.62, -1, 1.65, 36.8, 35.47, brown)
    box(m.structure, P, x - 0.4, x + 0.4, 1.65, 3.46, 36.5, 35.68, cream)
  }
  hip(m, frame(P, -3.4, 32.7), 8.14, 4.67, 3.96, 6.17, 3.43, 0.07, [0.219, 0.392, 0.289])
  label(m, frame(P, 0, 29.33), 'HOLIDAY INN EXPRESS', 0, 5.92, 0.25, 12.32, 0.815, green)
}

// Each part uses its own street-facing plane, including recessed wings.
const businesses = {
  mcd: ['MCDONALD’S', gray, black, white],
  sacs: ['SAC’S', cream, [0.083, 0.39, 0.494], red],
  coffee: ['STARBUCKS', brown, green, white],
  pizza: ['PIZZA HUT', brown, red, white],
  mart: ['FRESH MART', cream, blue, white],
  quick: ['QUICK STOP', pale, white, blue],
  oasis: ['TRAVELERS’ OASIS', cream, green, white],
  taco: ['TACO BELL', cream, [0.213, 0.051, 0.327], white],
  plaza: ['GATEWAY', cream, [0.049, 0.219, 0.17], gold],
  gifts: ['GIFTS & SOUVENIRS', white, [0.033, 0.157, 0.097], gold],
  sheetzStore: ['SHEETZ', [0.386, 0.117, 0.066], wine, white],
}
function store(m, P, rec) {
  const k = rec.kind,
    [name, tone, sash, ink] = businesses[k]
  let w = rec.size[0] / 2,
    d = rec.size[1] / 2,
    h = rec.rise[1]
  let front = d,
    x = 0
  const wall = k === 'pizza' || k === 'coffee' || k === 'sheetzStore' ? 'brick' : 'structure'
  if (k === 'pizza') h = 4.58
  if (k === 'sacs') {
    const l = P(-4, h + 2.02, d + 0.18),
      r = P(4, h + 0.03, d + 0.18)
    for (const point of [l, P(-4, h, d + 0.18), r]) m.structure.vertex(point, 0, 0, cream)
  }
  if (k === 'mcd') {
    x = 3.12
    w = 6.48
    box(m.structure, P, -9.57, -3.12, -1, 3.74, 5.79, 0.7, brown)
    facade(m, frame(P, -6.4, 5.79), 2.95, 2.87, black, 3)
    box(m.solid, P, -9.54, -3.18, 2.93, 3.31, 6.22, 5.76, red)
  }
  if (k === 'coffee' || k === 'oasis') {
    front = d - 2.36
    const center = k === 'coffee' ? -2.89 : -0.54
    box(m.structure, P, center - 2.44, center + 2.44, -1, h + 0.61, d, front - 0.31, tone)
    facade(m, frame(P, center, d), 2.3, 3.18, gray, 3)
  }
  if (k === 'gifts') {
    w = 5.08
    x = 7.22
    box(m.structure, P, -12.19, 3.26, -1, 4.43, -12.68, -d, white)
  }
  if (k === 'mart') d = 1.46
  if (k === 'sheetzStore') {
    x = 0.11
    w = 9
    front = 13.27
    box(m.brick, P, 1, 9, -1, h, 16.07, 12, tone)
    facade(m, frame(P, 5, 16.07), 3.92, 3.22, black, 5)
    box(m.solid, P, 1, 9, h - 0.98, h - 0.1, 16.2, 16.03, wine)
    label(m, P, name, 5, h - 0.84, 16.23, 5.23, 0.61, white)
  }
  const F = frame(P, x, front)
  box(m[wall], P, x - w, x + w, -2, h, front, -d, tone)
  box(m.trim, P, x - w - 0.12, x + w + 0.12, h - 0.1, h + 0.075, front + 0.11, -d - 0.11, gray)
  facade(m, F, w - 0.42, Math.min(3, h - 1.16), gray, Math.ceil(w * 0.78))
  for (const s of [-1, 1]) {
    const side = frame(P, x + s * w, (front - d) * 0.5, -s * turn)
    if (k !== 'gifts')
      facade(m, side, (front + d) * 0.38, Math.min(2.7, h - 1.21), gray, Math.ceil(d * 0.53))
    box(m.solid, side, -(front + d) / 2, (front + d) / 2, h - 1.02, h - 0.14, 0.13, -0.01, sash)
  }
  let y = h - 0.95,
    z = 0.33
  if (k === 'pizza') {
    hip(m, frame(P, 0, 0), w + 0.39, d + 0.39, h, 7.16, 4.8, 9.6, [0.071, 0.05, 0.051])
    hip(m, P, 4.17, 6, 7.13, 8.38, 2.97, 4.73, [0.093, 0.042, 0.035])
    const side = frame(P, -w, 0, turn)
    label(m, side, name, 0, h - 0.851, 0.24, 6.33, 0.617, white, 0.119)
  } else if (k === 'plaza') {
    hip(m, P, w + 0.4, d + 0.39, h, h + 2.18, w - 3.4, d - 3.41, [0.142, 0.33, 0.246])
    for (let i = -6; i <= 6; i++) {
      const u = i * 4.08
      box(m.structure, F, u - 0.15, u + 0.15, 0, 4.63, 0.72, 0.3, white)
      box(m.glazing, F, u - 1.78, u + 1.78, 5.6, 7.3, 0.07, 0, [0.182, 0.257, 0.245])
    }
    box(m.lightbox, F, -w + 0.47, w - 0.47, 4.56, 4.96, 0.82, 0.004, green)
    box(m.trim, F, -11, 11, h + 1.94, h + 2.03, -3.78, -3.92, gray)
    y = h + 2.05
    z = -3.7
    for (const u of [-11, 11])
      box(m.structure, F, u - 0.128, u + 0.128, h + 0.93, y + 1.8, z, z - 0.25, gray)
  } else if (k === 'gifts') {
    hip(m, frame(P, x, 0, turn), d + 0.25, w + 0.32, h - 0.22, h + 1.42, d - 0.64, 0.08, black)
    const side = frame(P, 2.14, 2, turn)
    facade(m, side, 13.3, 3.21, green, 12)
    box(m.structure, side, -17.4, 17.4, h - 1.58, h + 0.09, 0.091, -0.12, sash)
    label(m, side, name, 0, h - 1.34, 0.18, 27.97, 1.2, ink)
  } else {
    for (const u of [-w * 0.5, w * 0.5])
      box(m.structure, P, x + u - 0.76, x + u + 0.76, h, h + 0.7, -1, -2.43, metal)
  }
  const wide = k === 'plaza' ? 20 : Math.min(w * 1.55, Math.max(name.length * 0.656, 4.76))
  const height = k === 'plaza' ? 1.8 : Math.min(0.67, (wide / name.length) * 1.06)
  if (k !== 'plaza') box(m.lightbox, F, -w - 0.12, w + 0.12, y - 0.165, y + 0.85, z - 0.036, -0.03, sash)
  const signX = k === 'coffee' ? 5.86 : k === 'oasis' ? 7.74 : k === 'sheetzStore' ? -4.41 : 0
  label(m, F, name, signX, y, z, wide, height, ink)
  if (k === 'coffee' || k === 'oasis') {
    const u = k === 'coffee' ? -2.89 : -0.54
    box(m.trim, P, u - 2.77, u + 2.77, 3.22, 3.44, d + 0.29, d - 0.32, black)
    box(m.solid, P, u - 2.2, u + 2.2, h - 0.56, h - 0.43, d + 0.04, d - 0.13, sash)
    const left = k === 'oasis' ? 'DUNKIN’' : 'SUBPLICITY'
    label(
      m,
      F,
      left,
      k === 'oasis' ? -9.6 : -9.18,
      y,
      0.347,
      k === 'oasis' ? 6 : 5.54,
      0.56,
      k === 'oasis' ? orange : white,
    )
  }
  if (k === 'mart' || k === 'quick' || k === 'coffee' || k === 'oasis' || k === 'taco') {
    const awning = k === 'oasis' ? orange : k === 'quick' ? blue : sash
    const colors = k === 'oasis' ? [orange, wine] : [awning, scale(awning, 0.91)]
    const start = k === 'coffee' ? -0.17 : k === 'oasis' ? -w + 0.1 : -w + 0.37
    const end = k === 'oasis' ? -3.22 : w - 0.37
    const count = Math.ceil((end - start) / 0.66)
    const lower = Math.min(y - 0.45, 3.09)
    for (let i = 0; i < count; i++) {
      const a = start + (i * (end - start)) / count,
        b = start + ((i + 1) * (end - start)) / count
      m.solid.quad(
        F(a, lower, 0.736),
        F(b, lower, 0.736),
        F(b, lower + 0.33, 0.13),
        F(a, lower + 0.33, 0.13),
        1,
        1,
        colors[i % 2],
      )
      box(m.solid, F, a, b, lower - 0.12, lower, 0.735, 0.679, scale(colors[i % 2], 0.86))
    }
  }
  if (k === 'mcd') {
    const G = frame(F, 0, 0.21)
    for (const a of [-0.57, 0.57])
      for (let i = 0; i < 14; i++) {
        const pt = (j) =>
          G(a + 0.57 * Math.cos((j * Math.PI) / 14), 3.97 + 1.54 * Math.sin((j * Math.PI) / 14), 0.31)
        stem(m.tube, pt(i), pt(i + 1), 0.103, 0.103, gold, 5)
      }
  }
}

// Follow the terrain on a grid of small triangles. Keep parking area
// polygons distinct from the inferred aprons immediately beneath pumps.
function paved(batch, city, clearance, points, offset, tone) {
  const ring = points.map(([x, z]) => new Vector2(x, z))
  const vertex = ([x, z]) => batch.vertex([x, city.ground(x, z) + offset, z], x / 3, z / 3, tone)
  function face(a, b, c) {
    const u = a.distanceTo(b),
      v = a.distanceTo(c),
      w = b.distanceTo(c)
    if (Math.max(u, v, w) > 4.3) {
      const mid = (a, b) => a.clone().lerp(b, 0.5)
      if (u >= v && u >= w) {
        const h = mid(a, b)
        face(a, h, c)
        face(h, b, c)
      } else if (v >= w) {
        const h = mid(a, c)
        face(a, b, h)
        face(h, b, c)
      } else {
        const h = mid(b, c)
        face(a, b, h)
        face(a, h, c)
      }
      return
    }
    const x = (a.x + b.x + c.x) / 3,
      z = (a.y + b.y + c.y) / 3
    if (clearance.point(x, z, city.ground(x, z) - 0.6, 2.95, 2)) return
    vertex(a)
    vertex(b)
    vertex(c)
  }
  for (const [i, j, k] of ShapeUtils.triangulateShape(ring, [])) face(ring[i], ring[k], ring[j])
}
export function breezewoodBuildings(group, city, p, skip, clearance) {
  if (!city?.project || !city.ground) return
  const [ox, oz] = city.project(...field.origin)
  if (!(Math.hypot(p.x - ox, p.z - oz) < 880)) return
  const taken = new Set(skip),
    kinds = {},
    aprons = []
  const m = Object.fromEntries(
    [
      'structure',
      'concrete',
      'trim',
      'glazing',
      'solid',
      'brick',
      'stone',
      'asphalt',
      'tube',
      'forecourtLamp',
      'lightbox',
    ].map((k) => [k, new Batch()]),
  )
  const known = new Map(city.buildings?.map((b) => [b.id, b]))
  for (const rec of field.survey) {
    const [x, z] = [ox + rec.center[0], oz + rec.center[1]],
      h = city.ground(x, z)
    const distance = Math.hypot(x - p.x, z - p.z)
    if (distance > 570 || !Number.isFinite(h) || taken.has(rec.id)) continue
    const b = known.get(rec.id)
    if (b?.survey || (b && clearance.intersects(b))) continue
    const P = frame((u, y, t) => [u, h + y, t], x, z, (rec.angle * Math.PI) / 180)
    const ring = (w, d) =>
      [
        [-w, d],
        [w, d],
        [w, -d],
        [-w, -d],
      ].map(([u, v]) => {
        const [a, , c] = P(u, 0, v)
        return [a, c]
      })
    const [w, d] = rec.size.map((v) => v / 2)
    if (clearance.intersects({ base: 0, height: rec.rise[3] + 2, outline: ring(w + 0.44, d + 0.44) }))
      continue
    if (fuel[rec.kind]) {
      const ground = (u, v) => {
        const [a, , c] = P(u, 0, v)
        return city.ground(a, c) - h
      }
      canopy(m, P, rec, ground, distance < 280)
      paved(m.concrete, city, clearance, ring(w + 3.5, d + 5.5), -0.093, [0.558, 0.534, 0.493])
      aprons.push([x, z, Math.hypot(w + 5, d + 7)])
    } else if (rec.kind === 'diner') diner(m, P)
    else if (rec.kind === 'inn') inn(m, P)
    else store(m, P, rec)
    taken.add(rec.id)
    const key = 'breezewood' + rec.kind[0].toUpperCase() + rec.kind.slice(1)
    kinds[key] = (kinds[key] || 0) + 1
  }
  const added = measuredStrip(m, city, p, taken, clearance)
  if (added) kinds.breezewoodMeasured = added
  if (!Object.keys(kinds).length) return
  for (const region of field.aprons) {
    const points = region.map(([x, z]) => [ox + x, oz + z])
    if (points.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 395))
      paved(m.asphalt, city, clearance, points, -0.211, [0.354, 0.342, 0.33])
  }
  // Estimated stall paint along the outer edges, never across pump aisles.
  for (const [x, z, count, angle] of [
    [-311, 114, 14, 0.15],
    [-43, 74, 17, 0.033],
    [83, 84, 6, -1.62],
    [202, 94, 6, 0.5],
    [251, -24, 9, -0.053],
    [-222, -32, 6, -1.21],
  ]) {
    if (Math.hypot(ox + x - p.x, oz + z - p.z) > 285) continue
    const F = frame((u, _, v) => [u, v], ox + x, oz + z, angle)
    for (let i = 0; i < count; i++) {
      const a = i * 2.87
      paved(
        m.solid,
        city,
        clearance,
        [F(a, 0, -2.48), F(a + 0.125, 0, -2.48), F(a + 0.125, 0, 2.48), F(a, 0, 2.48)],
        -0.128,
        [0.745, 0.73, 0.68],
      )
    }
  }
  for (const area of field.parking) {
    const points = area.ring.map(([x, z]) => [ox + x, oz + z])
    if (points.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 445))
      paved(m.asphalt, city, clearance, points, -0.175, [0.257, 0.237, 0.218])
  }
  for (const [k, batch] of Object.entries(m))
    batch.draw(group, k, !['glazing', 'asphalt', 'concrete'].includes(k))
  return { skip: taken, kinds, open: (x, z) => aprons.some(([u, v, r]) => Math.hypot(x - u, z - v) < r) }
}
