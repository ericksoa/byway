// F Street, Old Town Eureka. Local x follows a facade from left to right.
// Depth points toward the viewer. See docs/field/eureka-old-town.md.
import { Batch } from './batch.js'
import { box, hash, letters, stem, turn } from './peninsula-mesh.js'

const oxblood = [0.32, 0.049, 0.041],
  rust = [0.46, 0.103, 0.068],
  soot = [0.041, 0.019, 0.021]
const ivory = [0.88, 0.81, 0.64],
  iron = [0.035, 0.046, 0.041],
  ochre = [0.64, 0.394, 0.12]

function frame(a, b, floor, vertical = 1) {
  const w = Math.hypot(b[0] - a[0], b[1] - a[1])
  const dx = (b[0] - a[0]) / w,
    dz = (b[1] - a[1]) / w
  return { w, P: (x, y, d) => [a[0] + dx * x - dz * d, floor + y * vertical, a[1] + dz * x + dx * d] }
}
function chord(P, [a, b], [c, d]) {
  const w = Math.hypot(c - a, d - b)
  return {
    w,
    P: (u, h, z) => P(a + (u * (c - a) - z * (d - b)) / w, h, b + (u * (d - b) + z * (c - a)) / w),
  }
}
function pane(m, P, l, r, b, t, d, shop = false) {
  const v = (x, h) => P(x, h, d)
  const shade = shop ? [0.1, 0.113, (r - l) / (t - b) / 10] : [0.098, 0.14, 0.166]
  m.glazing.quad(
    v(l, b),
    v(r, b),
    v(r, t),
    v(l, t),
    1,
    1,
    shade,
    2 * Math.floor(hash(l + b) * 14),
    shop === true ? 10 : shop || 2,
  )
}
function transom(m, P, c, w, b, t, d, arch = false) {
  const l = c - w / 2,
    r = c + w / 2
  box(m.structure, P, l - 0.077, r + 0.077, b - 0.09, t + 0.065, d + 0.027, d - 0.025, soot)
  pane(m, P, l, r, b, t, d + 0.035)
  box(m.structure, P, l, r, t - 0.88, t - 0.81, d + 0.061, d + 0.036, iron)
  box(m.structure, P, l - 0.125, r + 0.125, b - 0.12, b - 0.025, d + 0.13, d, rust)
  if (!arch) return
  const point = (i, radius, z) =>
    P(c + radius * Math.cos((i * Math.PI) / 12), t + radius * Math.sin((i * Math.PI) / 12), d + z)
  const R = w / 2
  for (let i = 0; i < 12; i++) {
    const a = point(i, R, 0.043),
      q = point(i + 1, R, 0.043)
    for (const pt of [P(c, t, d + 0.043), a, q]) m.structure.vertex(pt, 0, 0, [0.057, 0.095, 0.102])
    m.structure.quad(a, point(i, R + 0.165, 0.078), point(i + 1, R + 0.165, 0.078), q, 0.2, 0.2, rust)
    stem(m.structure, point(i, R, 0.073), point(i + 1, R, 0.073), 0.045, 0.045, soot, 4)
  }
}

// A chamfered or curved projecting bay with a recessed skirt between floors.
function bay(m, P, vertices) {
  for (let i = 1; i < vertices.length; i++) {
    const { w, P: Q } = chord(P, vertices[i - 1], vertices[i])
    box(m.structure, Q, 0, w, 4.5, 12.99, 0, -0.23, oxblood)
    for (const [h, depth] of [
      [4.55, 0.081],
      [5.23, 0.11],
      [8.65, 0.064],
      [9.77, 0.068],
      [12.95, 0.12],
    ]) {
      box(m.structure, Q, -0.019, w + 0.019, h - 0.112, h + 0.058, depth, -0.025, soot)
      box(m.structure, Q, -0.021, w + 0.021, h - 0.018, h + 0.07, depth + 0.022, -0.035, rust)
    }
    for (const [b, t] of [
      [5.43, 8.5],
      [9.94, 12.72],
    ])
      transom(m, Q, w / 2, w - 0.21, b, t, 0.04)
    for (let j = 0; j < 3; j++) {
      const x = (w * (j + 0.5)) / 3
      box(m.structure, Q, x - 0.077, x + 0.077, 8.91, 9.55, 0.039, 0.002, [0.48, 0.39, 0.305])
    }
  }
}
function turret(m, P, x) {
  const center = (h) => P(x, h, 0)
  for (const [a, b, r, s, tone] of [
    [4.17, 4.51, 0.2, 1.42, soot],
    [4.49, 12.97, 1.39, 1.39, oxblood],
    [12.91, 13.34, 1.49, 1.55, soot],
    [13.33, 14.51, 1.54, 1.65, rust],
    [14.5, 14.7, 1.88, 1.86, oxblood],
    [14.7, 15.32, 1.85, 0.04, iron],
  ])
    stem(m.structure, center(a), center(b), r, s, tone, 20)
  const points = Array.from({ length: 13 }, (_, i) => [
    x + 1.49 * Math.sin(((i - 6) * turn) / 12),
    1.49 * Math.cos(((i - 6) * turn) / 12),
  ])
  bay(m, P, points)
}
function carsonFace(m, { P, w }, pairs) {
  const gap = (w - 3.4) / (4 * pairs + 4),
    frame = m.structure
  box(m.paintedPlaster, P, 0, w, 4.37, 14.09, 0.022, -0.1, rust)
  for (const [h, d] of [
    [4.5, 0.21],
    [5.1, 0.23],
    [13.57, 0.33],
    [14.02, 0.52],
  ]) {
    box(frame, P, 0, w, h - 0.11, h + 0.05, d, -0.04, soot)
    box(frame, P, 0, w, h + 0.045, h + 0.15, d + 0.02, -0.04, oxblood)
  }
  for (let x = 1.5; x < w - 1.5; x += 0.52)
    box(frame, P, x, x + 0.13, 13.54, 13.99, 0.39, 0.055, oxblood)
  let left = 1.7
  for (let group = 0; group <= pairs; group++) {
    const n = group === 0 || group === pairs ? 3 : 2
    for (let i = 0; i < n; i++) {
      const cx = left + gap * (i + 0.5)
      transom(m, P, cx, gap * 0.68, 5.41, 8.51, 0.075)
      transom(m, P, cx, gap * 0.68, 9.95, 11.96, 0.075, true)
      box(frame, P, cx - 0.19, cx + 0.19, 9.13, 9.27, 0.093, 0.027, soot)
    }
    left += n * gap
    if (group === pairs) break
    for (let i = 0; i < 2; i++) {
      const x = left + gap * i
      bay(m, P, [
        [x, 0.05],
        [x + gap * 0.24, 0.9],
        [x + gap * 0.76, 0.9],
        [x + gap, 0.05],
      ])
    }
    left += 2 * gap
  }
  // The larger F Street storefront turns the corner onto Third.
  const count = pairs === 2 ? 12 : 15
  for (let k = 0; k < count; k++) {
    const l = (k * w) / count + 0.14,
      r = ((k + 1) * w) / count - 0.14
    const shop = pairs === 2 ? k >= 4 : k < 3 || k > 10
    const b = shop ? 0.48 : 1.76
    const door = shop && (pairs === 2 ? k === 9 : k === 12)
    box(frame, P, l - 0.05, r + 0.05, door ? -0.18 : b - 0.09, 4.17, 0.082, 0.023, shop ? oxblood : soot)
    pane(m, P, l, r, door ? 0 : b, 4.04, 0.093, shop ? (k % 3 === 0 ? 10 : 4) : false)
    if (shop) {
      box(frame, P, l, r, 3.01, 3.16, 0.141, 0.08, oxblood)
      if (door) box(frame, P, (l + r) / 2 - 0.04, (l + r) / 2 + 0.04, 0.01, 3.12, 0.16, 0.08, oxblood)
    }
  }
}
function carson(m, west, south) {
  const { P, w } = west
  box(m.kilnRed, P, 0, w, -4, 14, 0, -south.w, [1.15, 0.79, 0.72])
  box(m.roof, P, 0, w, 13.96, 14.1, 0, -south.w, [0.45, 0.415, 0.383])
  carsonFace(m, west, 2)
  carsonFace(m, south, 3)
  turret(m, P, 0)
  turret(m, P, w)
  turret(m, south.P, south.w)
}

function gallery(m, front, side) {
  const { P, w } = front,
    brown = [0.29, 0.123, 0.049],
    trim = m.structure
  box(m.paintedPlaster, P, 0, w, -3, 7.47, 0, -side.w, ochre)
  box(m.roof, P, 0, w, 7.47, 7.65, 0, -side.w, iron)
  for (const { P: Q, w: length } of [front, side]) {
    for (const h of [3.21, 4.23, 7.55]) {
      box(trim, Q, 0, length, h - 0.31, h + 0.11, 0.22, -0.06, brown)
      box(trim, Q, 0, length, h - 0.08, h + 0.013, 0.28, 0.16, ivory)
    }
    const n = Math.round(length / 2.48)
    for (let i = 0; i < n; i++) {
      const l = (i * length) / n + 0.12,
        r = ((i + 1) * length) / n - 0.12
      pane(m, Q, l, r, 0.32, 2.85, 0.06, i % 2 ? 12 : 10)
      box(m.lightbox, Q, l, r, 3.24, 3.9, 0.068, 0.01, ivory)
      const c = (l + r) / 2
      box(trim, Q, c - 0.73, c + 0.73, 4.57, 6.98, 0.14, 0.03, brown)
      pane(m, Q, c - 0.63, c + 0.63, 4.71, 6.85, 0.159)
      box(trim, Q, c - 0.65, c + 0.65, 6.24, 6.31, 0.203, 0.15, ivory)
    }
    box(trim, Q, 0.2, length - 0.2, 7.49, 7.69, 0.33, -0.2, ivory)
  }
  // The corner oriel overhangs the ground floor display windows.
  for (const Q of [P, (x, h, d) => side.P(side.w - x, h, d)]) {
    const ledge = (x, h, d) => Q(x, h, d)
    for (const h of [4.18, 7.29]) {
      box(trim, ledge, -0.53, 2.57, h, h + 0.23, 0.54, 0.06, brown)
      box(trim, ledge, -0.54, 2.58, h + 0.14, h + 0.21, 0.58, 0.07, ivory)
    }
    box(trim, ledge, -0.48, 2.51, 4.35, 7.29, 0.48, 0.01, ochre)
    for (const l of [-0.37, 0.43, 1.63]) {
      const r = l + (l === 0.43 ? 1.09 : 0.69)
      pane(m, ledge, l, r, 4.51, 7.1, 0.517)
      box(trim, ledge, l - 0.063, l, 4.45, 7.19, 0.559, 0.477, ivory)
    }
  }
  const left = w * 0.41,
    right = w * 0.82,
    mid = (left + right) / 2
  for (const side of [left, right])
    stem(trim, P(side, 7.58, 0.19), P(mid, 9.61, 0.19), 0.132, 0.132, ivory)
  for (const x of [left, right])
    for (const pt of [
      [mid, 9.55],
      [x, 7.59],
      [mid, 7.59],
    ])
      trim.vertex(P(pt[0], pt[1], 0.07), 0, 0, brown)
  box(trim, P, mid - 0.63, mid + 0.63, 7.71, 8.82, 0.141, 0.06, ivory)
  pane(m, P, mid - 0.51, mid + 0.51, 7.81, 8.69, 0.16)
  const title = (Q, x) => {
    box(trim, Q, x - 1.31, x + 1.31, 3.41, 3.77, 0.096, 0.065, brown)
    letters(m.lightbox, Q, 'MANY HANDS GALLERY', x, 3.49, 0.107, 2.5, 0.175, ivory)
  }
  title(P, 1.58)
  title(side.P, side.w - 1.68)
}

function plaza(m, P) {
  // Circular sloping brick surface below the cast metal rail and
  // octagonal pavilion. A shallow flared roof curves up to the cap.
  const center = (h) => P(0, h, 0),
    ironwork = m.structure
  const ring = (a, r, h) => P(r * Math.cos(a), h, r * Math.sin(a))

  stem(ironwork, center(1.15), center(1.29), 5.51, 5.51, [0.32, 0.271, 0.216], 36)
  for (let i = 0; i < 36; i++) {
    const a = (turn * i) / 36,
      b = (turn * (i + 1)) / 36
    m.kilnRed.quad(
      ring(a, 6.71, -1.45),
      ring(b, 6.71, -1.45),
      ring(b, 5.5, 1.16),
      ring(a, 5.5, 1.16),
      0.43,
      1.01,
      [1.09, 1.11, 1.01],
    )
    for (const pt of [center(1.29), ring(a, 5.51, 1.29), ring(b, 5.51, 1.29)])
      ironwork.vertex(pt, 0, 0, [0.36, 0.251, 0.186])
    m.kilnRed.quad(
      ring(a, 5.8, 0.02),
      ring(b, 5.8, 0.02),
      ring(b, 8.7, 0.02),
      ring(a, 8.7, 0.02),
      0.54,
      0.95,
      [1.56, 1.46, 1.28],
    )
  }
  // Cast lamp standards on the plaza apron, outside the open rail.
  for (const angle of [0.32, 2.1, 4.58]) {
    const q = (h) => ring(angle, 7.71, h)
    stem(ironwork, q(-0.48), q(0.65), 0.22, 0.14, iron, 10)
    stem(ironwork, q(0.65), q(4.11), 0.09, 0.057, iron, 8)
    stem(ironwork, q(4.11), q(4.34), 0.092, 0.22, iron, 8)
    stem(m.lightbox, q(4.34), q(4.74), 0.22, 0.16, ivory, 8)
    stem(ironwork, q(4.74), q(4.94), 0.185, 0.014, iron, 8)
  }
  for (let i = 0; i < 72; i++) {
    const a = (turn * i) / 72
    if (i < 3 || i > 68) continue
    stem(ironwork, ring(a, 5.37, 1.27), ring(a, 5.37, 2.24), 0.027, 0.027, iron, 4)
    if (i < 68)
      for (const h of [1.42, 2.22])
        stem(ironwork, ring(a, 5.37, h), ring(a + turn / 72, 5.37, h), 0.042, 0.042, iron, 4)
  }
  const roof = [
    [3.79, 4.7],
    [3.69, 4.86],
    [2.55, 5.1],
    [1.55, 5.55],
    [0.74, 6.32],
    [0.27, 7.25],
    [0.035, 7.42],
  ]
  const tin = [0.086, 0.139, 0.143]
  for (let i = 0; i < 8; i++) {
    const a = (i * turn) / 8,
      b = ((i + 1) * turn) / 8
    stem(ironwork, ring(a, 3.09, 1.28), ring(a, 3.09, 4.81), 0.146, 0.148, [0.274, 0.132, 0.065], 10)
    for (const sign of [-1, 1])
      stem(ironwork, ring(a, 3.09, 4.01), ring(a + sign * 0.29, 3.02, 4.83), 0.073, 0.073, iron)
    for (let k = 1; k < roof.length; k++) {
      const [r, h] = roof[k - 1],
        [s, j] = roof[k]
      m.aluminum.quad(ring(a, r, h), ring(b, r, h), ring(b, s, j), ring(a, s, j), 1, 1, tin)
      stem(ironwork, ring(a, r, h), ring(a, s, j), 0.036, 0.036, iron)
    }
  }
}
export function eurekaOldTown(group, city, p, skip, clearance) {
  if (!city?.project || !city.buildings?.length) return
  const [x, z] = city.project(40.804414, -124.1665788)
  if (Math.hypot(x - p.x, z - p.z) > 470) return
  const m = Object.fromEntries(
    ['structure', 'kilnRed', 'lightbox', 'aluminum', 'paintedPlaster', 'glazing', 'roof'].map((k) => [
      k,
      new Batch(),
    ]),
  )
  const taken = new Set(skip),
    kinds = {}
  const lookup = (id) => city.buildings.find((b) => b.id === id)
  const car = lookup('w1232266716'),
    galleryA = lookup('w238372120'),
    galleryB = lookup('w238372125')
  const matching = (b, corner, dx, dz) =>
    b?.outline[corner] &&
    !b.survey &&
    !taken.has(b.id) &&
    Math.hypot(b.outline[corner][0] - x - dx, b.outline[corner][1] - z - dz) < 2 &&
    !clearance.intersects(b)
  const free = (face, height, edge) =>
    !clearance.intersects({
      base: 0,
      height,
      outline: [
        [-edge, edge],
        [face.w + edge, edge],
        [face.w + edge, -0.5],
        [-edge, -0.5],
      ].map(([a, d]) => {
        const [x, , z] = face.P(a, 0, d)
        return [x, z]
      }),
    })
  if (matching(car, 4, 22, 78) && matching(car, 6, 16, 45) && matching(car, 1, 64, 71)) {
    const wing = lookup('w1232266717'),
      ring = car.outline
    const floor = city.ground(...ring[4])
    // Shared height scale fitted to the 2021 view from across Third.
    const west = frame(ring[6], ring[4], floor, 1.032),
      south = frame(ring[4], ring[1], floor, 1.032)
    if (
      Number.isFinite(floor) &&
      (!wing || matching(wing, 0, 64, 71)) &&
      free(west, 16, 2) &&
      free(south, 16, 2)
    ) {
      carson(m, west, south)
      taken.add(car.id)
      if (wing) taken.add(wing.id)
      kinds.carsonBlock = 1
    }
  }
  if (matching(galleryA, 1, -10, 9) && matching(galleryA, 2, -8, 20) && matching(galleryB, 0, -28, 12)) {
    const corner = galleryA.outline[1],
      floor = city.ground(...corner)
    const front = frame(corner, galleryB.outline[0], floor),
      side = frame(galleryA.outline[2], corner, floor)
    if (Number.isFinite(floor) && free(front, 10, 0.62) && free(side, 10, 0.62)) {
      gallery(m, front, side)
      taken.add(galleryA.id)
      taken.add(galleryB.id)
      kinds.manyHandsGallery = 1
    }
  }
  const [a, b] = city.project(40.8046199, -124.166927),
    y = city.ground(a, b)
  if (
    Number.isFinite(y) &&
    (car || galleryA) &&
    city.districtGrid &&
    !clearance.point(a, b, y, 8.8, 8)
  ) {
    plaza(m, (u, h, v) => [a + u, y + h, b + v])
    kinds.oldTownGazebo = 1
  }
  for (const [key, batch] of Object.entries(m)) batch.draw(group, key, key !== 'glazing')
  return { skip: taken, kinds }
}
