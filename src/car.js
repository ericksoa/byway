import * as T from 'three'

const { PI, sin, cos, abs, sqrt } = Math
const axles = [-1.36, 1.38],
  radius = 0.339
const mix = (a, b, t) => a + (b - a) * t
const curve = (t) => 4 * t * (1 - t)
const vec = (p) => new T.Vector3(...p)

// Each surface keeps its own normals at panel seams. Combine surfaces with the
// same finish into one indexed, vertex-colored mesh to limit traffic draw calls.
class Panels {
  points = []
  colors = []
  indices = []
  patch(nx, ny, point, tint = 0xffffff) {
    const offset = this.points.length / 3
    const color = new T.Color(tint)
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        this.points.push(...point(i / nx, j / ny))
        this.colors.push(color.r, color.g, color.b)
        if (!i || !j) continue
        const d = offset + j * (nx + 1) + i,
          a = d - nx - 2
        this.indices.push(a, a + 1, d, d, d - 1, a)
      }
  }
  tube(points, r, tint) {
    const path = new T.CatmullRomCurve3(points.map(vec))
    const n = Math.max(2, points.length * 2)
    const { normals, binormals } = path.computeFrenetFrames(n, false)
    const centers = path.getSpacedPoints(n)
    this.patch(
      n,
      6,
      (u, v) => {
        const i = Math.round(u * n)
        return centers[i]
          .clone()
          .addScaledVector(normals[i], r * cos(2 * PI * v))
          .addScaledVector(binormals[i], r * sin(2 * PI * v))
          .toArray()
      },
      tint,
    )
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.points, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
}

const samples = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n))
const section = (knots) => (x) => {
  for (let i = 1; i < knots.length; i++) {
    const [x0, y0] = knots[i - 1],
      [x1, y1] = knots[i]
    if (x <= x1) return mix(y0, y1, (x - x0) / (x1 - x0))
  }
  return knots.at(-1)[1]
}
const width = section([
  [-2.18, 0.848],
  [-1.97, 0.908],
  [-1.4, 0.934],
  [-0.76, 0.91],
  [0.55, 0.903],
  [1.38, 0.942],
  [1.93, 0.924],
  [2.18, 0.858],
])
const belt = section([
  [-2.18, 0.756],
  [-2.08, 0.809],
  [-1.74, 0.863],
  [-1.08, 0.913],
  [0.7, 0.978],
  [1.65, 1.041],
  [1.99, 1.043],
  [2.18, 1.005],
])
const inset = section([
  [0, 0.064],
  [0.16, 0.018],
  [0.32, 0.004],
  [0.55, 0.028],
  [0.74, 0.004],
  [0.83, 0],
  [0.93, 0.012],
  [0.98, 0.022],
  [1, 0.044],
])
const flank = (z, y) => width(z) - inset((y - 0.21) / (belt(z) - 0.21))
const sweep = (z, x) => z - Math.sign(z) * Math.max(0, abs(z) - 1.78) ** 2 * abs(x) ** 3
function floor(z) {
  const d = Math.min(...axles.map((a) => abs(z - a)))
  return d > 0.367 ? 0.21 : radius + sqrt(0.367 ** 2 - d * d)
}

function wheel() {
  const w = new Panels()
  // Revolve the tire cross-section around the axle, then inlay a rim and rotor.
  const ring = (r1, x1, r2, x2, color) =>
    w.patch(
      32,
      1,
      (u, v) => {
        const r = mix(r1, r2, v)
        return [mix(x1, x2, v), r * cos(2 * PI * u), r * sin(2 * PI * u)]
      },
      color,
    )
  const sidewall = [
    [0, -0.11],
    [0.298, -0.11],
    [0.332, -0.09],
    [radius, -0.067],
    [radius, 0.067],
    [0.333, 0.091],
    [0.316, 0.109],
    [0.282, 0.115],
    [0.239, 0.11],
  ]
  sidewall.slice(1).forEach(([r, x], i) => ring(...sidewall[i], r, x, 0x191a1d))
  ring(0.241, 0.111, 0.221, 0.111, 0xc4c7ca)
  ring(0.221, 0.111, 0.212, 0.052, 0x393a41)
  ring(0.217, 0.05, 0, 0.05, 0x26272c)
  ring(0.173, 0.055, 0.09, 0.055, 0x656669)
  for (let i = 0; i < 5; i++)
    for (const sign of [-1, 1]) {
      w.patch(
        4,
        2,
        (u, v) => {
          const t = i * PI * 0.4 + sign * (0.16 * u + 0.055) + (v - 0.5) * mix(0.42, 0.108, u)
          const r = mix(0.036, 0.225, u)
          return [0.114 - 0.028 * curve(u) - 0.008 * abs(2 * v - 1), r * cos(t), r * sin(t)]
        },
        0xc2c4c7,
      )
    }
  ring(0.056, 0.113, 0, 0.118, 0x6e747a)
  ring(0.036, 0.12, 0.029, 0.12, 0xdfe0e2)
  return w.geometry()
}

function body() {
  const paint = new Panels(),
    glass = new Panels(),
    rubber = new Panels()
  const metal = new Panels(),
    lights = new Panels()
  const dark = 0x141619,
    satin = 0x393b3e,
    silver = 0xa7afb5
  const windowTint = 0x1e2e37
  const cabin = (side, u, v, extra = 0) => {
    const z = mix(mix(-1.102, 1.865, u), mix(-0.375, 1.19, u), v)
    const x = mix(0.852 - 0.015 * u, 0.688 + 0.024 * curve(u), v) + 0.018 * curve(v)
    return [side * (x + extra), mix(belt(z), 1.436 + 0.043 * curve(u), v), z]
  }
  // Slight bow to the hood, rising beltline and a fastback roof.
  function hoodHeight(z, x) {
    const crease = 0.019 * Math.exp(-(((abs(x) - 0.71) / 0.102) ** 2)) * (1 - abs(x) ** 12)
    return belt(z) + (1 - x * x) * 0.043 + crease
  }
  paint.patch(24, 38, (u, v) => {
    const z = mix(-2.18, 2.18, v),
      x = 2 * u - 1
    return [flank(z, belt(z)) * x, hoodHeight(z, x), sweep(z, x)]
  })
  paint.patch(16, 18, (u, v) => {
    const [x, y, z] = cabin(1, v, 1)
    return [x * (2 * u - 1), y + 0.06 * curve(u), z + mix(-0.08, 0.055, v) * curve(u)]
  })
  rubber.patch(1, 1, (u, v) => [1.62 * (u - 0.5), 0.217, 4.11 * (v - 0.5)], dark)
  for (const side of [-1, 1]) {
    function door(z, y, extra = 0) {
      return [side * (flank(z, y) + extra), y, sweep(z, 1)]
    }
    const sections = samples(38, (t) => mix(-2.18, 2.18, t))
    for (const a of axles)
      sections.push(...samples(16, (t) => a - 0.367 * cos(PI * t)), a - 0.369, a + 0.369)
    sections.sort((a, b) => a - b)
    paint.patch(sections.length - 1, 13, (u, v) => {
      const z = sections[Math.round(u * (sections.length - 1))]
      return door(z, mix(floor(z), belt(z), v))
    })
    for (const [a, b] of [
      [-2.18, -1.698],
      [-1.021, 1.04],
      [1.719, 2.18],
    ]) {
      rubber.patch(12, 1, (u, v) => door(mix(a, b, u), mix(0.205, 0.308, v), 0.006), satin)
    }
    metal.tube([door(-0.96, 0.31, 0.011), door(0, 0.31, 0.011), door(0.98, 0.31, 0.011)], 0.011, silver)
    for (const a of axles) {
      rubber.patch(
        30,
        3,
        (u, v) => {
          const r = 0.357 + v * 0.044
          return door(a - r * cos(PI * u), radius + r * sin(PI * u), 0.012)
        },
        satin,
      )
      rubber.patch(
        28,
        1,
        (u, v) => {
          const z = a - 0.363 * cos(PI * u),
            y = radius + 0.363 * sin(PI * u)
          return [side * mix(0.69, flank(z, y) + 0.012, v), y, z]
        },
        dark,
      )
    }
    for (const [top, bottom, low] of [
      [-1.02, -0.909, 0.315],
      [0.18, 0.105, 0.315],
      [1.26, 1.015, 0.548],
    ]) {
      rubber.tube(
        samples(12, (t) => {
          const z = mix(bottom, top, t)
          return door(z, mix(low, belt(z), t), 0.004)
        }),
        0.004,
        dark,
      )
    }
    for (const z of [-0.03, 1.003]) {
      const y = belt(z) - 0.122
      rubber.tube([door(z - 0.082, y, 0.008), door(z + 0.077, y, 0.008)], 0.022, dark)
      metal.tube([door(z - 0.076, y + 0.009, 0.022), door(z + 0.076, y + 0.009, 0.022)], 0.014, silver)
    }
    paint.patch(20, 6, (u, v) => cabin(side, u, v))
    rubber.patch(22, 6, (u, v) => cabin(side, mix(0.029, 0.942, u), mix(0.037, 0.957, v), 0.008), dark)
    for (const [start, end] of [
      [0.047, 0.391],
      [0.438, 0.766],
      [0.789, 0.915],
    ]) {
      glass.patch(
        12,
        5,
        (u, v) => cabin(side, mix(start, end, u), mix(0.07, 0.928, v), 0.014),
        windowTint,
      )
    }
    metal.tube(
      samples(18, (t) => cabin(side, mix(0.028, 0.943, t), 0.038, 0.012)),
      0.011,
      silver,
    )
    // Mirror stalk, sculpted shell and rear-facing mirror glass.
    rubber.tube(
      [
        [side * 0.83, 0.981, -0.868],
        [side * 0.967, 1.051, -0.833],
      ],
      0.034,
      dark,
    )
    paint.patch(16, 8, (u, v) => [
      side * (1.001 + 0.116 * sin(PI * v) * cos(PI * u * 2)),
      1.071 + 0.065 * cos(PI * v),
      -0.838 + 0.095 * sin(PI * v) * sin(PI * u * 2),
    ])
    glass.patch(
      16,
      2,
      (u, v) => [
        side * (1.003 + 0.094 * v * cos(2 * PI * u)),
        1.07 + 0.051 * v * sin(2 * PI * u),
        -0.74 - 0.028 * v * v,
      ],
      0x566777,
    )
    metal.tube(
      samples(10, (t) => [side * 0.622, 1.455 + 0.043 * curve(t), mix(-0.305, 1.145, t)]),
      0.014,
      satin,
    )
  }
  for (const end of [-1, 1]) {
    const rear = end === 1
    function windshield(u, v, extra = 0) {
      const [x, y, z] = cabin(1, rear ? 1 : 0, v)
      return [
        x * (2 * u - 1),
        y + mix(0.043, 0.06, v) * curve(u) + extra,
        z + end * (mix(0.128, rear ? 0.055 : 0.08, v) * curve(u) + extra),
      ]
    }
    paint.patch(16, 6, windshield)
    rubber.patch(16, 6, (u, v) => windshield(mix(0.037, 0.963, u), mix(0.025, 0.991, v), 0.008), dark)
    glass.patch(
      16,
      6,
      (u, v) => windshield(mix(0.053, 0.947, u), mix(0.06, 0.966, v), 0.013),
      rear ? 0x11232d : windowTint,
    )
    if (rear) {
      rubber.tube(
        samples(8, (t) => windshield(mix(0.38, 0.817, t), 0.108, 0.026)),
        0.009,
        dark,
      )
      paint.patch(18, 2, (u, v) => [
        1.4 * (u - 0.5),
        1.438 + 0.06 * curve(u) - 0.045 * v,
        1.179 + 0.06 * curve(u) + 0.201 * v,
      ])
      rubber.tube(
        samples(15, (t) => [1.398 * (t - 0.5), 1.379 + 0.06 * curve(t), 1.375 + 0.06 * curve(t)]),
        0.023,
        dark,
      )
      lights.tube(
        samples(8, (t) => [0.535 * (t - 0.5), 1.436 - 0.009 * (2 * t - 1) ** 2, 1.455]),
        0.011,
        0xff2417,
      )
    }
    const z = end * 2.18
    function face(x, y, lift = 0) {
      return [x * flank(z, y), y, sweep(z, x) + end * lift]
    }
    paint.patch(24, 14, (u, v) => face(u * 2 - 1, mix(0.205, hoodHeight(z, u * 2 - 1), v)))
    rubber.patch(28, 3, (u, v) => face(u * 2 - 1, mix(0.201, 0.35 + 0.042 * curve(u), v), 0.008), satin)
    metal.tube(
      samples(20, (t) => face(1.83 * (t - 0.5), 0.274 + 0.025 * curve(t), 0.018)),
      0.014,
      silver,
    )
    if (rear) {
      // Recessed tailgate panel, continuous LED light strip and wraparound tips.
      rubber.patch(32, 2, (u, v) => face(2 * u - 1, 0.81 + 0.13 * v + 0.034 * curve(u), 0.009), 0x29161b)
      lights.patch(
        32,
        1,
        (u, v) => face(2 * u - 1, 0.899 + 0.024 * v + 0.035 * curve(u), 0.018),
        0xff2513,
      )
      for (const [w, h, y, depth, color] of [
        [0.671, 0.19, 0.62, 0.009, dark],
        [0.588, 0.145, 0.617, 0.017, 0xd7d5c9],
      ]) {
        rubber.patch(8, 2, (u, v) => face(w * (u - 0.5), y + h * (v - 0.5), depth), color)
      }
      rubber.tube(
        samples(20, (t) => face(1.49 * (t - 0.5), 0.478 - 0.018 * curve(t), 0.011)),
        0.005,
        dark,
      )
    } else {
      rubber.patch(
        18,
        6,
        (u, v) => face((u - 0.5) * mix(1.38, 1.22, v), mix(0.344, 0.713, v), 0.012),
        dark,
      )
      for (let i = 0; i < 6; i++) {
        metal.tube(
          samples(10, (t) => face((t - 0.5) * (1.32 - 0.026 * i), 0.367 + 0.061 * i, 0.02)),
          0.009,
          satin,
        )
      }
    }
    for (const side of [-1, 1]) {
      if (rear) {
        lights.patch(
          10,
          2,
          (u, v) => face(side * mix(0.526, 0.99, u), 0.836 + 0.016 * u + v * (0.022 + 0.022 * u), 0.019),
          0xff2b17,
        )
        lights.patch(
          8,
          1,
          (u, v) => face(side * mix(0.73, 0.902, u), 0.406 + 0.022 * v, 0.013),
          0xc21e14,
        )
        lights.patch(
          8,
          1,
          (u, v) => face(side * mix(0.551, 0.737, u), 0.814 + 0.016 * v, 0.019),
          0xffebdd,
        )
        lights.patch(
          10,
          1,
          (u, v) => {
            const z = 2.18 - 0.23 * u,
              y = 0.899 + 0.024 * v + 0.019 * u
            return [side * (flank(z, y) + 0.009 * u), y, sweep(z, 1) + 0.018 * (1 - u) ** 3]
          },
          0xff2717,
        )
      } else {
        rubber.patch(
          8,
          2,
          (u, v) => face(side * mix(0.73, 0.927 - 0.024 * v, u), 0.327 + v * (0.097 + 0.086 * u), 0.014),
          dark,
        )
        metal.tube(
          samples(4, (t) => face(side * mix(0.73, 0.906, t), 0.424 + 0.086 * t, 0.019)),
          0.007,
          silver,
        )
        rubber.patch(
          12,
          2,
          (u, v) => face(side * mix(0.554, 0.99, u), 0.567 + 0.121 * v + 0.056 * u, 0.012),
          dark,
        )
        lights.patch(
          12,
          2,
          (u, v) => face(side * mix(0.574, 0.984, u), 0.643 + 0.025 * v + 0.049 * u, 0.02),
          0xfff4dc,
        )
        lights.patch(
          12,
          2,
          (u, v) => face(side * mix(0.625, 0.855, u), 0.589 + 0.041 * v + 0.044 * u, 0.02),
          0xfffdf0,
        )
      }
    }
  }
  return {
    paint: paint.geometry(),
    glass: glass.geometry(),
    metal: metal.geometry(),
    rubber: rubber.geometry(),
    lights: lights.geometry(),
    wheel: wheel(),
  }
}

function contactShadow() {
  const g = new T.PlaneGeometry(2.65, 5.35, 16, 24)
  const p = g.getAttribute('position'),
    colors = []
  for (let i = 0; i < p.count; i++) {
    const d = (p.getX(i) / 1.29) ** 4 + (p.getY(i) / 2.59) ** 6
    colors.push(0, 0, 0, 0.68 * Math.max(0, 1 - d) ** 2)
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  g.rotateX(-PI / 2).translate(0, 0.007, 0)
  return g
}

let template
export function car(tint) {
  template ??= { ...body(), shadow: contactShadow() }
  const group = new T.Group()
  const finish = (roughness, metalness, color = 0xffffff) =>
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness,
      metalness,
      color,
    })
  function attach(geometry, material, casts = true) {
    const mesh = new T.Mesh(geometry, material)
    mesh.castShadow = casts
    mesh.receiveShadow = casts
    group.add(mesh)
    return mesh
  }
  attach(template.paint, finish(0.24, 0.43, tint))
  attach(template.glass, finish(0.114, 0.51))
  attach(template.rubber, finish(0.64, 0.08))
  attach(template.metal, finish(0.245, 0.69))
  attach(template.lights, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }), false)
  attach(
    template.shadow,
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
    false,
  )
  const wheels = [],
    alloy = finish(0.47, 0.28)
  for (const side of [-1, 1])
    for (const z of axles) {
      const tire = attach(template.wheel, alloy)
      tire.position.set(side * 0.803, radius, z)
      tire.scale.x = side
      wheels.push(tire)
    }
  group.userData.roll = (distance) => {
    for (const wheel of wheels) wheel.rotation.x = -distance / radius
  }
  return group
}
