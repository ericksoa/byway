// Public roadway only, from https://www.openstreetmap.org/way/402111597
// (OSM contributors, ODbL). The 5 mph value is advisory, not the legal limit.
export const crookedWay = 402111597
const road = {
  id: crookedWay,
  type: 'road',
  name: 'Lombard Street',
  highway: 'residential',
  surface: 'bricks',
  oneway: true,
  lanes: 1,
  width: 5.75,
  parking: [-1, -1],
}
export function lombardRow(lon, lat, name, row) {
  if (
    lon < -122.419631 ||
    lon > -122.418006 ||
    lat < 37.801994 ||
    lat > 37.802222 ||
    (name !== 'Lombard Street' && row?.id !== crookedWay)
  )
    return row
  return row ? { ...row, ...road } : road
}

// Brick and landscaping are visual estimates. All geometry is built in the
// road frame, without selecting individual private parcels or addresses.
const fract = (n) => n - Math.floor(n)
const noise = (n) => fract(Math.sin(n * 13.74) * 47587.957)
const tint = (rgb, v) => rgb.map((c) => c * v)
const shades = [
  [0.45, 0.21, 0.48],
  [0.62, 0.145, 0.218],
  [0.72, 0.58, 0.46],
  [0.156, 0.21, 0.47],
  [0.57, 0.11, 0.26],
]
function flowers(batch, point, r, tone, seed) {
  const [x, y, z] = point
  // Small four-petal florets on a hemispherical head, with a warmer centre.
  for (let i = 0; i < 18; i++) {
    const t = (i + 0.5) / 18
    const a = seed + i * 2.39996
    const dx = Math.cos(a),
      dz = Math.sin(a),
      radial = Math.sqrt(1 - t * t)
    const normal = [dx * radial, t, dz * radial]
    const core = [x + r * normal[0], y + r * normal[1], z + r * normal[2]]
    const col = tint(tone, 0.56 + 0.53 * t + 0.24 * noise(i + seed))
    const corner = (u, v) => [
      core[0] + r * (u * dz + v * dx * t),
      core[1] - r * v * radial,
      core[2] + r * (-u * dx + v * dz * t),
    ]
    for (let k = 0; k < 4; k++) {
      const theta = (k * Math.PI) / 2 + a
      const u = 0.36 * Math.cos(theta),
        v = 0.36 * Math.sin(theta)
      batch.vertex(core, 0, 0, tint(col, 0.52))
      batch.vertex(corner(u - v * 0.75, v + u * 0.75), 1, 0, col)
      batch.vertex(corner(u + v * 0.75, v - u * 0.75), 1, 1, col)
    }
  }
}

function shrub(boughs, petals, p, side, span, seed, pos) {
  const [x, y, z] = pos(p, side * (p.half + span), 0.17)
  const h = 0.58 + 0.39 * noise(seed * 17) + 0.18 * Math.sin(p.d * 0.83 + side)
  for (let i = 0; i < 18; i++) {
    const a = 2.4 * i + seed
    const dx = Math.cos(a),
      dz = Math.sin(a)
    const tilt = 0.09 + 0.39 * noise(i + seed)
    const height = h * (1 - (0.52 * tilt) / 0.45)
    const shade = tint([0.27, 0.43, 0.45], 0.55 + 0.61 * noise(i + seed * 2))
    const v = (top, w) => [
      x + dx * tilt * top + w * dz,
      y - 0.105 + top * height,
      z + dz * tilt * top - w * dx,
    ]
    boughs.quad(v(0, -0.28), v(0, 0.28), v(1, 0.28), v(1, -0.28), 0.491, 0.491, shade, 0.504, 0.504)
  }
  if (noise(seed * 12) > 0.74) return
  const tone = shades[Math.floor(noise(Math.floor(p.d / 5) + side) * shades.length)]
  for (let i = 0; i < 4; i++) {
    const angle = seed + 2.4 * i
    const radius = 0.12 + 0.13 * noise(seed + i)
    flowers(
      petals,
      [
        x + radius * Math.cos(angle),
        y + h * (0.54 + 0.13 * noise(i + seed * 5)),
        z + radius * Math.sin(angle),
      ],
      0.085 + 0.048 * noise(i * 2 + seed),
      tone,
      seed + i,
    )
  }
}

export function crookedStreet({ Batch, group, materials, points, clear, pos, sample }) {
  const start = points.find((p) => p.row?.id === crookedWay)?.d
  const end = points.findLast((p) => p.row?.id === crookedWay)?.d
  if (start == null || end - start < 15 || !materials.kilnRed) return
  const brick = new Batch(),
    trim = new Batch(),
    bed = new Batch(),
    leaves = new Batch(),
    flowers = new Batch()
  // Leave the Hyde and Leavenworth intersections to the standard crosswalks.
  const interior = (a, b) =>
    a.d > start + 6 && b.d < end - 5.5 && a.row?.id === crookedWay && b.row?.id === crookedWay
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    if (!interior(a, b)) continue
    const paving = [0.76, 0.7, 0.66]
    // World-anchored masonry avoids stretched mortar on the inner arcs.
    for (const [p, side] of [
      [a, -1],
      [a, 1],
      [b, 1],
      [b, 1],
      [b, -1],
      [a, -1],
    ]) {
      const pt = pos(p, p.half * side)
      brick.vertex(
        pt,
        (pt[0] * 0.17 + pt[2] * 0.985) / 2.4,
        (pt[0] * 0.985 - pt[2] * 0.17) / 3.05,
        paving,
      )
    }
    for (const side of [-1, 1]) {
      const edge = (p, w, h) => pos(p, side * (p.half + w), h)
      function strip(batch, u, v, y, h, color) {
        batch.quad(
          edge(a, u, y),
          edge(a, v, h),
          edge(b, v, h),
          edge(b, u, y),
          Math.hypot(u - v, y - h) / 3,
          (b.d - a.d) / 3,
          color,
          0,
          a.d / 3,
        )
      }
      strip(trim, 0, 0, -1.35, 0.15, [0.45, 0.41, 0.39])
      strip(trim, 0, 0.21, 0.15, 0.18, [0.85, 0.79, 0.75])
      strip(trim, 0.21, 0.21, 0.18, -0.15, [0.37, 0.32, 0.27])
      strip(bed, 0.21, 1.19, 0.14, 0.09, [0.52, 0.57, 0.46])
      strip(bed, 1.19, 1.19, 0.09, -1.1, [0.23, 0.17, 0.1])
    }
  }
  for (const side of [-1, 1]) {
    let last
    for (let d = Math.ceil(start + 7); d < end - 7; d += 0.48) {
      const p = sample(d),
        seed = noise(d + side) * 100
      if (p.row?.id !== crookedWay) continue
      const span = 0.78 + 0.22 * noise(seed * 9)
      const [x, , z] = pos(p, side * (p.half + span))
      if (last && Math.hypot(x - last[0], z - last[1]) < 0.43) continue
      if (!clear(p, side * (p.half + span), 0.59, 1.4)) continue
      shrub(leaves, flowers, p, side, span, seed, pos)
      last = [x, z]
    }
  }
  brick.draw(group, materials.kilnRed)
  trim.draw(group, materials.concrete, true)
  bed.draw(group, materials.soil, true)
  leaves.draw(group, materials.boughs, true)
  flowers.draw(group, materials.structure, true)
  return interior
}
