// Follow the actual L-shaped and multi-wing footprints around Lincoln
// Highway. The top and eaves share the same lidar sample vertices.
import { Color } from 'three'
import { box, stem, scale } from './peninsula-mesh.js'
import data from '../data/districts/breezewood-roofs.json' with { type: 'json' }

const shade = [0.065, 0.084, 0.078],
  ivory = [0.84, 0.84, 0.77],
  teal = [0.21, 0.51, 0.51],
  door = [0.035, 0.064, 0.18],
  accent = [0.59, 0.056, 0.025]
const trim = {
  restaurant: accent,
  lodging: teal,
  motel: [0.16, 0.13, 0.12],
  wash: [0.06, 0.22, 0.49],
  closed: shade,
}
function rooms(m, F, l, floor, hotel, detail) {
  const x = l * 0.5
  box(m.concrete, F, 0, l, floor - 0.15, floor, 1.05, 0, ivory)
  box(m.trim, F, 0, l, floor - 0.19, floor - 0.05, 1.09, 1.05, hotel ? teal : shade)
  if (floor > 2) {
    for (const h of [0.09, 0.93]) box(m.trim, F, 0, l, floor + h, floor + h + 0.045, 1.03, 0.985, ivory)
    const count = detail ? Math.floor(l / 0.19) : Math.floor(l / 0.72)
    for (let j = 0; j < count; j++) {
      const a = (j * l) / count
      box(m.trim, F, a, a + 0.027, floor, floor + 0.95, 1.035, 1.005, ivory)
    }
  }
  const count = Math.max(2, Math.round(l / 3.96)),
    step = l / count
  for (let j = 0; j < count; j++) {
    const u = x - l / 2 + (j + 0.5) * step,
      side = j % 2 === 0 ? 1 : -1
    const a = u + side * 0.25 * step,
      b = u - side * 0.14 * step
    box(m.trim, F, a - 0.43, a + 0.43, floor + 0.015, floor + 2.12, 0.057, 0.014, hotel ? door : shade)
    box(
      m.glazing,
      F,
      b - step * 0.229,
      b + step * 0.229,
      floor + 0.47,
      floor + 2.1,
      0.052,
      0.018,
      [0.18, 0.29, 0.26],
    )
    box(m.trim, F, b - 0.023, b + 0.023, floor + 0.45, floor + 2.13, 0.069, 0.032, ivory)
    box(m.trim, F, j * step - 0.05, j * step + 0.06, floor - 0.15, floor + 2.36, 0.978, 0.86, ivory)
    if (!detail) continue
    box(m.trim, F, a - 0.062, a + 0.062, floor + 1.61, floor + 1.68, 0.076, 0.05, ivory)
    box(m.trim, F, b - 0.084, b + 0.084, floor + 2.23, floor + 2.37, 0.175, 0.05, shade)
    if (floor < 1 && j % 3 === 0) {
      const paint = j % 2 === 0 ? [0.88, 0.43, 0.029] : [0.79, 0.67, 0.051]
      for (const t of [0.18, 0.58])
        for (const s of [-0.19, 0.19])
          stem(m.trim, F(b + s, floor, t), F(b + s, floor + 0.46, t), 0.019, 0.021, shade, 4)
      box(m.solid, F, b - 0.23, b + 0.23, floor + 0.44, floor + 0.48, 0.6, 0.15, paint)
      box(m.solid, F, b - 0.21, b + 0.21, floor + 0.47, floor + 0.89, 0.21, 0.16, paint)
    }
  }
}

export function measuredStrip(m, city, p, taken, clearance) {
  const [ox, oz] = city.project(...data.origin)
  let count = 0
  for (const r of data.roofs) {
    if (taken.has(r.id)) continue
    const cx = ox + r.center[0],
      cz = oz + r.center[1],
      distance = Math.hypot(p.x - cx, p.z - cz)
    if (distance > 540) continue
    const outline = r.outline.map(([x, z]) => [x + ox, z + oz])
    if (clearance.intersects({ outline, base: 0, height: 16 })) continue
    const y = city.ground(cx, cz)
    if (!Number.isFinite(y)) continue
    const pts = r.points.map(([x, z, h]) => [ox + x, y + h, oz + z])
    const hotel = r.kind === 'lodging',
      lodging = hotel || r.kind === 'motel',
      open = r.kind === 'fuel',
      closed = r.kind === 'closed'
    const band = trim[r.kind] ?? [0.27, 0.31, 0.29]
    const wall = lodging
      ? ivory
      : closed
        ? [0.46, 0.4, 0.34]
        : r.kind === 'restaurant'
          ? [0.55, 0.32, 0.15]
          : [0.66, 0.63, 0.54]
    const roof = r.tone ? new Color(r.tone).toArray() : hotel ? ivory : [0.19, 0.2, 0.19]
    for (let i = 0; i < r.triangles.length; i += 3)
      for (const k of [2, 1, 0]) {
        const v = pts[r.triangles[i + k]]
        m.structure.vertex(v, v[0] / 4, v[2] / 4, roof)
      }
    const bottoms = pts
      .slice(0, r.edge)
      .map(([x, h, z]) => [x, open ? h - 0.61 : Math.min(y, city.ground(x, z)) - 0.65, z])
    for (let j = 0; j < r.edge; j++) {
      const k = (j + 1) % r.edge,
        a = pts[j],
        b = pts[k]
      const rise = Math.max(0.5, (a[1] + b[1]) / 2 - y)
      const len = Math.hypot(b[0] - a[0], b[2] - a[2])
      m.structure.quad(bottoms[j], a, b, bottoms[k], rise / 2, len / 3, open ? band : wall)
      stem(m.trim, a, b, 0.067, 0.067, open ? ivory : scale(band, 0.78), 5)
    }
    for (const [j, [x, z]] of outline.entries()) {
      const [x2, z2] = outline[(j + 1) % outline.length],
        l = Math.hypot(x2 - x, z2 - z)
      if (l < 3.5) continue
      const a = (x2 - x) / l,
        b = (z2 - z) / l
      const F = (u, h, w) => [x + a * u + b * w, y + h, z + b * u - a * w]
      // Normals face out of the counterclockwise source rings in the x,z plane.
      let low = Infinity
      for (const [vx, vy, vz] of pts.slice(0, r.edge)) {
        const t = (vx - x) * a + (vz - z) * b
        if (t > -0.02 && t < l + 0.02 && Math.abs((vx - x) * b - (vz - z) * a) < 0.02)
          low = Math.min(low, vy - y)
      }
      if (!Number.isFinite(low) || low < 2) continue
      if (open) {
        if (l < 9) continue
        const n = Math.ceil(l / 8.5)
        for (let i = 0; i < n; i++) {
          const u = (l * (i + 0.5)) / n
          const [xx, , zz] = F(u, 0, -0.6)
          stem(
            m.trim,
            F(u, city.ground(xx, zz) - y - 0.25, -0.6),
            F(u, low - 0.36, -0.6),
            0.13,
            0.13,
            ivory,
          )
        }
        continue
      }
      if (distance > 365) continue
      if (lodging && l > 10) {
        rooms(m, F, l, 0.05, hotel, distance < 180)
        if (hotel && low >= 5.12) rooms(m, F, l, Math.min(low - 2.27, 3.04), hotel, distance < 180)
        continue
      }
      const tall = ['wash', 'workshop'].includes(r.kind)
      const h = Math.min(low - 0.35, tall ? 4.21 : 2.66)
      const n = Math.max(1, Math.floor(l / (tall ? 5.25 : 3.2))),
        step = l / n
      box(m.trim, F, 0.02, l - 0.02, h + 0.06, h + 0.26, 0.17, -0.01, band)
      for (let i = 0; i < n; i++) {
        const u = step * (i + 0.5),
          w = Math.min(step * 0.35, tall ? 1.93 : 1.24)
        const panel = closed ? m.trim : m.glazing
        box(
          panel,
          F,
          u - w,
          u + w,
          tall || i === Math.floor(n / 2) ? 0.06 : 0.76,
          h,
          0.062,
          0.014,
          closed ? [0.23, 0.213, 0.18] : [0.077, 0.13, 0.143],
        )
        if (tall)
          for (let v = 0.36; v < h; v += 0.39)
            box(m.trim, F, u - w, u + w, v - 0.034, v, 0.079, 0.059, ivory)
        else box(m.trim, F, u - 0.032, u + 0.032, 0.68, h, 0.082, 0.044, band)
      }
    }
    taken.add(r.id)
    count++
  }
  return count
}
