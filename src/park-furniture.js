import { Batch } from './batch.js'
import { box, hash, turn } from './peninsula-mesh.js'

// Site locations come from mapped nodes. The materials, orientation and
// standard-size fittings are reconstructions, not surveyed brand details.
export function parkFurniture(group, city, p, surface, clearance) {
  if (!surface || !city.parkItems?.length) return 0
  const boards = new Batch(),
    steel = new Batch()
  const cedar = [0.38, 0.225, 0.108],
    metal = [0.22, 0.246, 0.24]
  let count = 0
  for (const { id, x, z, kind } of city.parkItems) {
    if (Math.hypot(p.x - x, p.z - z) > 240) continue
    const y = surface.ground(x, z)
    const table = kind === 'picnic_table'
    if (
      !Number.isFinite(y) ||
      !surface.type(x, z) ||
      clearance.point(x, z, y, table ? 1.5 : 0.52, 1.7) ||
      surface.blocked(x, z, 0.22, false)
    )
      continue
    const a = turn * hash(Number(id.slice(1))),
      c = Math.cos(a),
      s = Math.sin(a)
    const P = (u, h, v) => [x + c * u - s * v, y + h, z + s * u + c * v]
    if (table) {
      if ([1, -1].some((k) => Math.abs(surface.ground(x + c * k, z + s * k) - y) > 0.25)) continue
      for (let i = -2; i <= 2; i++)
        box(boards, P, -0.94, 0.94, 0.73, 0.78, i * 0.154 + 0.074, i * 0.154 - 0.074, cedar)
      for (const k of [-1, 1]) {
        box(boards, P, -0.94, 0.94, 0.4, 0.455, 0.68 * k + 0.138, 0.68 * k - 0.138, cedar)
        const u = k * 0.64
        box(steel, P, u - 0.048, u + 0.048, 0.31, 0.4, 0.77, -0.77, metal)
        for (const l of [-1, 1])
          box(steel, P, u - 0.05, u + 0.05, -0.18, 0.73, 0.3 * l + 0.05, 0.3 * l - 0.05, metal)
      }
    } else {
      box(steel, P, -0.12, 0.12, -0.12, 0.88, 0.14, -0.14, metal)
      box(steel, P, -0.212, 0.212, 0.88, 0.96, 0.225, -0.225, [0.42, 0.51, 0.5])
      box(steel, P, -0.03, 0.03, 0.96, 1.04, 0.19, 0.13, metal)
    }
    count++
  }
  boards.draw(group, 'timber', true)
  steel.draw(group, 'trim', true)
  return count
}
