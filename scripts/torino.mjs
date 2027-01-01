// Original 1974 hardtop mesh. Run node scripts/torino.mjs from the project root.
// Metres, +X passenger side, +Y up, nose toward -Z. See docs/field/torino.md.
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { writeFileSync } from 'node:fs'
import { hardtop } from '../src/troutdale.js'

const V = (...p) => new T.Vector3(...p)
const { sin, cos, PI, abs, sqrt, max, min } = Math
const tau = 2 * PI
const mix = T.MathUtils.lerp
const band = (x, c, w) => Math.exp(-(((x - c) / w) ** 2))
const root = new T.Group()
root.name = 'GranTorino1974'
const shell = new T.Group()
shell.name = 'Hardtop'
root.add(shell)
function finish(name, color, roughness, metalness = 0, other = {}) {
  const mat = new T.MeshStandardMaterial({
    name,
    color,
    roughness,
    metalness,
    side: T.DoubleSide,
    ...other,
  })
  return mat
}
const paint = finish('WimbledonWhite', 0xe4e4d9, 0.237, 0.16)
const chrome = finish('Brightwork', 0xdee3e6, 0.148, 0.9)
const brushed = finish('SatinAlloy', 0xadb3b9, 0.34, 0.72)
const rubber = finish('Seals', 0x17191a, 0.77)
const tire = finish('Sidewall', 0x212222, 0.88)
const voids = finish('Recess', 0x090909, 0.95)
const glass = finish('SmokedGlass', 0x536770, 0.113, 0.33, {
  transparent: true,
  opacity: 0.64,
  depthWrite: false,
})
const silver = finish('SealedBeam', 0xe3e4d8, 0.21, 0.19, {
  emissive: 0xffedba,
  emissiveIntensity: 0.18,
})
const amber = finish('Signal', 0xdb7009, 0.34, 0.09, { emissive: 0xff6800, emissiveIntensity: 0.2 })
const lamps = finish('RubyLens', 0xb5090a, 0.18, 0.13, { emissive: 0xf80f04, emissiveIntensity: 0.24 })
const red = finish('RubyPrisms', 0x690907, 0.34, 0.16)
const filament = finish('Defogger', 0x594738, 0.51, 0.15)
const reverse = finish('Reverse', 0xe3dcc4, 0.26, 0.21)
const leather = finish('Saddle', 0x8c6545, 0.61)
const cabin = finish('Dash', 0x292324, 0.7)
const piping = finish('Piping', 0xd6c6a3, 0.55)
const yellow = finish('OregonGold', 0xf5c648, 0.51, 0, { emissive: 0xfbcc6c, emissiveIntensity: 0.04 })
const blue = finish('OregonNavy', 0x0c294f, 0.38)
const parts = new Map()
function piece(mat, g) {
  g.deleteAttribute('uv')
  if (!g.index) g = mergeVertices(g)
  if (!parts.has(mat)) parts.set(mat, [])
  parts.get(mat).push(g)
}
function flush(parent) {
  for (const [mat, list] of parts) {
    const geometry = mergeGeometries(list)
    const mesh = new T.Mesh(geometry, mat)
    mesh.name = mat.name
    parent.add(mesh)
  }
  parts.clear()
}
function box(mat, x, y, z, w, h, d, r = 0) {
  const g = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d)
  piece(mat, g.translate(x, y, z))
}
function rail(mat, points, radius = 0.008, radial = 6) {
  const c = new T.CatmullRomCurve3(points.map((p) => V(...p)))
  piece(mat, new T.TubeGeometry(c, points.length > 2 ? points.length * 2 : 1, radius, radial, false))
}
function tube(mat, a, b, r, r2 = r, n = 12) {
  const axis = V(...b).sub(V(...a))
  const g = new T.CylinderGeometry(r2, r, axis.length(), n)
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), axis.normalize()))
  piece(mat, g.translate(...a.map((v, i) => (v + b[i]) / 2)))
}
function ellipse(mat, x, y, z, rx, ry, rz) {
  piece(mat, new T.SphereGeometry(1, 18, 10).scale(rx, ry, rz).translate(x, y, z))
}
function points(n, fn) {
  return Array.from({ length: n + 1 }, (_, i) => fn(i / n))
}
function surface(mat, n, m, p, flip = false) {
  const vertices = [],
    index = []
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      vertices.push(...p(i / n, j / m))
      if (i && j) {
        const k = (n + 1) * j + i,
          a = k - n - 2,
          b = a + 1,
          c = k - 1
        if (flip) index.push(a, c, b, c, k, b)
        else index.push(a, b, c, c, b, k)
      }
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  piece(mat, g)
}
function profile(rows) {
  // Cubic Hermite interpolation with slope limiting at creases.
  const gradients = rows.map(([x, y], i) => {
    if (!i || i + 1 === rows.length) return 0
    const [a, b] = rows[i - 1],
      [c, d] = rows[i + 1]
    return (b - y) * (d - y) >= 0 ? 0 : (d - b) / (c - a)
  })
  return (z) => {
    const j = rows.findIndex(([x]) => x > z)
    if (j < 0) return rows.at(-1)[1]
    if (!j) return rows[0][1]
    const [x, y] = rows[j - 1],
      [a, b] = rows[j],
      u = (z - x) / (a - x),
      v = 1 - u
    return mix(y, b, u * u * (3 - 2 * u)) + (a - x) * u * v * (v * gradients[j - 1] - u * gradients[j])
  }
}
const axles = [-1.46, hardtop.wheelbase - 1.46]
const breadth = profile([
  [-2.44, 0.927],
  [-2.23, 0.961],
  [-1.47, 0.982],
  [-0.67, 0.955],
  [0.32, 0.936],
  [1.01, 0.972],
  [1.68, 1.004],
  [2.21, 0.989],
  [2.49, 0.954],
])
const shoulder = profile([
  [-2.44, 0.814],
  [-2.08, 0.885],
  [-1.43, 0.92],
  [-0.85, 0.881],
  [-0.2, 0.851],
  [0.32, 0.869],
  [0.98, 0.962],
  [1.51, 1.011],
  [2.18, 0.983],
  [2.49, 0.888],
])
const crown = profile([
  [-2.44, 0.853],
  [-1.62, 0.927],
  [-0.89, 0.966],
  [0.29, 0.927],
  [1.44, 1.029],
  [2.06, 1.004],
  [2.41, 0.957],
  [2.49, 0.903],
])
function arch(z) {
  const k = min(...axles.map((a) => abs(z - a)))
  if (k >= 0.432) return 0.227
  return 0.28 + 0.48 * sqrt(max(0, 1 - (k / 0.432) ** 2))
}
function width(y, z) {
  const t = (shoulder(z) - y) / 0.65
  return (
    breadth(z) -
    0.046 * t * t +
    0.014 * band(t, 0.35, 0.24) -
    0.018 * band(t, 0.89, 0.11) -
    0.024 * band(t, 0.012, 0.069)
  )
}
function deck(x, z) {
  const f = abs(x) / breadth(z)
  const ridge = band(z, -1.62, 0.95) * (0.036 * band(f, 0.635, 0.053) + 0.016 * band(f, 0.018, 0.038))
  return mix(crown(z), shoulder(z), f ** 3) + ridge + 0.009 * (1 - f * f)
}
const edgeX = (z) => width(shoulder(z), z)
const z0 = -2.44,
  z1 = 2.49
function sideLine(sign, z, y, d = 0.005) {
  return [sign * (width(y, z) + d), y, z]
}
for (const sign of [-1, 1]) {
  for (const [a, b] of [
    [z0, axles[0] - 0.432],
    [axles[0] - 0.432, axles[0] + 0.432],
    [axles[0] + 0.432, axles[1] - 0.432],
    [axles[1] - 0.432, axles[1] + 0.432],
    [axles[1] + 0.432, z1],
  ]) {
    // Nonlinear sampling at the arch lips keeps their tangent continuous.
    const curve = b - a < 0.87 && b - a > 0.86
    const Z = (t) => mix(a, b, curve ? 0.5 - 0.5 * cos(PI * t) : t)
    surface(
      paint,
      curve ? 40 : 30,
      16,
      (u, t) => {
        const z = Z(u),
          y = mix(arch(z), shoulder(z), t)
        return sideLine(sign, z, y, 0)
      },
      sign > 0,
    )
    surface(voids, curve ? 40 : 30, 1, (u, t) => {
      const z = Z(u),
        y = arch(z)
      return [sign * mix(width(y, z), 0.639, t), y, z]
    })
    if (curve)
      rail(
        chrome,
        points(36, (t) => {
          const z = Z(t)
          return sideLine(sign, z, arch(z) + 0.005, 0.007)
        }),
        0.012,
      )
    else
      for (const y of [0.286, 0.314])
        rail(
          y > 0.3 ? chrome : brushed,
          points(16, (t) => sideLine(sign, Z(t), y)),
          0.009,
        )
  }
  for (const z of axles) box(voids, sign * 0.672, 0.443, z, 0.114, 0.596, 0.849, 0.055)
  // A crisp horizontal character line meets the haunch above each wheel.
  rail(
    brushed,
    points(58, (t) => {
      const z = mix(z0 + 0.11, 2.334, t)
      return sideLine(sign, z, 0.773 + 0.029 * band(z, 1.41, 0.9))
    }),
    0.006,
  )
  for (const s of [-0.846, 0.923]) {
    rail(
      rubber,
      points(17, (t) => {
        const z = s + 0.038 * (1 - t)
        return sideLine(sign, z, mix(0.294, shoulder(z) - 0.01, t), 0.002)
      }),
      0.004,
    )
  }
  const x = width(0.801, 0.763)
  box(chrome, sign * (x + 0.018), 0.8, 0.763, 0.044, 0.043, 0.184, 0.012)
  box(voids, sign * (x + 0.04), 0.79, 0.765, 0.006, 0.015, 0.122)
  tube(chrome, [sign * x, 0.74, 0.773], [sign * (x + 0.017), 0.74, 0.773], 0.017)
  for (const [mat, w, h, d] of [
    [chrome, 0.106, 0.029, 0.006],
    [amber, 0.096, 0.021, 0.013],
  ]) {
    surface(
      mat,
      8,
      2,
      (u, v) => {
        const z = -2.127 + w * (2 * u - 1),
          y = 0.659 + h * (2 * v - 1)
        return sideLine(sign, z, y, d)
      },
      sign > 0,
    )
  }
}
box(voids, 0, 0.225, 0.03, 1.56, 0.082, 4.86, 0.026)
// Broad crowned hood and deck. Close below the actual glass so the
// cabin is visible through the windshield instead of reflecting paint.
for (const [a, b] of [
  [z0, -0.799],
  [1.438, z1],
]) {
  surface(
    paint,
    64,
    44,
    (u, t) => {
      const z = mix(a, b, t),
        x = (u * 2 - 1) * edgeX(z)
      return [x, deck(x, z), z]
    },
    true,
  )
}
for (const sign of [-1, 1]) {
  surface(
    paint,
    10,
    46,
    (u, t) => {
      const z = mix(-0.799, 1.438, t),
        x = sign * edgeX(z) * mix(0.833, 1, u)
      return [x, deck(x, z), z]
    },
    sign > 0,
  )
  for (const [a, b, x0, x1] of [
    [-2.441, -0.831, 0.54, 0.762],
    [1.49, 2.484, 0.742, 0.713],
  ])
    rail(
      rubber,
      points(33, (t) => {
        const z = mix(a, b, t),
          x = sign * mix(x0, x1, t)
        return [x, deck(x, z) + 0.001, z]
      }),
      0.004,
    )
}
rail(
  rubber,
  points(25, (t) => {
    const x = mix(-0.75, 0.75, t)
    return [x, deck(x, 1.54) + 0.002, 1.54]
  }),
  0.004,
)
for (let k = 0; k < 29; k++) {
  const x = 0.026 * (k - 14)
  box(rubber, x, deck(x, -0.893) + 0.004, -0.893, 0.009, 0.006, 0.064)
}
// Curved hardtop. The front and rear windows share their edges with the
// upper panel and side pillars, including the backlight's trapezoidal rake.
const roofW = (z) => 0.711 + 0.021 * band(z, 0.35, 0.58) - 0.022 * band(z, 0.912, 0.13)
const roofY = (x, z) =>
  1.383 - 0.046 * (x / 0.735) ** 2 - 0.044 * band(z, -0.17, 0.15) - 0.039 * band(z, 0.905, 0.14)
const A = -0.174,
  C = 0.905
surface(
  paint,
  32,
  28,
  (u, t) => {
    const z = mix(A, C, t),
      x = (2 * u - 1) * roofW(z)
    return [x, roofY(x, z), z]
  },
  true,
)
for (const rear of [false, true]) {
  const low = rear ? 1.438 : -0.799,
    high = rear ? C : A
  const pane = (u, t) => {
    const f = 2 * u - 1,
      x = f * mix(0.836, roofW(high), t)
    const z = mix(low, high, t) + (rear ? 1 : -1) * 0.065 * (1 - f * f) * sin(PI * t)
    const y =
      mix(deck(f * 0.836, low), roofY(f * roofW(high), high), t) + 0.022 * (1 - f * f) * sin(PI * t)
    return [x, y, z]
  }
  const inset = rear ? 0.084 : 0.036
  surface(glass, 32, 14, (u, t) => pane(mix(inset, 1 - inset, u), t), !rear)
  for (const [a, b] of [
    [0, inset],
    [1 - inset, 1],
  ])
    surface(paint, 5, 15, (u, t) => pane(mix(a, b, u), t), !rear)
  for (const t of [0, 1]) {
    const curve = points(31, (u) => pane(mix(inset, 1 - inset, u), t))
    rail(rubber, curve, 0.017)
    rail(
      chrome,
      curve.map(([x, y, z]) => [x, y + 0.01, z + (rear ? 0.012 : -0.012)]),
      0.009,
    )
  }
  for (const u of [inset, 1 - inset]) {
    const curve = points(18, (t) => pane(u, t))
    rail(rubber, curve, 0.016)
    rail(
      chrome,
      curve.map(([x, y, z]) => [x, y + 0.008, z + (rear ? 0.012 : -0.012)]),
      0.009,
    )
  }
  if (rear)
    for (let k = 1; k <= 9; k++)
      rail(
        filament,
        points(16, (u) => {
          const [x, y, z] = pane(mix(inset, 1 - inset, u), k / 10)
          return [x, y + 0.004, z + 0.005]
        }),
        0.00145,
        4,
      )
}
for (const sign of [-1, 1]) {
  const win = (u, t) => {
    const z = mix(mix(-0.799, A, t), mix(1.438, C, t), u)
    const width0 = 0.836 + 0.018 * sin(PI * u)
    const x = sign * mix(width0, roofW(z), t)
    const low = mix(deck(width0, z), shoulder(z), 0.45 * sin(PI * u))
    return [x, mix(low, roofY(roofW(z), z), t), z]
  }
  // Form a rising rear quarter and a rolled shoulder below the side glass.
  const stop = (t) => 0.866 - 0.104 * t + 0.012 * sin(PI * t)
  surface(glass, 24, 14, (u, t) => win(mix(0.042, stop(t), u), t), sign > 0)
  surface(paint, 6, 15, (u, t) => win(mix(0, 0.042, u), t), sign > 0)
  surface(paint, 14, 15, (u, t) => win(mix(stop(t), 1, u), t), sign > 0)
  surface(
    paint,
    34,
    4,
    (u, t) => {
      const p = win(u, 0),
        q = sideLine(sign, p[2], shoulder(p[2]), 0)
      return p.map((v, i) => mix(v, q[i], t))
    },
    sign > 0,
  )
  for (const t of [0, 1])
    rail(
      chrome,
      points(30, (u) => win(mix(0.04, stop(t), u), t)),
      0.014,
    )
  for (const f of [() => 0.04, stop, (t) => 0.724 - 0.084 * t]) {
    rail(
      rubber,
      points(18, (t) => win(f(t), t)),
      0.018,
    )
    rail(
      chrome,
      points(18, (t) => {
        const p = win(f(t), t)
        p[0] += sign * 0.012
        return p
      }),
      0.009,
    )
  }
  // Painted sport mirror, mounting stalk and bright rear glass.
  tube(chrome, [sign * 0.886, 0.874, -0.503], [sign * 0.994, 0.951, -0.518], 0.018, 0.013)
  ellipse(paint, sign * 1.012, 0.979, -0.503, 0.078, 0.049, 0.081)
  ellipse(brushed, sign * 1.012, 0.981, -0.449, 0.067, 0.039, 0.012)
}
// Visible interior with split bench, pleats, rear shelf and steering wheel.
box(cabin, 0, 0.554, 0.22, 1.64, 0.591, 2.34, 0.055)
box(cabin, 0, 0.857, -0.674, 1.63, 0.173, 0.34, 0.052)
box(cabin, 0, 0.935, 1.275, 1.648, 0.128, 0.365, 0.04)
for (const s of [-1, 1]) {
  box(leather, s * 0.381, 0.82, 0.298, 0.707, 0.544, 0.174, 0.058)
  box(leather, s * 0.381, 1.086, 0.306, 0.349, 0.168, 0.145, 0.064)
  for (let i = -4; i <= 4; i++) box(piping, s * 0.381 + 0.071 * i, 0.873, 0.385, 0.005, 0.372, 0.006)
  box(leather, s * 0.39, 0.866, 0.974, 0.782, 0.295, 0.217, 0.055)
}
piece(cabin, new T.TorusGeometry(0.176, 0.014, 8, 32).rotateX(-0.41).translate(-0.413, 0.95, -0.386))
tube(cabin, [-0.416, 0.797, -0.58], [-0.413, 0.948, -0.384], 0.043)
box(brushed, 0, 1.25, -0.094, 0.189, 0.057, 0.023, 0.011)
// Fine raised lettering. Stroke geometry keeps the small deck badge and
// fictional registration sharp without a bitmap, font or system dependency.
const letters = {
  B: '00 02 .72,2 1,1.7 1,1.24 .72,1 01 .75,1 1,.74 1,.23 .72,0 00',
  Y: '02 .5,1 12|.5,1 .5,0',
  W: '02 .2,0 .5,1 .8,0 12',
  A: '00 .5,2 10|.2,.78 .8,.78',
  F: '00 02 12|01 .85,1',
  O: '.23,0 .77,0 1,.25 1,1.75 .77,2 .23,2 0,1.75 0,.25 .23,0',
  R: '00 02 .76,2 1,1.73 1,1.27 .76,1 01|.36,1 10',
  D: '00 02 .62,2 1,1.51 1,.49 .62,0 00',
  E: '12 02 00 10|01 .8,1',
  G: '1,1.67 .77,2 .23,2 0,1.75 0,.25 .23,0 .77,0 1,.25 11 .58,1',
  N: '00 02 10 12',
  T: '02 12|.5,2 .5,0',
  I: '02 12|.5,2 .5,0|00 10',
}
function lettering(word, cx, y, z, h, width, r, mat, side = 1) {
  const step = width / word.length,
    glyph = min(0.67 * step, 0.61 * h)
  for (const [i, ch] of [...word].entries()) {
    if (!letters[ch]) continue
    for (const path of letters[ch].split('|')) {
      const points = path.split(' ').map((s) => {
        const [u, v] = s.includes(',') ? s.split(',').map(Number) : [...s].map(Number)
        return [
          cx + side * ((i - (word.length - 1) / 2) * step + (u - 0.5) * glyph),
          y + (v - 1) * h * 0.5,
          z,
        ]
      })
      for (let i = 1; i < points.length; i++) tube(mat, points[i - 1], points[i], r, r, 6)
    }
  }
}
function plate(x, y, z, s) {
  box(voids, x, y, z, 0.347, 0.188, 0.025, 0.011)
  box(chrome, x, y, z + s * 0.012, 0.328, 0.171, 0.022, 0.009)
  box(yellow, x, y, z + s * 0.023, 0.308, 0.154, 0.009, 0.005)
  lettering('OREGON', x, y + 0.055, z + s * 0.029, 0.018, 0.154, 0.0018, blue, s)
  lettering('BYWAY', x, y - 0.009, z + s * 0.03, 0.075, 0.258, 0.0054, blue, s)
  for (const k of [-1, 1])
    tube(
      brushed,
      [x + k * 0.108, y + 0.057, z + s * 0.026],
      [x + k * 0.108, y + 0.057, z + s * 0.033],
      0.005,
    )
}
// The bumper sweeps forward at each end, under a continuous rubber rub strip.
function bumper(s) {
  const rear = s === 1,
    y = rear ? 0.422 : 0.456
  const end = (x) => 2.645 - 0.092 * abs(x) ** 3 - (rear ? 0 : 0.082 * abs(x))
  const railAt = (mat, off, h, depth, r) => {
    const phi = (u, v) => {
      const x = mix(-0.998, 0.998, u)
      const arc = (v - 0.5) * PI
      return [x, y + off + h * 0.5 * sin(arc), s * (end(x) - depth + r * (cos(arc) - 1))]
    }
    surface(mat, 56, 10, phi, !rear)
  }
  railAt(chrome, 0, 0.274, 0, 0.059)
  railAt(rubber, 0.066, 0.051, -0.013, 0.012)
  railAt(brushed, -0.129, 0.031, 0.042, 0.017)
  for (const sign of [-1, 1]) {
    const h = rear ? 0.39 : 0.34
    box(chrome, sign * 0.94, y, s * 2.433, 0.13, 0.251, 0.307, 0.048)
    box(rubber, sign * 0.994, y + 0.056, s * 2.444, 0.026, 0.049, 0.27, 0.012)
    box(chrome, sign * h, y + 0.032, s * 2.595, 0.086, 0.331, 0.135, 0.022)
    box(rubber, sign * h, y + 0.035, s * 2.661, 0.063, 0.292, 0.048, 0.016)
    tube(
      brushed,
      [sign * 0.653, y - 0.052, s * (end(0.653) - 0.009)],
      [sign * 0.653, y - 0.052, s * (end(0.653) + 0.005)],
      0.014,
    )
  }
  box(chrome, 0, y + 0.106, s * 2.493, 1.949, 0.055, 0.164, 0.022)
  box(brushed, 0, y - 0.106, s * 2.489, 1.929, 0.041, 0.186, 0.019)
}
bumper(1)
bumper(-1)
// Broad body-colour tail panel. Two chromed black lamp pockets, a fuel
// door, the small lock and rear wraparound lenses distinguish the 1974.
box(paint, 0, 0.706, 2.443, 1.898, 0.365, 0.154, 0.043)
box(rubber, 0, 0.728, 2.526, 1.887, 0.268, 0.047, 0.023)
box(chrome, 0, 0.728, 2.551, 1.88, 0.253, 0.023, 0.012)
box(voids, 0, 0.728, 2.565, 1.844, 0.219, 0.016, 0.008)
box(paint, 0, 0.727, 2.583, 1.063, 0.181, 0.036, 0.018)
box(rubber, 0, 0.727, 2.603, 0.282, 0.182, 0.007, 0.003)
box(paint, 0, 0.727, 2.608, 0.27, 0.175, 0.009, 0.004)
for (const [z, r, m] of [
  [2.615, 0.063, chrome],
  [2.622, 0.05, rubber],
  [2.629, 0.039, red],
  [2.635, 0.023, brushed],
])
  tube(m, [0, 0.727, z - 0.008], [0, 0.727, z], r, r, 28)
tube(chrome, [0, 0.908, 2.481], [0, 0.908, 2.513], 0.018)
lettering('GRAN TORINO', 0.599, 0.891, 2.522, 0.029, 0.326, 0.0032, chrome)
for (const s of [-1, 1]) {
  box(chrome, s * 0.544, 0.727, 2.575, 0.027, 0.246, 0.055, 0.012)
  box(red, s * 0.742, 0.728, 2.575, 0.346, 0.187, 0.055, 0.017)
  box(lamps, s * 0.742, 0.727, 2.593, 0.335, 0.158, 0.042, 0.018)
  for (let j = 0; j < 19; j++) {
    const x = s * (0.588 + j * 0.017)
    box(red, x, 0.726, 2.614, 0.0027, 0.125, 0.003)
  }
  for (const y of [0.682, 0.761]) box(red, 0.741 * s, y, 2.614, 0.316, 0.003, 0.003)
  box(chrome, s * 0.706, 0.728, 2.62, 0.113, 0.077, 0.024, 0.009)
  box(reverse, s * 0.706, 0.728, 2.633, 0.095, 0.06, 0.012, 0.005)
  for (let k = 0; k < 5; k++) box(brushed, s * (0.668 + 0.019 * k), 0.727, 2.641, 0.002, 0.045, 0.002)
  // Side lens follows the bent quarter-panel corner.
  const contour = [
    [s * 0.902, 2.596],
    [s * 0.957, 2.552],
    [s * 0.98, 2.496],
    [s * 0.995, 2.35],
  ]
  for (let j = 1; j < contour.length; j++) {
    const [x, z] = contour[j - 1],
      [u, v] = contour[j]
    surface(
      lamps,
      3,
      4,
      (a, b) => [mix(x, u, a) + s * 0.005 * sin(PI * b), 0.643 + b * 0.166, mix(z, v, a)],
      s < 0,
    )
  }
  for (const h of [0.631, 0.82])
    rail(
      chrome,
      contour.map(([x, z]) => [x, h, z]),
      0.01,
    )
  rail(
    rubber,
    points(12, (t) => [s * 0.995, 0.63 + 0.197 * t, 2.35]),
    0.008,
  )
  tube(brushed, [s * 0.712, 0.218, 2.19], [s * 0.712, 0.218, 2.481], 0.044)
  tube(voids, [s * 0.712, 0.218, 2.478], [s * 0.712, 0.218, 2.484], 0.036)
}
plate(0, 0.399, 2.646, 1)
// Eight grille openings sit on two planes meeting at the central beak.
box(paint, 0, 0.714, -2.402, 1.843, 0.307, 0.168, 0.047)
box(rubber, 0, 0.694, -2.491, 1.756, 0.259, 0.036, 0.016)
const nose = (x) => -2.593 + 0.105 * abs(x)
surface(
  paint,
  32,
  6,
  (u, v) => {
    const x = 0.571 * (2 * u - 1)
    return [x, mix(0.884, deck(x, z0), v), mix(nose(x) - 0.004, z0, v)]
  },
  true,
)
surface(
  paint,
  32,
  2,
  (u, v) => {
    const x = 0.571 * (2 * u - 1)
    return [x, mix(0.818, 0.884, v), nose(x) - 0.004]
  },
  true,
)
for (let k = 0; k < 8; k++) {
  const x0 = -0.547 + k * 0.137,
    x1 = x0 + 0.137
  const face = (mat, l, r, a, b, lift) =>
    surface(
      mat,
      4,
      2,
      (u, t) => {
        const x = mix(l, r, u)
        return [x, mix(a, b, t), nose(x) - lift]
      },
      true,
    )
  face(k === 0 || k === 7 ? amber : voids, x0, x1, 0.554, 0.833, 0)
  for (let i = 1; i < 7; i++) {
    const x = x0 + 0.0195 * i
    face(brushed, x - 0.0022, x + 0.0022, 0.558, 0.829, 0.006)
  }
  for (let i = 1; i < 13; i++) {
    const y = 0.556 + 0.021 * i
    face(brushed, x0, x1, y, y + 0.003, 0.009)
  }
  for (const x of [x0, x1]) tube(chrome, [x, 0.549, nose(x) - 0.013], [x, 0.836, nose(x) - 0.013], 0.009)
}
for (const y of [0.546, 0.84])
  rail(
    chrome,
    points(16, (t) => {
      const x = mix(-0.555, 0.555, t)
      return [x, y, nose(x) - 0.014]
    }),
    0.016,
  )
for (let j = 0; j < 4; j++) {
  const x = (1.5 - j) * 0.144
  lettering('FORD'[j], x, 0.864, nose(x) - 0.008, 0.023, 0.044, 0.003, chrome, -1)
}
for (const side of [-1, 1]) {
  box(chrome, side * 0.74, 0.701, -2.503, 0.357, 0.239, 0.053, 0.033)
  box(rubber, side * 0.74, 0.702, -2.532, 0.34, 0.212, 0.016, 0.008)
  for (const x of [side * 0.657, side * 0.824]) {
    tube(chrome, [x, 0.703, -2.533], [x, 0.703, -2.563], 0.085, 0.083, 32)
    tube(voids, [x, 0.703, -2.561], [x, 0.703, -2.567], 0.074, 0.074, 32)
    ellipse(silver, x, 0.703, -2.568, 0.069, 0.069, 0.025)
    for (let k = -3; k <= 3; k++) {
      const dx = 0.017 * k,
        dy = sqrt(0.062 ** 2 - dx ** 2)
      rail(
        brushed,
        points(6, (t) => {
          const y = mix(-dy, dy, t)
          return [x + dx, 0.703 + y, -2.569 - 0.025 * sqrt(max(0, 1 - (dx * dx + y * y) / 0.069 ** 2))]
        }),
        0.0013,
        4,
      )
    }
  }
}
plate(-0.621, 0.454, -2.582, -1)
flush(shell)
// Reuse the same rolling assembly at each corner. Lathed sidewalls have
// distinct shoulder curvature, a narrow white stripe and stamped steel rims.
function ring(mat, r, minor, x) {
  piece(mat, new T.TorusGeometry(r, minor, 8, 56).rotateY(PI / 2).translate(x, 0, 0))
}
function wheel() {
  const mesh = new T.Group()
  mesh.name = 'Roll'
  const section = [
    [0.18, -0.084],
    [0.227, -0.101],
    [0.284, -0.113],
    [0.316, -0.104],
    [0.339, -0.088],
    [0.351, -0.073],
    [0.351, 0.073],
    [0.339, 0.088],
    [0.316, 0.104],
    [0.284, 0.113],
    [0.227, 0.101],
    [0.18, 0.084],
  ]
  piece(
    tire,
    new T.LatheGeometry(
      section.map((v) => new T.Vector2(...v)),
      60,
    ).rotateZ(-PI / 2),
  )
  for (const x of [-0.052, -0.016, 0.016, 0.052]) ring(voids, 0.349, 0.0028, x)
  ring(piping, 0.271, 0.0046, 0.112)
  ring(rubber, 0.251, 0.003, 0.11)
  ring(chrome, 0.205, 0.009, 0.108)
  tube(brushed, [-0.078, 0, 0], [0.091, 0, 0], 0.195, 0.203, 48)
  tube(rubber, [0.086, 0, 0], [0.094, 0, 0], 0.182, 0.173, 44)
  for (let k = 0; k < 12; k++) {
    const a = (k * tau) / 12
    tube(
      brushed,
      [0.096, 0.095 * cos(a), 0.095 * sin(a)],
      [0.093, 0.187 * cos(a), 0.187 * sin(a)],
      0.023,
      0.019,
      8,
    )
  }
  ring(chrome, 0.137, 0.009, 0.109)
  tube(chrome, [0.09, 0, 0], [0.12, 0, 0], 0.096, 0.081, 32)
  for (let k = 0; k < 5; k++) {
    const a = (k * tau) / 5
    tube(
      brushed,
      [0.116, 0.061 * cos(a), 0.061 * sin(a)],
      [0.135, 0.061 * cos(a), 0.061 * sin(a)],
      0.011,
      0.01,
      6,
    )
  }
  tube(rubber, [0.12, 0, 0], [0.14, 0, 0], 0.037, 0.031)
  tube(red, [0.14, 0, 0], [0.143, 0, 0], 0.021)
  flush(mesh)
  return mesh
}
const hub = wheel()
for (const [i, z] of axles.entries())
  for (const s of [-1, 1]) {
    const joint = new T.Group()
    joint.name = (i ? 'Rear' : 'Front') + (s < 0 ? 'L' : 'R')
    joint.position.set(0.811 * s, hardtop.radius, z)
    const roll = hub.clone()
    roll.name = 'Roll' + joint.name
    roll.rotation.y = s < 0 ? PI : 0
    joint.add(roll)
    root.add(joint)
  }
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((data) => {
      this.result = data
      this.onloadend()
    })
  }
}
const glb = await new GLTFExporter().parseAsync(root, { binary: true })
writeFileSync(new URL('../public/vehicle/torino-74.glb', import.meta.url), Buffer.from(glb))
console.log('Torino:', glb.byteLength, 'bytes')
