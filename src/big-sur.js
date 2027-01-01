// Bixby Creek, CA 1. Source, measurements and uncertainties in docs/field/big-sur.md.
// Station zero is the northernmost node of OSM way 120270844. The two
// approach curves are part of the mapped way but extend beyond the structure.
import { Batch } from './batch.js'
import { box, letters, scale, hash } from './peninsula-mesh.js'

export const bixbyWay = 120270844
const north = 11.9,
  south = north + 217.6,
  towerN = north + 78,
  towerS = towerN + 100.6
const line = [
  [-121.9025937, 36.3725015],
  [-121.9024221, 36.3723974],
  [-121.902309, 36.372295],
  [-121.9022207, 36.3721829],
  [-121.9021449, 36.372064],
  [-121.9020934, 36.3719707],
  [-121.9020392, 36.3718534],
  [-121.9019812, 36.3717257],
  [-121.9017621, 36.3711025],
  [-121.9017164, 36.3709743],
  [-121.9016912, 36.370912],
  [-121.9016353, 36.3707673],
  [-121.9016055, 36.3706791],
  [-121.9015903, 36.3706139],
  [-121.901587, 36.3705373],
  [-121.9016019, 36.3704856],
]
const segments = []
const kx = 111320 * Math.cos((36.37147 * Math.PI) / 180)
let length = 0
for (let i = 1; i < line.length; i++) {
  const [lon, lat] = line[i - 1]
  const dx = (line[i][0] - lon) * kx,
    dz = (lat - line[i][1]) * 111320
  const span = Math.hypot(dx, dz)
  segments.push({ lon, lat, dx: dx / span, dz: dz / span, span, at: length })
  length += span
}

// Never match Old Coast Road on the slope or Bixby Creek Road below the bridge.
// The coordinate check covers the interval before the road inventory arrives.
export function bixbyStation(lon, lat, bearing, row, name = '') {
  if (lat < 36.37035 || lat > 36.3726 || lon < -121.9028 || lon > -121.9014) return
  if (row?.id !== bixbyWay && (row?.id || !/Bixby (Creek )?Bridge/i.test(name))) return
  const angle = (bearing * Math.PI) / 180
  const vx = Math.sin(angle),
    vz = -Math.cos(angle)
  let best = 5,
    station
  for (const s of segments) {
    const x = (lon - s.lon) * kx,
      z = (s.lat - lat) * 111320
    const t = Math.max(0, Math.min(s.span, x * s.dx + z * s.dz))
    const d = Math.hypot(x - t * s.dx, z - t * s.dz)
    if (d >= best || Math.abs(s.dx * vx + s.dz * vz) < 0.82) continue
    best = d
    station = s.at + t
  }
  return station
}

// Fit only the class-17 deck returns, in metres NAVD88. The road renderer
// separately adds its normal pavement offset to every sample.
export const bixbyHeight = (s) => 82.58 - 0.01936 * (s - 140)

// The higher of the two faces of each arch rib. Fit to USGS point returns
// on the curve, with the abutment flare widening toward the springing line.
function arch(s) {
  const t = (s - 140) / 50
  return -(3.222 - 1.592 * t + 30.573 * t * t + 0.872 * t ** 3 + 5.541 * t ** 4)
}
const stone = [1.25, 1.22, 1.13],
  pale = [1.51, 1.49, 1.4],
  dark = [0.713, 0.676, 0.601]
const blend = (a, b, t) => a + (b - a) * t

// Use the very same cross sections as the pavement. Reverse a northbound
// normal to keep the ocean on the west. A route that returns over the bridge
// still owns one physical structure.
function deckFrame(rows) {
  let stations = [],
    pass = []
  for (const p of rows) {
    if (p.bixby == null) {
      pass = []
      continue
    }
    const prior = pass.at(-1)
    if (prior && (Math.sign(prior.dx) !== Math.sign(p.dx) || Math.abs(prior.bixby - p.bixby) > 6))
      pass = []
    pass.push(p)
    if (pass.length > stations.length) stations = pass
  }
  if (stations.length && stations[0].bixby > stations.at(-1).bixby) stations.reverse()
  if (stations.length < 2) return
  const first = Math.max(north, stations[0].bixby),
    last = Math.min(south, stations.at(-1).bixby)
  if (last - first < 0.01) return
  const section = (s) => {
    let i = 0,
      j = stations.length - 1
    while (j - i > 1) {
      const k = (i + j) >> 1
      if (stations[k].bixby <= s) i = k
      else j = k
    }
    const a = stations[i],
      b = stations[j],
      t = (s - a.bixby) / (b.bixby - a.bixby || 1)
    const x = blend(a.x, b.x, t),
      y = blend(a.y, b.y, t),
      z = blend(a.z, b.z, t)
    const component = (p, k) => (p.dx > 0 ? -p[k] : p[k])
    const dx = blend(component(a, 'dx'), component(b, 'dx'), t)
    const dz = blend(component(a, 'dz'), component(b, 'dz'), t)
    const half = blend(a.half, b.half, t)
    return (u, h = 0) => [x + dx * (u / 3.65) * half, y + h, z + dz * (u / 3.65) * half]
  }
  // Keep the long members on the same break lines as the pavement. A chord
  // bridging one of the northern OSM bends can cut into the lane by 10 cm.
  const breaks = (start, end) => {
    const middle = stations.filter((p) => p.bixby > start && p.bixby < end).map((p) => p.bixby)
    return [...new Set([start, ...middle, end])]
  }
  return { first, last, section, breaks }
}

// Sweep a closed beam through two different cross sections, each given
// from the crown outward. Segment ends abut and have no interior caps.
function beam(batch, P, Q, l, r, b, t, tone, span, L = l, R = r, B = b, T = t) {
  const a = [P(l, b), P(r, b), P(r, t), P(l, t)]
  const q = [Q(L, B), Q(R, B), Q(R, T), Q(L, T)]
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    batch.quad(
      a[i],
      a[j],
      q[j],
      q[i],
      (i % 2 ? t - b : r - l) / 3,
      span / 3,
      scale(tone, [0.65, 0.83, 1, 0.94][i]),
    )
  }
}

function spanStructure(m, post, { section, first, last }) {
  // Five pairs of free piers on the long north approach, two on the south.
  for (const [start, end, n] of [
    [north, towerN, 6],
    [towerS, south, 3],
    [towerN, towerS, 11],
  ]) {
    for (let j = 1; j < n; j++) {
      const station = start + ((end - start) * j) / n
      if (station < first || station > last) continue
      const P = (u, h, v) => section(station - v)(u, h)
      const spring = start === towerN
      const bottom = spring ? arch(station) - 0.68 : -53
      for (const side of [-1, 1]) {
        const x = side * 2.95
        box(m, P, x - 0.43, x + 0.43, bottom, -1.21, 0.48, -0.48, stone)
        box(m, P, x - 0.53, x + 0.53, -2.12, -1.09, 0.61, -0.61, pale)
      }
      box(m, P, -3.6, 3.6, -2.24, -1.27, 0.51, -0.51, stone)
      if (!spring || bottom < -22) box(m, P, -3.09, 3.09, -14.75, -14.08, 0.33, -0.33, stone)
    }
  }
  for (const s of [towerN, towerS]) {
    if (s < first || s > last) continue
    const P = (u, h, v) => section(s - v)(u, h)
    const toe = s === towerN ? -48 : -54
    box(m, P, -3.54, 3.54, toe, -6.05, 1.86, -1.86, dark)
    box(m, P, -3.88, 3.88, toe, -37.2, 2.12, -2.12, stone)
    for (const side of [-1, 1]) {
      const x = 2.97 * side
      box(m, P, x - 0.87, x + 0.87, toe, -0.65, 1.94, -1.94, stone)
      for (const sign of [-1, 1]) {
        const f = sign * 1.666
        box(m, P, x - 1.006, x + 1.006, toe, -0.65, f + 0.208, f - 0.208, scale(pale, 0.93))
      }
      for (let h = -35; h < -2; h += 2.28) box(m, P, x - 0.89, x + 0.89, h, h + 0.038, 1.87, -1.87, dark)
      box(m, P, x - 1.19, x + 1.19, -2.16, -0.61, 2.12, -2.12, pale)
      box(post, P, side * 3.96 - 0.19, side * 3.96 + 0.19, -0.035, 0.16, 1.95, -1.95, stone)
    }
    box(m, P, -3.71, 3.71, -6.3, -5.49, 1.88, -1.88, pale)
  }
  const a = Math.max(first, towerN),
    b = Math.min(last, towerS)
  for (let i = 0; i < 90 && b > a; i++) {
    const x = blend(a, b, i / 90),
      z = blend(a, b, (i + 1) / 90),
      P = section(x),
      Q = section(z)
    const thickness = (s) => 1.52 + 1.22 * ((s - 140) / 50) ** 2
    for (const side of [-1, 1]) {
      const l = side * 2.75 - 0.776,
        r = side * 2.75 + 0.776
      beam(
        m,
        P,
        Q,
        l,
        r,
        arch(x) - thickness(x),
        arch(x),
        stone,
        z - x,
        l,
        r,
        arch(z) - thickness(z),
        arch(z),
      )
      beam(
        m,
        P,
        Q,
        l - 0.095,
        r + 0.095,
        arch(x) - 0.37,
        arch(x) + 0.02,
        pale,
        z - x,
        l - 0.095,
        r + 0.095,
        arch(z) - 0.37,
        arch(z) + 0.02,
      )
    }
    if (i % 10 === 0)
      beam(
        m,
        P,
        Q,
        -2,
        2,
        arch(x) - 1.04,
        arch(x) - 0.41,
        dark,
        z - x,
        -2,
        2,
        arch(z) - 1.04,
        arch(z) - 0.41,
      )
  }
}

// Historic open balustrade. Narrow slots have rounded heads. Long members
// follow the curve of the pavement and the pilasters mark the panel joints.
function panel(m, { section, breaks }, side, start, end, n, detail) {
  const x = side * 3.96,
    span = end - start
  const joints = breaks(start, end)
  for (let i = 1; i < joints.length; i++) {
    const a = joints[i - 1],
      b = joints[i],
      P = section(a),
      Q = section(b)
    beam(m, P, Q, x - 0.231, x + 0.231, -0.44, 0.194, stone, b - a)
    beam(m, P, Q, x - 0.18, x + 0.18, 0.193, 0.258, pale, b - a)
    beam(m, P, Q, x - 0.18, x + 0.18, 0.894, 1.025, stone, b - a)
    beam(m, P, Q, x - 0.234, x + 0.234, 1.015, 1.127, pale, b - a)
  }
  const N = detail ? 13 : 7
  const half = (0.49 * span) / N
  for (let k = 0; k < N; k++) {
    const s = start + ((k + 0.5) * span) / N
    const at = (u, h, d) => section(s - d)(x + u, h)
    const shade = scale(stone, 0.84 + 0.11 * Math.sin(33 * n + k * 13))
    box(m, at, -0.119, 0.119, 0.23, 0.926, 0.51 * half, -0.51 * half, shade)
    if (detail) {
      const a = s + 0.51 * half,
        b = s + 1.52 * half
      const A = section(a),
        B = section(b)
      const H = section((a + b) / 2)
      beam(m, A, H, x - 0.119, x + 0.119, 0.828, 0.916, shade, b - a, x - 0.119, x + 0.119, 0.896, 0.916)
      beam(m, H, B, x - 0.119, x + 0.119, 0.896, 0.916, shade, b - a, x - 0.119, x + 0.119, 0.828, 0.916)
    }
  }
  const at = (u, h, d) => section(start - d)(x + u, h)
  box(m, at, -0.249, 0.249, 0.166, 1.185, 0.181, -0.181, pale)
  box(m, at, -0.267, 0.267, 1.163, 1.222, 0.207, -0.207, stone)
}

function historicSign(m, section) {
  const P = (u, h, d) => section(north - 1.38 - d)(5.3 + u, h)
  const cream = [0.93, 0.833, 0.625],
    brown = [0.32, 0.08, 0.028]
  box(m, P, -0.034, 0.034, -2.4, 2.21, 0.024, -0.048, [0.25, 0.16, 0.115])
  box(m, P, -0.746, 0.746, 1.44, 2.188, 0.073, 0.012, cream)
  box(m, P, -0.728, 0.728, 1.456, 2.172, 0.079, 0.067, brown)
  box(m, P, -0.715, 0.715, 1.47, 1.991, 0.086, 0.077, cream)
  letters(m, P, 'HISTORIC BRIDGE', 0, 2.04, 0.089, 0.832, 0.078, cream)
  letters(m, P, 'BIXBY BRIDGE', 0, 1.805, 0.092, 1.119, 0.123, brown)
  letters(m, P, '1932', 0, 1.565, 0.092, 0.397, 0.138, brown)
}

export function bixbyBridge(rows, structure, curb, detail = true) {
  const frame = deckFrame(rows)
  if (!frame) return
  const { section, first, last } = frame
  spanStructure(structure, curb, frame)
  const N = 68
  for (let i = 0; i < N; i++) {
    const a = Math.max(first, blend(north, south, i / N)),
      b = Math.min(last, blend(north, south, (i + 1) / N))
    if (b - a < 0.09) continue
    for (const side of [-1, 1]) panel(structure, frame, side, a, b, i, detail)
    const P = section(a),
      Q = section(b)
    beam(structure, P, Q, -4.215, 4.215, -0.63, -0.082, stone, b - a)
    for (const side of [-1, 1]) {
      const x = side * 2.938
      beam(structure, P, Q, x - 0.456, x + 0.456, -1.49, -0.577, dark, b - a)
      beam(structure, P, Q, x - 0.501, x + 0.501, -1.49, -1.337, stone, b - a)
    }
  }
  for (const s of [north, south]) {
    if (s < first || s > last) continue
    const dir = s === north ? 1 : -1
    for (const side of [-1, 1]) {
      const P = (u, h, v) => section(s - dir * v)(side * (u + 3.96 + v * v * 0.102), h)
      box(structure, P, -0.23, 0.23, -0.37, 1.07, 2.09, 0, stone)
      box(structure, P, -0.255, 0.255, 1.07, 1.181, 2.09, 0, pale)
    }
  }
  if (first <= north) {
    // The north turnout ends in a retaining wing with the historic sign at
    // its lip. Keep this pad outside the paved width even around the bend.
    for (let i = 0; i < 11; i++) {
      const begin = north - i,
        end = begin - 1
      const width = (t) => 6.27 + (north - t) * 0.196
      beam(
        structure,
        section(begin),
        section(end),
        3.6,
        width(begin),
        -1.45,
        -0.082,
        stone,
        1,
        3.6,
        width(end),
      )
      beam(
        structure,
        section(begin),
        section(end),
        width(begin) - 0.32,
        width(begin),
        -15,
        -0.18,
        dark,
        1,
        width(end) - 0.32,
        width(end),
      )
    }
    const F = (u, h, d) => section(north + 0.2 - d)(u, h)
    box(structure, F, -4.33, 6.24, -11.5, -0.115, 0.74, -0.08, stone)
    box(curb, F, 4.166, 4.292, 0, 1.11, 2.43, 2.36, pale)
    for (const h of [0.632, 0.782, 0.932])
      box(curb, F, 4.187, 4.267, h, h + 0.087, 2.448, 2.424, [1, 0.538, 0.021])
    historicSign(curb, section)
  }
  return { first, last }
}

// OSM stream 73186540 descends westward through the canyon. These local
// east/south positions resolve the small turn on the beach visible in NAIP.
const creekLine = [
  [136, -39],
  [107, -26],
  [47, -19],
  [40, -17],
  [12, 2],
  [-16, 15],
  [-30, 20],
  [-35, 6],
  [-39, -1],
  [-51, -2],
  [-64, 5],
  [-81, 12],
  [-106, 18],
]

export function bixbyCreek(group, city, p, clearance, surface) {
  if (!city?.project || !surface) return
  const [x, z] = city.project(36.37147, -121.90197)
  if (Math.hypot(x - p.x, z - p.z) > 510) return
  // Only the inland ravine supports a closed tree canopy. Don't let
  // procedural forest cover the tide line, apron or steep seaward cliffs.
  const bare = (a, b) => a - x > -190 && a - x < 40 && Math.abs(b - z) < 215
  const blocked = surface.blocked
  surface.blocked = (u, v, r, mapped) => (!mapped && r === 0 && bare(u, v)) || blocked(u, v, r, mapped)
  const trees = city.trees?.filter((t) => !t.inferred || !bare(t.x, t.z))
  const water = new Batch(),
    bank = new Batch()
  const sandy = [0.84, 0.724, 0.554],
    gravel = [0.392, 0.349, 0.294],
    wet = [0.069, 0.129, 0.127]
  let prev
  for (let i = 1; i < creekLine.length; i++) {
    const [e, n] = creekLine[i - 1],
      [a, b] = creekLine[i],
      du = a - e,
      dv = b - n
    const dist = Math.hypot(du, dv),
      steps = Math.ceil(dist / 0.9)
    for (let j = 0; j < steps; j++) {
      const r = j / steps,
        u = e + r * du,
        v = n + r * dv,
        t = u * 0.3 + v * 0.23
      const west = Math.max(0, Math.min(1, (-u - 12) / 69))
      const width = 1.52 + 1.78 * west + 0.23 * Math.sin(t)
      const beach = 3.8 + west * 13
      const offsets = [
        -beach,
        -0.68 * beach,
        -width - 0.77,
        -width,
        0,
        width,
        width + 0.83,
        0.7 * beach,
        beach,
      ]
      const coords = offsets.map((offset, k) => {
        const h = offset + 0.21 * hash((i * 219 + j) * 7 + k)
        const U = x + u - (h * dv) / dist,
          V = z + v + (h * du) / dist
        return [U, surface.ground(U, V) + 0.048, V]
      })
      if (prev) {
        for (let k = 1; k < coords.length; k++) {
          const l = coords[k - 1],
            q = coords[k],
            s = prev[k - 1],
            m = prev[k]
          if (
            Math.abs(l[1] - q[1]) > 2.8 ||
            Math.max(l[1], q[1]) > 16 ||
            Math.hypot(l[0] - s[0], l[2] - s[2]) > 2.8
          )
            continue
          const stream = k === 4 || k === 5
          const tone = stream ? wet : k === 3 || k === 6 || west < 0.12 ? gravel : sandy
          const shade = stream ? 0.91 + 0.11 * Math.sin(t * 2) : 0.915 + 0.12 * hash(i * 41 + j + k)
          ;(stream ? water : bank).quad(s, l, q, m, 0.32, 0.47, scale(tone, shade))
        }
      }
      prev = coords
    }
  }
  water.draw(group, 'structure')
  bank.draw(group, 'concrete')
  return { trees }
}
