import { Batch } from './batch.js'
import { parkingWidth } from './parking.js'

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const pathTone = [0.68, 0.655, 0.61],
  joint = [0.3, 0.29, 0.27]
const random = (seed, n) => (Math.imul(seed ^ (n * 374761393), 0x85ebca6b) >>> 0) / 4294967296

// Connect entrances to the existing street. Never change the road profile,
// extend a driveway to a freeway or route one through another building.
export function streetConnection(entry, road, surface, points, vehicle) {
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
  const edge = active ? p.half + parkingWidth(points.parking, p.d, side) + 2.5 : road.width / 2 + 0.1
  const length = distance - edge
  if (length < 1.15) return
  const endGround = surface.ground(x + dx * length, z + dz * length)
  const endY = active
    ? p.y + p.grade * ((centerX - p.x) * p.dz - (centerZ - p.z) * p.dx) + 0.15
    : endGround + 0.085
  if (!Number.isFinite(endY) || Math.abs(endY - entry.ground) > length * 0.27 + 0.22) return
  const half = vehicle ? width * 0.51 : 0.55
  const vertices = []
  const n = Math.max(2, Math.ceil(length / 1.15))
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      d = 0.57 + (length - 0.57) * u
    const ax = x + d * dx,
      az = z + d * dz
    const ramp = (vehicle ? entry.y : entry.ground - 0.03) * (1 - u) + endY * u
    const pair = []
    for (const offset of [-half, 0, half]) {
      const px = ax + dz * offset,
        pz = az - dx * offset
      if (!surface.type(px, pz) || (d > 1.45 && length - d > 0.3 && surface.blocked(px, pz, 0, false)))
        return
      const y = surface.ground(px, pz)
      if (!Number.isFinite(y) || Math.abs(y - ramp) > 1.35) return
      const q = surface.closest(px, pz)
      if (q && Math.hypot(q.x - px, q.z - pz) < q.half + 0.45) return
      if (offset) {
        // Sink the apron into the garden between its raised thresholds.
        const tie = Math.max(0, 1 - Math.min(d - 0.57, length - d) / 2.25)
        pair.push([px, Math.max(y + 0.048, y + 0.048 + (ramp - y - 0.048) * tie), pz])
      }
    }
    vertices.push(pair)
  }
  return { vertices, length, half, x, z, dx, dz }
}

function layPath(path, batch) {
  const { vertices, length } = path
  for (let i = 1; i < vertices.length; i++) {
    const [a, b] = vertices[i - 1],
      [c, d] = vertices[i]
    batch.quad(b, a, c, d, path.half * 1.05, length / vertices.length, pathTone)
    const low = ([x, y, z]) => [x, y - 0.72, z]
    for (const [u, v] of [
      [a, c],
      [b, d],
    ])
      batch.quad(low(u), u, v, low(v), 1, 1, joint)
    if (i % 3 === 0 && i < vertices.length - 1) {
      const lip = ([x, y, z], f) => [x + path.dx * f, y + 0.006, z + path.dz * f]
      batch.quad(lip(a, 0), lip(b, 0), lip(b, 0.017), lip(a, 0.017), 1, 1, joint)
    }
  }
}

// Yard trees supplement unmapped canopy. These are estimates anchored to
// each footprint. No occupants, ownership boundaries or parcel IDs are used.
export function addYards(group, lots, surface, points, x, z, clearance) {
  const concrete = new Batch(),
    trees = [],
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
    if (lot.kind !== 'house' || !lot.street || Math.hypot(x - lot.x, z - lot.z) > 255) continue
    for (const entry of [lot.door, lot.garage]) {
      if (!entry) continue
      const p = streetConnection(entry, lot.street.road, surface, points, entry === lot.garage)
      if (!p) continue
      paths.push(p)
      layPath(p, concrete)
    }
  }
  for (const lot of lots) {
    if (lot.kind !== 'house' || Math.hypot(x - lot.x, z - lot.z) > 280) continue
    const { outline, seed, style } = lot
    const local = surface.landscape.at(lot.x, lot.z, surface.ground(lot.x, lot.z))
    const size = style === 'pacific-northwest' ? 1.15 : 0.9
    if (local.density < 0.04) continue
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
  return { paths, trees, nearPath }
}
