import { ShapeUtils, Vector2 } from 'three'
import { Batch } from './batch.js'
import letters from '../data/districts/gateway-letters.json' with { type: 'json' }

// Build the signed portal in local coordinates along its surveyed baseline.
// Actual geometry keeps the sign legible against sky, trees and at oblique angles.
const iron = [0.045, 0.043, 0.038],
  edge = [0.12, 0.105, 0.09],
  white = [0.94, 0.91, 0.81]
function cut(rings) {
  const parts = rings
    .map((row) => row.map((p) => new Vector2(...p)))
    .sort((a, b) => Math.abs(ShapeUtils.area(b)) - Math.abs(ShapeUtils.area(a)))
  const triangles = ShapeUtils.triangulateShape(parts[0], parts.slice(1))
  return { parts, vertices: parts.flat(), triangles }
}
const glyphs = Object.fromEntries(Object.entries(letters).map(([k, row]) => [k, cut(row)]))
export function gateway(group, city, p, points, clearance) {
  const site = city.gateway
  if (!site) return
  const [[x, z], [u, v]] = site.supports
  const span = Math.hypot(u - x, v - z),
    half = span * 0.5
  const cx = (x + u) / 2,
    cz = (z + v) / 2
  if (span < 10 || span > 44 || Math.hypot(p.x - cx, p.z - cz) > 490) return
  const dx = (u - x) / span,
    dz = (v - z) / span
  const deck = city.ground(cx, cz)
  const foot = Math.max(deck, city.ground(x, z), city.ground(u, v))
  if (
    !Number.isFinite(foot) ||
    site.supports.some(([a, b]) => clearance.point(a, b, deck - 1, 1, site.shoulder + 2))
  )
    return
  const P = (a, h, d) => [cx + dx * a - dz * d, foot + h, cz + dz * a + dx * d]
  const steel = new Batch(),
    stone = new Batch(),
    enamel = new Batch()
  const arc = (t) => site.shoulder + site.rise * (1 - (t / half) ** 2)
  function box(b, a, c, y1, y2, y3, y4, d1, d2, tone) {
    const face = (d) => [P(a, y1, d), P(c, y2, d), P(c, y3, d), P(a, y4, d)]
    const first = face(d1),
      last = face(d2)
    const w = (c - a) / 2,
      h = (y4 - y1) / 2
    b.quad(...last, w, h, tone)
    b.quad(...first.toReversed(), w, h, tone)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      b.quad(first[i], first[j], last[j], last[i], i % 2 ? h : w, d2 - d1, tone)
    }
  }
  function pier(a, start, end, lo, hi, color) {
    const ring = (y, t) => [P(a - t, y, -t), P(a + t, y, -t), P(a + t, y, t), P(a - t, y, t)]
    const low = ring(start, lo),
      high = ring(end, hi)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      stone.quad(low[j], low[i], high[i], high[j], lo * 1.4, (end - start) * 0.68, color)
    }
    stone.quad(...high.toReversed(), 0.6, 0.6, color)
  }
  function casting({ parts, vertices, triangles }, position, front, back, color) {
    for (const face of triangles) {
      for (const i of face) enamel.vertex(position(vertices[i], front), 0, 0, color)
      for (const i of face.toReversed()) steel.vertex(position(vertices[i], back), 0, 0, edge)
    }
    for (const r of parts)
      for (let i = 0; i < r.length; i++) {
        const a = r[i],
          b = r[(i + 1) % r.length]
        steel.quad(
          position(a, back),
          position(b, back),
          position(b, front),
          position(a, front),
          1,
          1,
          iron,
        )
      }
  }
  for (const sign of [-1, 1]) {
    const a = sign * half
    pier(a, -1.35, 0.8, 0.92, 0.86, [0.74, 0.72, 0.66])
    pier(a, 0.8, 3.72, 0.79, 0.46, [0.86, 0.84, 0.79])
    pier(a, 3.72, 3.89, 0.54, 0.51, [0.96, 0.94, 0.89])
    box(steel, a - 0.26, a + 0.26, 3.86, 3.86, 6.22, 6.22, -0.27, 0.27, iron)
    // The fish silhouette sits on the inner side of each basalt pier.
    const fish = cut([
      [
        [0, 0],
        [0.1, 0.35],
        [0.32, 0.57],
        [0.59, 0.67],
        [0.86, 0.62],
        [1, 0.5],
        [0.77, 0.46],
        [0.57, 0.37],
        [0.39, 0.2],
        [0.25, -0.02],
        [0.23, -0.21],
        [0.37, -0.34],
        [0.06, -0.4],
        [-0.13, -0.27],
        [0.02, -0.2],
      ],
    ])
    casting(fish, ([l, h], d) => P(a - sign * (0.59 + l), 3.46 + h, d), 0.09, -0.09, [0.35, 0.24, 0.12])
  }
  for (let i = 0; i < 84; i++) {
    const a = (i / 42 - 1) * half,
      c = ((i + 1) / 42 - 1) * half
    for (const offset of [0, 0.93]) {
      const l = arc(a) + offset,
        r = arc(c) + offset
      box(steel, a, c, l, r, r + 0.17, l + 0.17, -0.27, 0.27, iron)
      box(steel, a, c, l + 0.16, r + 0.16, r + 0.2, l + 0.2, -0.31, 0.31, edge)
    }
    if (i % 2 === 0)
      box(steel, a, a + 0.058, arc(a) - 0.06, arc(a) - 0.06, arc(a), arc(a), -0.28, 0.28, iron)
    if ([3, 13, 70, 80].includes(i))
      box(steel, a, a + 0.105, arc(a), arc(a), arc(a) + 1, arc(a) + 1, -0.2, 0.2, iron)
  }
  for (const [text, pitch, offset] of [
    [site.label, 0.735, 0.225],
    [site.crown, 0.687, 1.16],
  ]) {
    Array.from(text).forEach((ch, i) => {
      if (!glyphs[ch]) return
      const at = (i - (text.length - 1) / 2) * pitch
      const position = ([a, h], d) => {
        const t = at + (a / 1000 - 0.5) * pitch * 0.74
        return P(t, arc(t) + offset + (0.64 * h) / 1000, d)
      }
      casting(glyphs[ch], position, 0.18, 0.055, white)
    })
  }
  steel.draw(group, 'trim', true)
  stone.draw(group, 'stone', true)
  enamel.draw(group, 'solid', true)
  return true
}
