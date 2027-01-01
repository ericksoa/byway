// Historic Springdale School and the pub across the bend. Coordinates are
// in metres along the surveyed walls. Photos guide geometry, not textures.
import { ShapeUtils, Vector2 } from 'three'
import { Batch } from './batch.js'
import artwork from '../data/districts/springdale-letters.json' with { type: 'json' }

const glyphs = new Map()
function lettering(batch, P, text, center, y, z, width, height, color) {
  const key = text
  if (!glyphs.has(key)) {
    const triangles = []
    let advance = 0
    for (const char of text) {
      if (char === ' ') {
        advance += 310
        continue
      }
      const [pitch, rings] = artwork['d' + char]
      const shape = rings.map((r) => r.map(([x, y]) => new Vector2(advance + x, y)))
      const outer = shape.filter((r) => ShapeUtils.isClockWise(r))
      const holes = shape.filter((r) => !ShapeUtils.isClockWise(r))
      for (const shell of outer) {
        const cutouts = outer.length === 1 ? holes : []
        const faces = ShapeUtils.triangulateShape(shell, cutouts)
        const v = [shell, ...cutouts].flat()
        for (const face of faces) for (const i of face) triangles.push(v[i])
      }
      advance += pitch
    }
    glyphs.set(key, { triangles, advance })
  }
  const { triangles, advance } = glyphs.get(key)
  for (const v of triangles)
    batch.vertex(P(center + width * (v.x / advance - 0.5), y + (height * v.y) / 670, z), 0, 0, color)
}

function box(batch, P, left, right, bottom, top, near, far, tone) {
  const ring = (h) => [P(left, h, near), P(right, h, near), P(right, h, far), P(left, h, far)]
  const a = ring(bottom),
    b = ring(top)
  const w = (right - left) / 3,
    d = (far - near) / 3
  batch.quad(...b.toReversed(), d, w, tone)
  batch.quad(...a, w, d, tone)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    batch.quad(a[j], a[i], b[i], b[j], i % 2 ? d : w, (top - bottom) / 3, tone)
  }
}

function pole(batch, P, x, z, r, bottom, top, tone) {
  const pos = (i, h) => P(x + r * Math.cos((i * Math.PI) / 6), h, z + r * Math.sin((i * Math.PI) / 6))
  for (let i = 0; i < 12; i++)
    batch.quad(
      pos(i + 1, bottom),
      pos(i, bottom),
      pos(i, top),
      pos(i + 1, top),
      0.15,
      (top - bottom) / 3,
      tone,
    )
}

const limestone = [0.8, 0.706, 0.52],
  frame = [0.845, 0.85, 0.805],
  glass = [0.082, 0.136, 0.168],
  ledge = [0.52, 0.494, 0.43],
  copper = [0.288, 0.086, 0.052],
  black = [0.052, 0.038, 0.025],
  slate = [0.31, 0.27, 0.222]
function hip(m, P, x1, x2, z1, z2, h, rise) {
  const w = x2 - x1,
    d = z2 - z1,
    k = Math.min(w, d) * 0.5
  const a = P(x1, h, z1),
    b = P(x2, h, z1),
    c = P(x2, h, z2),
    e = P(x1, h, z2)
  const high = (x, z) => P(x, h + rise, z)
  const ends =
    w > d ? [high(x1 + k, z1 + k), high(x2 - k, z1 + k)] : [high(x1 + k, z1 + k), high(x1 + k, z2 - k)]
  const [l, r] = ends
  const sheets =
    w > d
      ? [
          [a, l, r, b],
          [e, c, r, l],
          [a, e, l],
          [b, r, c],
        ]
      : [
          [a, e, r, l],
          [l, r, c, b],
          [e, c, r],
          [a, l, b],
        ]
  for (const face of sheets) {
    for (const i of face.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) {
      const p = face[i]
      m.roofSlates.vertex(p, p[0] / 3, p[2] / 3, slate)
    }
  }
  box(m.structure, P, x1, x2, h - 0.174, h, z1, z2, frame)
  box(
    m.structure,
    P,
    x1 + 0.03,
    x2 - 0.03,
    h - 0.217,
    h - 0.174,
    z1 + 0.02,
    z2 - 0.02,
    [0.18, 0.15, 0.12],
  )
}
function window(m, P, x, b, w, h, z, index, cols = 3, rows = 4) {
  const r = x + w,
    t = b + h
  box(m.structure, P, x - 0.09, r + 0.09, b - 0.087, t + 0.083, z, z + 0.063, frame)
  m.glazing.quad(
    P(x, b, z + 0.073),
    P(r, b, z + 0.073),
    P(r, t, z + 0.073),
    P(x, t, z + 0.073),
    1,
    1,
    glass,
    2 * (index % 14),
    2,
  )
  for (let k = 1; k < cols; k++) {
    const u = x + (w * k) / cols
    box(m.structure, P, u - 0.017, u + 0.017, b, t, z + 0.074, z + 0.096, frame)
  }
  for (let k = 1; k < rows; k++) {
    const v = b + (h * k) / rows,
      s = k * 2 === rows ? 0.039 : 0.015
    box(m.structure, P, x, r, v - s, v + s, z + 0.074, z + 0.105, frame)
  }
  box(m.structure, P, x - 0.14, r + 0.14, b - 0.122, b - 0.064, z, z + 0.153, frame)
}
function school(m, P) {
  const body = m.structure
  // Historic hip ridge, rear auditorium and two later additions step down
  // independently. Their roof heights come from DOGAMI surface minus ground.
  box(body, P, 0.1, 30.1, -2.95, 5.97, -10.45, 0, limestone)
  box(body, P, 0.08, 30.13, -2.98, 0.71, -10.49, 0.024, ledge)
  box(body, P, 2, 28.6, -2.9, 5.5, -22.77, -10.36, limestone)
  box(body, P, 8.3, 28.44, -2.9, 7.13, -27.21, -7.75, limestone)
  box(m.roof, P, 8.18, 28.59, 7.12, 7.39, -27.35, -7.74, [0.49, 0.47, 0.455])
  hip(m, P, -0.38, 30.55, -11.75, 0.42, 6.03, 2.84)
  for (let x of [7.7, 20.8, 25.65]) pole(m.aluminum, P, x, -6.4, 0.125, 8.54, 9.21, ledge)
  box(m.kilnRed, P, 18.94, 19.57, 6.4, 9.12, -9.6, -8.92, [0.8, 0.48, 0.37])
  box(m.kilnRed, P, 18.88, 19.64, 9.08, 9.2, -9.69, -8.83, ledge)
  // Five repeated multi-light bays on either side of a stepped portal.
  for (let x of [2.34, 22.12]) {
    for (let k = 0; k < 5; k++) {
      const u = x + k * 1.29
      window(m, P, u, 2.84, 1.133, 1.98, 0.02, k)
      window(m, P, u, 5.03, 1.133, 0.29, 0.02, k + 5, 3, 1)
    }
    box(body, P, x - 0.19, x + 6.44, 2.65, 2.79, 0.03, 0.24, frame)
  }
  for (const x of [11.4, 19.56]) window(m, P, x, 2.92, 0.89, 1.78, 0.02, 5, 2, 4)
  // Western elevation is prominent travelling east.
  const side = (u, h, z) => P(0.1 - z, h, u - 10.45)
  for (let i = 0; i < 6; i++) window(m, side, 1.15 + i * 1.32, 2.8, 0.95, 2.06, 0, i)
  for (let x of [1.2, 7.59, 19.61, 27.86])
    box(body, P, x, x + 0.81, 0.14, 0.61, 0.025, 0.047, [0.25, 0.21, 0.17])
  const c = 15.87
  box(body, P, c - 2.58, c + 2.58, 3.14, 6.86, -0.23, 0.98, limestone)
  box(body, P, c - 2.47, c + 2.47, 6.79, 6.98, 0.92, 1.15, frame)
  hip(m, P, c - 2.42, c + 2.42, -3.13, 1.12, 6.99, 0.89)
  for (let q of [-1, 1]) {
    const x = c + q * 2.35
    box(body, P, x - 0.32, x + 0.32, -0.88, 6.59, 0.05, 1.14, limestone)
    box(body, P, x - 0.218, x + 0.218, 5.65, 6.13, 1.142, 1.16, [0.45, 0.393, 0.32])
    const center = c + q * 0.9
    box(body, P, center - 0.125, center + 0.125, 0.12, 3.27, 0.82, 1.02, limestone)
    box(body, P, center - 0.055, center + 0.055, 2.26, 3.38, 0.985, 1.19, ledge)
  }
  for (const x of [-1.4, 1.4]) window(m, P, c + x - 0.35, 1.08, 0.68, 1.75, 0.036, 3, 2, 3)
  for (let x of [-0.73, 0.014]) {
    box(body, P, c + x, c + x + 0.72, 0.19, 2.51, 0.03, 0.083, frame)
    window(m, P, c + x + 0.113, 1.28, 0.482, 0.83, 0.093, 9, 1, 1)
  }
  for (let i = 0; i < 4; i++) window(m, P, c - 1.72 + 0.971 * i, 3.64, 0.55, 1.29, 0.984, i, 2, 3)
  for (let i = 0; i < 4; i++)
    box(m.concrete, P, c - 2, c + 2, -1.3, 0.32 - 0.12 * i, 0, 1.21 + i * 0.38, ledge)
  const stone = [0.603, 0.485, 0.39]
  box(body, P, c - 1.78, c + 1.78, 5.47, 6.365, 0.98, 1.08, stone)
  box(body, P, c - 1.7, c + 1.7, 5.51, 6.32, 1.082, 1.09, [0.719, 0.642, 0.525])
  lettering(body, P, 'SPRINGDALE SCHOOL', c, 5.974, 1.105, 3.025, 0.269, copper)
  lettering(body, P, 'DIST.  NO 25', c, 5.61, 1.105, 1.76, 0.205, copper)
  for (let j = 0; j < 20; j++)
    box(body, P, c - 2.4 + j * 0.24, c - 2.3 + j * 0.24, 6.72, 6.81, 0.98, 1.1, frame)
  // Bare winter flagstaff, ramp, rails and the small trail interpretation stand.
  pole(m.aluminum, P, 9.1, 6.71, 0.052, -1.67, 12.2, [0.78, 0.76, 0.71])
  pole(m.aluminum, P, 9.1, 6.71, 0.101, 12.17, 12.34, ledge)
  for (let j = 0; j < 9; j++) {
    const x = 0.12 + j * 1.75
    for (let z of [2.8, 4.15]) {
      pole(m.aluminum, P, x, z, 0.032, -1.74, 0.36 + 0.054 * x, ledge)
      if (j < 8)
        box(
          m.aluminum,
          (u, y, v) => P(u, y + 0.054 * u, v),
          x,
          x + 1.75,
          0.33,
          0.38,
          z - 0.026,
          z + 0.026,
          ledge,
        )
    }
    if (j < 8)
      box(
        m.concrete,
        (u, h, z) => P(u, h + 0.054 * u, z),
        x,
        x + 1.75,
        -1.8,
        -0.48,
        2.65,
        4.27,
        [0.65, 0.625, 0.56],
      )
  }
  pole(body, P, 22.8, 7.87, 0.067, -1.3, 1.14, [0.19, 0.108, 0.055])
  box(body, (x, h, z) => P(x, h - (z - 7.87) * 0.4, z), 22.2, 23.4, 1.11, 1.16, 7.59, 8.15, frame)
}
function eastWing(m, P) {
  box(m.structure, P, 28.55, 41.71, -2.1, 3.43, -34.2, -4.85, [0.541, 0.563, 0.465])
  box(m.structure, P, 41.6, 53.46, -2.1, 3.44, -34.2, -8.9, limestone)
  box(m.roof, P, 28.5, 42, 3.43, 3.63, -34.24, -4.78, [0.42, 0.416, 0.418])
  hip(m, P, 41.44, 53.81, -34.4, -8.58, 3.66, 1.58)
  for (let j = 0; j < 8; j++) window(m, P, 30.58 + 1.355 * j, 1.14, 1.175, 1.63, -4.85, j, 1, 2)
  for (let j = 0; j < 6; j++) window(m, P, 42.25 + 1.84 * j, 1.14, 1.52, 1.63, -8.9, j, 2, 2)
}
function pub(m, P) {
  const red = [0.274, 0.106, 0.071],
    green = [0.027, 0.084, 0.072]
  box(m.timber, P, 0, 21.52, -1.88, 3.72, -14.86, 0, red)
  // Cross-sections through the Oregon lidar show a north–south ridge
  // about 8.7 m west of the eastern end. The pale west roof stays low.
  box(m.roof, P, 12.58, 21.61, 3.71, 3.86, -14.95, 0.01, [0.74, 0.72, 0.66])
  const roof = (x, y) => [P(x, y, -14.95), P(x, y, -0.09)]
  const [a, b] = roof(-0.06, 3.72),
    [c, d] = roof(8.74, 5.6),
    [e, f] = roof(12.58, 3.72)
  const roofTone = [0.235, 0.255, 0.272]
  m.roof.quad(a, b, d, c, 4.95, 3, roofTone)
  m.roof.quad(c, d, f, e, 4.95, 1.43, roofTone)
  for (const v of [a, c, e, b, f, d]) m.timber.vertex(v, v[0] / 3, v[1] / 3, red)
  box(m.timber, P, -0.02, 21.54, -0.79, 4.48, -0.15, 0.085, red)
  for (let j = 0; j < 88; j++)
    box(
      m.structure,
      P,
      0.03 + 0.246 * j,
      0.063 + 0.246 * j,
      0.03,
      4.48,
      0.085,
      0.118,
      [0.182, 0.072, 0.048],
    )
  box(m.aluminum, P, -0.02, 21.59, 4.43, 4.54, -0.16, 0.153, black)
  for (let j = 0; j < 10; j++) {
    const half = 3.92 - j * 0.24
    box(m.timber, P, 4.07 - half, 4.07 + half, 4.46 + j * 0.16, 4.63 + j * 0.16, -0.16, 0.12, red)
  }
  window(m, P, 3.55, 4.36, 1, 1.24, 0.14, 7, 2, 2)
  for (const x of [1.16, 3.18, 5.42, 8.85, 12.73, 15.87]) window(m, P, x, 1.15, 1.6, 1.28, 0.12, 4, 2, 1)
  for (const x of [7.37, 18.69]) {
    box(m.structure, P, x, x + 1.04, -0.24, 2.39, 0.085, 0.18, [0.398, 0.345, 0.242])
    window(m, P, x + 0.14, 1.31, 0.77, 0.83, 0.185, 3, 1, 1)
  }
  box(m.timber, P, 12, 20.32, -1.62, 0.14, 0.01, 1.73, [0.33, 0.171, 0.11])
  box(m.timber, P, 11.88, 20.47, 2.83, 3.08, 0, 1.89, green)
  for (const x of [12.05, 14.89, 17.62, 20.17])
    box(m.timber, P, x - 0.07, x + 0.07, 0.11, 2.89, 1.54, 1.68, red)
  for (let i = 0; i < 25; i++)
    box(m.timber, P, 12 + i * 0.229, 12.07 + i * 0.229, 0.12, 1.19, 1.51, 1.61, red)
  box(m.timber, P, 11.94, 17.69, 1.16, 1.245, 1.46, 1.67, red)
  // Projecting blade, readable in both travel directions.
  const blade = (x, h, z) => P(13.84 + z, h, 2.41 - x)
  box(m.aluminum, blade, -1.19, 2.4, 4.36, 4.49, -0.045, 0.045, black)
  for (const sign of [blade, (x, h, z) => blade(-x, h, -z)]) {
    box(m.structure, sign, -1.19, 1.19, 3.69, 4.93, 0, 0.102, copper)
    box(m.structure, sign, -1.11, 1.11, 3.764, 4.857, 0.102, 0.12, [0.87, 0.755, 0.55])
    lettering(m.structure, sign, 'Historic', 0, 4.47, 0.134, 1.26, 0.255, black)
    lettering(m.structure, sign, 'Springdale', 0, 4.16, 0.134, 1.74, 0.235, copper)
    lettering(m.structure, sign, 'Pub', 0, 3.849, 0.134, 0.78, 0.237, black)
  }
}
// The 2006 street view establishes the ribbed parapet, two door bays and
// the shop window proportions, but cannot establish a current tenant.
function storefront(m, P) {
  const green = [0.24, 0.31, 0.234],
    dark = [0.118, 0.146, 0.126]
  box(m.structure, P, 0, 12.31, -2.8, 4.66, -17.9, 0, green)
  box(m.structure, P, 4.58, 12.31, -2.8, 4.65, -21.3, -17.9, green)
  box(m.roof, P, -0.12, 12.4, 4.65, 4.74, -17.95, 0.12, ledge)
  box(m.structure, P, -0.02, 12.33, 3.45, 5.5, -0.26, 0.04, green)
  for (let i = 0; i < 43; i++)
    box(m.structure, P, 0.06 + i * 0.289, 0.095 + i * 0.289, 3.44, 5.49, 0.03, 0.081, dark)
  box(m.structure, P, -0.08, 12.42, 3.27, 3.54, -0.08, 0.9, frame)
  box(m.structure, P, -0.07, 12.4, 3.48, 3.58, -0.08, 0.92, black)
  box(m.structure, P, -0.04, 12.34, 5.42, 5.55, -0.3, 0.14, dark)
  box(m.concrete, P, -0.02, 12.33, -2.12, 0.9, 0, 0.095, [0.49, 0.46, 0.402])
  for (const x of [2.14, 4.68, 7.22, 10.82])
    window(m, P, x, 1.06, x > 10 ? 1.15 : 2.28, 1.72, 0.12, 1, 1, 1)
  for (const x of [0.78, 9.76]) {
    box(m.structure, P, x, x + 0.87, -0.06, 2.9, 0.1, 0.185, frame)
    window(m, P, x + 0.11, 0.85, 0.65, 1.96, 0.193, 0, 1, 1)
  }
  const side = (u, h, z) => P(12.31 + z, h, -u)
  for (const x of [1.45, 7.8, 11.15]) window(m, side, x, 1.51, x > 6 ? 0.78 : 1.72, 1.28, 0.01, 3, 2, 1)
}
export function springdale(group, city, p, skip, clearance) {
  if (!city?.project || !city.buildings?.length) return
  const [x, z] = city.project(45.5192354, -122.32986)
  if (Math.hypot(p.x - x, p.z - z) > 442) return
  const m = Object.fromEntries(
    ['structure', 'timber', 'concrete', 'aluminum', 'roof', 'roofSlates', 'glazing', 'kilnRed'].map(
      (k) => [k, new Batch()],
    ),
  )
  const taken = new Set(skip)
  const floor = city.ground(x + 14, z - 3)
  const P = (u, h, v) => [x + u, floor + h, z + v]
  const [a, b] = city.project(45.5188942, -122.3304345),
    anchor = city.ground(a - 10, b + 3)
  const Q = (u, h, v) => [a - u - 0.028 * v, anchor + h, b - 0.028 * u - v]
  const [sx, sz] = city.project(45.5189049, -122.3307455)
  const storeFloor = city.ground(sx - 6, sz + 1)
  const S = (u, h, v) => [sx - u, storeFloor + h, sz - 0.009 * u - v]
  const result = { skip: taken }
  for (const [id, label, build, F, limits] of [
    ['w368868833', 'school', school, P, [-0.45, 30.65, -27.46, 8.28, 12.4]],
    ['w368869308', 'wing', eastWing, P, [28.5, 54, -34.54, -4.55, 5.8]],
    ['w368868828', 'pub', pub, Q, [-0.16, 21.74, -15, 3.64, 6.3]],
    ['w368868825', 'shop', storefront, S, [-0.13, 12.44, -21.35, 1, 5.6]],
  ]) {
    const found = city.buildings.find((w) => w.id === id)
    const [l, r, n, f, height] = limits
    if (!found || found.survey || taken.has(id) || !Number.isFinite(F(l, 0, n)[1])) continue
    if (
      clearance.intersects({
        base: 0,
        height,
        outline: [
          [l, n],
          [r, n],
          [r, f],
          [l, f],
        ].map(([u, v]) => {
          const [x, , z] = F(u, 0, v)
          return [x, z]
        }),
      })
    )
      continue
    build(m, F)
    taken.add(id)
    result[label] = true
  }
  // The coarse vegetation classifier treats a portion of the lawn in
  // front of the portal as a mature tree. The 2024 orthophoto and lidar
  // both show open grass there. Keep explicit trees and adjacent crowns.
  if (result.school) {
    const [tx, tz] = city.project(45.5191451, -122.3296922)
    result.trees = (city.trees || []).filter((t) => !t.inferred || Math.hypot(t.x - tx, t.z - tz) > 2.1)
  }
  for (const [k, v] of Object.entries(m)) v.draw(group, k, k !== 'glazing')
  return result
}
