// Driver positions on an eight metre grid anchored to the route. Overlap
// each 300 m capture by 90 m behind the start and 106 m ahead of the end.
// Browser rebuilds every 166 m fit inside the same interval.
const behind = 240
const ahead = 256
const far = { distance: Infinity, facing: Infinity }

export function frontageCorridor(points, center) {
  const path = points.filter((p) => p.d >= center.d - behind && p.d <= center.d + ahead && p.d % 8 === 0)
  if (path.length < 2) path.push(center)
  // Keep a fixed detail budget even near the origin or destination. A
  // radius r along a path of length L covers roughly pi*r*r + 2*L*r.
  // Reserve an extra quarter for dense commercial blocks along the street.
  const length = 1.25 * (behind + ahead)
  const scale = (r) => Math.sqrt(r * (r + (2 * length) / Math.PI))

  // Most skyline walls are well beyond the most distant detailed lobby.
  // Discard only edges wholly outside the expanded route bounds.
  const xs = path.map((p) => p.x),
    zs = path.map((p) => p.z)
  const left = Math.min(...xs) - 180,
    right = Math.max(...xs) + 180
  const top = Math.min(...zs) - 180,
    bottom = Math.max(...zs) + 180
  function distance(x, z) {
    if (x < left || x > right || z < top || z > bottom) return Infinity
    let closest = Infinity
    for (const p of path) {
      const dx = p.x - x,
        dz = p.z - z
      closest = Math.min(closest, dx * dx + dz * dz)
    }
    return scale(Math.sqrt(closest))
  }

  // Sample the nearest point on the full wall, including long corner lots.
  // Use the same viewpoint for the outward face and the glass recesses.
  function wall(a, e, nx, nz, width) {
    if (
      (a[0] < left && e[0] < left) ||
      (a[0] > right && e[0] > right) ||
      (a[1] < top && e[1] < top) ||
      (a[1] > bottom && e[1] > bottom)
    )
      return far
    const vx = (e[0] - a[0]) / width,
      vz = (e[1] - a[1]) / width
    let closest = Infinity,
      facing = Infinity
    for (const p of path) {
      const dx = a[0] - p.x,
        dz = a[1] - p.z
      const t = Math.max(0, Math.min(width, -dx * vx - dz * vz))
      const x = dx + vx * t,
        z = dz + vz * t
      const squared = x * x + z * z
      if (squared < closest) {
        closest = squared
        facing = dx * nx + dz * nz
      }
    }
    return { distance: scale(Math.sqrt(closest)), facing }
  }
  return { distance, wall }
}
