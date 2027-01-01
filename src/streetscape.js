import { Batch } from './batch.js'
import { parkingApron, parkingWidth } from './parking.js'
import { clipLine } from './visible-roads.js'

const clamp = (n, lo, hi, fallback) => (Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback)
const tint = (rgb, n) => rgb.map((c) => c * n)
const random = (seed, k) => (Math.imul(seed ^ (k * 374761393), 0x85ebca6b) >>> 0) / 4294967296
const cedar = [
  [0.75, 0.6, 0.46],
  [0.49, 0.49, 0.45],
  [0.64, 0.44, 0.3],
  [0.44, 0.29, 0.17],
  [0.89, 0.87, 0.77],
  [0.61, 0.5, 0.4],
]
const zinc = [0.37, 0.4, 0.4]

// Keep sampled trees, footways and fences ahead of woodland and garden
// infill. Only ground-level trunks are excluded; high crowns can overlap.
function reservations() {
  const grid = new Map()
  const key = (x, z) => Math.floor(x / 6) * 65536 + Math.floor(z / 6)
  function put(x, z, r) {
    const k = key(x, z)
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push({ x, z, r })
  }
  function near(x, z, r = 0) {
    const k = key(x, z)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const bucket = grid.get(k + i * 65536 + j)
        if (bucket)
          for (const p of bucket) if ((p.x - x) ** 2 + (p.z - z) ** 2 < (r + p.r) ** 2) return true
      }
    return false
  }
  return { put, near }
}

// Half-angle tangents make the outer edges meet at bends. Bound the
// extension on sharp turns so a tiny jog cannot project into a road.
function miter(line, i) {
  if (i <= 0 || i + 1 >= line.length) return 0
  const [x, z] = line[i],
    a = x - line[i - 1][0],
    b = z - line[i - 1][1],
    u = line[i + 1][0] - x,
    v = line[i + 1][1] - z
  const denominator = Math.hypot(a, b) * Math.hypot(u, v) + a * u + b * v
  return denominator > 0.0001 ? clamp((a * v - b * u) / denominator, -1.2, 1.2, 0) : 0
}

// A section's local coordinates are tangent distance, height over the
// sampled surface and lateral offset. Rails and boards follow the grade.
function fence(batch, point, length, height, seed, metal, detail, end) {
  const panel = Math.floor(random(seed, 9) * cedar.length)
  const tone = metal ? zinc : tint(cedar[panel], 0.73)
  const h = height * (0.96 + 0.08 * random(seed, 17))
  function box(a, b, y, top, offset, depth, color) {
    const ring = (d) => [
      point(a, d, offset - depth),
      point(b, d, offset - depth),
      point(b, d, offset + depth),
      point(a, d, offset + depth),
    ]
    const low = ring(y),
      high = ring(top)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      batch.quad(
        low[i],
        high[i],
        high[j],
        low[j],
        (top - y) / 3,
        (i % 2 ? 2 * depth : b - a) / 3,
        i % 2 ? tint(color, 0.65) : color,
        a / 3,
      )
    }
    batch.quad(high[3], high[2], high[1], high[0], (b - a) / 3, depth / 1.5, color)
  }
  if (metal) {
    // Short, thin diamond wires. Omit the mesh at distance to avoid moiré.
    if (detail) {
      const pitch = 0.155
      for (const side of [-1, 1])
        for (let k = -h; k < length; k += pitch) {
          const y0 = Math.max(0, -k),
            y1 = Math.min(h, length - k)
          if (y1 - y0 < 0.03) continue
          const a = (y, edge) => point(k + y, (side > 0 ? y : h - y) + edge, side * 0.005)
          batch.quad(a(y0, 0), a(y0, 0.011), a(y1, 0.011), a(y1, 0), 1, 1, zinc)
        }
    }
  } else {
    const boards = detail ? Math.max(1, Math.round(length / 0.156)) : 1
    for (let i = 0; i < boards; i++) {
      const crest =
        (panel === 2 ? 0.09 * Math.sin(((i + 0.5) * Math.PI) / boards) : 0) + 0.023 * random(seed, i)
      box(
        (i * length) / boards,
        ((i + 1) * length) / boards - 0.005,
        -0.16,
        h + crest,
        0,
        0.026,
        tint(tone, 0.8 + 0.35 * random(seed, i + 42)),
      )
    }
  }
  if (!detail && !metal) return
  const w = metal ? 0.031 : 0.065
  box(-w, w, -0.21, h + 0.08, 0, w, tint(tone, 0.78))
  if (end) box(length - w, length + w, -0.21, h + 0.08, 0, w, tint(tone, 0.78))
  for (const y of [h * 0.15, h * 0.87])
    box(0, length, y, y + w * 1.5, metal ? 0 : 0.055, 0.024, tint(tone, 0.87))
}

function hedge(batch, sprays, point, length, width, height, seed) {
  const h = height * (0.87 + 0.2 * random(seed, 4))
  const w = width / 2
  for (const s of [-1, 1]) {
    const side = point(0, -0.17, s * w),
      back = point(length, -0.17, s * w)
    const a = point(0, 0.84 * h, s * w),
      b = point(length, 0.84 * h, s * w)
    // Sprays of the same leaf textures as the tree crowns break up the
    // silhouette without filling the interior with translucent triangles.
    for (let j = 0; j < 3; j++) {
      const d = length * random(seed, 30 + j * s),
        y = h * (0.14 + 0.24 * j)
      const foot = point(d, y, s * w * 0.89)
      const tip = point(d, y + h * 0.36, s * w * 1.06)
      const blend = point(Math.min(length, d + 0.15), y, s * w * 0.89)
      sprays.push({
        foot,
        tip,
        angle: Math.atan2(blend[2] - foot[2], blend[0] - foot[0]),
        size: Math.min(length, h * 0.59),
      })
    }
    batch.quad(side, a, b, back, 0.61, 0.71, [0.041, 0.095, 0.026])
    batch.quad(a, point(0, h, 0), point(length, h, 0), b, 0.47, 0.58, [0.078, 0.158, 0.045])
  }
  for (const d of [0, length]) {
    batch.quad(
      point(d, -0.17, -w),
      point(d, 0.84 * h, -w),
      point(d, 0.84 * h, w),
      point(d, -0.17, w),
      0.45,
      0.65,
      [0.054, 0.11, 0.034],
    )
  }
}

function path(batch, point, length, width, asphalt, first) {
  const half = width / 2
  const color = asphalt ? [0.32, 0.32, 0.31] : [0.61, 0.59, 0.54]
  // A short skirt meets the terrain when the two surfaces tessellate
  // differently. The path is never used for driving or route selection.
  const edge = (d, s) => point(d, 0.063, half * s)
  function cap(d) {
    batch.quad(
      point(d, -0.18, -half),
      edge(d, -1),
      edge(d, 1),
      point(d, -0.18, half),
      0.15,
      width / 4,
      tint(color, 0.64),
    )
  }
  if (first) cap(0)
  batch.quad(edge(0, 1), edge(0, -1), edge(length, -1), edge(length, 1), width / 4, length / 4, color)
  for (const side of [-1, 1]) {
    batch.quad(
      point(0, -0.18, half * side),
      edge(0, side),
      edge(length, side),
      point(length, -0.18, half * side),
      0.15,
      length / 4,
      tint(color, 0.58),
    )
  }
  return () => cap(length)
}

export function streetscape(group, city, p, points, surface, clearance, kinds) {
  if (!city.streetscape?.length) return
  const trees = [],
    sprays = [],
    reserved = reservations(),
    trunks = reservations(),
    paths = reservations()
  const wood = new Batch(),
    wire = new Batch(),
    foliage = new Batch(),
    paving = new Batch(),
    masonry = new Batch(),
    trail = new Batch()
  const { ground, blocked, type, closest } = surface
  for (const tree of city.trees)
    if (!tree.inferred && Math.hypot(tree.x - p.x, tree.z - p.z) < 410) trunks.put(tree.x, tree.z, 0.7)
  function clear(x, z, margin, h, soundWall = false) {
    if (type(x, z) <= 0 || blocked(x, z, 0, soundWall) || surface.yards?.nearPath(x, z, margin))
      return false
    const y = ground(x, z)
    if (!Number.isFinite(y) || clearance.point(x, z, y - 0.2, margin, h + 0.24)) return false
    const q = closest(x, z)
    if (q && !q.freeway && !q.bay && !q.row?.bridge && !q.row?.tunnel) {
      const side = Math.sign((x - q.x) * q.dx + (z - q.z) * q.dz)
      const back =
        q.half + 2.65 + parkingWidth(points.parking, q.d, side) + parkingApron(points.parking, q.d, side)
      if (Math.hypot(x - q.x, z - q.z) < back + margin) return false
    }
    return true
  }
  const seen = new Set()
  // Rights of way precede fences. A tree line cannot plant through a
  // pathway because two otherwise independent chunks arrived out of order.
  const order = ['path', 'fence', 'hedge', 'trees']
  for (const feature of city.streetscape.toSorted(
    (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || String(a.id).localeCompare(String(b.id)),
  )) {
    const { id, kind, line, material, species } = feature
    if (
      !line?.length ||
      !line.every(
        (a) => Array.isArray(a) && a.length >= 2 && Number.isFinite(a[0]) && Number.isFinite(a[1]),
      )
    )
      continue
    if (id != null && seen.has(id)) continue
    seen.add(id)
    let key = 0
    for (const ch of String(id)) key = (Math.imul(key, 31) + ch.charCodeAt(0)) | 0
    if (kind === 'trees') {
      const spacing = clamp(feature.spacing, 3, 48, 9)
      const height = clamp(feature.height, 2, 34, species === 'fir' ? 17 : 11)
      function place(x, z, index) {
        if (
          Math.hypot(x - p.x, z - p.z) > 395 ||
          !clear(x, z, 0.87, height) ||
          trunks.near(x, z, 1.8) ||
          reserved.near(x, z, 0.15)
        )
          return
        const seed = random(key, index)
        const shape = species === 'fir' ? 2 : species === 'broadleaf' ? 1 : 0
        trees.push({ u: x, v: z, height: height * (0.86 + 0.28 * random(index, key)), seed, shape })
        trunks.put(x, z, 0.7)
        reserved.put(x, z, 2.5)
      }
      if (line.length === 1) place(line[0][0], line[0][1], 0)
      let distance = 0
      for (let i = 1; i < line.length; i++) {
        const [x, z] = line[i - 1],
          dx = line[i][0] - x,
          dz = line[i][1] - z
        const len = Math.hypot(dx, dz)
        const pair = clipLine(line[i - 1], line[i], p.x, p.z, 400)
        if (pair && len > 0.01) {
          const start = distance + Math.hypot(pair[0][0] - x, pair[0][1] - z)
          const end = distance + Math.hypot(pair[1][0] - x, pair[1][1] - z)
          for (let k = Math.ceil((start - spacing * 0.5) / spacing); (k + 0.5) * spacing < end; k++) {
            const t = ((k + 0.5) * spacing - distance) / len
            place(x + dx * t, z + dz * t, k)
          }
        }
        distance += len
      }
      if (line.length > 1 && distance <= spacing * 0.5) place(line[0][0], line[0][1], 0)
      continue
    }
    if (!['fence', 'path', 'hedge'].includes(kind)) continue
    const walk = kind === 'path',
      boundary = kind === 'fence'
    const width = boundary
      ? 0.22
      : walk
        ? clamp(feature.width, 0.65, 5, 1.9)
        : clamp(feature.width, 0.5, 2.4, 1.1)
    const noise = boundary && material === 'noise'
    const height = walk ? 0.1 : clamp(feature.height, 0.45, noise ? 6 : 3, boundary ? 1.8 : 1.45)
    const pitch = boundary ? 2.35 : walk ? 1.05 : 0.75
    let n = 0,
      last,
      close
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1],
        u = line[i][0] - x,
        v = line[i][1] - z
      const len = Math.hypot(u, v)
      if (len < 0.05) continue
      const count = Math.max(1, Math.round(len / pitch))
      const step = len / count,
        dx = u / len,
        dz = v / len
      const enter = boundary ? 0 : miter(line, i - 1),
        exit = boundary ? 0 : miter(line, i)
      const scale = Math.min(1, len / (Math.abs(enter + exit) * width || 1))
      const pair = clipLine(line[i - 1], line[i], p.x, p.z, 400)
      if (pair) {
        const begin = Math.floor(Math.hypot(pair[0][0] - x, pair[0][1] - z) / step)
        const finish = Math.min(count, Math.ceil(Math.hypot(pair[1][0] - x, pair[1][1] - z) / step))
        for (let j = begin; j < finish; j++) {
          const u = x + j * step * dx,
            v = z + j * step * dz
          const range = Math.hypot(u - p.x, v - p.z)
          if (range > 395) continue
          const point = (d, h, r) => {
            const f = (j * step + d) / len
            const along = d + r * scale * (enter * (1 - f) - exit * f)
            const a = u + dx * along - dz * r,
              b = v + dz * along + dx * r
            return [a, ground(a, b) + h, b]
          }
          // Test both margins and the center, including the panel interior.
          let valid = true
          for (let k = 0, m = Math.ceil(step / 0.7); valid && k <= m; k++) {
            for (const r of [-width / 2, 0, width / 2]) {
              const [a, , b] = point((step * k) / m, 0, r)
              if (
                !clear(a, b, 0.26, height, noise) ||
                (!noise && trunks.near(a, b)) ||
                (!walk && paths.near(a, b))
              ) {
                valid = false
                break
              }
            }
          }
          if (!valid) continue
          const seed = key ^ (Math.floor((n + j) / 10) * 3793)
          if (noise || (boundary && material === 'masonry')) {
            // The centerline is mapped. Estimate exposed wall height from
            // relief on opposite sides, keeping the cap above both toes.
            const section = (d) => {
              const toe = point(d, 0, 0)[1]
              const upslope = Math.max(point(d, 0, -1.7)[1], point(d, 0, 1.7)[1]) - toe
              const top =
                toe +
                (noise
                  ? height
                  : clamp(feature.height, 0.32, 3, Math.min(2.4, Math.max(0.5, upslope + 0.33))))
              const vertex = (side, y) => {
                const [a, , b] = point(d, 0, side)
                return [a, y, b]
              }
              return [
                vertex(-0.17, toe - 0.55),
                vertex(-0.17, top),
                vertex(0.17, top),
                vertex(0.17, toe - 0.55),
              ]
            }
            const a = section(0),
              b = section(step)
            for (let i = 0; i < 3; i++)
              masonry.quad(
                a[i],
                b[i],
                b[i + 1],
                a[i + 1],
                step / 3,
                (a[1][1] - a[0][1]) / 3,
                i === 1 ? [0.82, 0.76, 0.72] : [0.56, 0.53, 0.5],
              )
            masonry.quad(...a, 0.12, 0.5, [0.45, 0.44, 0.42])
            masonry.quad(...b.toReversed(), 0.12, 0.5, [0.45, 0.44, 0.42])
            if (noise) {
              // Joint pilasters and a continuous sloped precast coping.
              const box = (start, end, lo, hi, radius, color) => {
                const ring = (d) => [
                  point(d, lo, -radius),
                  point(d, hi, -radius),
                  point(d, hi, radius),
                  point(d, lo, radius),
                ]
                const l = ring(start),
                  r = ring(end)
                for (let i = 0; i < 3; i++)
                  masonry.quad(l[i], r[i], r[i + 1], l[i + 1], (end - start) / 2, (hi - lo) / 2, color)
                masonry.quad(...l, 0.2, 0.2, color)
                masonry.quad(...r.toReversed(), 0.2, 0.2, color)
              }
              box(0, step, height - 0.06, height + 0.11, 0.24, [0.72, 0.7, 0.65])
              if (j % 2 === 0) box(0, 0.22, -0.3, height, 0.22, [0.47, 0.45, 0.42])
              kinds.noisePanels = (kinds.noisePanels || 0) + 1
            } else kinds.retainingPanels = (kinds.retainingPanels || 0) + 1
          } else if (boundary) {
            const metal = material === 'chain_link'
            fence(metal ? wire : wood, point, step, height, seed, metal, range < 175, j === count - 1)
            kinds.fencePanels = (kinds.fencePanels || 0) + 1
          } else if (walk) {
            const paved = material === 'asphalt'
            const first = last !== n + j - 1
            if (first) close?.()
            close = path(paved ? trail : paving, point, step, width, paved, first)
            last = n + j
            paths.put(u + dx * step * 0.5, v + dz * step * 0.5, width * 0.5 + 0.2)
            kinds.pathSegments = (kinds.pathSegments || 0) + 1
          } else {
            hedge(foliage, sprays, point, step, width, height, key ^ (n + j))
            kinds.hedgeSegments = (kinds.hedgeSegments || 0) + 1
          }
          reserved.put(u + dx * step * 0.5, v + dz * step * 0.5, width * 0.5 + 0.72)
        }
      }
      n += count
    }
    close?.()
  }
  masonry.draw(group, 'concreteWall', true)
  wood.draw(group, 'stucco', true)
  wire.draw(group, 'aluminum', true)
  foliage.draw(group, 'solid', true)
  paving.draw(group, 'concrete')
  trail.draw(group, 'asphalt')
  return { trees, sprays, near: reserved.near }
}
