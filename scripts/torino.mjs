// Original 1974 sedan mesh. Run node scripts/torino.mjs from the project root.
// Metres, +X passenger side, +Y up, nose toward -Z. See docs/field/torino.md.
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { writeFileSync } from 'node:fs'
import { sedan } from '../src/troutdale.js'

const V = (...p) => new T.Vector3(...p)
const { sin, cos, PI, abs, sqrt, max, min } = Math
const tau = 2 * PI
const mix = T.MathUtils.lerp
const band = (x, c, w) => Math.exp(-(((x - c) / w) ** 2))
const root = new T.Group()
root.name = 'GranTorino1974'
const shell = new T.Group()
shell.name = 'FourDoor'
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
const paint = finish('WimbledonWhite', 0xe2e2da, 0.228, 0.1)
const chrome = finish('Brightwork', 0xdee3e6, 0.148, 0.9)
const brushed = finish('SatinAlloy', 0xadb3b9, 0.34, 0.72)
const rubber = finish('Seals', 0x17191a, 0.77)
const tire = finish('Sidewall', 0x212222, 0.88)
const voids = finish('Recess', 0x090909, 0.95)
const glass = finish('SmokedGlass', 0x40535b, 0.099, 0.35, {
  transparent: true,
  opacity: 0.59,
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
// Ford's four-door body uses a separate 118-inch wheelbase. Ends and
// pillar stations follow the 1974 Car Selector profile, in metres.
const axles = [-1.61, sedan.wheelbase - 1.61]
const z0 = -2.52,
  z1 = 2.553
const breadth = profile([
  [z0, 0.922],
  [-2.4, 0.957],
  [-2, 0.984],
  [-1.53, 0.981],
  [-0.96, 0.956],
  [-0.34, 0.949],
  [0.38, 0.951],
  [1.21, 0.985],
  [1.56, 0.996],
  [2.2, 0.978],
  [z1, 0.929],
])
const shoulder = profile([
  [z0, 0.805],
  [-2.34, 0.873],
  [-1.54, 0.924],
  [-0.98, 0.9],
  [-0.43, 0.865],
  [0.1, 0.854],
  [0.45, 0.873],
  [1.13, 0.975],
  [1.53, 1.005],
  [1.9, 0.995],
  [2.4, 0.928],
  [z1, 0.835],
])
const crown = profile([
  [z0, 0.878],
  [-1.65, 0.949],
  [-0.912, 0.972],
  [-0.38, 0.929],
  [0.58, 0.95],
  [1.65, 1.035],
  [2.04, 1.005],
  [2.38, 0.964],
  [z1, 0.858],
])
const crease = (z) => 0.688 + 0.016 * band(z, -1.85, 1.15) + 0.021 * band(z, 1.38, 1.27)
const sill = (z) => 0.222 + 0.041 * band(z, 2.52, 0.48) + 0.047 * band(z, -2.53, 0.57)
function arch(z) {
  const front = z < 0
  const k = abs(z - axles[front ? 0 : 1]) / (front ? 0.441 : 0.467)
  if (k >= 1) return sill(z)
  // The rear lip sits well below the front fender summit.
  return sill(z) + (front ? 0.529 : 0.428) * sqrt(max(0, 1 - k ** 2.48))
}
function width(y, z) {
  const t = (shoulder(z) - y) / 0.66
  return (
    breadth(z) -
    0.09 * t * t +
    0.013 * band(t, 0.32, 0.2) -
    0.012 * band(y, 0.283, 0.028) -
    0.021 * band(t, 0.004, 0.059) -
    0.014 * band(y, crease(z) + 0.07, 0.06) +
    0.014 * band(y, crease(z) - 0.025, 0.04)
  )
}
const edgeX = (z) => width(shoulder(z), z)
function deck(x, z) {
  const f = abs(x) / edgeX(z)
  const ridge = band(z, -1.64, 1.12) * (0.028 * band(f, 0.61, 0.043) + 0.013 * band(f, 0, 0.029))
  return mix(crown(z), shoulder(z), f ** 3) + (ridge + 0.007) * (1 - f * f)
}
function sideLine(sign, z, y, d = 0.005) {
  return [sign * (width(y, z) + d), y, z]
}
const cowl = -0.923,
  shelf = 1.659
const badge = finish('Enamel', 0x770b10, 0.25, 0.35)
const keyhole = finish('DarkChrome', 0x41444a, 0.26, 0.78)
const pillarBlack = finish('DoorPillar', 0x151617, 0.4, 0.36)
const handleShell = finish('DoorHandle', 0xd4d7d6, 0.17, 0.87)
const shaped = (mat, sign, a, b, lower, upper, lift, n = 18) =>
  surface(
    mat,
    n,
    3,
    (s, r) => {
      const z = mix(a, b, s)
      return sideLine(sign, z, mix(lower(z), upper(z), r), lift)
    },
    sign > 0,
  )
for (const sign of [-1, 1]) {
  for (const [a, b, curve] of [
    [z0, axles[0] - 0.441, false],
    [axles[0] - 0.441, axles[0] + 0.441, true],
    [axles[0] + 0.441, axles[1] - 0.467, false],
    [axles[1] - 0.467, axles[1] + 0.467, true],
    [axles[1] + 0.467, z1, false],
  ]) {
    const Z = (t) => mix(a, b, curve ? 0.5 - 0.5 * cos(PI * t) : t)
    surface(
      paint,
      curve ? 48 : 40,
      28,
      (u, t) => {
        const z = Z(u),
          y = mix(arch(z), shoulder(z), t)
        return sideLine(sign, z, y, 0)
      },
      sign > 0,
    )
    surface(curve ? voids : rubber, curve ? 48 : 16, 2, (u, t) => {
      const z = Z(u),
        y = arch(z)
      return [sign * mix(width(y, z), 0.625, t), y, z]
    })
    if (curve) {
      for (const [mat, y, r] of [
        [rubber, 0.002, 0.012],
        [chrome, 0.014, 0.009],
      ]) {
        rail(
          mat,
          points(42, (t) => {
            const z = Z(t)
            return sideLine(sign, z, arch(z) + y, 0.007)
          }),
          r,
        )
      }
    } else {
      for (const [mat, offset, r, lift] of [
        [brushed, 0.041, 0.018, 0.002],
        [chrome, 0.06, 0.005, 0.013],
        [rubber, 0.036, 0.004, 0.02],
        [chrome, 0.019, 0.007, 0.008],
      ])
        rail(
          mat,
          points(23, (t) => {
            const z = Z(t)
            return sideLine(sign, z, sill(z) + offset, lift)
          }),
          r,
        )
    }
  }
  for (const [i, z] of axles.entries()) {
    const r = i ? 0.467 : 0.441
    surface(voids, 40, 2, (t, v) => {
      const d = z + r * cos(t * PI)
      return [sign * 0.643, mix(0.21, arch(d) + 0.015, v), d]
    })
  }
  // The upper character line and narrow bright rub strip follow different
  // curves above the indented rear door and leading edge of the back wheel.
  shaped(
    brushed,
    sign,
    -1.138,
    2.416,
    (z) => crease(z) - 0.008,
    (z) => crease(z) + 0.014,
    0.007,
    80,
  )
  for (const [mat, dh, r, lift] of [
    [chrome, 0.018, 0.005, 0.009],
    [rubber, 0, 0.005, 0.012],
    [chrome, -0.011, 0.004, 0.008],
  ]) {
    rail(
      mat,
      points(76, (t) => {
        const z = mix(-1.14, 2.416, t)
        return sideLine(sign, z, crease(z) + dh, lift)
      }),
      r,
    )
  }
  const doorSeam = (zAt, lo, hi) => {
    const pts = points(44, (t) => {
      const z = zAt(t),
        y = mix(lo, hi, t)
      return sideLine(sign, z, y, 0.002)
    })
    rail(rubber, pts, 0.0036)
  }
  doorSeam((t) => mix(-0.848, -0.924, t) + 0.012 * sin(PI * t), 0.295, shoulder(-0.924))
  doorSeam((t) => 0.147 + 0.025 * t + 0.012 * sin(PI * t), 0.29, shoulder(0.17))
  doorSeam(
    (t) => 0.881 + 0.188 * t - 0.029 * sin(PI * t) + 0.025 * band(t, 0.686, 0.17),
    0.29,
    shoulder(1.071),
  )
  for (const [z, y] of [
    [0.009, 0.755],
    [0.914, 0.795],
  ]) {
    const x = width(y, z)
    box(rubber, sign * (x + 0.009), y - 0.007, z, 0.018, 0.049, 0.163, 0.009)
    box(handleShell, sign * (x + 0.022), y + 0.005, z, 0.029, 0.039, 0.153, 0.01)
    box(brushed, sign * (x + 0.036), y + 0.002, z, 0.005, 0.017, 0.109, 0.003)
    box(voids, sign * (x + 0.038), y - 0.01, z, 0.003, 0.008, 0.109)
    if (z < 0.1) {
      const keyZ = z + 0.056,
        keyY = y - 0.052
      const w = width(keyY, keyZ)
      tube(chrome, [sign * w, keyY, keyZ], [sign * (w + 0.014), keyY, keyZ], 0.014)
      box(voids, sign * (w + 0.015), keyY, keyZ, 0.002, 0.013, 0.003)
    }
  }
  // The stamped amber corner marker lives below the crease.
  for (const [mat, w, h, d] of [
    [chrome, 0.088, 0.022, 0.005],
    [amber, 0.08, 0.017, 0.011],
  ]) {
    shaped(
      mat,
      sign,
      -2.232 - w,
      -2.232 + w,
      () => 0.613 - h,
      () => 0.613 + h,
      d,
      13,
    )
  }
}
box(voids, 0, 0.231, 0.03, 1.54, 0.081, 4.57, 0.027)
// Saddle the deck lid, tapering the center skin into the rounded wings.
for (const [a, b] of [
  [z0, cowl],
  [shelf, z1],
]) {
  surface(
    paint,
    72,
    48,
    (u, t) => {
      const z = mix(a, b, t),
        x = (u * 2 - 1) * edgeX(z)
      return [x, deck(x, z), z]
    },
    true,
  )
}
for (const sign of [-1, 1]) {
  for (const [a, b, x0, x1] of [
    [z0, cowl - 0.019, 0.542, 0.786],
    [shelf + 0.03, z1, 0.723, 0.72],
  ])
    rail(
      rubber,
      points(36, (t) => {
        const z = mix(a, b, t),
          x = sign * mix(x0, x1, t)
        return [x, deck(x, z) + 0.001, z]
      }),
      0.0036,
    )
}
for (const [z, width] of [
  [shelf + 0.036, 0.723],
  [cowl - 0.021, 0.785],
])
  rail(
    rubber,
    points(40, (t) => {
      const x = mix(-width, width, t)
      return [x, deck(x, z) + 0.001, z]
    }),
    0.0034,
  )
for (let k = 0; k < 39; k++) {
  const x = 0.023 * (k - 19)
  box(rubber, x, deck(x, cowl - 0.074) + 0.003, cowl - 0.074, 0.006, 0.005, 0.048)
}
// A longer, round-edged roof and the broad C-pillar end just behind the
// rear door. Each door glass surface has a separate perimeter seal.
const A = -0.273,
  C = 1.004
const roofW = (z) =>
  0.727 + 0.021 * band(z, 0.36, 0.66) - 0.036 * band(z, C, 0.158) - 0.019 * band(z, A, 0.127)
const roofY = (x, z) =>
  sedan.height -
  0.036 * (x / 0.735) ** 2 -
  0.041 * band(z, A, 0.163) -
  0.036 * band(z, C, 0.186) -
  0.014 * band(abs(x), 0.745, 0.048)
surface(
  paint,
  42,
  44,
  (u, t) => {
    const z = mix(A, C, t),
      x = (2 * u - 1) * roofW(z)
    return [x, roofY(x, z), z]
  },
  true,
)
for (const rear of [false, true]) {
  const low = rear ? shelf : cowl,
    high = rear ? C : A
  const pane = (u, t) => {
    const f = 2 * u - 1,
      x = f * mix(0.849, roofW(high), t)
    const z = mix(low, high, t) + (rear ? 1 : -1) * 0.041 * (1 - f * f) * sin(PI * t)
    const y =
      mix(deck(f * 0.849, low), roofY(f * roofW(high), high), t) + 0.019 * (1 - f * f) * sin(PI * t)
    return [x, y, z]
  }
  const inset = (t) => (rear ? 0.072 : 0.028) + 0.029 * band(t, 1, 0.123) + 0.01 * band(t, 0, 0.088)
  surface(glass, 42, 25, (u, t) => pane(mix(inset(t), 1 - inset(t), u), t), !rear)
  for (const right of [false, true]) {
    surface(paint, 5, 25, (u, t) => pane(right ? 1 - inset(t) * u : inset(t) * u, t), right === rear)
  }
  for (const t of [0, 1]) {
    const curve = points(36, (u) => pane(mix(inset(t), 1 - inset(t), u), t))
    rail(rubber, curve, 0.018)
    rail(
      chrome,
      curve.map(([x, y, z]) => [x, y + 0.01, z + (rear ? 0.012 : -0.012)]),
      0.012,
    )
  }
  for (const r of [0, 1]) {
    const curve = points(25, (t) => pane(r ? 1 - inset(t) : inset(t), t))
    rail(rubber, curve, 0.018)
    rail(
      chrome,
      curve.map(([x, y, z]) => [x, y + 0.008, z + (rear ? 0.012 : -0.012)]),
      0.012,
    )
  }
  if (rear) {
    for (let k = 1; k <= 11; k++)
      rail(
        filament,
        points(22, (u) => {
          const t = k / 12
          const [x, y, z] = pane(mix(inset(t), 1 - inset(t), u), t)
          return [x, y + 0.003, z + 0.004]
        }),
        0.00096,
        4,
      )
  }
}
for (const sign of [-1, 1]) {
  const win = (u, t) => {
    const z = mix(mix(cowl, A, t), mix(shelf, C, t), u)
    const width0 = 0.849 + 0.021 * sin(PI * u)
    const x = sign * (mix(width0, roofW(mix(A, C, u)), t) + 0.013 * sin(PI * t) * sin(PI * u))
    const baseZ = mix(cowl, shelf, u)
    const low = mix(deck(width0, baseZ), shoulder(baseZ), 0.9 * sin(PI * u))
    const upperZ = mix(A, C, u)
    return [x, mix(low, roofY(roofW(upperZ), upperZ), t), z]
  }
  const along = (z, t) => (z - mix(cowl, A, t)) / mix(shelf - cowl, C - A, t)
  const belt = 0.172
  const edge = (t, n) => along(mix(belt, 0.271, t) + n, t)
  const first = (t) => 0.029 + 0.012 * band(t, 1, 0.14)
  const last = (t) =>
    along(mix(1.013, 0.822, t) - 0.023 * band(t, 1, 0.09) - 0.034 * band(t, 0, 0.129), t)
  const sections = [
    [paint, () => 0, first],
    [glass, first, (t) => edge(t, -0.04)],
    [pillarBlack, (t) => edge(t, -0.04), (t) => edge(t, 0.04)],
    [glass, (t) => edge(t, 0.04), last],
    [paint, last, () => 1],
  ]
  for (const [m, left, right] of sections)
    surface(m, m === glass ? 28 : 16, 28, (u, t) => win(mix(left(t), right(t), u), t), sign > 0)
  surface(
    paint,
    76,
    5,
    (u, t) => {
      const p = win(u, 0),
        q = sideLine(sign, p[2], shoulder(p[2]), 0)
      return p.map((v, i) => mix(v, q[i], t))
    },
    sign > 0,
  )
  for (const t of [0, 1]) {
    const ribbon = points(36, (u) => win(mix(first(t), last(t), u), t))
    rail(rubber, ribbon, 0.018)
    rail(
      chrome,
      ribbon.map(([x, y, z]) => [x + 0.013 * sign, y + 0.004, z]),
      0.012,
    )
  }
  for (const f of [first, last, (t) => edge(t, -0.039), (t) => edge(t, 0.039)]) {
    const ribbon = points(28, (t) => win(f(t), t))
    rail(rubber, ribbon, 0.013)
    rail(
      chrome,
      ribbon.map(([x, y, z]) => [x + 0.009 * sign, y, z]),
      0.008,
    )
  }
  // Bright gutter and rain channel wrap around the windshield pillar.
  rail(
    chrome,
    points(38, (u) => win(mix(0.005, 0.973, u), 1)),
    0.01,
  )
  for (const [z0, z1] of [
    [-0.924, -0.86],
    [0.172, 0.172],
    [1.069, 1.069],
  ]) {
    rail(
      rubber,
      points(7, (u) => {
        const z = mix(z0, z1, u),
          p = win(along(z, 0), 0)
        return [mix(sign * edgeX(z), p[0], u), mix(shoulder(z) + 0.004, p[1] + 0.003, u), z]
      }),
      0.003,
    )
  }
  const d = win(along(-0.659, 0), 0)
  tube(chrome, [sign * 0.906, d[1] - 0.041, -0.632], [sign * 0.992, d[1] + 0.052, -0.617], 0.021, 0.016)
  box(chrome, sign * 1.011, d[1] + 0.092, -0.609, 0.148, 0.098, 0.055, 0.021)
  box(rubber, sign * 1.011, d[1] + 0.092, -0.579, 0.137, 0.086, 0.011, 0.005)
  box(brushed, sign * 1.011, d[1] + 0.092, -0.571, 0.131, 0.078, 0.009, 0.004)
}
// Twin head restraints, pleated full-width front bench, rear bench and
// closed package tray. The door caps conceal the inside of the lower body.
box(cabin, 0, 0.526, 0.287, 1.628, 0.53, 2.308, 0.065)
for (const s of [-1, 1]) box(cabin, s * 0.816, 0.746, 0.262, 0.05, 0.226, 2.12, 0.018)
box(cabin, 0, 0.832, -0.754, 1.664, 0.18, 0.369, 0.056)
box(cabin, 0, 0.926, 1.41, 1.63, 0.103, 0.523, 0.043)
box(leather, 0, 0.805, 0.34, 1.546, 0.527, 0.185, 0.061)
box(leather, 0, 0.876, 1.163, 1.565, 0.271, 0.205, 0.046)
for (const s of [-1, 1]) {
  box(leather, s * 0.393, 1.081, 0.351, 0.314, 0.154, 0.137, 0.057)
  for (let i = -4; i <= 4; i++) {
    box(piping, s * 0.381 + 0.074 * i, 0.854, 0.431, 0.004, 0.37, 0.006)
    box(piping, s * 0.381 + 0.074 * i, 0.902, 1.062, 0.004, 0.156, 0.007)
  }
}
piece(cabin, new T.TorusGeometry(0.177, 0.014, 8, 40).rotateX(-0.48).translate(-0.41, 0.949, -0.409))
tube(cabin, [-0.41, 0.799, -0.647], [-0.41, 0.944, -0.414], 0.044)
box(brushed, -0.41, 0.946, -0.395, 0.347, 0.036, 0.043, 0.014)
box(cabin, -0.41, 0.943, -0.373, 0.169, 0.056, 0.039, 0.01)
box(cabin, 0, 1.234, -0.316, 0.185, 0.054, 0.026, 0.013)
tube(cabin, [0, 1.231, -0.325], [0, 1.281, -0.349], 0.008)
// Neutral, low-contrast occupant for through-glass views. Approximate a
// seated adult with shoulders relaxed and palms resting on the rim.
const jacket = finish('DriverDenim', 0x2e414f, 0.85)
const skin = finish('DriverSkin', 0xaa7259, 0.62)
const hair = finish('DriverHair', 0x34241c, 0.8)
ellipse(jacket, -0.406, 0.83, 0.082, 0.227, 0.27, 0.123)
tube(skin, [-0.406, 0.932, 0.08], [-0.406, 1.103, 0.021], 0.078, 0.071)
ellipse(skin, -0.406, 1.125, -0.004, 0.092, 0.126, 0.105)
ellipse(skin, -0.406, 1.084, -0.047, 0.075, 0.077, 0.069)
ellipse(skin, -0.406, 1.121, -0.101, 0.015, 0.019, 0.022)
ellipse(hair, -0.406, 1.194, 0.008, 0.099, 0.081, 0.112)
ellipse(hair, -0.406, 1.141, 0.056, 0.095, 0.104, 0.067)
for (const s of [-1, 1]) {
  ellipse(skin, -0.406 + 0.09 * s, 1.119, 0.013, 0.014, 0.029, 0.018)
  ellipse(hair, -0.406 + 0.08 * s, 1.166, 0.017, 0.022, 0.047, 0.073)
  const shoulder = [-0.406 + s * 0.174, 0.964, 0.059],
    elbow = [-0.41 + s * 0.233, 0.83, -0.136],
    palm = [-0.41 + 0.157 * s, 1.006, -0.424]
  ellipse(jacket, ...shoulder, 0.083, 0.078, 0.081)
  tube(jacket, shoulder, elbow, 0.078, 0.053)
  ellipse(jacket, ...elbow, 0.057, 0.061, 0.057)
  tube(jacket, elbow, palm, 0.056, 0.031)
  ellipse(skin, ...palm, 0.034, 0.045, 0.044)
}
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
// Gran Torino fender lettering reads from front to back on the passenger
// side, and the opposite way on the driver's side.
for (const s of [-1, 1]) {
  const y = 0.615
  for (const [k, ch] of [...'GRAN TORINO'].entries()) {
    if (ch === ' ') continue
    const z = -1.055 + (k - 5) * 0.0185 * s
    for (const path of letters[ch].split('|')) {
      const pts = path.split(' ').map((g) => {
        const [a, b] = g.includes(',') ? g.split(',').map(Number) : [...g].map(Number)
        return sideLine(s, z + (a - 0.5) * 0.012 * s, y + (b - 1) * 0.012, 0.005)
      })
      for (let j = 1; j < pts.length; j++) tube(chrome, pts[j - 1], pts[j], 0.002, 0.002, 5)
    }
  }
}
// Folded five-mile-per-hour bumpers, including the top return, impact
// guards, two chrome corners and a single black insert wrapping each side.
function bumper(s) {
  const rear = s === 1,
    y = rear ? 0.407 : 0.415
  const line = (x) =>
    rear ? 2.704 - 0.026 * x * x : 2.719 - 0.02 * x - 0.094 * T.MathUtils.smoothstep(x, 0.316, 0.583)
  for (const sign of [-1, 1]) {
    const corner = 0.911,
      R = sedan.width / 2 - corner
    const base = line(corner)
    const contour = (u, offset, h) => {
      if (u <= 1) return [sign * u * corner, y + h, s * (line(u * corner) + offset)]
      if (u <= 2) {
        const a = ((u - 1) * PI) / 2
        return [sign * (corner + (R + offset) * sin(a)), y + h, s * (base - R + (R + offset) * cos(a))]
      }
      return [sign * (corner + R + offset), y + h, s * mix(base - R, rear ? 2.388 : 2.32, u - 2)]
    }
    const shell = (mat, profile) => {
      for (const [i, n] of [36, 14, 8].entries())
        for (let k = 1; k < profile.length; k++)
          surface(
            mat,
            n,
            1,
            (t, r) => {
              const a = profile[k - 1],
                b = profile[k]
              return contour(i + t, mix(a[0], b[0], r), mix(a[1], b[1], r))
            },
            sign * s < 0,
          )
    }
    shell(chrome, [
      [-0.088, -0.116],
      [-0.052, -0.119],
      [-0.026, -0.108],
      [-0.005, -0.052],
      [0, 0.01],
      [0, 0.089],
      [-0.012, 0.117],
      [-0.036, 0.124],
      [-0.107, 0.121],
    ])
    shell(rubber, [
      [0, 0.042],
      [0.008, 0.049],
      [0.009, 0.094],
      [0.002, 0.102],
      [-0.011, 0.104],
    ])
    const guardX = rear ? 0.391 : 0.313
    box(chrome, sign * guardX, y + 0.024, s * (sedan.length / 2 - 0.086), 0.097, 0.314, 0.118, 0.026)
    box(rubber, sign * guardX, y + 0.027, s * (sedan.length / 2 - 0.023), 0.061, 0.293, 0.046, 0.016)
    box(chrome, sign * 0.958, y + 0.006, s * (rear ? 2.413 : 2.355), 0.095, 0.21, 0.099, 0.016)
    for (const x of [0.632, 0.844]) {
      tube(
        brushed,
        [sign * x, y - 0.038, s * (line(x) - 0.007)],
        [sign * x, y - 0.038, s * (line(x) + 0.006)],
        0.011,
        0.009,
      )
    }
  }
  // Body-colour filler visible on top of the deep chrome return.
  surface(paint, 64, 3, (u, t) => {
    const x = 1.835 * (u - 0.5)
    return [x, y + 0.103 + 0.014 * t, s * mix(line(abs(x)) - 0.045, rear ? 2.409 : 2.392, t)]
  })
}
bumper(1)
bumper(-1)
// The tail is a horizontal crease wrapping the quarter panels. The chrome
// surround, dark recess and prismatic lens follow the same bent surface.
const rearCurve = (v) => 0.022 * (1 - abs(v - 0.709) / 0.137)
const tailPlane = (x, y, d = 0) => [x, y, 2.6 - 0.033 * x * x + rearCurve(y) + d]
const rearSkin = (m, l, r, b, t, d) =>
  surface(m, 36, 12, (u, v) => tailPlane(mix(l, r, u), mix(b, t, v), d))
rearSkin(paint, -0.932, 0.932, 0.498, 0.855, -0.021)
const wr = (s, t, y, d = 0) => {
  const x = 0.9 + 0.065 * sin((t * PI) / 2) + rearCurve(y) * 0.53 * t + d * sin((t * PI) / 2)
  const z = tailPlane(0.9, y, d)[2] - 0.045 * sin((t * PI) / 2) - 0.086 * t * t
  return [s * x, y, z]
}
for (const s of [-1, 1]) {
  // Fill the fender ends and roll the trunk rearSkin into its lock panel.
  surface(
    paint,
    24,
    4,
    (u, t) => {
      const x = s * mix(0, edgeX(z1), u)
      return [x, mix(deck(x, z1), 0.848, t), mix(z1, tailPlane(x, 0.848)[2], t)]
    },
    s < 0,
  )
  surface(paint, 12, 16, (u, t) => {
    const y = mix(0.49, 0.839, t)
    const a = sideLine(s, z1, y, 0),
      b = wr(s, 1, y, -0.007)
    return a.map((x, j) => mix(x, b[j], u))
  })
  surface(paint, 8, 10, (u, t) => {
    const y = mix(0.493, 0.842, t)
    return wr(s, u, y, -0.012)
  })
  const panel = (mat, x0, x1, y0, y1, d) => {
    surface(mat, 17, 12, (u, t) => tailPlane(s * mix(x0, x1, u), mix(y0, y1, t), d), s < 0)
    surface(mat, 10, 12, (u, t) => wr(s, u, mix(y0, y1, t), d), s < 0)
  }
  panel(rubber, 0, 0.9, 0.586, 0.849, 0.002)
  panel(chrome, 0, 0.9, 0.6, 0.839, 0.009)
  panel(voids, 0, 0.9, 0.618, 0.82, 0.014)
  panel(red, 0.546, 0.9, 0.632, 0.804, 0.018)
  panel(lamps, 0.56, 0.9, 0.64, 0.795, 0.023)
  for (const [y, r] of [
    [0.594, 0.008],
    [0.837, 0.009],
    [0.62, 0.003],
    [0.812, 0.003],
  ]) {
    rail(
      chrome,
      points(45, (t) => tailPlane(0.9 * t * s, y, 0.022)),
      r,
    )
    rail(
      chrome,
      points(13, (t) => wr(s, t, y, 0.019)),
      r,
    )
  }
  for (const x of [0.526, 0.545])
    rail(
      chrome,
      points(16, (t) => tailPlane(s * x, mix(0.599, 0.831, t), 0.032)),
      0.009,
    )
  rail(
    chrome,
    points(16, (t) => wr(s, 1, mix(0.598, 0.833, t), 0.025)),
    0.011,
  )
  rail(
    rubber,
    points(16, (t) => wr(s, 1, mix(0.617, 0.813, t), 0.011)),
    0.014,
  )
  for (let i = 1; i < 23; i++) {
    const w = 0.545 + i * 0.015
    rail(
      red,
      points(5, (t) => tailPlane(s * w, mix(0.648, 0.786, t), 0.024)),
      0.0015,
      4,
    )
  }
  for (const y of [0.65, 0.705, 0.756, 0.786]) {
    rail(
      red,
      points(18, (t) => tailPlane(s * mix(0.563, 0.9, t), y, 0.025)),
      0.0016,
      4,
    )
    rail(
      red,
      points(6, (t) => wr(s, t, y, 0.026)),
      0.0016,
      4,
    )
  }
  // Individually inset reverse lenses with a deep chrome surround.
  const [, y, z] = tailPlane(0.688, 0.714, 0.033)
  box(chrome, s * 0.688, y, z, 0.108, 0.078, 0.021, 0.009)
  box(reverse, s * 0.688, y, z + 0.011, 0.095, 0.061, 0.011, 0.006)
  for (let k = -3; k <= 3; k++) box(brushed, s * 0.688 + k * 0.012, y, z + 0.017, 0.0017, 0.05, 0.0017)
  tube(brushed, [s * 0.624, 0.212, 2.257], [s * 0.624, 0.212, 2.548], 0.035)
  tube(voids, [s * 0.624, 0.212, 2.545], [s * 0.624, 0.212, 2.552], 0.03)
}
rearSkin(paint, -0.511, 0.511, 0.63, 0.809, 0.023)
rearSkin(rubber, -0.145, 0.145, 0.625, 0.814, 0.025)
rearSkin(paint, -0.138, 0.138, 0.631, 0.81, 0.03)
box(chrome, 0, 0.722, 2.655, 0.146, 0.067, 0.011, 0.006)
box(badge, 0, 0.722, 2.662, 0.131, 0.053, 0.006, 0.003)
lettering('TORINO', 0, 0.722, 2.666, 0.019, 0.111, 0.0015, chrome)
for (const s of [-1, 1]) {
  rail(
    chrome,
    points(14, (t) => [s * 0.089 * sin(1.55 * t), 0.662 + 0.066 * (1 - cos(1.55 * t)), 2.655]),
    0.004,
  )
  for (let i = 1; i < 9; i++) {
    const a = i * 0.17
    tube(
      brushed,
      [s * 0.089 * sin(a), 0.662 + 0.066 * (1 - cos(a)), 2.655],
      [s * (0.089 * sin(a) + 0.006), 0.674 + 0.066 * (1 - cos(a)), 2.657],
      0.005,
      0.001,
      5,
    )
  }
}
tube(chrome, [0, deck(0, 2.481) - 0.004, 2.481], [0, deck(0, 2.481) + 0.012, 2.496], 0.017)
tube(voids, [0, deck(0, 2.48) + 0.003, 2.496], [0, deck(0, 2.48) + 0.014, 2.5], 0.007)
// The passenger-side FORD deck letters sit directly on the tilted lid.
const baseZ = 2.481
for (let k = 0; k < 4; k++) {
  const x = 0.501 + k * 0.048
  const p = deck(x, baseZ),
    slope = (deck(x, baseZ + 0.01) - deck(x, baseZ - 0.01)) / 0.02
  for (const path of letters['FORD'[k]].split('|')) {
    const verts = path.split(' ').map((t) => {
      const [u, v] = t.includes(',') ? t.split(',').map(Number) : [...t].map(Number)
      const delta = (1 - v) * 0.015
      return [x + (u - 0.5) * 0.019, p + delta * slope + 0.006, baseZ + delta]
    })
    for (let n = 1; n < verts.length; n++) tube(chrome, verts[n - 1], verts[n], 0.003, 0.003, 6)
  }
}
plate(0, 0.376, 2.722, 1)
// Eight independently framed grille openings, with parking lamps behind
// the two outer grilles. Body-colour corners wrap the chrome headlight doors.
const nose = (x) => -2.662 + 0.113 * abs(x)
const face = (mat, l, r, a, b, lift) =>
  surface(
    mat,
    6,
    3,
    (u, t) => {
      const x = mix(l, r, u)
      return [x, mix(a, b, t), nose(x) - lift]
    },
    true,
  )
const frontEdge = (x) =>
  abs(x) <= 0.565 ? nose(x) - 0.006 : mix(-2.601, -2.579, (abs(x) - 0.565) / 0.359)
surface(
  paint,
  84,
  9,
  (u, v) => {
    const x = edgeX(z0) * (u * 2 - 1)
    const edgeY = mix(0.889, 0.823, T.MathUtils.smoothstep(abs(x), 0.538, 0.612))
    return [x, mix(edgeY, deck(x, z0), v) + 0.009 * sin(v * PI), mix(frontEdge(x), z0, v)]
  },
  true,
)
for (const s of [-1, 1]) {
  surface(
    paint,
    5,
    19,
    (u, t) => {
      const y = mix(0.518, shoulder(z0), t)
      const w = width(y, z0)
      const x = s * mix(w, 0.934, u ** 2)
      return [x, y, mix(z0, frontEdge(x), u)]
    },
    s < 0,
  )
  surface(
    paint,
    15,
    7,
    (u, t) => {
      const x = s * mix(0.541, 0.935, u)
      return [
        x,
        mix(0.52, mix(0.882, 0.824, T.MathUtils.smoothstep(abs(x), 0.535, 0.602)), t),
        frontEdge(x),
      ]
    },
    s > 0,
  )
  surface(
    paint,
    20,
    6,
    (u, t) => {
      const x = s * 0.565 * u
      return [x, mix(0.508, 0.89, t), nose(x) + 0.002]
    },
    s > 0,
  )
  rail(
    chrome,
    points(19, (t) => {
      const x = s * mix(0.541, 0.947, t)
      return [x, 0.562, frontEdge(x) - 0.011]
    }),
    0.007,
  )
}
for (let k = 0; k < 8; k++) {
  const x0 = -0.552 + k * 0.138,
    x1 = x0 + 0.138
  face(k === 0 || k === 7 ? keyhole : voids, x0, x1, 0.561, 0.818, 0.004)
  if (k === 0 || k === 7) face(amber, x0 + 0.024, x1 - 0.024, 0.635, 0.747, 0.006)
  for (let i = 1; i < 7; i++) {
    const x = x0 + 0.0197 * i
    face(brushed, x - 0.0021, x + 0.0021, 0.568, 0.811, 0.011)
  }
  for (let i = 1; i < 12; i++) {
    const y = 0.565 + 0.021 * i
    face(brushed, x0, x1, y, y + 0.003, 0.013)
  }
  for (const x of [x0 + 0.004, x1 - 0.004]) {
    face(chrome, x - 0.004, x + 0.004, 0.554, 0.827, 0.02)
    tube(brushed, [x, 0.558, nose(x) - 0.024], [x, 0.827, nose(x) - 0.024], 0.005)
  }
  for (const y of [0.566, 0.811]) face(chrome, x0, x1, y - 0.006, y + 0.006, 0.018)
}
for (const y of [0.548, 0.834])
  rail(
    chrome,
    points(20, (t) => {
      const x = mix(-0.553, 0.553, t)
      return [x, y, nose(x) - 0.021]
    }),
    0.016,
  )
for (const s of [-1, 1])
  rail(
    chrome,
    points(13, (t) => [s * (0.552 + 0.008 * sin(PI * t)), mix(0.551, 0.834, t), nose(0.557) - 0.02]),
    0.014,
  )
for (let j = 0; j < 4; j++) {
  const x = (1.5 - j) * 0.152
  lettering('FORD'[j], x, 0.865, nose(x) - 0.007, 0.024, 0.044, 0.003, chrome, -1)
}
box(chrome, -0.343, 0.715, nose(0.343) - 0.027, 0.045, 0.084, 0.011, 0.005)
box(badge, -0.343, 0.715, nose(0.343) - 0.036, 0.032, 0.07, 0.009, 0.004)
for (const s of [-1, 1]) {
  box(chrome, s * 0.747, 0.698, -2.592, 0.345, 0.228, 0.051, 0.025)
  box(keyhole, s * 0.747, 0.698, -2.616, 0.326, 0.203, 0.009, 0.004)
  for (const x of [s * 0.665, s * 0.829]) {
    tube(chrome, [x, 0.698, -2.621], [x, 0.698, -2.63], 0.085, 0.083, 36)
    tube(brushed, [x, 0.698, -2.63], [x, 0.698, -2.643], 0.08, 0.077, 36)
    tube(keyhole, [x, 0.698, -2.642], [x, 0.698, -2.647], 0.071, 0.071, 36)
    ellipse(silver, x, 0.698, -2.647, 0.068, 0.068, 0.021)
    for (let i = -4; i <= 4; i++) {
      const dx = 0.014 * i,
        h = sqrt(0.063 ** 2 - dx ** 2)
      rail(
        brushed,
        points(5, (t) => {
          const dy = mix(-h, h, t)
          return [
            x + dx,
            0.698 + dy,
            -2.648 - 0.021 * sqrt(max(0, 1 - (dx * dx + dy * dy) / 0.068 ** 2)),
          ]
        }),
        0.00135,
        4,
      )
    }
    for (const dy of [-0.021, 0.02])
      rail(
        brushed,
        points(9, (t) => {
          const dx = mix(-0.06, 0.06, t)
          return [
            x + dx,
            0.698 + dy,
            -2.648 - 0.021 * sqrt(max(0, 1 - (dx * dx + dy * dy) / 0.068 ** 2)),
          ]
        }),
        0.0011,
        4,
      )
  }
}
plate(-0.68, 0.414, -2.632, -1)
flush(shell)
// Stamped 14-inch wheels with the base full wheel cover and optional
// white-stripe G78 sidewalls illustrated in Ford's 1974 dealer material.
function ring(mat, r, minor, x) {
  piece(mat, new T.TorusGeometry(r, minor, 7, 52).rotateY(PI / 2).translate(x, 0, 0))
}
function wheel() {
  const mesh = new T.Group()
  mesh.name = 'Roll'
  const section = [
    [0.166, -0.073],
    [0.213, -0.098],
    [0.249, -0.106],
    [0.288, -0.102],
    [0.325, -0.095],
    [0.343, -0.082],
    [0.351, -0.064],
    [0.351, 0.064],
    [0.343, 0.082],
    [0.325, 0.095],
    [0.288, 0.102],
    [0.249, 0.106],
    [0.213, 0.098],
    [0.166, 0.073],
  ]
  const lathe = (mat, rows) =>
    piece(
      mat,
      new T.LatheGeometry(
        rows.map((v) => new T.Vector2(...v)),
        64,
      ).rotateZ(-PI / 2),
    )
  lathe(tire, section)
  for (const x of [-0.044, -0.015, 0.015, 0.044]) ring(voids, 0.349, 0.0026, x)
  for (const s of [-1, 1])
    for (let i = 0; i < 52; i++) {
      const f = (tau * i) / 52
      const end = f + s * 0.036
      tube(
        rubber,
        [s * 0.055, 0.35 * cos(f), 0.35 * sin(f)],
        [s * 0.086, 0.339 * cos(end), 0.339 * sin(end)],
        0.0021,
        0.002,
        4,
      )
    }
  lathe(piping, [
    [0.245, 0.107],
    [0.259, 0.107],
  ])
  ring(rubber, 0.281, 0.002, 0.103)
  ring(rubber, 0.231, 0.002, 0.104)
  tube(voids, [-0.079, 0, 0], [0.076, 0, 0], 0.173, 0.192, 48)
  ring(chrome, 0.188, 0.007, 0.096)
  ring(rubber, 0.178, 0.005, 0.101)
  lathe(chrome, [
    [0.185, 0.093],
    [0.178, 0.106],
    [0.164, 0.113],
    [0.155, 0.105],
    [0.13, 0.099],
    [0.116, 0.101],
    [0.099, 0.113],
    [0.088, 0.118],
  ])
  ring(brushed, 0.138, 0.002, 0.1)
  tube(keyhole, [0.086, 0, 0], [0.112, 0, 0], 0.097, 0.093, 40)
  ring(chrome, 0.093, 0.004, 0.117)
  ring(voids, 0.072, 0.003, 0.114)
  for (let i = 0; i < 36; i++) {
    const a = (tau * i) / 36
    tube(
      brushed,
      [0.113, 0.055 * cos(a), 0.055 * sin(a)],
      [0.113, 0.088 * cos(a), 0.088 * sin(a)],
      0.002,
      0.002,
      4,
    )
  }
  tube(chrome, [0.106, 0, 0], [0.126, 0, 0], 0.041, 0.031, 28)
  tube(voids, [0.125, 0, 0], [0.129, 0, 0], 0.023, 0.021, 24)
  tube(red, [0.129, 0, 0], [0.132, 0, 0], 0.014, 0.014)
  tube(rubber, [0.088, 0.162, 0], [0.123, 0.162, 0], 0.006, 0.005)
  flush(mesh)
  return mesh
}
const hub = wheel()
for (const [i, z] of axles.entries())
  for (const s of [-1, 1]) {
    const joint = new T.Group()
    joint.name = (i ? 'Rear' : 'Front') + (s < 0 ? 'L' : 'R')
    joint.position.set(sedan.track[i] * 0.5 * s, sedan.radius, z)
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
