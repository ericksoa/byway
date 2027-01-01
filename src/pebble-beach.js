// 17-Mile Drive and the bluff above Carmel Beach. All distances are metres
// east, up and south. See docs/field/monterey-peninsula.md for observations.
import { ShapeUtils, Vector2 } from 'three'
import { Batch } from './batch.js'
import { box, hash, letters, mix, scale, stem, turn } from './peninsula-mesh.js'
import survey from '../data/districts/monterey-coast.json' with { type: 'json' }

const bark = [1.31, 1.41, 1.43],
  bleached = [1.92, 1.88, 1.78],
  charcoal = [0.048, 0.052, 0.047]
const brown = [0.76, 0.63, 0.52],
  fern = [0.52, 0.74, 0.58],
  weathered = [0.57, 0.56, 0.5]

// Monterey cypress boughs grow in shelves. A branch forks at the elbow
// and turns upward into a flattened cluster of small overlapping sprays.
// Each spray is rooted on the limb. There is no trunk in the leaf sprites.
function pad(m, root, r, seed, detailed) {
  const count = detailed ? 15 : 5
  for (let i = 0; i < count; i++) {
    const s = seed + 19.3 * i,
      a = s * 2.39996
    const k = Math.sqrt((i + 0.5) / count)
    const center = [
      root[0] + k * r * Math.sin(a),
      root[1] + (0.13 - 0.19 * k + 0.22 * hash(s)) * r,
      root[2] + k * r * 0.73 * Math.cos(a),
    ]
    const w = (detailed ? 0.44 : 0.79) * r
    const tint = scale(fern, 0.65 + 0.39 * hash(s + 15))
    for (let axis = 0; axis < 2; axis++) {
      const u = Math.sin(a + axis * 1.57) * w,
        v = Math.cos(a + axis * 1.57) * w
      const point = (side, top) => [
        center[0] + u * side + (top ? 0.31 * v : 0),
        center[1] + (top ? 0.38 : -0.41 + 0.39 * side * Math.cos(a)) * w,
        center[2] + v * side - (top ? 0.31 * u : 0),
      ]
      // The top third of the mature conifer photograph has layered tips.
      m.canopies.quad(
        point(-1, 0),
        point(1, 0),
        point(1, 1),
        point(-1, 1),
        0.248,
        0.089,
        tint,
        0.001,
        0.16,
      )
    }
    if (detailed) {
      const base = mix(root, center, 0.65)
      stem(m.bark, root, base, 0.042 * r, 0.019 * r, bark, 4)
      for (let j = 0; j < 3; j++) {
        const t = a + j * 2.09,
          u = Math.cos(t) * w * 0.57,
          v = Math.sin(t) * w * 0.57
        const tip = [center[0] + u, center[1] + w * 0.4, center[2] + v]
        const p = (o, q) => [o[0] - v * q, o[1], o[2] + u * q]
        m.boughs.quad(
          p(base, -1),
          p(base, 1),
          p(tip, 1),
          p(tip, -1),
          0.49,
          0.49,
          scale(tint, 1.12),
          0.006,
          0.505,
        )
      }
    }
  }
}

export function cypress(m, foot, h, seed, hero = false) {
  const angle = hero ? 0.084 : 1.37 * (hash(seed) - 0.5)
  const s = h / 9,
    lean = hero ? 0.12 : 2.42 * hash(seed + 31)
  const P = (x, y, z) => [
    foot[0] + s * (x * Math.cos(angle) - z * Math.sin(angle) + (lean * y) / 9),
    foot[1] + y * s,
    foot[2] + s * (x * Math.sin(angle) + z * Math.cos(angle)),
  ]
  const line = (pts, light = false) => {
    for (let j = 1; j < pts.length; j++) {
      const a = pts[j - 1],
        b = pts[j]
      stem(
        m.bark,
        P(...mix(a, b, -0.095)),
        P(...mix(a, b, 1.08)),
        s * a[3],
        s * b[3],
        light ? bleached : bark,
        hero ? 9 : 5,
      )
    }
  }
  // In the view from the turnout the high crown extends left (east).
  // The lower, shorter west arm survived the 2019 storm.
  line([
    [0, -0.77, 0, 0.47],
    [0.1, 0.56, 0.11, 0.36],
    [-0.08, 2.24, 0.15, 0.32],
    [0.16, 3.65, -0.04, 0.28],
    [0.36, 4.29, -0.29, 0.23],
    [0.16, 5.92, 0.14, 0.18],
    [0.53, 7.48, 0.21, 0.09],
    [1.08, 8.05, 0, 0.048],
  ])
  line([
    [0.02, 2.76, 0.1, 0.184],
    [-0.88, 3.97, -0.21, 0.149],
    [-1.69, 4.52, -0.24, 0.114],
    [-2.22, 5.42, 0.09, 0.064],
  ])
  line([
    [0.22, 4.03, -0.11, 0.152],
    [1.02, 4.94, -0.23, 0.13],
    [1.31, 6.33, -0.24, 0.101],
    [2.09, 7.63, 0.37, 0.056],
  ])
  line([
    [0.33, 5.2, 0.12, 0.143],
    [-0.48, 6.64, 0.32, 0.113],
    [-1.24, 7.77, 0.65, 0.058],
  ])
  const branches = [
    [[-1.49, 4.4, -0.21], [-3.25, 5.25, -0.32], 1.15],
    [[-0.93, 4.03, -0.22], [-1.55, 5.5, 0.49], 1.31],
    [[0.16, 3.83, -0.1], [-0.36, 5.08, -1.23], 0.96],
    [[1.31, 6.32, -0.24], [3.17, 7.78, 0.26], 1.26],
    [[0.27, 6.35, 0.12], [0.22, 8.23, 1.32], 1.87],
    [[-0.49, 6.64, 0.33], [-1.68, 7.98, 0.38], 1.67],
    [[0.39, 6.45, 0.15], [0.46, 8.39, -0.62], 2.02],
    [[1.35, 6.49, -0.12], [2.13, 8.12, -0.38], 1.74],
  ]
  for (const [i, [base, tip, r]] of branches.entries()) {
    const k = i * 7.374 + seed
    const end = hero ? tip : [tip[0] * 0.93, tip[1] + hash(k) - 0.5, tip[2] + 2.45 * (hash(k + 1) - 0.5)]
    const middle = mix(base, end, 0.55)
    middle[1] -= 0.3 + hash(k + 3) * 0.51
    line([
      [...base, 0.105],
      [...middle, 0.073],
      [...end, 0.035],
    ])
    pad(m, P(...end), s * r, k, hero)
    if (hero)
      for (let j = 0; j < 6; j++) {
        const phi = (turn * j) / 6 + 0.4 * k
        const y = mix(middle, end, 0.21 + 0.64 * hash(j + k))
        const tip = [
          end[0] + Math.cos(phi) * r * 1.09,
          end[1] - 0.29 - 0.55 * hash(8 * j + k),
          end[2] + Math.sin(phi) * r * 0.81,
        ]
        const elbow = mix(y, tip, 0.43)
        elbow[1] -= 0.22 * hash(j + 8)
        line([
          [...y, 0.056],
          [...elbow, 0.035],
          [...tip, 0.017],
        ])
        if (hash(j + 7 * k) < 0.65) pad(m, P(...tip), r * 0.47, j + k, false)
      }
  }
  if (hero) {
    // Exposed scales of foliage grow out from the flattened upper arms.
    // Carry these beyond the heavy pads so the silhouette has loose ends.
    const needle = [0.34, 0.51, 0.31]
    for (const [i, [base, tip, r]] of branches.entries()) {
      for (let j = 0; j < 14; j++) {
        const s = 31 * i + j + 0.76,
          a = s * 2.39996
        const side = Math.sin(a),
          tangent = Math.cos(a)
        const length = r * (0.7 + hash(s) * 0.83)
        const knuckle = mix(base, tip, 0.74 + 0.19 * hash(s + 4))
        const mid = [
          tip[0] + side * length * 0.65,
          tip[1] - 0.49 - 0.23 * hash(3 * s),
          tip[2] + tangent * length * 0.6,
        ]
        const edge = [
          tip[0] + side * length,
          mid[1] + 0.35 + 0.55 * hash(s + 23),
          tip[2] + tangent * length * 0.81,
        ]
        line([
          [...knuckle, 0.031],
          [...mid, 0.022],
          [...edge, 0.007],
        ])
        for (let k = 0; k < 5; k++) {
          const u = mix(mid, edge, 0.08 + 0.16 * k),
            v = mix(mid, edge, 0.53 + 0.17 * k)
          const twist = (k % 2 ? 0.29 : -0.29) * hash(s + k)
          v[0] += tangent * twist
          v[2] -= side * twist
          const point = (a, d) => P(a[0] + tangent * d, a[1] + 0.11 * d, a[2] - side * d)
          m.boughs.quad(
            point(u, -0.32),
            point(u, 0.32),
            point(v, 0.39),
            point(v, -0.39),
            0.489,
            0.488,
            scale(needle, 0.7 + hash(k + s) * 0.7),
            0.006,
            0.506,
          )
        }
      }
    }
  }
  // Wind-burnished wood, anchoring roots and broken lower spurs.
  for (let j = 0; j < (hero ? 29 : 8); j++) {
    const a = j * 2.4 + seed
    const x = Math.sin(a),
      z = Math.cos(a)
    if (j < 5)
      line([
        [0.09, 0.54, 0.09, 0.16],
        [x * 0.57, 0.06, z * 0.61, 0.099],
        [x * 1.47, -0.13, z * 1.04, 0.031],
      ])
    else {
      const b = 2.81 + hash(a) * 4.57
      line(
        [
          [0.14, b, 0.13, 0.068],
          [x * 0.84, b + 0.25, z, 0.046],
          [x * 1.27, b + 0.61, z * 1.24, 0.012],
        ],
        true,
      )
    }
  }
}

// The inland pine has a tall, lightly tapering stem, a high irregular
// fork and deep tufts of foliage. The shorter Gowen cypresses around
// Huckleberry Hill retain dense foliage much farther down their stems.
function montereyPine(m, foot, h, s, low) {
  const angle = s * turn
  const spread = (low ? 0.257 : 0.19) * h * (0.83 + 0.37 * hash(23 * s))
  const taper = (low ? 0.022 : 0.018) * h
  const lean = (hash(s * 17) - 0.41) * h * 0.142
  const curve = hash(s * 53) * h * 0.039
  const point = (t) => [
    foot[0] + Math.sin(angle) * lean * t + Math.cos(angle) * curve * t * t,
    foot[1] + h * t,
    foot[2] + Math.cos(angle) * lean * t - Math.sin(angle) * curve * t * t,
  ]
  const wood = scale(bark, 0.67 + 0.3 * hash(s + 7))
  const add = (a, b, r, t) => stem(m.bark, a, b, r, t, wood, 5)
  add(point(-0.061), point(0.05), taper * 1.43, taper)
  add(point(0.045), point(0.615), taper, taper * 0.68)
  add(point(0.6), point(0.95), taper * 0.72, taper * 0.155)
  const first = low ? 0.19 : 0.405 + 0.19 * hash(12 * s)
  const count = low ? 9 : 8
  const tint = scale(low ? [0.73, 0.86, 0.583] : [0.55, 0.71, 0.68], 0.7 + 0.41 * hash(8 * s))
  for (let i = 0; i < count; i++) {
    const branch = hash(i + 311 * s),
      a = angle + i * 2.39996 + branch * 0.57
    const t = i / (count - 1),
      y = first + (0.86 - first) * t
    const length = spread * (0.7 + 0.58 * branch) * (1 - 0.47 * t)
    const start = point(y),
      dx = Math.sin(a) * length,
      dz = Math.cos(a) * length
    const dy = h * (0.034 + 0.087 * branch) * (low ? 0.81 : 1)
    const tip = [start[0] + dx, start[1] + dy, start[2] + dz]
    const mid = mix(start, tip, 0.64)
    mid[1] -= 0.056 * h
    mid[0] += 0.19 * dz
    mid[2] -= 0.19 * dx
    add(start, mid, taper * 0.36, taper * 0.24)
    add(mid, tip, taper * 0.24, taper * 0.061)
    // Three separate planes intersect each real branch at unequal angles.
    // Their angles stay fixed as the camera moves past the tree.
    const radius = (0.51 + 0.29 * hash(i + s)) * spread
    for (let j = 0; j < 3; j++) {
      const theta = a + j * 1.099,
        half = radius * (0.87 + hash(j + s) * 0.31)
      const base = mix(mid, tip, 0.51 + 0.21 * j)
      const x = Math.cos(theta) * half,
        z = Math.sin(theta) * half
      const q = (side, top) => [
        base[0] + side * x + (top - 0.5) * z * 0.42,
        base[1] + (top - 0.41) * radius * (low ? 1.95 : 1.43) + side * radius * 0.15 * Math.cos(theta),
        base[2] + side * z - (top - 0.5) * x * 0.42,
      ]
      m.canopies.quad(
        q(-1, 0),
        q(1, 0),
        q(1, 1),
        q(-1, 1),
        0.248,
        0.136,
        scale(tint, 0.69 + 0.36 * t),
        0.001,
        0.113,
      )
    }
  }
  // Whitened remnants survive below the first living whorl in older pines.
  if (!low)
    for (let j = 0; j < 4; j++) {
      const y = first - (0.04 + 0.038 * j),
        base = point(y),
        a = angle + 2.4 * j
      const l = spread * (0.19 + 0.26 * hash(s * 47 + j))
      const end = [base[0] + Math.sin(a) * l, base[1] - 0.09 * l, base[2] + Math.cos(a) * l]
      stem(m.bark, base, end, 0.26 * taper, 0.054 * taper, bleached, 4)
    }
  pad(m, point(0.963), spread * 0.62, s, false)
}

// Species is inferred from the stand, exposure and stature. It is
// deliberately separate from the measured canopy center and height.
function treeForm(a, b, h, seed) {
  const shore =
    (a < 36.585 && b < -121.953) ||
    (a > 36.543 && a < 36.556 && b < -121.927) ||
    (b < -121.959 && a < 36.605) ||
    (a > 36.604 && b < -121.942)
  if (shore && seed < 0.83) return 'montereyCypress'
  const forest = a > 36.563 && a < 36.608 && b < -121.906 && b > -121.978
  if (forest && seed < 0.895) {
    const reserve = Math.hypot((a - 36.58758) * 111320, (b + 121.92331) * 89400) < 985
    return reserve && h < 13 && seed < 0.76 ? 'gowenCypress' : 'montereyPine'
  }
}

// Flat facets, asymmetric ridges and a dark, wave-washed base. Colors
// modulate the local granite scan. Break up the outline with offset spalls.
// Crags use the triplanar cliff scan and fractured stone normal map.
// The green channel selects relief, blue over 1.1 marks exposed bedrock.
class CragBatch extends Batch {
  vertex(v, u, t, tone) {
    super.vertex(v, u, t, [0.41 + 0.22 * tone[0], 0.81 + 0.21 * tone[1], 1.15 + 0.07 * tone[2]])
  }
}

function granite(m, foot, w, h, d, seed, angle = seed * 3) {
  const rock = m.granite
  const rim = (j, k) => {
    const a = ((j % 7) * turn) / 7,
      random = hash(seed + 7 * (j % 7) + 0.39 * k)
    const spread = [1.12, 1.06, 0.75, 0.39][k] * (0.68 + 0.64 * random)
    const x = w * (Math.sin(a) * spread + 0.13 * k),
      z = d * Math.cos(a) * spread
    return [
      foot[0] + x * Math.cos(angle) - z * Math.sin(angle),
      foot[1] + h * ([-0.89, 0.08, 0.53, 0.81][k] + 0.32 * random),
      foot[2] + z * Math.cos(angle) + x * Math.sin(angle),
    ]
  }
  const hue = scale([1.31, 1.13, 0.92], 0.67 + 0.56 * hash(seed))
  for (let j = 0; j < 7; j++) {
    let a = rim(j, 0),
      b = rim(j + 1, 0)
    for (let k = 1; k < 4; k++) {
      const c = rim(j + 1, k),
        e = rim(j, k)
      rock.quad(
        a,
        b,
        c,
        e,
        (w + d) * 0.13,
        h * 0.19,
        scale(hue, (k === 1 ? 0.47 : 1) * (0.81 + 0.37 * hash(seed + j))),
      )
      if (k === 3 && j > 0 && j < 6)
        for (const q of [e, c, rim(0, 3)]) rock.vertex(q, q[0] / 3, q[2] / 3, hue)
      a = e
      b = c
    }
  }
}

function board(m, at, angle, label) {
  const P = (u, h, v) => [
    at[0] + u * Math.cos(angle) + v * Math.sin(angle),
    at[1] + h,
    at[2] - u * Math.sin(angle) + v * Math.cos(angle),
  ]
  const post = [0.205, 0.128, 0.068],
    ink = [0.85, 0.75, 0.49]
  for (let x of [-0.51, 0.51])
    box(m.structure, P, x - 0.067, x + 0.067, -0.53, 1.19, 0.019, -0.115, post)
  box(m.structure, P, -0.766, 0.766, 0.81, 1.46, 0.07, -0.05, post)
  box(m.structure, P, -0.715, 0.715, 0.86, 1.41, 0.081, 0.061, [0.043, 0.072, 0.052])
  letters(m.structure, P, label, 0, 1.057, 0.087, 1.24, 0.149, ink)
}

function barrier(m, a, b, color = weathered, rails = 2) {
  const length = Math.hypot(a[0] - b[0], a[2] - b[2])
  if (length < 0.1 || length > 4.4 || Math.abs(a[1] - b[1]) > 1.15) return
  const top = (p, y) => [p[0], p[1] + y, p[2]]
  stem(m.timber, top(a, -0.33), top(a, 1.06), 0.108, 0.102, color, 5)
  for (const h of rails === 2 ? [0.48, 0.91] : [0.82])
    stem(m.timber, top(a, h), top(b, h), 0.079, 0.079, color, 6)
}

// Step along a mapped polyline without changing the positions of its bends.
function along(points, step, visit) {
  let distance = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    const length = Math.hypot(a[0] - b[0], a[1] - b[1]),
      count = Math.ceil(length / step)
    for (let j = 0; j < count; j++)
      visit(mix(a, b, j / count), mix(a, b, (j + 1) / count), distance + (j * length) / count)
    distance += length
  }
}

// Dry/wet edge pairs sampled from a single USGS aerial. Keep the strip
// flush with the local terrain rather than laying a plane through the bank.
function sand(m, at, p, clear) {
  let prior
  for (const [a, b, z] of survey.walk.sand) {
    const ref = at(b, z)
    if (Math.abs(ref[2] - p.z) > 470) continue
    const row = []
    for (let i = 0; i <= 24; i++) {
      const k = i / 24,
        x = a + (b - a) * k
      const pos = at(x, z)
      const y = pos[1]
      const d = Math.min(k * 5, (1 - k) * 12, 1)
      pos[1] = Math.max(-0.16, y + 0.09 + 0.075 * hash(x + z)) - (1 - d) * 0.24
      const shade = (0.57 + 0.28 * d + 0.075 * hash(x + z)) * (i < 4 ? 0.82 : 0.99)
      row.push({ pos, tone: scale([0.923, 0.826, 0.699], shade) })
      if (!prior || !i || !clear(pos, 1.5) || !clear(prior[i].pos, 1.5)) continue
      for (const q of [prior[i - 1], row[i - 1], row[i], row[i], prior[i], prior[i - 1]])
        m.structure.vertex(q.pos, 0, 0, q.tone)
    }
    prior = row
  }
}

// Widen to the two actual parking outlines. A shallow back edge meets
// the bluff below the fence, but the road edge stays under the driving lane.
function turnout(m, site, at, surface) {
  // Split long edges before sampling. A single chord across a 40 m strip
  // can otherwise suspend a rail above a convex or cupped turnout.
  function triangle(a, b, c) {
    const edges = [a, b, c].map((q, i) => Math.hypot(q[0] - [b, c, a][i][0], q[1] - [b, c, a][i][1]))
    if (Math.max(...edges) > 3.2) {
      const k = edges.indexOf(Math.max(...edges)),
        [q, r, s] = [
          [a, b, c],
          [b, c, a],
          [c, a, b],
        ][k]
      const mid = mix(q, r, 0.5)
      triangle(q, mid, s)
      triangle(mid, r, s)
      return
    }
    for (const q of [a, b, c]) {
      const p = at(...q),
        r = surface.closest?.(p[0], p[2])
      p[1] += 0.045
      if (r && Math.hypot(p[0] - r.x, p[2] - r.z) <= r.half + 0.41) p[1] = Math.min(p[1], r.y - 0.16)
      m.asphalt.vertex(p, p[0] / 6, p[2] / 6, [0.79, 0.745, 0.666])
    }
  }
  for (const lot of [site.south, site.north]) {
    const ring = lot.slice(0, -1)
    for (const f of ShapeUtils.triangulateShape(
      ring.map(([x, z]) => new Vector2(x, z)),
      [],
    ))
      triangle(...f.map((i) => ring[i]))
  }
}

function loneCypress(m, survey, P, onGround, clear, surface) {
  // The 3DEP shelf is sampled on a two-metre grid. The cliff breaks are
  // smaller than the driving DEM. A coarse DEM also puts the tagged tree
  // on the seaward lip, so bridge that lip to the surveyed retaining wall.
  const { shelf, wall, fence } = survey
  const summit = (x, z) => {
    const i = (x + 16) / 2,
      j = (z + 22) / 2
    const value = shelf[j][i] * 0.1
    const ledge = 15.8 - 0.093 * Math.hypot(x - 5.2, z - 3.84)
    const toe = Math.max(0, Math.hypot((x - 5.2) * 1.17, z - 3.84) - 1.8)
    return Math.max(value, ledge - toe * 1.57)
  }
  const rows = shelf.map((row, j) =>
    row.map((_, i) => {
      const x = i * 2 - 16,
        z = j * 2 - 22
      const ledge = summit(x, z)
      const original = onGround(x, z)[1]
      const floor =
        ledge > 0 && Number.isFinite(original) ? Math.min(ledge + 3.8, original + 0.3) : ledge
      return P(x, Math.max(ledge, floor) + 0.52 * (hash(x * 3 + z) - 0.5), z)
    }),
  )
  for (let j = 1; j < rows.length; j++)
    for (let i = 1; i < rows[j].length; i++) {
      const pts = [rows[j - 1][i - 1], rows[j][i - 1], rows[j][i], rows[j - 1][i]]
      const peak = Math.max(...pts.map((q) => q[1]))
      if (peak < 0) continue
      const seed = 43 * j + 71 * i
      const tone = scale([1.37, 1.19, 1.02], (0.74 + 0.32 * hash(seed)) * (peak < 2 ? 0.54 : 1))
      m.granite.quad(...pts, 0.67, 0.67, tone, i * 0.67, j * 0.67)
      const x = i * 2 - 16,
        z = j * 2 - 22
      if (peak > 0.3 && hash(seed + 8) < 0.34 && Math.hypot(x - 5.2, z - 3.84) > 4.6)
        granite(
          m,
          pts[2],
          0.62 + 1.12 * hash(seed + 6),
          0.48 + 1.7 * hash(seed + 4),
          1.7,
          seed,
          0.17 + 0.23 * hash(seed),
        )
    }
  // Two diagonal slabs and a high seaward fin above the rubble slope.
  for (const [x, y, z, w, h, d] of [
    [-4, 10, 7, 3.1, 6.1, 4.2],
    [-4.32, 7.5, 11, 3.05, 12.52, 5.22],
    [-1.4, 13, 8.5, 3, 4.21, 3.4],
    [2, 15.4, 13, 4, 3.81, 3.2],
  ]) {
    granite(m, P(x, y, z), w, h, d, x + 15, 0.89)
  }
  const foot = P(...survey.seat)
  cypress(m, foot, 10.28, 0.12, true)
  for (const [x, z] of [
    [1.4, 6.8],
    [7.1, 4.8],
    [5.8, 0.84],
  ]) {
    stem(m.structure, P(5.48, 20.53, 3.82), P(x, 15.74, z), 0.014, 0.019, charcoal, 4)
  }
  for (const [a, b] of [
    [wall[0], wall[1]],
    [wall[1], wall[2]],
  ]) {
    const turn = Math.atan2(a[1] - b[1], b[0] - a[0])
    const F = (u, h, v) =>
      P(
        a[0] + Math.cos(turn) * u + Math.sin(turn) * v,
        h,
        a[1] - Math.sin(turn) * u + Math.cos(turn) * v,
      )
    const n = Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.34)
    for (let l = 0; l < 8; l++)
      for (let j = 0; j < n; j++)
        box(
          m.structure,
          F,
          j * 0.34 + (l % 2) * 0.15,
          (j + 1) * 0.34 + (l % 2) * 0.15 - 0.014,
          14.32 + l * 0.239,
          14.54 + l * 0.239,
          0.13 + 0.067 * hash(42 * l + j),
          -0.23,
          scale([0.55, 0.45, 0.36], 0.28 + hash(j + 17 * l) * 0.44),
        )
  }
  turnout(m, survey, onGround, surface)
  along(fence, 2.53, (a, b) => {
    const u = onGround(...a),
      v = onGround(...b)
    if (clear(u, 0.25) && clear(v, 0.25)) barrier(m, u, v, brown)
  })
  const tab = onGround(-17.03, -81.68)
  if (clear(tab, 0.44)) board(m, tab, Math.PI, 'The Lone Cypress')
  for (const [u, v, h] of survey.surveyedTrees) {
    const at = onGround(u, v)
    if (clear(at, 1.16)) cypress(m, at, h, hash(u))
  }
  // Rooted coastal scrub on the headlands, leaving the center of the
  // actual sightline from the signed lookout open.
  for (let i = 0; i < 93; i++) {
    const x = -68 + 122 * hash(3 * i),
      z = -76 + 32 * hash(2 * i + 0.33)
    const at = onGround(x, z)
    if (at[1] > 2 && clear(at, 1.7)) pad(m, [at[0], at[1] + 0.32, at[2]], 1 + hash(i) * 1.8, i, false)
  }
}

// Preserve the mapped islet outlines. 3DEP flattens this patch to open
// water. The 2018 USGS laser survey sets the crest above the local water.
// The smaller outliers and guano cover are estimated from 2013 photos.
function islet(m, P, ring, h, key) {
  const points = ring.slice(0, -1)
  const x = points.reduce((n, p) => n + p[0], 0) / points.length,
    z = points.reduce((n, p) => n + p[1], 0) / points.length
  const Q = (p, q, k) => P(x + q * (p[0] - x), h * k, z + q * (p[1] - z))
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length]
    const w = Math.hypot(a[0] - b[0], a[1] - b[1])
    const lo = (p, j) => Q(p, 0.77, 0.21 + 0.34 * hash(j))
    const hi = (p, j) => Q(p, 0.43, 0.66 + 0.18 * hash(j))
    const j = (i + 1) % points.length
    m.granite.quad(
      Q(a, 1, -0.22),
      Q(b, 1, -0.22),
      lo(b, j),
      lo(a, i),
      w / 3,
      h / 3,
      scale(weathered, 0.42 + 0.31 * hash(i + 4)),
    )
    m.granite.quad(
      lo(a, i),
      lo(b, j),
      hi(b, j),
      hi(a, i),
      w / 3,
      h / 3,
      scale(weathered, 0.97 + hash(i)),
    )
    for (const v of [hi(a, i), hi(b, j), P(x, h, z)])
      m.granite.vertex(v, v[0] / 3, v[2] / 3, [1.7, 1.65, 1.48])
    if (i % 2 === 0) granite(m, Q(a, 0.74, 0.25), h * 0.33, h * (0.27 + 0.29 * hash(i + 1)), h * 0.29, i)
    if (key !== 0) continue
    // Small resting silhouettes on the shoulders of Bird Rock.
    const perch = mix(hi(a, i), P(x, h, z), 0.67 * hash(i * 7))
    const chest = mix(perch, [perch[0] + 0.11, perch[1] + 0.53, perch[2]], 0.78)
    stem(m.structure, perch, chest, 0.129, 0.086, charcoal, 5)
    stem(m.structure, chest, [perch[0] + 0.25, perch[1] + 0.6, perch[2]], 0.07, 0.045, charcoal, 4)
  }
}

function pointJoe(m, P, onGround, clear) {
  along(survey.joe.coast, 3.1, ([x, z], b, s) => {
    const at = onGround(x, z)
    if (!clear(at, 2.7)) return
    const base = Math.max(0.1, at[1] - 0.34)
    granite(m, P(x, base, z), 2.18 + hash(s), 1.6 + hash(s + 3) * 2.71, 2.61, s, 0.41)
    granite(m, P(x - 1, 0.04, z - 2.4), 2.26, 0.64 + hash(s + 9) * 2.3, 2.31, s + 9, 0.21)
  })
  // The low two-rail timber fence turns with the golf-course side of the drive.
  along(survey.joe.road, 3.14, (a, b) => {
    const t = Math.atan2(b[1] - a[1], b[0] - a[0])
    const step = (p) => onGround(p[0] + 7.5 * Math.sin(t), p[1] - 7.5 * Math.cos(t))
    const u = step(a),
      v = step(b)
    if (clear(u, 0.49) && clear(v, 0.49)) barrier(m, u, v)
  })
  const at = onGround(-4.14, -2.19)
  if (clear(at, 0.55)) board(m, at, 0.61, 'Point Joe')
}

// OSM Carmel Beach Walk w604049158 is an unpaved path on the seaward side.
// Its fence stays on the bluff side even where the road turns west.
function beachWalk(m, at, clear, p) {
  const sand = [1.03, 0.85, 0.62]
  let length = 0
  along(survey.walk.points, 2.25, (a, b, s) => {
    const u = at(...a)
    if (Math.hypot(u[0] - p.x, u[2] - p.z) > 385 || !clear(u, 0.72)) return
    const t = Math.atan2(b[1] - a[1], b[0] - a[0])
    const side = (q, d, h = 0.06) => {
      const r = at(q[0] - d * Math.sin(t), q[1] + d * Math.cos(t))
      r[1] += h
      return r
    }
    const l = side(a, 1.03),
      r = side(b, 1.03),
      v = side(b, -1.03),
      w = side(a, -1.03)
    if (!clear(r, 0.07) || !clear(v, 0.07) || !clear(l, 0.07) || !clear(w, 0.07)) return
    const span = Math.hypot(b[0] - a[0], b[1] - a[1])
    length += span
    m.concrete.quad(l, r, v, w, span / 3, 0.67, scale(sand, 1.49), s / 3)
    if (span > 1.2 && s % 38 > 3) barrier(m, l, r, brown, 1)
    if (hash(s) < 0.37) {
      const bed = side(a, 1.9, 0.24)
      pad(m, bed, 0.76 + hash(2 * s) * 0.59, s, false)
    }
  })
  return Math.round(length)
}

export function pebbleBeach(group, city, p, clearance, surface) {
  if (!surface || !city?.unproject || !city?.project) return
  const [lat, lon] = city.unproject(p.x, p.z)
  if (lat < 36.535 || lat > 36.635 || lon < -121.993 || lon > -121.902) return
  const m = Object.fromEntries(
    ['concrete', 'asphalt', 'timber', 'canopies', 'bark', 'boughs', 'structure'].map((k) => [
      k,
      new Batch(),
    ]),
  )
  m.granite = new CragBatch()
  const kinds = {}
  const clear = ([x, h, z], r) => Number.isFinite(h) && !clearance.point(x, z, h, r, 10)
  const frames = {}
  for (const [name, site] of Object.entries(survey)) {
    const [cx, cz] = city.project(...site.origin)
    const dist = Math.hypot(p.x - cx, p.z - cz)
    const P = (x, y, z) => [cx + x, y, cz + z]
    const at = (x, z) => P(x, surface.ground(cx + x, cz + z), z)
    frames[name] = [cx, cz]
    if (name === 'lone' && dist < 510) {
      loneCypress(m, site, P, at, clear, surface)
      kinds.loneCypress = 1
    }
    if (name === 'bird' && dist < 790) {
      site.rocks.forEach((ring, i) => islet(m, P, ring, i === 0 ? site.peak : i === 1 ? 6.8 : 2.75, i))
      kinds.birdRock = 1
      const marker = at(155.5, -23.79)
      if (clear(marker, 0.58)) board(m, marker, 1.44, 'Bird Rock')
    }
    if (name === 'joe' && dist < 530) {
      pointJoe(m, P, at, clear)
      kinds.pointJoe = 1
    }
    if (name === 'walk' && dist < 1160) {
      sand(m, at, p, clear)
      const length = beachWalk(m, at, clear, p)
      if (length) kinds.carmelBeachWalkM = length
    }
  }
  const [lx, lz] = frames.lone
  const [wx, wz] = frames.walk
  const [bx, bz] = frames.bird
  const [jx, jz] = frames.joe
  // Three mapped landmark trunks frame Walker House. 2018 laser heights
  // are relative to nearby class 2 ground, not to the building floor.
  const specimens = new Set()
  const [hx, hz] = city.project(36.5449, -121.93156)
  const atPoint = Math.hypot(p.x - hx, p.z - hz) < 440
  if (atPoint) {
    for (const [id, lat, lon, h] of [
      ['n9070718234', 36.5447011, -121.9314831, 15.1],
      ['n9070718235', 36.5447787, -121.9315273, 13.2],
      ['n9070718236', 36.544908, -121.9313936, 11.0],
    ]) {
      const [x, z] = city.project(lat, lon)
      const root = [x, surface.ground(x, z), z]
      if (root[1] > 1 && clear(root, 1.28)) {
        cypress(m, root, h, hash(h))
        specimens.add(id)
      }
    }
    if (specimens.size) kinds.walkerCypress = specimens.size
    const P = (u, h, v) => [hx + u, h, hz + v]
    for (let i = 0; i < 22; i++) {
      const phi = turn * (i / 41 + 0.23)
      const u = 9 - 20 * Math.sin(phi),
        v = 5 + 12 * Math.cos(phi)
      granite(m, P(u, 0.4, v), 2.4, 1.45 + 2.1 * hash(i), 2.6, i * 2.4)
    }
  }
  // Use the same open-space mask for indexed crowns and procedural
  // vegetation. A dark patch in a wave can be classified as a tree.
  const exposed = (x, z) => {
    if (kinds.loneCypress && z - lz > -93 && z - lz < 36 && x - lx > -66 && x - lx < 18) return true
    if (atPoint && Math.hypot(x - hx - 7, z - hz - 6) < 24) return true
    if (kinds.birdRock && x < bx + 182 && Math.abs(z - bz) < 240) return true
    if (kinds.pointJoe && z < jz + 11 && Math.abs(x - jx) < 138) return true
    if (x < wx + 59 && z - wz > -840 && z - wz < 460) {
      const row =
        survey.walk.sand[
          Math.min(survey.walk.sand.length - 1, Math.max(0, Math.round((z - wz + 830) / 13.3)))
        ]
      if (x - wx < row[1] + 2 && x - wx > row[0] - 13) return true
    }
    return false
  }
  const occupied = surface.blocked
  surface.blocked = (x, z, r, mapped) => (!mapped && exposed(x, z)) || occupied(x, z, r, mapped)
  // Supplemental laser peaks are limited to crowns corroborated in the
  // shore orthophoto and absent in the local tree inventory.
  const source = city.trees || []
  if (Math.hypot(p.x - wx, p.z - wz) < 1140) {
    let added = 0
    for (const [u, v, h] of survey.walk.crowns) {
      const x = wx + u,
        z = wz + v
      if (Math.hypot(p.x - x, p.z - z) > 324 || exposed(x, z) || surface.blocked(x, z, 0.91, false))
        continue
      if (source.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 24)) continue
      const root = [x, surface.ground(x, z), z]
      if (root[1] > 0.84 && clear(root, 1.68)) {
        cypress(m, root, h, hash(u + v))
        added++
      }
    }
    if (added) kinds.measuredCypress = added
  }
  const trees = []
  let count = 0
  for (const t of source) {
    if (specimens.has(t.source)) continue
    const { x, z } = t,
      u = x - lx,
      v = z - lz
    if (
      kinds.loneCypress &&
      (Math.hypot(u, v) < 10 ||
        Math.hypot(u + 54.17, v + 91.03) < 2.5 ||
        Math.hypot(u - 15.91, v + 81.24) < 2.5)
    )
      continue
    if (t.inferred && exposed(x, z)) continue
    if (
      t.inferred &&
      (!t.community || t.community === 2) &&
      t.height >= 3.6 &&
      Math.hypot(x - p.x, z - p.z) < 405
    ) {
      const [a, b] = city.unproject(x, z)
      const seed = hash(Math.round(a * 1e6) * 0.218 + Math.round(b * 1e6) * 0.061)
      const form = treeForm(a, b, t.height, seed)
      if (form) {
        const nearby = surface.closest?.(x, z)
        const alongRoad = nearby && Math.hypot(nearby.x - x, nearby.z - z) < 26
        // Reserve branch geometry for the actual roadside rather than
        // whichever crowns happen to occur first in the input tile.
        if (
          count < 116 &&
          alongRoad &&
          Math.hypot(x - p.x, z - p.z) < 248 &&
          !surface.blocked(x, z, 0.94, false)
        ) {
          const at = [x, surface.ground(x, z), z]
          if (at[1] > 0.71 && clear(at, t.height < 8 ? 2.66 : 1.23)) {
            if (form === 'montereyCypress') cypress(m, at, t.height, seed)
            else montereyPine(m, at, t.height, seed, form === 'gowenCypress')
            kinds[form] = (kinds[form] || 0) + 1
            count++
            continue
          }
        }
        trees.push({ ...t, standShape: 2 })
        continue
      }
    }
    trees.push(t)
  }
  for (const [k, v] of Object.entries(m))
    v.draw(group, k === 'granite' ? 'crags' : k, k !== 'concrete' && k !== 'asphalt')
  return { trees, kinds }
}
