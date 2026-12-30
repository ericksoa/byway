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

// The four profiles share a lower body and running gear. Each has a
// different roofline, rear opening, window layout, wheelbase and lamps.
function body(kind) {
  const wagon = kind === 'wagon',
    van = kind === 'van',
    sedan = kind === 'sedan'
  const rearBase = van ? 2.154 : wagon ? 2.012 : sedan ? 1.62 : 1.865
  const rearRoof = van ? 2.105 : wagon ? 1.79 : sedan ? 0.9 : 1.19
  const nose = van ? -1.56 : -1.102
  const roofHeight = van ? 2.071 : wagon ? 1.66 : sedan ? 1.315 : 1.436
  const roofHalf = van ? 0.798 : wagon ? 0.735 : sedan ? 0.666 : 0.688
  const paint = new Panels(),
    glass = new Panels(),
    rubber = new Panels()
  const metal = new Panels(),
    lights = new Panels()
  const dark = 0x141619,
    satin = 0x393b3e,
    silver = 0xa7afb5
  const windowTint = van ? 0x2b3b42 : sedan ? 0x253038 : 0x1e2e37
  const cabin = (side, u, v, extra = 0) => {
    const z = mix(mix(nose, rearBase, u), mix(van ? -0.73 : -0.375, rearRoof, u), v)
    const x = mix(0.852 - 0.015 * u, roofHalf + 0.024 * curve(u), v) + 0.018 * curve(v)
    return [side * (x + extra), mix(belt(z), roofHeight + (van ? 0.018 : 0.043) * curve(u), v), z]
  }
  // A shallow line where the two glazed side openings meet the pillars.
  function seam(side, u0, u1, v, depth, thickness, tint) {
    rubber.tube(
      samples(10, (t) => cabin(side, mix(u0, u1, t), v, depth)),
      thickness,
      tint,
    )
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
    return [x * (2 * u - 1), y + 0.06 * curve(u), z + mix(-0.08, van ? 0.012 : 0.055, v) * curve(u)]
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
    for (const [top, bottom, low] of van
      ? [
          [-1.33, -1.16, 0.68],
          [-0.26, -0.28, 0.315],
          [1.53, 1.724, 0.66],
        ]
      : [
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
    for (const z of van ? [-0.45, -0.06] : [-0.03, 1.003]) {
      const y = belt(z) - 0.122
      rubber.tube([door(z - 0.082, y, 0.008), door(z + 0.077, y, 0.008)], 0.022, dark)
      metal.tube([door(z - 0.076, y + 0.009, 0.022), door(z + 0.076, y + 0.009, 0.022)], 0.014, silver)
    }
    paint.patch(20, 6, (u, v) => cabin(side, u, v))
    const glassEnd = van ? 0.332 : sedan ? 0.925 : wagon ? 0.97 : 0.942
    rubber.patch(
      22,
      6,
      (u, v) => cabin(side, mix(0.029, glassEnd, u), mix(0.037, van ? 0.823 : 0.957, v), 0.008),
      dark,
    )
    if (van) {
      // Pressed cargo panels, recessed tracks and contrasting sill guard.
      paint.patch(20, 6, (u, v) => cabin(side, 0.38 + 0.54 * u, 0.131 + 0.604 * v, 0.012), 0xe5e6e4)
      for (const v of [0.11, 0.75]) seam(side, 0.38, 0.925, v, 0.019, 0.01, 0x585961)
      for (const u of [0.354, 0.939])
        rubber.tube(
          samples(10, (t) => cabin(side, u, t, 0.019)),
          0.006,
          dark,
        )
      metal.tube(
        samples(18, (t) => door(1.9 * t, 0.827, 0.026)),
        0.016,
        satin,
      )
      rubber.patch(20, 1, (u, v) => door(mix(-0.976, 0.966, u), 0.311 + 0.092 * v, 0.006), satin)
      seam(side, 0.08, 0.95, 0.95, 0.012, 0.015, satin)
    }
    for (const [start, end] of van
      ? [[0.044, 0.306]]
      : sedan
        ? [
            [0.047, 0.454],
            [0.513, 0.908],
          ]
        : wagon
          ? [
              [0.048, 0.39],
              [0.445, 0.717],
              [0.749, 0.94],
            ]
          : [
              [0.047, 0.391],
              [0.438, 0.766],
              [0.789, 0.915],
            ]) {
      glass.patch(
        12,
        5,
        (u, v) => cabin(side, mix(start, end, u), mix(0.07, van ? 0.806 : 0.928, v), 0.014),
        windowTint,
      )
    }
    metal.tube(
      samples(18, (t) => cabin(side, mix(0.028, glassEnd, t), 0.038, 0.012)),
      0.011,
      silver,
    )
    if (sedan || van) {
      // Polished trim rises slightly at the rear quarter.
      metal.tube(
        samples(9, (t) => cabin(side, mix(0.028, glassEnd, t), van ? 0.83 : 0.956, 0.012)),
        0.007,
        silver,
      )
    }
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
    if (!sedan && !van) {
      metal.tube(
        samples(12, (t) => [
          side * 0.61,
          roofHeight + 0.032 + (wagon ? 0.079 : 0.052) * curve(t),
          mix(-0.306, rearRoof - 0.04, t),
        ]),
        wagon ? 0.031 : 0.018,
        satin,
      )
      if (wagon)
        for (const z of [0.105, 1.396])
          metal.tube(
            [
              [-0.638, 1.77, z],
              [0, 1.815, z],
              [0.638, 1.77, z],
            ],
            0.026,
            satin,
          )
    }
  }
  for (const end of [-1, 1]) {
    const rear = end === 1
    function windshield(u, v, extra = 0) {
      const [x, y, z] = cabin(1, rear ? 1 : 0, v)
      return [
        x * (2 * u - 1),
        y + mix(0.043, 0.06, v) * curve(u) + extra,
        z +
          end *
            (mix(
              van && rear ? 0.008 : wagon && rear ? 0.052 : 0.128,
              rear ? (van ? 0.012 : 0.055) : 0.08,
              v,
            ) *
              curve(u) +
              extra),
      ]
    }
    paint.patch(16, 6, windshield)
    // Wiper blades and the rear window's fine defroster wires sit on
    // the curved glass, below the tailgate spoiler.
    if (!rear) {
      for (const shift of [0, 0.41]) {
        rubber.tube(
          samples(7, (t) => windshield(0.1 + shift + 0.37 * t, 0.09 + 0.035 * t, 0.023)),
          0.008,
          dark,
        )
        rubber.tube(
          samples(4, (t) => windshield(0.14 + shift + 0.16 * t, 0.043 + 0.069 * t, 0.027)),
          0.005,
          satin,
        )
      }
    } else if (!van) {
      for (let i = 0; i < 8; i++)
        rubber.patch(
          12,
          1,
          (u, v) => windshield(0.09 + 0.82 * u, 0.18 + 0.092 * i + v * 0.003, 0.016),
          0x3e3630,
        )
    }
    if (rear && van) {
      // Flush waterproof seals, dark bumper handles and a double-door rear.
      for (const u of [0.042, 0.5, 0.958])
        rubber.tube(
          samples(10, (t) => windshield(u, t, 0.009)),
          0.008,
          satin,
        )
      for (const u of [0.068, 0.538]) {
        rubber.patch(9, 6, (s, t) => windshield(u + s * 0.395, 0.15 + t * 0.62, 0.012), satin)
        glass.patch(9, 6, (s, t) => windshield(u + 0.023 + s * 0.347, 0.18 + t * 0.56, 0.024), 0x1a2530)
      }
      lights.tube(
        samples(6, (t) => windshield(0.4 + 0.2 * t, 0.88, 0.018)),
        0.018,
        0xff180a,
      )
    } else {
      rubber.patch(16, 6, (u, v) => windshield(mix(0.037, 0.963, u), mix(0.025, 0.991, v), 0.008), dark)
      glass.patch(
        16,
        6,
        (u, v) => windshield(mix(0.053, 0.947, u), mix(0.06, 0.966, v), 0.013),
        rear ? 0x11232d : windowTint,
      )
      if (rear && !sedan) {
        rubber.tube(
          samples(8, (t) => windshield(mix(0.38, 0.817, t), 0.108, 0.026)),
          0.009,
          dark,
        )
        paint.patch(18, 2, (u, v) => [
          1.4 * (u - 0.5),
          roofHeight + 0.002 + 0.06 * curve(u) - 0.045 * v,
          rearRoof - 0.011 + 0.06 * curve(u) + 0.201 * v,
        ])
        rubber.tube(
          samples(15, (t) => [
            1.398 * (t - 0.5),
            roofHeight - 0.057 + 0.06 * curve(t),
            rearRoof + 0.185 + 0.06 * curve(t),
          ]),
          0.023,
          dark,
        )
        lights.tube(
          samples(8, (t) => [
            0.535 * (t - 0.5),
            roofHeight - 0.009 * (2 * t - 1) ** 2,
            rearRoof + 0.265,
          ]),
          0.011,
          0xff2417,
        )
      }
    }
    const z = end * 2.18
    // The molded bumper projects below the tailgate. Roll its shoulders
    // into the quarter panels and tuck the plate recess beneath the lip.
    function face(x, y, lift = 0) {
      const edge = 1 - abs(x) ** 5
      const bumper = 0.068 * Math.exp(-(((y - 0.405) / 0.1) ** 2))
      const recess = rear ? 0.039 * Math.exp(-(((y - 0.625) / 0.132) ** 4 + (x / 0.4) ** 6)) : 0
      return [x * flank(z, y), y, sweep(z, x) + end * (lift + edge * (bumper - recess))]
    }
    function oval(panel, cx, cy, rx, ry, depth, color, rim = 0) {
      panel.patch(
        16,
        1,
        (u, v) => {
          const a = 2 * PI * u,
            k = mix(rim, 1, v)
          return face(cx + rx * cos(a) * k, cy + ry * sin(a) * k, depth + 0.004 * (1 - v))
        },
        color,
      )
    }
    paint.patch(32, 22, (u, v) => face(u * 2 - 1, mix(0.205, hoodHeight(z, u * 2 - 1), v)))
    rubber.patch(28, 3, (u, v) => face(u * 2 - 1, mix(0.201, 0.35 + 0.042 * curve(u), v), 0.008), satin)
    metal.tube(
      samples(20, (t) => face(1.83 * (t - 0.5), 0.274 + 0.025 * curve(t), 0.018)),
      0.014,
      silver,
    )
    if (rear) {
      // Recessed tailgate panel, continuous LED light strip and wraparound tips.
      if (!van && !sedan)
        rubber.patch(
          32,
          2,
          (u, v) => face(2 * u - 1, 0.81 + 0.13 * v + 0.034 * curve(u), 0.009),
          0x29161b,
        )
      if (!van && !sedan && !wagon)
        lights.patch(
          32,
          1,
          (u, v) => face(2 * u - 1, 0.899 + 0.024 * v + 0.035 * curve(u), 0.018),
          0xc4140c,
        )
      if (van)
        rubber.tube(
          samples(12, (t) => face(0, 0.46 + 0.555 * t, 0.009)),
          0.008,
          dark,
        )
      if (sedan)
        lights.tube(
          samples(8, (t) => windshield(0.36 + 0.28 * t, 0.086, 0.019)),
          0.014,
          0xc4140c,
        )
      for (const s of [-1, 1]) {
        // Red polycarbonate around the LED blades, with a smoked return
        // and a chamfered chrome lip wrapping into each quarter panel.
        const a = van ? 0.825 : 0.484
        for (const [skin, color, d, inset] of [
          [rubber, 0x24191c, 0.011, 0],
          [glass, 0x771120, 0.016, 0.014],
        ]) {
          skin.patch(
            12,
            4,
            (u, v) =>
              face(
                s * mix(a - 0.049 + 0.064 * (1 - v) + inset, 1 - inset, u),
                van
                  ? mix(0.495 + inset, 0.978 - inset, v)
                  : mix(0.795 + inset + 0.013 * u, 0.953 - inset + 0.034 * u, v),
                d,
              ),
            color,
          )
        }
        if (!van) {
          rubber.tube(
            samples(10, (t) => face(s * (0.705 - 0.088 * curve(t)), 0.472 + 0.479 * t, 0.013)),
            0.0045,
            0x242122,
          )
          metal.patch(
            10,
            1,
            (u, v) => face(s * (0.53 + 0.43 * u), 0.811 + 0.026 * u + 0.008 * v, 0.023),
            0xaba9ac,
          )
        }
        // Oval exhaust tip, with a dark bore inside the rolled steel flange.
        if (!van || s === -1) {
          oval(metal, s * 0.654, 0.264, 0.106, 0.043, 0.029, 0x858a8e, 0.69)
          oval(rubber, s * 0.654, 0.264, 0.078, 0.031, 0.027, 0x080a0d)
        }
        for (const x of [0.358, 0.849]) oval(rubber, s * x, 0.423, 0.014, 0.011, 0.012, 0x424347)

        lights.patch(
          9,
          2,
          (u, v) =>
            face(s * mix(a, 0.99, u), van ? 0.55 + 0.39 * v : 0.894 + 0.019 * v + 0.036 * u, 0.029),
          0xec120d,
        )
        if (wagon || van)
          lights.patch(
            4,
            5,
            (u, v) => {
              const y = van ? 1.014 + v * 0.4 : 1.02 + v * 0.3
              const pt = windshield(
                s === 1 ? 0.961 - u * 0.048 : 0.039 + u * 0.048,
                v * (van ? 0.39 : 0.45),
                0.019,
              )
              pt[1] = y
              return pt
            },
            0xc21b10,
          )
      }
      // A small lift handle, paint seam, and flanking license plate lamps.
      rubber.patch(12, 2, (u, v) => face((u - 0.5) * 0.48, 0.718 + 0.033 * v, 0.027), dark)
      metal.patch(12, 1, (u, v) => face((u - 0.5) * 0.505, 0.74 + 0.012 * v, 0.032), 0x9fa6ac)
      for (const side of [-1, 1])
        lights.patch(
          2,
          1,
          (u, v) => face(side * (0.106 + 0.056 * u), 0.721 + 0.007 * v, 0.035),
          0xf2dcc2,
        )
      rubber.tube(
        samples(20, (t) => face(1.49 * (t - 0.5), 0.478 - 0.018 * curve(t), 0.011)),
        0.005,
        dark,
      )
    } else {
      rubber.patch(
        18,
        6,
        (u, v) => face((u - 0.5) * mix(1.38, 1.22, v), mix(0.344, sedan ? 0.506 : 0.713, v), 0.012),
        dark,
      )
      if (!sedan) {
        for (let i = -10; i <= 10; i++)
          rubber.patch(1, 4, (u, v) => face((i + u * 0.25) * 0.054, 0.366 + 0.327 * v, 0.021), 0x323338)
      }
      for (let i = 0; i < (sedan ? 2 : 6); i++) {
        metal.tube(
          samples(10, (t) => face((t - 0.5) * (1.32 - 0.026 * i), 0.367 + 0.061 * i, 0.02)),
          0.009,
          satin,
        )
      }
    }
    // 12 by 6 inch enamel plate. The raised serial identifies a simulation
    // vehicle type, and uses no registration data. Mirror front typography.
    const plateY = rear ? 0.614 : 0.461
    const plate = (cx, cy, w, h, depth, color) =>
      rubber.patch(
        1,
        1,
        (u, v) => [
          end * 0.847 * (cx + w * (u - 0.5)),
          plateY + cy + h * (v - 0.5),
          z + end * ((rear ? -0.033 : 0.045) + depth),
        ],
        color,
      )
    plate(0, 0, 0.407, 0.181, 0.046, 0x181a1f)
    plate(0, 0, 0.362, 0.151, 0.052, 0xe2e3dc)
    plate(0, 0.052, 0.139, 0.011, 0.056, 0xb0353b)
    plate(0, -0.06, 0.163, 0.005, 0.056, 0x35577e)
    for (const s of [-1, 1]) {
      plate(0.133 * s, 0.049, 0.033, 0.02, 0.057, s < 0 ? 0x2d6792 : 0xe0a734)
      plate(0.096 * s, 0.051, 0.012, 0.011, 0.058, 0x4d4c4a)
    }
    const serial = sedan ? 'S-2815' : wagon ? 'B-6402' : van ? 'V-1853' : 'C-3264'
    const letters = {
      S: 109,
      B: 124,
      V: 62,
      C: 57,
      '-': 64,
      0: 63,
      1: 6,
      2: 91,
      3: 79,
      4: 102,
      5: 109,
      6: 125,
      8: 127,
    }
    for (let i = 0; i < serial.length; i++) {
      const x = (i - 2.5) * 0.05,
        bits = letters[serial[i]]
      for (const [bit, dx, dy] of [
        [1, 0, 1],
        [2, 1, 0.5],
        [4, 1, -0.5],
        [8, 0, -1],
        [16, -1, -0.5],
        [32, -1, 0.5],
        [64, 0, 0],
      ]) {
        if (bits & bit)
          plate(
            x + 0.015 * dx,
            0.036 * dy - 0.008,
            dx ? 0.009 : 0.031,
            dx ? 0.034 : 0.008,
            0.059,
            0x102c4e,
          )
      }
    }
    if (!van) {
      const y = rear ? 0.786 : sedan ? 0.622 : 0.654
      oval(metal, 0, y, 0.069, 0.032, 0.032, silver)
      oval(glass, 0, y, 0.055, 0.024, 0.038, 0x1d2a39)
      metal.patch(
        4,
        1,
        (u, v) => face((u - 0.5) * 0.073, y + 0.009 * curve(u) + 0.005 * v - 0.006, 0.045),
        silver,
      )
    }
    for (const side of [-1, 1]) {
      if (rear) {
        if (!van)
          lights.patch(
            10,
            2,
            (u, v) =>
              face(side * mix(0.526, 0.99, u), 0.842 + 0.023 * u + v * (0.016 + 0.01 * u), 0.028),
            0xbb130a,
          )
        lights.patch(8, 1, (u, v) => face(side * mix(0.73, 0.902, u), 0.39 + 0.017 * v, 0.013), 0xc21e14)
        lights.patch(
          8,
          1,
          (u, v) => face(side * mix(0.551, 0.737, u), 0.822 + 0.011 * v, 0.028),
          0xffebdd,
        )
        glass.patch(
          9,
          3,
          (u, v) => {
            const z = 2.18 - 0.288 * u,
              y = 0.857 + 0.063 * u + (0.125 - 0.092 * u) * v
            return [side * (flank(z, y) + 0.005), y, sweep(z, 1) + 0.014 * (1 - u) ** 3]
          },
          0x68101e,
        )
        lights.patch(
          10,
          1,
          (u, v) => {
            const z = 2.18 - 0.23 * u,
              y = 0.899 + 0.024 * v + 0.019 * u
            return [side * (flank(z, y) + 0.012), y, sweep(z, 1) + 0.018 * (1 - u) ** 3]
          },
          0xc21b10,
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
        for (const x of [0.69, 0.813]) {
          const y = 0.615 + 0.088 * (x - 0.56)
          oval(metal, side * x, y, 0.062, 0.035, 0.02, 0x7c848c)
          oval(glass, side * x, y, 0.049, 0.031, 0.025, 0x2a3847)
          oval(lights, side * x, y, 0.029, 0.019, 0.03, 0xedece4)
        }
        lights.patch(
          3,
          1,
          (u, v) => face(side * (0.922 + 0.053 * u), 0.632 + 0.046 * v + 0.01 * u, 0.021),
          0xdf861a,
        )
        glass.patch(
          10,
          3,
          (u, v) => {
            const z = -2.18 + 0.27 * u,
              y = 0.625 + 0.11 * u + (0.108 - 0.066 * u) * v
            return [side * (flank(z, y) + 0.006), y, sweep(z, 1) - 0.011 * (1 - u) ** 3]
          },
          0x303740,
        )
        lights.patch(
          6,
          1,
          (u, v) => {
            const z = -2.18 + 0.18 * u,
              y = 0.656 + 0.073 * u + 0.026 * v
            return [side * (flank(z, y) + 0.012), y, sweep(z, 1) - 0.016 * (1 - u) ** 3]
          },
          0xbb630e,
        )
      }
    }
  }
  return {
    paint: paint.geometry(),
    glass: glass.geometry(),
    rubber: rubber.geometry(),
    metal: metal.geometry(),
    lights: lights.geometry(),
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

// GPU geometry includes the panel finish so a single vehicle shell requires
// only one instanced draw. The pivot stays on the road in the lane center.
export const profiles = {
  sedan: { length: 1.066, width: 0.967 },
  crossover: { length: 1, width: 1 },
  wagon: { length: 1.082, width: 1.012 },
  van: { length: 1.177, width: 1.036 },
}
export function vehicleBody(kind) {
  const parts = body(kind)
  const positions = [],
    normals = [],
    colors = [],
    finishes = [],
    indices = []
  for (const [i, part] of Object.values(parts).entries()) {
    const offset = positions.length / 3
    for (const p of part.attributes.position.array) positions.push(p)
    for (const p of part.attributes.normal.array) normals.push(p)
    for (const p of part.attributes.color.array) colors.push(p)
    for (let j = 0; j < part.attributes.position.count; j++) {
      // 0 paint, 1 glass, 2 unpainted trim, 3 metal, 4 headlamp,
      // 5 rear LED. The pale panel on the rear is the plate light.
      const z = part.attributes.position.getZ(j)
      // Baked sky occlusion from the sill and roof, plus a gradual
      // transition from the cooler upper glass to the dark dashboard.
      const y = part.attributes.position.getY(j)
      const shade =
        i === 1
          ? 0.47 + 0.56 * T.MathUtils.smoothstep(y, 0.98, 1.57)
          : i === 0
            ? 0.53 + 0.47 * T.MathUtils.smoothstep(y, 0.21, 0.84)
            : 1
      for (let c = 0; c < 3; c++) colors[3 * (offset + j) + c] *= shade
      finishes.push(i === 4 && z > 0 ? 5 : i)
    }
    for (const index of part.index.array) indices.push(offset + index)
    part.dispose()
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setAttribute('finish', new T.Float32BufferAttribute(finishes, 1))
  g.setIndex(indices)
  const cfg = profiles[kind]
  // Stretch only the wheelbase and overhangs. Keep the wheel arches round.
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i),
      axle = z < 0 ? axles[0] : axles[1]
    const reach = Math.sign(z) * Math.min(abs(z) * 1.5, abs(axle))
    // Keep the projecting bumper and plate inside trafficPlan's 2.22 m
    // half-length per unit wheelbase. Leave the arches and van wraps intact.
    const overhang = kind === 'crossover' ? 0.16 : kind === 'sedan' ? 0.026 : 0
    const trim = overhang * Math.max(0, abs(z) - 1.84)
    p.setXYZ(i, p.getX(i) * cfg.width, p.getY(i), z + (cfg.length - 1) * reach - Math.sign(z) * trim)
  }
  return g
}

export { axles, radius, contactShadow, wheel }
