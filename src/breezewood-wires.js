// Modeled roadside lines. Sparse laser returns constrain the pole rows,
// while photographs determine the cable bands. See breezewood-roads.md.
import field from '../data/districts/breezewood-wires.json' with { type: 'json' }
import { Batch } from './batch.js'
import { stem, box } from './peninsula-mesh.js'

const wood = [0.138, 0.078, 0.038],
  wire = [0.017, 0.015, 0.014],
  iron = [0.22, 0.24, 0.23],
  ceramic = [0.59, 0.61, 0.55]

export function breezewoodWires(group, city, p, clearance) {
  if (!city?.project || !city.ground || !clearance?.point) return
  const [x0, z0] = city.project(...field.origin)
  if (!(Math.hypot(p.x - x0, p.z - z0) < 960)) return
  const timber = new Batch(),
    bundle = new Batch()
  let count = 0,
    spans = 0
  const pole = ([east, south, h], i) => {
    const x = x0 + east,
      z = z0 + south,
      y = city.ground(x, z)
    if (!Number.isFinite(y) || clearance.point(x, z, y - 0.7, 0.55, h + 1)) return
    const P = (a, b, c) => [x + a, y + b, z + c]
    stem(timber, P(0, -1.25, 0), P(0, h, 0), 0.185, 0.112, wood, 9)
    // A narrow strap and insulator at each attachment. The western
    // approach also carries a crossarm above the lower service cables.
    const broad = east < -31
    if (broad) {
      box(timber, P, -0.072, 0.072, h - 0.85, h - 0.68, 1.08, -1.08, wood)
      for (const side of [-1, 1]) {
        stem(timber, P(0.08, h - 1.7, 0), P(0.08, h - 0.78, side * 0.79), 0.027, 0.027, iron, 5)
        stem(timber, P(0, h - 0.7, side * 0.89), P(0, h - 0.53, side * 0.89), 0.065, 0.054, ceramic)
      }
    }
    for (const off of [0.35, 1.08, 1.87])
      stem(timber, P(0, h - off - 0.04, 0), P(0, h - off + 0.04, 0), 0.136, 0.136, iron, 8)
    if (i % 4 === 1) {
      stem(timber, P(0.35, h - 3.12, 0), P(0.35, h - 2.44, 0), 0.213, 0.213, iron, 9)
      stem(timber, P(0.35, h - 2.46, 0), P(0.35, h - 2.4, 0), 0.23, 0.23, ceramic, 9)
      stem(timber, P(0.08, h - 2.9, 0), P(0.32, h - 2.9, 0), 0.055, 0.055, iron)
    }
    count++
    return { x, z, top: y + h, broad }
  }
  function connect(a, b, crossing = false) {
    if (!a || !b) return
    const len = Math.hypot(b.x - a.x, b.z - a.z),
      n = Math.ceil(len / 3)
    const sag = Math.min(1.52, len * len * 0.00038)
    const wide = !crossing && a.broad && b.broad
    // Check the lowest conductor along its entire length. Never reconnect
    // past an omitted pole or let a cross-street drop hang over traffic.
    const points = []
    for (let i = 0; i <= n; i++) {
      const f = i / n,
        x = a.x + (b.x - a.x) * f,
        z = a.z + (b.z - a.z) * f
      const top = a.top + (b.top - a.top) * f - 4 * f * (1 - f) * sag
      if (top - 1.87 < city.ground(x, z) + 6.4 || clearance.point(x, z, top - 2.05, 1.1, 2.2)) return
      points.push([x, top, z])
    }
    const bands = crossing
      ? [
          [0.35, 0, 0.024],
          [1.08, 0, 0.033],
        ]
      : wide
        ? [
            [0.35, 0, 0.018],
            [0.53, 0.89, 0.018],
            [0.53, -0.89, 0.018],
            [1.87, 0, 0.036],
          ]
        : [
            [0.35, 0, 0.019],
            [1.08, 0, 0.021],
            [1.87, 0, 0.037],
          ]
    for (const [lower, offset, r] of bands) {
      const point = ([x, t, z]) => [x, t - lower, z + offset]
      for (let i = 1; i < points.length; i++)
        stem(bundle, point(points[i - 1]), point(points[i]), r, r, wire, 4)
    }
    spans++
  }
  const a = field.south.map(pole),
    b = field.north.map(pole)
  for (const row of [a, b]) for (let i = 1; i < row.length; i++) connect(row[i - 1], row[i])
  connect(a[field.crossing[0]], b[field.crossing[1]], true)
  if (!count) return
  timber.draw(group, 'trim', true)
  bundle.draw(group, 'solid', false)
  return { breezewoodPoles: count, breezewoodSpans: spans }
}
