// These signs are full 3D cabinet silhouettes with lettering on both faces.
// The local frame and source photos live in docs/field/breezewood-signs.md.
import { ShapeUtils, Vector2 } from 'three'
import { Batch } from './batch.js'
import { box, stem, turn, scale } from './peninsula-mesh.js'
import survey from '../data/districts/breezewood-signs.json' with { type: 'json' }

const white = [1.31, 1.32, 1.27],
  black = [0.024, 0.025, 0.027],
  red = [1.03, 0.015, 0.009],
  blue = [0.009, 0.059, 0.39],
  gold = [1.42, 0.95, 0.009],
  green = [0.007, 0.205, 0.113],
  metal = [0.4, 0.419, 0.41],
  brown = [0.14, 0.037, 0.017],
  pale = [0.81, 0.78, 0.69],
  orange = [1.34, 0.207, 0.003],
  mint = [0.236, 0.69, 0.014]
const glyphs = new Map()
function type(line) {
  if (glyphs.has(line)) return glyphs.get(line)
  let x = 0
  const points = []
  for (const key of line) {
    if (key === ' ') {
      x += 520
      continue
    }
    const [advance, shapes] = survey.overpass[key]
    const contours = shapes.map((a) => a.map(([u, v]) => new Vector2(x + u, v)))
    const ring = contours.find(ShapeUtils.isClockWise)
    const holes = contours.filter((r) => r !== ring)
    const triangles = ShapeUtils.triangulateShape(ring, holes)
    const all = [ring, ...holes].flat()
    for (const face of triangles) for (const j of face) points.push(all[j])
    x += advance
  }
  const coords = points.map((p) => [p.x / x - 0.5, p.y / survey.cap - 0.5])
  glyphs.set(line, coords)
  return coords
}
const ellipse = (w, h, n = 36) =>
  Array.from({ length: n }, (_, i) => [
    (w * Math.cos((i * turn) / n)) / 2,
    (h * Math.sin((i * turn) / n)) / 2,
  ])
const rect = (w, h) => [
  [-w / 2, -h / 2],
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
]
function sign(body, paint, tubes, P, site) {
  const { kind, width: w, height: t } = site
  const faces = [P, (x, y, d) => P(-x, y, -d)]
  // Local x runs along the survey's principal axis. Match the painted
  // parts to one cabinet so the west and east lettering read independently.
  const panel = (x, y, path, color, depth = 0.31) => {
    const hull = path.map(([a, b]) => new Vector2(x + a, y + b))
    const tri = ShapeUtils.triangulateShape(hull, [])
    for (let i = 0; i < path.length; i++) {
      const a = hull[i],
        b = hull[(i + 1) % path.length]
      body.quad(
        P(a.x, a.y, depth),
        P(a.x, a.y, -depth),
        P(b.x, b.y, -depth),
        P(b.x, b.y, depth),
        0.25,
        0.5,
        scale(color, 0.52),
      )
    }
    for (const F of faces)
      for (const [i, j, k] of tri)
        for (const m of [i, j, k]) {
          const a = hull[m]
          paint.vertex(F(a.x, a.y, depth), 0.5, 0.5, color)
        }
  }
  const ink = (x, y, path, c, d = 0.37) => {
    const v = path.map(([u, v]) => new Vector2(x + u, y + v))
    for (const tri of ShapeUtils.triangulateShape(v, []))
      for (const F of faces) for (const i of tri) paint.vertex(F(v[i].x, v[i].y, d), 0.55, 0.55, c)
  }
  const label = (str, y, width, h, c, x = 0, slant = 0, d = 0.44) => {
    for (const F of faces)
      for (const [a, b] of type(str))
        paint.vertex(F(x + a * width + b * h * slant, y + b * h, d), 0.45, 0.45, c)
  }
  const board = (y, width, h, c) => {
    panel(0, y, rect(width, h), black)
    ink(0, y, rect(width - 0.09, h - 0.09), c, 0.342)
  }
  const line = (str, y, width, h, c, fg = white, slant = 0) => {
    board(y, width, h, c)
    label(str, y, width * 0.87, h * 0.52, fg, 0, slant)
  }
  const rim = (y, width, h, c) => {
    panel(0, y, ellipse(width, h), c)
    ink(0, y, ellipse(width - 0.15, h - 0.15), white, 0.338)
    ink(0, y, ellipse(width - 0.25, h - 0.25), c, 0.357)
  }
  const high = t > 17
  const pair = [
    'sunoco',
    'bp',
    'forbes',
    'mobil',
    'dunkin',
    'garage',
    'gateway',
    'gift',
    'marathon',
    'exxon',
  ].includes(kind)
  const post = ['sunoco', 'bp', 'forbes', 'mobil', 'marathon', 'sheetz'].includes(kind)
    ? pale
    : kind === 'gateway'
      ? brown
      : kind === 'quick'
        ? blue
        : black
  const radius = (high ? 0.38 : 0.264) * (pair ? 0.61 : 1)
  const spread =
    w *
    ({
      sunoco: 0.161,
      bp: 0.36,
      forbes: 0.436,
      mobil: 0.4,
      dunkin: 0.347,
      garage: 0.444,
      gateway: 0.432,
      gift: 0.372,
      marathon: 0.386,
      exxon: 0.367,
    }[kind] || 0)
  for (const x of pair ? [-spread, spread] : [0]) {
    const top = kind === 'arches' ? t - w * 0.87 : t - Math.min(w * 0.42, 1.1)
    const r = radius
    box(body, P, x - r * 1.63, x + r * 1.63, -0.83, 0.245, r * 1.63, -r * 1.63, metal)
    box(body, P, x - r * 1.34, x + r * 1.34, 0.245, 0.32, r * 1.34, -r * 1.34, black)
    stem(body, P(x, 0.31, 0), P(x, top, 0), r, r * 0.79, post, 12)
    for (const h of [1.05, top * 0.51, top - 0.32])
      stem(body, P(x, h, 0), P(x, h + 0.072, 0), r * 1.08, r * 1.08, scale(post, 0.71), 12)
  }
  if (pair) box(body, P, -spread, spread, t - 1.62, t - 1.44, 0.12, -0.12, post)
  const rays = (y, r, n, tone, ratio, z, phase = 0) => {
    ink(
      0,
      y,
      Array.from({ length: n * 2 }, (_, j) => {
        const a = (j * turn) / (n * 2) + phase,
          b = j % 2 ? r * ratio : r
        return [b * Math.cos(a), b * Math.sin(a)]
      }),
      tone,
      z,
    )
  }
  const shell = (y, r) => {
    const fan = []
    for (let j = 0; j <= 40; j++)
      fan.push([r * Math.cos((j * Math.PI) / 40), r * Math.sin((j * Math.PI) / 40)])
    fan.push(
      [-r * 0.61, -r * 0.72],
      [-r * 0.29, -r * 0.72],
      [0, -r * 0.85],
      [r * 0.29, -r * 0.72],
      [r * 0.61, -r * 0.72],
    )
    ink(0, y, fan, red)
    for (let j = 0; j < 7; j++) {
      const a = (j * Math.PI) / 7 + 0.045,
        b = ((j + 1) * Math.PI) / 7 - 0.045
      const top = (u) => [r * 0.84 * Math.cos(u), r * 0.84 * Math.sin(u)]
      ink(
        0,
        y,
        [
          [0.18 * r * Math.cos(a), -r * 0.6],
          top(a),
          top((a + b) / 2),
          top(b),
          [0.18 * r * Math.cos(b), -r * 0.6],
        ],
        gold,
        0.399,
      )
    }
  }
  const arrow = (y, d, s) => {
    const shape = [
      [-0.51, 0],
      [0, 0.248],
      [0.51, 0],
      [0, -0.248],
    ].map(([a, b]) => [a * s, b * s])
    const angle = 0.58 * d
    const stroke = [
      [-0.39, 0.035],
      [-0.39, 0.1],
      [-0.52, 0],
      [-0.39, -0.1],
      [-0.39, -0.035],
      [0.39, -0.035],
      [0.39, -0.1],
      [0.52, 0],
      [0.39, 0.1],
      [0.39, 0.035],
    ].map(([a, b]) => [
      (a * Math.cos(angle) - b * Math.sin(angle)) * s,
      (a * Math.sin(angle) + b * Math.cos(angle)) * s,
    ])
    if (kind === 'sunoco') panel(0, y, stroke, red, 0.263)
    else ink(0, y, stroke, red, 0.35)
    if (kind === 'sunoco') panel(0, y, shape, blue)
    else ink(0, y, shape, blue, 0.37)
    ink(
      0,
      y,
      shape.map(([a, b]) => [a * 0.93, b * 0.93]),
      gold,
      0.396,
    )
    label('SUNOCO', y, s * 0.795, s * 0.14, white, 0, 0.24, 0.416)
    label('SUNOCO', y, s * 0.745, s * 0.127, blue, 0, 0.24, 0.454)
  }
  const blankPrices = (y, s, fill) => {
    for (let j = 0; j < 3; j++) {
      const c = y - j * s * 0.214
      board(c, s, s * 0.212, fill)
      label(['REGULAR', 'PREMIUM', 'DIESEL'][j], c, s * 0.414, s * 0.067, white, -s * 0.239)
      ink(s * 0.216, c, rect(s * 0.48, 0.164 * s), black)
      // Dark digit cells. Neither a live quote nor a dated fuel price.
      for (let k = 0; k < 3; k++)
        ink(
          (0.06 + k * 0.15) * s,
          c,
          rect(s * 0.098, s * 0.12),
          j === 2 ? [0.016, 0.038, 0.027] : [0.084, 0.018, 0.016],
          0.403,
        )
    }
  }
  switch (kind) {
    case 'arches': {
      const y = t - 0.87 * w
      for (const side of [-1, 1]) {
        const points = []
        for (let j = 0; j <= 24; j++) {
          const a = (j * Math.PI) / 24
          points.push(
            P(
              w * (side * 0.209 + 0.207 * Math.cos(a)),
              y + w * (0.17 + 0.67 * Math.sin(a)),
              side * 0.046,
            ),
          )
          if (j) stem(tubes, points[j - 1], points[j], w * 0.039, w * 0.039, gold, 10)
        }
      }
      panel(
        0,
        y,
        [
          [-0.51, 0.17],
          [0.51, 0.17],
          [0.47, -0.16],
          [0, -0.18],
          [-0.47, -0.16],
        ].map(([a, b]) => [a * w, b * w]),
        red,
      )
      label("MCDONALD'S", y + 0.036 * w, 0.932 * w, 0.116 * w, white)
      label('RESTAURANT', y - 0.089 * w, 0.624 * w, 0.05 * w, white)
      break
    }
    case 'sheetz':
      line('SHEETZ', t - 0.92, w, 1.84, red, white, 0.22)
      blankPrices(t - 2.29, w * 0.87, green)
      break
    case 'bp': {
      board(t - w * 0.5, w, w, white)
      for (let j = 0; j < 4; j++)
        rays(
          t - w * 0.533,
          w * [0.429, 0.327, 0.241, 0.142][j],
          18,
          [green, mint, gold, white][j],
          0.721,
          0.37 + 0.016 * j,
          j * 0.089,
        )
      label('BP', t - 0.47, 0.74, 0.348, green, 1.46)
      line('PERKINS', t - 9.13, w, 1.84, green, white, 0.24)
      break
    }
    case 'shell':
      board(t - w / 2, w, w, white)
      shell(t - w * 0.54, w * 0.43)
      line("SAC'S", t - w - 1.29, w, 1.89, black, white, 0.17)
      line('ATM', t - w - 2.79, w, 1.03, white, red)
      break
    case 'shellPrice':
      board(t - w / 2, w, w, white)
      shell(t - w * 0.54, w * 0.415)
      blankPrices(t - w - 0.28, w, red)
      break
    case 'perkins':
      rim(t - 1.41, w, 2.78, green)
      label('PERKINS', t - 1.186, w * 0.805, 0.81, white, 0, 0.33)
      label('BAKERY', t - 1.97, w * 0.43, 0.317, gold)
      break
    case 'garage':
      line('TRUCK GARAGE', t - 0.7, w, 1.397, blue)
      line('TIRES   REPAIR', t - 1.816, w, 0.82, white, red)
      line('TRUCK WASH', t - 2.921, w, 1.29, red)
      line('MICHELIN', t - 4.59, w, 1.09, blue, gold, 0.15)
      break
    case 'flying':
      line('FLYING J', t - 1.27, w, 2.52, red, white, 0.25)
      line('DIESEL', t - 3.49, w * 0.68, 1.91, black, mint)
      break
    case 'coffee': {
      const y = t - w * 0.51
      rim(y, w, w, green)
      rays(y + 0.656, 0.24, 5, white, 0.456, 0.39, Math.PI / 2)
      ink(0, y + 0.2, ellipse(0.55, 0.55), white, 0.389)
      ink(
        0,
        y - 0.36,
        [
          [0, 0.369],
          [0.48, -0.48],
          [0, -0.625],
          [-0.48, -0.48],
        ],
        white,
        0.391,
      )
      for (const s of [-1, 1])
        for (let j = 0; j < 3; j++) {
          const u = 0.28 + 0.21 * j
          ink(
            0,
            y,
            [
              [u, 0.6],
              [u + 0.19, 0.48],
              [u + 0.258, -0.2],
              [u + 0.473, -0.44],
              [u + 0.233, -0.372],
              [u + 0.099, 0.098],
            ].map(([a, b]) => [a * s, b]),
            white,
            0.409,
          )
        }
      line('DRIVE THRU', t - w - 0.37, w, 0.736, white, black)
      break
    }
    case 'pizza':
      panel(0, t - w * 0.5, ellipse(w, w), black)
      ink(
        0,
        t - 0.799,
        [
          [-1.21, -0.057],
          [-0.571, 0.174],
          [-0.388, 0.51],
          [0.369, 0.51],
          [0.571, 0.162],
          [1.21, -0.057],
          [0.03, -0.401],
        ],
        red,
      )
      label('PIZZA', t - 1.538, 1.954, 0.486, white, 0, 0.233)
      label('HUT', t - 2.139, 1.376, 0.524, white, 0, 0.233)
      break
    case 'sunoco':
      arrow(t - 0.302 * w, -1, w)
      break
    case 'forbes':
      panel(0, t - 1.88, ellipse(w * 0.856, 3.644), white)
      board(t - 3.29, w, 2.71, white)
      label('FORBES ROAD', t - 2.74, w * 0.86, 0.484, black)
      label('CONFERENCE CENTER', t - 3.61, w * 0.838, 0.287, black)
      board(t - 5.96, w, 2.552, blue)
      ink(-1.46, t - 5.96, rect(2.132, 2.421), green)
      label('H', t - 5.96, 1.85, 1.721, white, -1.46, 0.237)
      label('HOLIDAY INN', t - 5.548, 2.28, 0.358, white, 1.083, 0.144)
      label('EXPRESS', t - 6.381, 2.484, 0.561, white, 1.083, 0.211)
      break
    case 'fresh':
      board(t - 1.21, w, 2.416, blue)
      arrow(t - 1.225, -1, w * 0.912)
      blankPrices(t - 2.89, w, red)
      line('FRESH MART', t - 4.926, w, 0.921, blue)
      break
    case 'dunkin':
      board(t - 1.92, w, 3.815, white)
      label("DUNKIN'", t - 1.153, w * 0.815, 0.777, orange)
      label('PIZZA', t - 2.61, w * 0.667, 0.7, black)
      break
    case 'quick':
      panel(0, t - 2.37, ellipse(w, w), white)
      board(t - 4.751, w, 4.762, white)
      label('BREEZEWOOD', t - 2.79, w * 0.91, 0.672, blue)
      label('QUICK', t - 4.26, w * 0.9, 0.81, blue)
      label('STOP', t - 5.816, w * 0.753, 0.834, blue)
      break
    case 'mobil':
      board(t - 1.55, w, 3.075, white)
      label('M', t - 1.55, 1.39, 1.369, blue, -1.87)
      label('O', t - 1.551, 1.209, 1.283, red, -0.584)
      label('BIL', t - 1.55, 2.44, 1.336, blue, 1.24)
      line("DUNKIN'", t - 3.957, w * 0.736, 1.224, white, orange)
      line('PIZZA', t - 5.347, w * 0.736, 1.231, white, red)
      break
    case 'gift':
      line('GIFTS', t - 0.895, w, 1.787, black, gold)
      line('SOUVENIRS', t - 2.268, w, 0.941, black, gold)
      break
    case 'marathon':
      board(t - 1.054, w, 2.104, white)
      ink(0, t - 1.054, ellipse(2.841, 2.013, 6), blue)
      ink(0, t - 1.054, ellipse(2.629, 1.861, 6), white, 0.4)
      label('M', t - 0.864, 1.682, 0.871, red)
      label('MARATHON', t - 1.551, 1.817, 0.261, blue)
      line('DIESEL', t - 2.892, w * 0.777, 0.86, black)
      break
    case 'exxon':
      board(t - 1.307, w, 2.614, white)
      label('EXXON', t - 1.285, w * 0.797, 1.114, red, 0, 0.037)
      ink(
        0,
        t - 1.307,
        [
          [-0.648, 0.563],
          [-0.379, 0.563],
          [0.638, -0.848],
          [0.367, -0.848],
        ],
        red,
        0.473,
      )
      break
    case 'gateway':
      panel(0, t - 2.22, ellipse(w, 4.44), brown)
      label('GATEWAY', t - 1.947, w * 0.794, 1.083, gold)
      label('TRAVEL PLAZA', t - 3.173, w * 0.643, 0.476, white)
      line("ARBY'S", t - 5.252, w * 0.809, 1.403, white, red)
      line("DUNKIN'", t - 6.907, w * 0.809, 1.594, white, orange)
      line('PIZZA', t - 8.648, w * 0.808, 1.574, red)
      break
  }
}
export function breezewoodSigns(group, city, p, skip, clearance) {
  if (!city?.project || !city.ground || !clearance?.point) return
  const [x, z] = city.project(...survey.origin)
  if (!(Math.hypot(x - p.x, z - p.z) < 1200)) return
  const body = new Batch(),
    paint = new Batch(),
    tubes = new Batch(),
    sites = []
  for (const site of survey.pylons) {
    const a = (site.axis * turn) / 360,
      c = Math.cos(a),
      s = Math.sin(a)
    const X = x + site.x,
      Z = z + site.z
    if (Math.hypot(X - p.x, Z - p.z) > 805) continue
    const y = city.ground(X, Z)
    if (!Number.isFinite(y)) continue
    const P = (u, h, v) => [X + c * u - s * v, y + h, Z + s * u + c * v]
    if (
      [-0.5, -0.25, 0, 0.25, 0.5].some((d) => {
        const [u, , v] = P(site.width * d, 0, 0)
        return clearance.point(u, v, y, 0.68, site.height)
      })
    )
      continue
    sites.push([X, Z])
    sign(body, paint, tubes, P, site)
  }
  if (!sites.length) return
  body.draw(group, 'trim', true)
  paint.draw(group, 'lightbox', true)
  tubes.draw(group, 'tube', true)
  return {
    skip: new Set(skip),
    kinds: { breezewoodPylons: sites.length },
    open: (u, v) => sites.some(([a, b]) => Math.hypot(u - a, v - b) < 3.75),
  }
}
