import metadata from './clearance-snapshot.json' with { type: 'json' }
import polygonClipping from 'polygon-clipping'
import { Box3, Vector3 } from 'three'

// OpenCities and vector-tile footprints describe real buildings. The width of
// the simulated road and the relation between those datasets are approximate.
// Adjust only the render copy. Keep the route itself and the source POIs intact.
const setback = 1.2 // includes the 1.06 m canopies and clearance for projecting trim
const clearanceHeight = 5.8 // driver, traffic and chase camera
const cell = (v) => Math.floor(v / 32)
const key = (x, z) => x * 65536 + z
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

function bounds(ring) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity
  for (const [x, z] of ring) {
    l = Math.min(l, x)
    r = Math.max(r, x)
    t = Math.min(t, z)
    b = Math.max(b, z)
  }
  return { l, r, t, b }
}

// The convex hull of the two station cross-sections includes both rendered
// triangles, even at a switchback or a transition between unequal widths.
function hull(points) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  function side(order) {
    const half = []
    for (const p of order) {
      while (half.length > 1 && cross(half[half.length - 2], half[half.length - 1], p) <= 0) half.pop()
      half.push(p)
    }
    half.pop()
    return half
  }
  return side(points).concat(side(points.reverse()))
}
const corners = Array.from({ length: 8 }, (_, i) => {
  // Circumscribed octagon avoids shortchanging the setback near a bend.
  const angle = ((i + 0.5) * Math.PI) / 4,
    radius = (setback + 0.002) / Math.cos(Math.PI / 8)
  return [radius * Math.cos(angle), radius * Math.sin(angle)]
})
function expanded(ring) {
  // Quantize only the cut, not the GIS coordinates, to avoid near-coincident
  // edges on the shared ends of successive segments.
  const mm = (v) => Math.round(1000 * v) / 1000
  return hull(ring.flatMap(([x, z]) => corners.map(([a, b]) => [mm(x + a), mm(z + b)])))
}
function inside([x, z], ring) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [u, v] = ring[j]
    if (b > z !== v > z && x < ((u - a) * (z - b)) / (v - b) + a) hit = !hit
  }
  return hit
}
// Segment versus a convex ring in counter-clockwise order. This also tests
// degenerate projections of vertical walls, which have no polygonal area.
function crosses(a, b, ring) {
  let start = 0,
    end = 1
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i],
      q = ring[(i + 1) % ring.length]
    const left = cross(p, q, a),
      right = cross(p, q, b)
    if (left < 0 && right < 0) return false
    if (left < 0) start = Math.max(start, left / (left - right))
    else if (right < 0) end = Math.min(end, left / (left - right))
    if (start > end) return false
  }
  return true
}
function overlaps(outline, ring) {
  if (inside(ring[0], outline)) return true
  for (let i = 0; i < outline.length; i++)
    if (crosses(outline[i], outline[(i + 1) % outline.length], ring)) return true
  return false
}
// Trim sloped triangles to the occupied height band before testing their
// projection. A high arch may extend across the whole road while its feet
// reach ground only at the sides, leaving the actual lane unobstructed.
function heightSlice(ring, y, above) {
  const output = []
  let a = ring.at(-1)
  for (const b of ring) {
    const keepA = above ? a[2] >= y : a[2] <= y,
      keepB = above ? b[2] >= y : b[2] <= y
    if (keepA !== keepB) {
      const t = (y - a[2]) / (b[2] - a[2])
      output.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, y])
    }
    if (keepB) output.push(b)
    a = b
  }
  return output
}
function distance2([x, z], [a, b], [u, v]) {
  const dx = u - a,
    dz = v - b
  const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)))
  return (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2
}
function elevation(building, city) {
  let low = Infinity,
    high = -Infinity,
    sum = 0
  for (const [x, z] of building.outline) {
    const h = city.ground(x, z)
    low = Math.min(low, h)
    high = Math.max(high, h)
    sum += h
  }
  const floor =
    building.highSideGrade && !building.base
      ? high
      : sum / building.outline.length + (building.base || 0)
  return {
    min: building.base > 0 ? floor : low - 1.3,
    max: Math.max(floor + building.height, high + 1),
  }
}
function retainedEdges(source, outline, entries) {
  const matches = []
  for (const record of entries) {
    const a = source[record.edge],
      b = source[(record.edge + 1) % source.length]
    if (!a || !b) continue
    const point = [record.frontX, record.frontZ]
    const edge = outline.findIndex((p, i) => {
      const q = outline[(i + 1) % outline.length]
      // A sign may survive on a shortened original wall. Never transfer it
      // to a new cut face or to an unrelated side of the split building.
      return distance2(p, a, b) < 1e-8 && distance2(q, a, b) < 1e-8 && distance2(point, p, q) < 1e-8
    })
    if (edge >= 0) matches.push({ ...record, edge })
  }
  return matches
}

// A footprint enclosing an entire route fragment may contain a hole after
// subtraction. The facade extruder accepts single rings, so split through a
// hole rather than putting a solid roof over the street.
function simpleRings(polygon, depth = 0) {
  if (polygon.length === 1) return [polygon[0].slice(0, -1)]
  if (depth >= 4) return []
  const { l, r, t, b } = bounds(polygon[0]),
    inner = bounds(polygon[1])
  const mid = (inner.l + inner.r) / 2
  return [
    [l - 1, mid],
    [mid, r + 1],
  ].flatMap(([x, u]) => {
    const box = [
      [
        [x, t - 1],
        [u, t - 1],
        [u, b + 1],
        [x, b + 1],
      ],
    ]
    return polygonClipping.intersection(polygon, box).flatMap((piece) => simpleRings(piece, depth + 1))
  })
}

export function createClearance(points, city) {
  const saved = metadata.cities[city?.id]
  const buried = new Set(city?.buried ?? saved?.buried ?? [])
  const raised = city?.raised ?? saved?.raised ?? {}
  const grid = new Map()
  function visit({ l, r, t, b }, fn) {
    for (let x = cell(l); x <= cell(r); x++) for (let z = cell(t); z <= cell(b); z++) fn(key(x, z))
  }
  function station(p, sign) {
    return [p.x + p.dx * sign * p.half, p.z + p.dz * sign * p.half]
  }
  for (const ribbon of [
    points,
    ...(points.opposite || []),
    ...(points.feeders || []),
    ...(points.bulbs || []),
  ])
    for (let i = 1; i < ribbon.length; i++) {
      const a = ribbon[i - 1],
        b = ribbon[i]
      const ring = hull([station(a, -1), station(a, 1), station(b, 1), station(b, -1)])
      if (ring.length < 3) continue
      const { l, r, t, b: south } = bounds(ring),
        margin = setback * 1.1
      const span = {
        ring,
        l: l - margin,
        r: r + margin,
        t: t - margin,
        b: south + margin,
        min: Math.min(a.y, b.y) - 0.4,
        max: Math.max(a.y, b.y) + clearanceHeight,
      }
      visit(span, (k) => {
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push(span)
      })
    }

  function candidates({ l, r, t, b }, min, max) {
    const found = new Set()
    visit({ l, r, t, b }, (k) => {
      const bucket = grid.get(k)
      if (!bucket) return
      for (const s of bucket) {
        if (s.l <= r && s.r >= l && s.t <= b && s.b >= t && s.min <= max && s.max >= min) found.add(s)
      }
    })
    return found
  }
  function point(x, z, groundY, margin = 0, height = 6) {
    const p = [x, z]
    const low = groundY ?? -Infinity,
      high = groundY == null ? Infinity : groundY + height
    for (const { ring } of candidates(
      { l: x - margin, r: x + margin, t: z - margin, b: z + margin },
      low,
      high,
    )) {
      if (inside(p, ring)) return true
      for (let i = 0; i < ring.length; i++)
        if (distance2(p, ring[i], ring[(i + 1) % ring.length]) <= margin * margin) return true
    }
    return false
  }
  function conflicts(building, padded = false) {
    if (!building.outline.length) return []
    const near = candidates(bounds(building.outline), -Infinity, Infinity)
    if (!near.size) return []
    const { min, max } = elevation(building, city)
    const hits = []
    for (const s of near) {
      if (s.min > max || s.max < min) continue
      const ring = padded ? (s.expanded ??= expanded(s.ring)) : s.ring
      if (overlaps(building.outline, ring)) hits.push(ring)
    }
    return hits
  }
  function clip(building, entries = []) {
    if (building.outline.length < 3 || buried.has(building.id)) return []
    // Numeric min_height is measured from the ground. Unspecified bridge
    // and transit tags do not establish a clearance; still test the geometry.
    const base = raised[building.id]
    if (Number.isFinite(base) && base > (building.base || 0)) {
      const top = (building.base || 0) + building.height
      building = { ...building, base, height: top > base ? top - base : building.height }
      entries = []
    }
    const hits = conflicts(building, true)
    if (!hits.length) return [{ building, entries }]
    try {
      const diff = polygonClipping.difference([building.outline], ...hits.map((ring) => [ring]))
      const pieces = []
      for (const polygon of diff) {
        for (const outline of simpleRings(polygon)) {
          if (outline.length < 3) continue
          let area = 0
          for (let i = 1; i + 1 < outline.length; i++)
            area += cross(outline[0], outline[i], outline[i + 1])
          if (Math.abs(area) < 2) continue
          const piece = { ...building, outline }
          // The renderer recalculates foundation height after a split on a
          // hillside. Recheck the adjusted vertical range against the road.
          if (conflicts(piece).length) continue
          pieces.push({ building: piece, entries: retainedEdges(building.outline, outline, entries) })
        }
      }
      return pieces
    } catch {
      // Malformed, self-crossing outlines cannot safely be extruded here.
      return []
    }
  }

  function landmark(mesh) {
    if (!mesh.geometry?.attributes?.position) return false
    mesh.updateWorldMatrix(true, false)
    const box = new Box3().setFromObject(mesh)
    const spans = candidates(
      { l: box.min.x, r: box.max.x, t: box.min.z, b: box.max.z },
      box.min.y,
      box.max.y,
    )
    if (!spans.size) return false
    const {
      attributes: { position },
      index,
    } = mesh.geometry
    const v = new Vector3()
    const triangle = [
      [0, 0],
      [0, 0],
      [0, 0],
    ]
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      let low = Infinity,
        high = -Infinity
      for (let j = 0; j < 3; j++) {
        v.fromBufferAttribute(position, index ? index.getX(i + j) : i + j).applyMatrix4(mesh.matrixWorld)
        triangle[j][0] = v.x
        triangle[j][1] = v.z
        triangle[j][2] = v.y
        low = Math.min(low, v.y)
        high = Math.max(high, v.y)
      }
      const { l, r, t, b } = bounds(triangle)
      for (const span of spans) {
        if (high < span.min || low > span.max || r < span.l || l > span.r || b < span.t || t > span.b)
          continue
        let piece = triangle
        if (low < span.min) piece = heightSlice(piece, span.min, true)
        if (high > span.max) piece = heightSlice(piece, span.max, false)
        if (piece.length && overlaps(piece, span.ring)) return true
      }
    }
    return false
  }
  return { clip, landmark, point, intersects: (building) => conflicts(building).length > 0 }
}
