// Approximate earth-covered bays at Battery Rathbone/McIndoe. The long
// northern line is OSM way 422270508. See docs/field/marin.md for the
// aerial registration, historical photograph and limits on vertical detail.
import { MeshStandardMaterial, DoubleSide } from 'three'
import { Batch } from './batch.js'

export function batteryRathbone(city, group, skip, map) {
  const id = 'w422270508'
  if (
    !city.center ||
    Math.abs(city.center[0] - 37.8268) > 0.02 ||
    Math.abs(city.center[1] + 122.518) > 0.023
  )
    return
  const [x, z] = city.project(37.8269924, -122.5174812)
  const [u, v] = city.project(37.826671, -122.5186394)
  const len = Math.hypot(u - x, v - z)
  if (!(len > 105 && len < 111)) return
  const dx = (u - x) / len,
    dz = (v - z) / len
  const pos = (along, inland) => [x + dx * along + dz * inland, z + dz * along - dx * inland]
  const match = (b) => {
    if (b.id === id) return true
    if (!String(b.id).startsWith('tile-') || !b.outline.length) return false
    // Tile fallback may split or simplify the surveyed footprint. Only
    // suppress an outline centered on the original battery, not neighbors.
    let near = Infinity,
      far = -Infinity
    for (const [a, q] of b.outline) {
      const local = (a - x) * dx + (q - z) * dz
      const cross = (a - x) * dz - (q - z) * dx
      if (cross < -3 || cross > 32 || local < -5 || local > 117) return false
      near = Math.min(near, local)
      far = Math.max(far, local)
    }
    return far - near > 70
  }
  const buildings = city.buildings.filter(match)
  if (!buildings.length) return
  for (const b of buildings) skip.add(b.id)
  const body = new Batch()
  const wall = [0.53, 0.51, 0.455],
    shade = [0.31, 0.295, 0.26],
    opening = [0.014, 0.015, 0.014],
    lip = [0.58, 0.565, 0.51]
  function bay(a, b) {
    const floor = city.ground(...pos((a + b) * 0.5, -3.5))
    const P = (s, r, h) => {
      const [east, south] = pos(s, r)
      return [east, floor + h, south]
    }
    const panel = (s, t, lo, hi, r, color) => {
      body.quad(P(s, r, lo), P(t, r, lo), P(t, r, hi), P(s, r, hi), (t - s) / 3, (hi - lo) / 3, color)
    }
    const side = (s, t, lo, hi, h, color) => {
      body.quad(
        P(s, lo, -2.5),
        P(s, hi, -2.5),
        P(s, hi, h),
        P(s, lo, h),
        (hi - lo) / 3,
        (h + 2.5) / 3,
        color,
      )
      body.quad(P(s, lo, h), P(s, hi, h), P(t, hi, h), P(t, lo, h), 1, 1, lip)
    }
    const depth = 1.4
    panel(a, b, -2.5, 3.35, depth, wall)
    panel(a, b, 3.35, 3.48, depth - 0.12, lip)
    for (const t of [a, b]) side(t, t + (t === a ? 0.35 : -0.35), depth, 14, 3.45, shade)
    for (const t of [a + 0.5, b - 0.5]) {
      panel(t - 0.18, t + 0.18, -1.1, 3.48, depth - 0.12, shade)
    }
    // Recesses, joints and coping approximate the exposed concrete.
    for (const s of [a + 1.1, b - 2.85]) {
      panel(s, s + 1.75, -0.1, 2.55, depth - 0.03, opening)
      panel(s, s + 1.75, 2.55, 2.65, depth - 0.065, shade)
      for (const t of [s, s + 1.75]) panel(t - 0.06, t + 0.06, -0.1, 2.65, depth - 0.07, shade)
    }
    for (let s = a + 3.65; s < b - 3.2; s += 2.6) {
      panel(s, s + 0.024, -0.2, 3.25, depth - 0.026, shade)
    }
    const cell = (s, r) => {
      const ridge = Math.min(1, (r - depth) / 3.6, (s - a) / 3, (b - s) / 3)
      const variation = Math.sin(s * 0.86 + r * 0.54) * 0.11 + Math.sin(s * 1.71 - r * 0.72) * 0.08
      return P(s, r, 3.44 + Math.max(0, ridge) * (1.15 + variation))
    }
    for (let s = a; s < b; s += 1.4)
      for (let r = depth; r < 14; r += 1.4) {
        const t = Math.min(b, s + 1.4),
          q = Math.min(14, r + 1.4)
        const k = 1 + Math.sin(s * 0.54 + r * 0.38) * 0.13 + Math.sin(s * 0.27 - r) * 0.065
        body.quad(cell(s, r), cell(t, r), cell(t, q), cell(s, q), 1, 1, [0.185 * k, 0.18 * k, 0.063 * k])
      }
  }
  bay(27.4, 48.8)
  bay(57.3, 65.3)
  bay(72, 94.9)
  const mesh = body.draw(
    group,
    new MeshStandardMaterial({
      map: map ?? null,
      vertexColors: true,
      side: DoubleSide,
      roughness: 0.94,
    }),
    true,
  )
  mesh.name = 'Battery Rathbone/McIndoe'
  mesh.userData.id = id
  return mesh
}
