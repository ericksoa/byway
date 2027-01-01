// The stepped entrance and portholes come from the school's exterior photo.
// Only measurements and original geometry are included. See the field notes.
import { ShapeUtils, Vector2 } from 'three'
import { Batch, polygon } from './batch.js'
import artwork from '../data/districts/sweetbriar-letters.json' with { type: 'json' }

const ivory = [0.86, 0.837, 0.78],
  concrete = [0.53, 0.51, 0.47],
  silver = [0.54, 0.56, 0.55],
  enamel = [0.011, 0.093, 0.075],
  glass = [0.075, 0.124, 0.128],
  ink = [0.038, 0.04, 0.038]
const glyphs = new Map()

// Outline data uses the bundled Overpass Bold for the school and DM Serif
// Display for the park. Separate outlines are used for the dot and stem of i.
function lettering(batch, P, text, center, y, z, width, height, color, font = 'o') {
  const key = font + text
  if (!glyphs.has(key)) {
    const triangles = []
    let advance = 0
    for (const char of text) {
      if (char === ' ') {
        advance += 310
        continue
      }
      const [pitch, rings] = artwork[font + char]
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
    batch.vertex(
      P(center + width * (v.x / advance - 0.5), y + (height * v.y) / (font === 'o' ? 1400 : 670), z),
      0,
      0,
      color,
    )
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

function portHole(m, P, c) {
  const rim = (a, r, z) => P(c + Math.cos(a) * r, 1.86 + Math.sin(a) * r, z)
  for (let i = 0; i < 40; i++) {
    const a = (i * Math.PI) / 20,
      b = ((i + 1) * Math.PI) / 20
    m.structure.quad(
      rim(a, 1.08, 0.105),
      rim(b, 1.08, 0.105),
      rim(b, 1.024, 0.105),
      rim(a, 1.024, 0.105),
      0.1,
      0.1,
      ivory,
    )
    m.structure.quad(
      rim(a, 1.024, 0.105),
      rim(b, 1.024, 0.105),
      rim(b, 1.024, 0.024),
      rim(a, 1.024, 0.024),
      0.1,
      0.1,
      concrete,
    )
    for (const v of [P(c, 1.86, 0.024), rim(a, 1.024, 0.024), rim(b, 1.024, 0.024)])
      m.structure.vertex(v, 0, 0, [0.62, 0.615, 0.59])
  }
  box(m.structure, P, c - 0.575, c + 0.575, 1.27, 2.45, 0.025, 0.14, ink)
  box(m.aluminum, P, c - 0.538, c + 0.538, 1.305, 2.415, 0.138, 0.16, silver)
  pane(m, P, c - 0.45, c + 0.45, 1.4, 2.33, 0.163, 1)
}

function pane(m, P, l, r, y, h, z, index) {
  m.glazing.quad(P(l, y, z), P(r, y, z), P(r, h, z), P(l, h, z), 1, 1, glass, 2 * (index % 14), 2)
}

function curtain(m, P, len, doors = false) {
  const count = doors ? 9 : Math.max(2, Math.round(len / 1.05)),
    pitch = len / count
  for (let i = 0; i < count; i++) {
    const a = pitch * i,
      b = a + pitch,
      door = doors && [1, 4, 5, 7, 8].includes(i)
    const bands = door ? [0.1, 2.32, 3.02] : [0.46, 1.15, 1.82, 2.32, 3.02]
    for (let j = 1; j < bands.length; j++) pane(m, P, a, b, bands[j - 1], bands[j], 0.08, i + 2)
    for (const y of bands) box(m.aluminum, P, a, b, y - 0.03, y + 0.03, 0.08, 0.13, silver)
    box(m.aluminum, P, a - 0.03, a + 0.03, 0.05, 3.04, 0.07, 0.15, silver)
    if (door) {
      for (const x of [a, b - 0.075]) box(m.structure, P, x, x + 0.075, 0.1, 2.32, 0.14, 0.168, ivory)
      box(m.aluminum, P, b - 0.23, b - 0.185, 0.83, 1.31, 0.17, 0.21, silver)
      box(m.structure, P, a, b, 0.05, 0.21, 0.126, 0.17, ivory)
    }
  }
}

function sign(m, P, label, left, right, z) {
  const center = (left + right) / 2
  const top = 4.63,
    bottom = 3.38
  box(m.structure, P, left, right, bottom, top, z - 0.23, z, ivory)
  for (const x of [left + 0.12, right - 0.15])
    box(m.structure, P, x, x + 0.03, bottom + 0.14, top - 0.14, z, z + 0.01, enamel)
  for (const y of [bottom + 0.14, top - 0.17])
    box(m.structure, P, left + 0.12, right - 0.12, y, y + 0.03, z, z + 0.011, enamel)
  lettering(
    m.structure,
    P,
    label,
    center,
    bottom + 0.267,
    z + 0.025,
    (right - left) * 0.742,
    0.68,
    enamel,
  )
}

// The 55-corner ring retains the real setbacks. Classrooms at the sides sit
// lower than the two central roof terraces in the Oregon lidar surface.
function school(m, P, b, floor, close) {
  const wallTop = 4.52
  polygon(m.structure, b.outline, floor + wallTop, [0.71, 0.71, 0.69])
  for (let i = 0; i < b.outline.length; i++) {
    const [x, z] = b.outline[(i + 1) % b.outline.length],
      [u, v] = b.outline[i]
    const len = Math.hypot(u - x, v - z)
    if (len < 0.01) continue
    const dx = (u - x) / len,
      dz = (v - z) / len
    const W = (s, h, d) => [x + dx * s - dz * d, floor + h, z + dz * s + dx * d]
    const entry = i >= 35 && i <= 49
    const brick = !entry && i >= 21 && i <= 34
    const panel = brick ? m.kilnRed : m.structure
    panel.quad(
      W(0, -1.5, 0),
      W(len, -1.5, 0),
      W(len, wallTop, 0),
      W(0, wallTop, 0),
      len / 3,
      2,
      brick ? [0.77, 0.66, 0.6] : ivory,
    )
    if (!close) continue
    box(m.structure, W, 0, len, wallTop - 0.07, wallTop + 0.07, -0.06, 0.06, ivory)
    box(m.structure, W, 0, len, -0.17, 0.14, 0, 0.05, concrete)
    if ([39, 40, 43, 44].includes(i)) portHole(m, W, len * 0.5)
    if ([37, 38, 41, 42].includes(i)) curtain(m, W, len, i === 37)
    if (!entry && len > 8 && !brick) {
      for (let a = 1; a < len - 1.8; a += 3.5) {
        box(m.structure, W, a - 0.09, a + 1.79, 1.01, 2.72, 0.01, 0.07, concrete)
        pane(m, W, a, a + 1.7, 1.09, 2.63, 0.082, i)
        box(m.aluminum, W, a + 0.82, a + 0.88, 1.1, 2.63, 0.08, 0.123, silver)
      }
    }
  }
  for (const [l, r, n, f, high] of [
    [-21, 4, -32.6, -5.7, 7.15],
    [4, 23, -28.3, -9.65, 6.34],
    [23.3, 81.2, -32.8, -9.5, 6.45],
    [-8.85, -4.4, -6, 4.2, 7.36],
  ]) {
    box(m.structure, P, l, r, wallTop - 0.01, high, n, f, ivory)
    box(m.structure, P, l - 0.08, r + 0.08, high, high + 0.085, n - 0.08, f + 0.08, silver)
  }
  if (!close) return
  // Poured concrete across the entrance, a red drop-off curb and the
  // bicycle stand use the same basis as the photographed facade.
  const apron = (x, y, z) => P(x, y - 0.013 * z, z)
  box(m.concrete, apron, -14, 5.2, -0.94, 0.075, 4, 20.95, [0.76, 0.75, 0.73])
  box(m.concrete, apron, 4.95, 14.3, -0.94, 0.068, -0.8, 9, [0.76, 0.75, 0.73])
  box(m.concrete, apron, 3, 8.55, -0.94, 0.072, 8.8, 20.95, [0.76, 0.75, 0.73])
  box(m.structure, apron, -14, 8.55, -0.72, 0.081, 20.95, 21.18, [0.5, 0.035, 0.023])
  for (let i = 0; i < 5; i++) {
    const x = -13.46 + i * 0.5
    for (const z of [12.6, 13.34]) pole(m.aluminum, apron, x, z, 0.038, 0.05, 0.89, enamel)
    box(m.structure, apron, x - 0.036, x + 0.036, 0.85, 0.915, 12.57, 13.37, enamel)
  }
  // A folded canopy shelters the four circular surrounds. The broad glazed
  // entrance lies farther back and has an independently supported name band.
  box(m.structure, P, -8.86, 0.39, 4.34, 4.53, 8.98, 13.25, ivory)
  box(m.structure, P, 0.17, 0.39, 3.4, 4.52, 4.51, 13.25, ivory)
  box(m.structure, P, 0.38, 5.19, 3.4, 4.52, 4.52, 4.75, ivory)
  for (const y of [3.54, 4.35]) {
    box(m.structure, P, 0.39, 0.403, y, y + 0.03, 4.7, 13.22, enamel)
    box(m.structure, P, 0.47, 5.03, y, y + 0.03, 4.75, 4.762, enamel)
  }
  for (const z of [4.7, 13.19]) box(m.structure, P, 0.39, 0.404, 3.54, 4.38, z, z + 0.03, enamel)
  for (const x of [0.47, 5]) box(m.structure, P, x, x + 0.03, 3.54, 4.38, 4.75, 4.763, enamel)
  sign(m, P, 'SWEETBRIAR', -8.98, 0.39, 13.42)
  sign(m, P, 'ELEMENTARY', 5.1, 14.15, 4.57)
  for (const [x, z] of [
    [-8.73, 13.17],
    [0.21, 13.17],
    [5.23, 4.33],
    [14, 4.33],
  ])
    pole(m.structure, P, x, z, 0.165, -0.8, 4.37, ivory)
  box(m.structure, P, 5.13, 14.11, 4.32, 4.49, -0.74, 4.46, ivory)
  lettering(m.structure, P, '501', 9.47, 3.27, -0.65, 0.54, 0.21, ink)
  for (const a of [8.7, 10.15]) box(m.aluminum, P, a - 0.15, a + 0.15, 3.25, 3.49, -0.75, -0.51, silver)
  pole(m.aluminum, P, -1.6, 16.3, 0.071, -0.55, 8.75, silver)
  pole(m.structure, P, -1.6, 16.3, 0.195, -0.53, 0.24, concrete)
  for (const x of [26, 40, 54, 69]) {
    box(m.aluminum, P, x, x + 2.65, 6.48, 7.28, -31.3, -29.15, silver)
    for (let q = 0; q < 5; q++)
      box(m.structure, P, x + 0.2, x + 2.45, 6.59 + q * 0.12, 6.638 + q * 0.12, -29.17, -29.13, ink)
  }
}

function shelter(m, P) {
  // The covered play area has an open perimeter and a folded metal roof.
  const low = 4.2,
    high = 6.65
  for (const x of [104.3, 118.4]) {
    for (let z = -29.8; z <= -6.6; z += 5.75)
      pole(m.structure, P, x, z, 0.155, -1, low, [0.13, 0.19, 0.18])
    for (let j = 0; j < 2; j++) {
      const a = -30 + j * 11.75,
        b = a + 11.75
      m.structure.quad(
        P(x, low, a),
        P(x, low, b),
        P(111.35, high, b),
        P(111.35, high, a),
        4,
        3,
        [0.25, 0.41, 0.46],
      )
      box(m.structure, P, x - 0.11, x + 0.11, low - 0.2, low, a, b, [0.24, 0.34, 0.36])
    }
  }
}

function park(m, city, clearance) {
  const [x, z] = city.project(45.516222, -122.37985)
  const h = city.ground(x, z)
  if (!Number.isFinite(h) || clearance.point(x, z, h - 0.6, 1.6, 2.5)) return
  const P = (u, y, d) => [x + 0.743 * u + 0.669 * d, h + y, z - 0.669 * u + 0.743 * d]
  const brown = [0.177, 0.043, 0.031]
  for (const a of [-0.95, 0.95])
    box(m.timber, P, a - 0.107, a + 0.107, -0.58, 1.04, -0.17, 0.06, [0.38, 0.28, 0.2])
  box(m.structure, P, -1.26, 1.26, 0.87, 1.43, 0.06, 0.143, ivory)
  box(m.structure, P, -1.231, 1.231, 0.896, 1.404, 0.142, 0.159, brown)
  lettering(m.structure, P, 'Sweetbriar Park', 0, 1.147, 0.167, 2.18, 0.198, ivory, 'd')
  lettering(m.structure, P, '3501', 0, 0.946, 0.167, 0.51, 0.129, ivory, 'd')
  // The city entrance view also shows a backless green bench and waste bin.
  const [bx, , bz] = P(-4.5, 0, -2)
  if (!clearance.point(bx, bz, h - 0.8, 2.7, 2.6)) {
    const y = city.ground(bx, bz) - h
    for (const u of [-5, -4])
      box(m.structure, P, u - 0.09, u + 0.09, y - 0.68, y + 0.35, -2.22, -1.82, ink)
    for (let i = 0; i < 4; i++) {
      const d = -2.28 + i * 0.133
      box(m.structure, P, -5.32, -3.68, y + 0.35, y + 0.45, d, d + 0.12, [0.04, 0.195, 0.123])
    }
    pole(m.timber, P, -6.22, -2.28, 0.28, y - 0.48, y + 0.82, [0.53, 0.38, 0.24])
    pole(m.structure, P, -6.22, -2.28, 0.31, y + 0.79, y + 0.88, enamel)
    box(m.structure, P, -6.46, -5.98, y + 0.88, y + 0.91, -2.52, -2.04, ink)
  }
  return true
}

export function sweetbriar(group, city, p, skip, clearance) {
  if (!city.project) return
  const [cx, cz] = city.project(45.51619, -122.3828)
  const [px, pz] = city.project(45.516222, -122.37985)
  const distance = Math.hypot(p.x - cx, p.z - cz),
    byPark = Math.hypot(p.x - px, p.z - pz) < 215
  if (distance > 478 && !byPark) return
  const batches = Object.fromEntries(
    ['structure', 'aluminum', 'kilnRed', 'concrete', 'glazing', 'timber'].map((k) => [k, new Batch()]),
  )
  const taken = new Set(skip)
  let rendered = false
  const campus = city.buildings.find(
    (b) => b.id === 'w370803840' && b.outline.length === 55 && b.district === 'troutdale',
  )
  const floor = city.ground(cx, cz)
  const angle = (40.9 * Math.PI) / 180,
    dx = Math.cos(angle),
    dz = Math.sin(angle)
  const P = (x, h, z) => [cx + x * dx - z * dz, floor + h, cz + x * dz + z * dx]
  const envelope = (l, r, n, f) => ({
    height: 9,
    base: 0,
    outline: [
      [l, n],
      [r, n],
      [r, f],
      [l, f],
    ].map(([x, z]) => {
      const [a, , b] = P(x, 0, z)
      return [a, b]
    }),
  })
  if (
    campus &&
    distance < 478 &&
    !taken.has(campus.id) &&
    Number.isFinite(floor) &&
    !clearance.intersects({ ...campus, height: 9 }) &&
    !clearance.intersects(envelope(-16, 17, -6, 22))
  ) {
    school(batches, P, campus, floor, distance < 265)
    rendered = true
    taken.add(campus.id)
  }
  const play = campus && city.buildings.find((b) => b.id === 'w370803966')
  if (
    play &&
    Number.isFinite(floor) &&
    distance < 478 &&
    !taken.has(play.id) &&
    !clearance.intersects(envelope(103, 120, -31, -6))
  ) {
    shelter(batches, P)
    taken.add(play.id)
  }
  const marker = byPark && park(batches, city, clearance)
  for (const [name, b] of Object.entries(batches)) b.draw(group, name, name !== 'glazing')
  return { skip: taken, school: rendered, park: !!marker }
}
