import * as T from 'three'
import { Batch } from './batch.js'
import survey from './union-square.json' with { type: 'json' }

// OSM relation 8527417 (paving with a circular aperture) and its approaches.
// Coordinates are in degrees. Follow the local DEM, including the drop
// towards Geary. The terrain triangles normally sit 0.32 m below that DEM.
const way = (city, id) => survey.ways[id].map((p) => city.project(...p))
export function monumentCenter(city) {
  const [a, , b] = way(city, 616479962)
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
}

export function unionSquare(city, group) {
  const batch = new Batch()
  const ash = [0.39, 0.39, 0.38],
    sand = [0.59, 0.53, 0.42],
    iron = [0.064, 0.068, 0.07],
    slate = [0.17, 0.175, 0.18]
  const at = ([x, z], rise = 0) => [x, city.ground(x, z) - 0.244 + rise, z]
  // City landmark transforms add the terrain height at the bounding center.
  // Rebase once at the end so each vertex retains its own sampled elevation.
  const mix = ([x, z], [u, v], t) => [x + (u - x) * t, z + (v - z) * t]
  function beam(a, b, w, h, c, cap = false) {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      norm = Math.hypot(dx, dz) || 1
    const p = ([x, y, z], side, d) => [x + (side * dz * w) / norm, y + d, z - (side * dx * w) / norm]
    const q = (s, d, t, e) => batch.quad(p(a, s, d), p(b, s, d), p(b, t, e), p(a, t, e), 1, 1, c)
    q(-1, 0, -1, h)
    q(-1, h, 1, h)
    q(1, h, 1, 0)
    if (cap)
      for (const u of [a, b]) batch.quad(p(u, -1, 0), p(u, -1, h), p(u, 1, h), p(u, 1, 0), 1, 1, c)
  }
  // Clip paving to the surveyed boundary. Subdivide broad source triangles
  // before projecting so no long chord cuts across the slope.
  const outer = way(city, 616479959).slice(0, -1),
    inner = way(city, 616479957).slice(0, -1)
  const vector = (p) => new T.Vector2(...p)
  const pts = [...outer, ...inner]
  function pave(a, b, c) {
    const dist = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1])
    const lengths = [dist(a, b), dist(b, c), dist(c, a)]
    const longest = Math.max(...lengths)
    if (longest > 4) {
      if (lengths[0] !== longest) return lengths[1] === longest ? pave(b, c, a) : pave(c, a, b)
      const m = mix(a, b, 0.5)
      pave(a, m, c)
      pave(m, b, c)
      return
    }
    for (const p of [a, c, b]) batch.vertex(at(p), 0, 0, ash)
  }
  for (const indices of T.ShapeUtils.triangulateShape(outer.map(vector), [inner.map(vector)]))
    pave(...indices.map((i) => pts[i]))
  for (const ring of [outer, inner])
    for (let j = 0; j < ring.length; j++) {
      const a = ring[j],
        b = ring[(j + 1) % ring.length]
      const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 2)
      for (let k = 0; k < n; k++)
        beam(at(mix(a, b, k / n)), at(mix(a, b, (k + 1) / n)), 0.19, 0.038, sand)
    }
  for (const id of [115921796, 115921764, 115921785]) {
    const ring = way(city, id)
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1],
        b = ring[i]
      beam(at(a, -0.3), at(b, -0.3), 0.19, 1.22, ash, true)
      beam(at(a, 0.92), at(b, 0.92), 0.23, 0.09, slate, true)
    }
  }
  // Centerlines are mapped. Widths, tread dimensions and rail profiles are
  // estimates. Only the middle south flight has a published count of six.
  for (const id of [616479979, 115921767, 115921788, 1161445108]) {
    const [a, b] = way(city, id).sort((a, b) => city.ground(...b) - city.ground(...a))
    const [x, y, z] = at(a),
      [u, v, w] = at(b)
    const len = Math.hypot(u - x, w - z),
      dx = (u - x) / len,
      dz = (w - z) / len
    const start = id === 616479979 ? 0 : len * 0.23
    const end = id === 616479979 ? len : len * 0.73
    const width = id === 616479979 ? 2.5 : 2.1
    const line = (s, t, h) => [x + dx * s + dz * t, h, z + dz * s - dx * t]
    const high = y + ((v - y) * start) / len,
      low = y + ((v - y) * end) / len
    const count = id === 616479979 ? 6 : Math.max(2, Math.round((high - low) / 0.14))
    const rise = (high - low) / count
    for (let i = 0; i < count; i++) {
      const near = start + ((end - start) * i) / count,
        far = start + ((end - start) * (i + 1)) / count
      const top = high + 0.085 - rise * i
      beam(line(near, 0, top - 0.46), line(far, 0, top - 0.46), width, 0.46, sand)
      batch.quad(
        line(far, -width, top),
        line(far, width, top),
        line(far, width, top - rise - 0.05),
        line(far, -width, top - rise - 0.05),
        1,
        1,
        ash,
      )
      beam(line(far - 0.055, 0, top), line(far, 0, top), width, 0.014, slate)
    }
    for (const t of [-width + 0.12, width - 0.12]) {
      beam(line(start, t, high + 0.99), line(end, t, low + 0.99), 0.034, 0.06, iron)
      for (let j = 0; j <= 4; j++) {
        const s = start + ((end - start) * j) / 4
        const h = high - ((high - low) * j) / 4
        beam(line(s - 0.034, t, h - 0.08), line(s + 0.034, t, h - 0.08), 0.032, 1.11, iron, true)
      }
    }
  }
  const mesh = batch.draw(
    group,
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.83 }),
    true,
  )
  mesh.userData.paving = true
  mesh.name = 'Union Square · paving and approaches'
  const geo = mesh.geometry
  geo.computeBoundingBox()
  const center = geo.boundingBox.getCenter(new T.Vector3())
  geo.translate(0, -city.ground(center.x, center.z), 0)
}
