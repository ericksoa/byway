import { Color } from 'three'

const shade = (c, v) => c.map((x) => x * v)
const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]

// Estimate the remaining elevations of one surveyed shell. Only dimensions
// and paint travel around the corner, never the image, lettering or a door.
export function surveyFinish(b) {
  if (!b.survey?.walls || !b.color || !b.survey.trim) return
  const faces = Object.values(b.survey.walls)
  if (!faces.length) return
  const patterns = []
  const used = new Set()
  for (const face of faces) {
    if (used.has(face.id) || !face.wall) continue
    used.add(face.id)
    const [[a, c], [x, z]] = face.wall
    const span = Math.hypot(x - a, z - c)
    const windows = face.relief?.openings?.filter((o) => o.kind === 'window') || []
    if (!windows.length) continue
    patterns.push({
      x: (x + a) / 2,
      z: (z + c) / 2,
      dx: (x - a) / span,
      dz: (z - c) / span,
      w: median(windows.map((o) => (o.box[2] - o.box[0]) * span)),
      d: median(windows.map((o) => o.depth)),
      rows: new Set(windows.map((o) => Math.floor((o.box[1] + o.box[3]) * 0.5 * b.survey.levels))),
    })
  }
  return { paint: new Color(b.color).toArray(), trim: new Color(b.survey.trim).toArray(), patterns }
}

export function surveyReturn({
  finish,
  pt,
  width,
  bottom,
  top,
  ground,
  materials,
  levels,
  distance,
  intact,
  seed,
}) {
  const { paint, trim } = finish
  const { paintedPlaster, structure, glazing } = materials
  function quad(batch, l, r, y, h, depth, tone) {
    batch.quad(
      pt(l, y, depth),
      pt(r, y, depth),
      pt(r, h, depth),
      pt(l, h, depth),
      (width * (r - l)) / 3,
      (h - y) / 3,
      tone,
      0,
      (y - top) / 3,
    )
  }
  quad(paintedPlaster, 0, 1, bottom, top, 0, paint)
  if (distance > 215 || !intact || width < 0.45 || top - ground < 1.3) return
  // Actual trim returns catch sun at grazing angles. Their backs land
  // exactly on the wall and never enlarge a clipped road-facing surface.
  function strip(l, r, y, h, d, tone) {
    quad(structure, l, r, y, h, d, tone)
    for (const v of [h, y])
      structure.quad(pt(l, v, 0), pt(l, v, d), pt(r, v, d), pt(r, v, 0), 1, 1, tone)
    for (const u of [l, r])
      structure.quad(pt(u, y, 0), pt(u, y, d), pt(u, h, d), pt(u, h, 0), 1, 1, tone)
  }
  const trimPaint = paint.map((c, i) => 0.68 * c + 0.32 * trim[i])
  strip(0, 1, top - 0.12, top, 0.13, trimPaint)
  quad(structure, 0, 1, top - 0.148, top - 0.12, 0.009, shade(trim, 0.53))
  quad(structure, 0, 1, bottom, ground + 0.16, 0.006, shade(trimPaint, 0.65))
  const floors = Math.max(1, Math.min(20, levels, Math.floor((top - ground) / 2.45)))
  if (floors === 1) {
    // A single serving window is not evidence of a shop row. Carry the
    // painted finish over the adjoining panels with shallow shadow joints.
    if (distance < 88)
      for (let y = top - 0.32; y > ground + 0.18; y -= 0.33)
        quad(structure, 0, 1, y - 0.026, y, 0.02, shade(trim, 0.48))
    if (distance < 110 && width > 1) {
      const edge = 0.082 / width
      strip(0, edge, ground + 0.17, top - 0.15, 0.052, trimPaint)
      strip(1 - edge, 1, ground + 0.17, top - 0.15, 0.052, trimPaint)
    }
    return
  }
  const pitch = (top - ground) / floors
  for (let i = 1; i < floors; i++)
    strip(0, 1, top - i * pitch - 0.08, top - i * pitch + 0.02, 0.055, trimPaint)
  if (!finish.patterns.length || width < 3.1) return
  // The nearest similarly oriented photograph gives the scale of ordinary
  // windows. Leave tiers with no observed glazing solid.
  const [x, , z] = pt(0.5, top),
    [a, , b] = pt(0, top)
  const score = (f) =>
    Math.hypot(f.x - x, f.z - z) - 24 * Math.abs((2 * ((x - a) * f.dx + (z - b) * f.dz)) / width)
  const pattern = finish.patterns.reduce((p, q) => (score(q) < score(p) ? q : p))
  const w = Math.min(2.3, Math.max(0.6, pattern.w))
  const n = Math.min(24, Math.max(1, Math.floor(width / Math.max(3.1, w * 2.4))))
  const half = Math.min(0.31 / n, w / (2 * width)),
    margin = 0.065 / width
  const depth = Math.min(0.18, pattern.d)
  const glass = [0.115, 0.158, 0.184]
  for (let j = 0; j < floors; j++)
    for (let i = 0; i < n; i++) {
      if (!pattern.rows.has(j)) continue
      const mid = (i + 0.5) / n,
        l = mid - half,
        r = mid + half
      const h = top - (j + 0.18) * pitch,
        y = h - 0.6 * pitch
      const near = distance < 115
      if (near) {
        for (const [a, b] of [
          [l - margin, l],
          [r, r + margin],
        ])
          strip(a, b, y, h, depth, trim)
        strip(l - margin, r + margin, h, h + 0.065, depth, trimPaint)
        strip(l - margin, r + margin, y - 0.085, y, depth + 0.055, trimPaint)
        const bars = Math.floor((h - y) / 0.78)
        for (let k = 1; k <= bars; k++) {
          const v = y + (k * (h - y)) / (bars + 1)
          quad(structure, l, r, v - 0.016, v + 0.016, 0.043, shade(trim, 0.65))
        }
      }
      // Plain non-retail glazing. No display cases on an unconfirmed wall.
      glazing.quad(
        pt(l, y, 0.026),
        pt(r, y, 0.026),
        pt(r, h, 0.026),
        pt(l, h, 0.026),
        1,
        1,
        glass,
        2 * ((seed + i + j * n) % 997),
        2,
      )
    }
}
