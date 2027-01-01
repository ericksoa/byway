import { bulbConnection } from './turnaround.js'
import { Batch } from './batch.js'
import { parkingWidth } from './parking.js'

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const pathTone = [0.68, 0.655, 0.61],
  joint = [0.3, 0.29, 0.27]
const random = (seed, n) => (Math.imul(seed ^ (n * 374761393), 0x85ebca6b) >>> 0) / 4294967296

// Connect entrances to the existing street. Never change the road profile,
// extend a driveway to a freeway or route one through another building.
export function streetConnection(entry, road, surface, points, vehicle, clearance) {
  const { x, z, nx, nz, width } = entry
  let along = clamp((x - road.x) * road.dx + (z - road.z) * road.dz, 0, road.len)
  const centerX = road.x + road.dx * along,
    centerZ = road.z + road.dz * along
  let dx = centerX - x,
    dz = centerZ - z
  const distance = Math.hypot(dx, dz)
  if (!Number.isFinite(distance) || distance < 4 || distance > 32) return
  dx /= distance
  dz /= distance
  if (dx * nx + dz * nz < 0.68) return
  const p = surface.closest(centerX, centerZ)
  const active =
    p &&
    Math.hypot(p.x - centerX, p.z - centerZ) < 2.8 &&
    Math.abs(p.dz * road.dx - p.dx * road.dz) > 0.83
  if (
    active &&
    (p.freeway ||
      p.bay ||
      p.row?.bridge ||
      p.row?.tunnel ||
      p.paired ||
      p.row?.highway?.endsWith('_link'))
  )
    return
  const side = active ? Math.sign((x - p.x) * p.dx + (z - p.z) * p.dz) : 1
  // A service lane may have no walk or a short section of walk interrupted
  // by an alley mouth. Tuck the apron under any walk and stop outside the
  // occupied road. This avoids an unsupported, sidewalk-height end.
  const service = active && p.row?.highway === 'service'
  const edge = active
    ? p.half + parkingWidth(points.parking, p.d, side) + (service ? 0.68 : 2.5)
    : road.width / 2 + 0.1
  const half = vehicle ? width * 0.51 : 0.55
  const offsets = [-half, 0, half]
  // A centerline can continue far inside the wider pavement at a dead end.
  // Meet the back of the walk independently at both sides of the driveway.
  let cuts
  for (const rows of points.bulbs || []) {
    const hits = offsets.map((off) => bulbConnection(rows, x + dz * off, z - dx * off, dx, dz, distance))
    if (!hits.some(Boolean)) continue
    if (!hits.every((hit) => hit && hit.length >= 1.15)) return
    cuts = hits
    break
  }
  const length = cuts ? cuts[1].length : distance - edge
  if (length < 1.15) return
  const endGround = surface.ground(x + dx * length, z + dz * length)
  const endY = cuts
    ? cuts[1].y
    : active && !service
      ? p.y + p.grade * ((centerX - p.x) * p.dz - (centerZ - p.z) * p.dx) + 0.15
      : endGround + 0.085
  if (!Number.isFinite(endY) || Math.abs(endY - entry.ground) > length * 0.27 + 0.22) return
  const vertices = []
  // Blend the garage opening angle into the street angle. Preserve the exact
  // independent cuts at the outside of a cul-de-sac. Only flare an apron
  // where both sides clear the entire checked path to the walk.
  const flare = vehicle && !cuts ? Math.min(0.415, (length - 1.15) * 0.12) : 0
  const start = vehicle ? 0.792 : 0.57
  const n = Math.max(2, Math.ceil(length / 0.95))
  const samples = vehicle ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1]
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const pair = []
    for (const offset of samples) {
      const hit = cuts?.[Math.sign(offset) + 1]
      const end = hit ? length + (hit.length - length) * Math.abs(offset) : length
      const d = start + (end - start) * u
      const spread = half + flare * clamp(1 - (end - d) / 1.78, 0, 1)
      const endX = x + dx * end + dz * spread * offset
      const endZ = z + dz * end - dx * spread * offset
      const startX = x + nx * start + nz * half * offset
      const startZ = z + nz * start - nx * half * offset
      const px = startX + (endX - startX) * u
      const pz = startZ + (endZ - startZ) * u
      const curb = hit
        ? hit.y
        : active && !service
          ? endY + p.grade * ((endX - centerX) * p.dz - (endZ - centerZ) * p.dx)
          : surface.ground(endX, endZ) + 0.085
      const ramp = (vehicle ? entry.y - 0.012 : entry.ground - 0.03) * (1 - u) + curb * u
      if (surface.type(px, pz) <= 0 || (d > 1.45 && end - d > 0.3 && surface.blocked(px, pz, 0, false)))
        return
      const y = surface.ground(px, pz)
      if (!Number.isFinite(y + ramp) || Math.abs(y - ramp) > 1.35) return
      if (clearance?.point(px, pz, y, 0.5, 1.7)) return
      const q = surface.closest(px, pz)
      if (q && Math.hypot(q.x - px, q.z - pz) < q.half + 0.45) return
      if (Math.abs(offset) === 1) {
        const tie = service && !cuts ? 1 : Math.max(0, 1 - Math.min(d - start, end - d) / 2.25)
        pair.push([px, Math.max(y + 0.048, y + 0.048 + (ramp - y - 0.048) * tie), pz])
      }
    }
    vertices.push(pair)
  }
  // Join alley aprons to the actual shoulder segments. On a bend the
  // nearest sampled normal can miss the pavement edge by a metre.
  if (service && !cuts && !parkingWidth(points.parking, p.d, side)) {
    const mouth = vertices.at(-1)
    const joins = mouth.map(([x, , z]) => {
      const index = points.indexOf(p)
      for (let i = Math.max(1, index - 5); i < Math.min(points.length, index + 7); i++) {
        const a = points[i - 1],
          b = points[i]
        if (a.row?.highway !== 'service' || b.row?.highway !== 'service' || a.omitStroke) continue
        const ax = a.x + side * a.half * a.dx,
          az = a.z + side * a.half * a.dz
        const vx = b.x + side * b.half * b.dx - ax,
          vz = b.z + side * b.half * b.dz - az
        const det = dx * vz - dz * vx
        if (Math.abs(det) < 1e-6) continue
        const along = ((ax - x) * dz - (az - z) * dx) / det
        const reach = ((ax - x) * vz - (az - z) * vx) / det
        if (along >= 0 && along <= 1 && reach > 0 && reach < 1.8)
          return { reach, h: a.y + (b.y - a.y) * along - 0.023 }
      }
    })
    if (joins.every(Boolean)) {
      // Back the lip off a little more on the outside of a sharp bend.
      for (const margin of [0.035, 0.095, 0.18, 0.32]) {
        const lip = mouth.map(([x, , z], i) => {
          const { reach, h } = joins[i]
          const d = Math.max(0, reach - margin)
          return [x + d * dx, h, z + d * dz]
        })
        const [a, b] = lip
        const clear = samples.every((s) => {
          const t = (s + 1) / 2
          const u = a[0] + (b[0] - a[0]) * t,
            v = a[2] + (b[2] - a[2]) * t
          return surface.type(u, v) > 0 && !clearance?.point(u, v, a[1] + (b[1] - a[1]) * t, 0.015, 0.4)
        })
        if (clear) {
          vertices.push(lip)
          break
        }
      }
    }
  }
  return { vertices, length, half: half + flare, x, z, dx, dz, vehicle }
}

function layPath(path, batch, seed, surface) {
  const { vertices, length, vehicle } = path
  const slab = pathTone.map((c) => c * (0.84 + random(seed, 304) * 0.35))
  const span = length / (vertices.length - 1)
  const low = ([x, y, z]) => [x, y - 0.34, z]
  // A level garage meets a sloping sidewalk. Fold the outside of the slab
  // down to the sampled ground, with the whole return *inside* the checked
  // width. A tall, vertical face here looked like a black void on a hill.
  const rows = vertices.map((pair) => {
    const edges = pair.map(([x, y, z], k) => {
      const [u, , v] = pair[1 - k]
      const span = Math.hypot(u - x, v - z)
      const base = Math.min(y, surface.ground(x, z) + 0.026)
      const rise = y - base
      const inset = Math.min(span * 0.129, 0.395, rise * 1.08)
      const t = inset / (span || 1)
      return { inner: [x + (u - x) * t, y, z + (v - z) * t], outer: [x, base, z] }
    })
    return edges
  })
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = rows[i - 1].map((e) => e.inner),
      [c, d] = rows[i].map((e) => e.inner)
    // Match the world scale of the concrete scan and carry UVs through panel joints.
    const tone = slab.map((c) => c * (0.94 + random(seed, Math.floor((i - 1) / 3)) * 0.09))
    batch.quad(b, a, c, d, path.half / 3, span / 6, tone, 0, ((i - 1) * span) / 6)
    if (vehicle && path.half > 2) {
      const mid = (a, b, t) => [
        (a[0] + b[0]) / 2 + path.dz * t,
        (a[1] + b[1]) / 2 + 0.011,
        (a[2] + b[2]) / 2 - path.dx * t,
      ]
      batch.quad(mid(a, b, -0.013), mid(a, b, 0.013), mid(c, d, 0.013), mid(c, d, -0.013), 1, 1, joint)
    }
    for (const k of [0, 1]) {
      const u = rows[i - 1][k],
        v = rows[i][k]
      batch.quad(u.outer, u.inner, v.inner, v.outer, 0.085, span / 6, tone)
      batch.quad(low(u.outer), u.outer, v.outer, low(v.outer), 0.06, span / 6, tone)
    }
    if (i % (vehicle ? 3 : 2) === 0 && i < vertices.length - 1) {
      const lip = ([x, y, z], f) => [x + path.dx * f, y + 0.006, z + path.dz * f]
      batch.quad(lip(a, 0), lip(b, 0), lip(b, 0.017), lip(a, 0.017), 1, 1, joint)
    }
  }
  // Close the leading edge back to the sampled surface even at a break
  // in the sidewalk. Both ends of the slab can have different elevations.
  const [left, right] = rows.at(-1)
  const end = [left.outer, left.inner, right.inner, right.outer]
  for (let i = 1; i < end.length; i++) {
    const a = end[i - 1],
      b = end[i]
    const foot = ([x, , z]) => low([x, surface.ground(x, z), z])
    batch.quad(foot(a), a, b, foot(b), 0.08, Math.hypot(a[0] - b[0], a[2] - b[2]) / 6, slab)
  }
}

// The address wall determines winding. Side and rear plantings matter
// especially when a side street passes the back of a residential cul-de-sac.
function foundationShrubs(lot, surface, clearance, nearPath, size, sprays) {
  const { outline, street, seed } = lot
  const a = outline[street.edge],
    b = outline[(street.edge + 1) % outline.length]
  if (!a || !b) return
  const winding = Math.sign((b[1] - a[1]) * street.nx - (b[0] - a[0]) * street.nz)
  if (!winding) return
  for (let edge = 0; edge < outline.length; edge++) {
    const front = edge === street.edge
    if (!front && lot.style !== 'pacific-northwest') continue
    const [ax, az] = outline[edge],
      [bx, bz] = outline[(edge + 1) % outline.length]
    const length = Math.hypot(bx - ax, bz - az)
    if (length < 2.6) continue
    const nx = (winding * (bz - az)) / length,
      nz = (winding * (ax - bx)) / length
    const count = front ? Math.min(12, Math.floor(length / 1.16)) : Math.min(4, Math.ceil(length / 3.1))
    for (let i = 0; i < count; i++) {
      const index = i + edge * 47
      const s = random(seed, 431 + index)
      if (s < (front ? 0.25 : 0.44)) continue
      const t = (i + 0.5) / count
      const u = ax + (bx - ax) * t + nx * (1.76 + s * 0.55)
      const v = az + (bz - az) * t + nz * (1.76 + s * 0.55)
      const y = surface.ground(u, v)
      if (
        !Number.isFinite(y) ||
        surface.type(u, v) !== 4 ||
        surface.blocked(u, v, 0.84, false) ||
        nearPath(u, v, 0.85) ||
        clearance.point(u, v, y, 1, 1.5)
      )
        continue
      // Keep a clear approach even if the drive cannot reach the walk.
      if (
        [lot.door, lot.garage].some(
          (e) => e && e.edge === edge && Math.abs((u - e.x) * nz - (v - e.z) * nx) < e.width / 2 + 0.8,
        )
      )
        continue
      const q = surface.closest(u, v)
      if (q && Math.hypot(q.x - u, q.z - v) < q.half + 3.52) continue
      const h = (0.45 + random(seed, 621 + index) * 0.53) * size
      const tint = s < 0.49 ? [0.57, 0.79, 0.56] : [0.82, 0.94, 0.61]
      for (let k = 0; k < 8; k++) {
        const angle = 2.4 * k + s * 6.28,
          r = k / 8
        const tip = [
          u + 0.51 * r * Math.cos(angle),
          y + h * (1 - 0.36 * r),
          v + 0.51 * r * Math.sin(angle),
        ]
        sprays.push({
          foot: [u, y - 0.076, v],
          tip,
          angle: angle + Math.PI / 2,
          size: 0.64 + s * 0.26,
          tint,
        })
      }
    }
  }
}

// Yard trees supplement unmapped canopy. These are estimates anchored to
// each footprint. No occupants, ownership boundaries or parcel IDs are used.
export function addYards(group, lots, surface, points, x, z, clearance) {
  const concrete = new Batch(),
    trees = [],
    sprays = [],
    paths = []
  const nearPath = (u, v, margin) =>
    paths.some((p) => {
      const a = u - p.x,
        b = v - p.z
      return (
        Math.abs(a * p.dz - b * p.dx) < p.half + margin &&
        a * p.dx + b * p.dz >= -margin &&
        a * p.dx + b * p.dz < p.length + margin
      )
    })
  for (const lot of lots) {
    if (!lot.street || Math.hypot(x - lot.x, z - lot.z) > 255) continue
    if (lot.kind !== 'house' && !(lot.kind === 'terrace' && lot.style === 'san-francisco')) continue
    for (const entry of [lot.door, lot.garage]) {
      if (!entry) continue
      const p = streetConnection(
        entry,
        lot.street.road,
        surface,
        points,
        entry === lot.garage,
        clearance,
      )
      if (!p) continue
      paths.push(p)
      layPath(p, concrete, lot.seed, surface)
    }
  }
  for (const lot of lots) {
    if (lot.kind !== 'house' || Math.hypot(x - lot.x, z - lot.z) > 280) continue
    const { outline, seed, style } = lot
    const local = surface.landscape.at(lot.x, lot.z, surface.ground(lot.x, lot.z))
    const size = style === 'pacific-northwest' ? 1.15 : 0.9
    if (local.density < 0.04) continue
    if (lot.street && style !== 'arid' && Math.hypot(x - lot.x, z - lot.z) < 138)
      foundationShrubs(lot, surface, clearance, nearPath, size, sprays)
    const hits = style === 'arid' ? 1 : style === 'pacific-northwest' ? 7 : 4
    for (let i = 0; i < hits; i++) {
      const a = outline[Math.floor(random(seed, 7 + i) * outline.length)]
      const angle = random(seed, 121 + i) * 2 * Math.PI
      const u = a[0] + Math.cos(angle) * 4.15,
        v = a[1] + Math.sin(angle) * 4.15
      if (surface.type(u, v) !== 4 || surface.blocked(u, v, 1.08, false) || nearPath(u, v, 1)) continue
      const q = surface.closest(u, v)
      if (q && Math.hypot(q.x - u, q.z - v) < q.half + 4.2) continue
      if (clearance.point(u, v, surface.ground(u, v), 1.8, 14)) continue
      const h = Math.min(local.height * 0.8, (5 + random(seed, 16 + i) * 8) * size)
      trees.push({
        u,
        v,
        height: h,
        seed: random(seed, 30 + i),
        dry: local.dry,
        pine: local.pine * 0.61,
      })
    }
  }
  concrete.draw(group, 'concrete', true)
  return { paths, trees, sprays, nearPath }
}
