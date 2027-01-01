// Paint and fittings are actual geometry so they can also travel through the
// native scene exporter. Positive depth projects out of the front elevation.
import { ShapeUtils, Vector2 } from 'three'
import artwork from '../data/districts/peninsula-letters.json' with { type: 'json' }

export const scale = (rgb, k) => rgb.map((v) => v * k)
export const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)
export const hash = (n) => Math.abs(Math.sin(n * 152.179 + 46.862) * 9258.53) % 1
export const turn = 2 * Math.PI

export function box(batch, P, l, r, b, t, front, back, color) {
  const ring = (h) => [P(l, h, front), P(r, h, front), P(r, h, back), P(l, h, back)]
  const low = ring(b),
    high = ring(t)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    batch.quad(
      low[i],
      low[j],
      high[j],
      high[i],
      (i % 2 ? front - back : r - l) / 3,
      (t - b) / 3,
      i === 0 ? color : scale(color, 0.88),
    )
  }
  batch.quad(...high, (r - l) / 3, (front - back) / 3, color)
  batch.quad(...low.reverse(), (r - l) / 3, (front - back) / 3, scale(color, 0.64))
}

export function stem(batch, a, b, r, s, color, count = 6) {
  const [x, y, z] = b.map((v, i) => v - a[i])
  const len = Math.hypot(x, y, z)
  if (len < 0.001) return
  const h = Math.hypot(x, z)
  const u = h ? z / h : 1,
    v = h ? -x / h : 0
  const ring = (p, k, i) => {
    const c = k * Math.cos((i * turn) / count),
      d = (k * Math.sin((i * turn) / count)) / len
    return [p[0] + u * c + y * v * d, p[1] + h * d, p[2] + v * c - y * u * d]
  }
  for (let i = 0; i < count; i++)
    batch.quad(
      ring(a, r, i),
      ring(a, r, i + 1),
      ring(b, s, i + 1),
      ring(b, s, i),
      1 / count,
      len / 1.6,
      color,
      i / count,
    )
}

const lines = new Map()
export function letters(batch, P, line, x, y, z, w, h, tone) {
  if (!lines.has(line)) {
    const vertices = []
    let advance = 0
    for (const ch of line) {
      if (ch === ' ') {
        advance += 296
        continue
      }
      const [width, curves] = artwork['d' + ch]
      const rings = curves.map((q) => q.map(([a, b]) => new Vector2(advance + a, b)))
      const contours = rings.filter(ShapeUtils.isClockWise)
      const holes = rings.filter((r) => !ShapeUtils.isClockWise(r))
      for (const contour of contours) {
        const interior = contours.length === 1 ? holes : []
        const faces = ShapeUtils.triangulateShape(contour, interior)
        const pts = [contour, ...interior].flat()
        for (const face of faces) for (const i of face) vertices.push(pts[i])
      }
      advance += width
    }
    lines.set(
      line,
      vertices.map((v) => [v.x / advance - 0.5, v.y / 670]),
    )
  }
  for (const [a, b] of lines.get(line)) batch.vertex(P(x + a * w, y + b * h, z), 0, 0, tone)
}
