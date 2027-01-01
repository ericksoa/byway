// Clip to the entire camera corridor, not a test on the two remote endpoints
// of a map segment. Keep the result independent of which direction we drive.
export function clipLine(a, b, x, z, r) {
  let start = 0,
    end = 1
  for (const [delta, offset] of [
    [b[0] - a[0], x - a[0]],
    [b[1] - a[1], z - a[1]],
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (Math.abs(offset) > r) return
      continue
    }
    const s = (offset - r) / delta,
      t = (offset + r) / delta
    start = Math.max(start, Math.min(s, t))
    end = Math.min(end, Math.max(s, t))
    if (start >= end) return
  }
  const at = (f) => [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]
  return [at(start), at(end)]
}

export function roadIndex(roads, x, z, radius) {
  const bins = new Map(),
    id = (u, v) => Math.floor(u / 20) * 65536 + Math.floor(v / 20)
  for (const road of roads) {
    if (road.brunnel === 'tunnel' || road.path) continue
    for (let i = 1; i < road.line.length; i++) {
      const pair = clipLine(road.line[i - 1], road.line[i], x, z, radius)
      if (!pair) continue
      const [[u, v], [m, n]] = pair
      const len = Math.hypot(m - u, n - v)
      if (len < 0.05) continue
      const seg = { u, v, len, dx: (m - u) / len, dz: (n - v) / len, width: road.width || 6 }
      const count = Math.ceil(len / 12)
      for (let k = 0; k <= count; k++) {
        const key = id(u + ((m - u) * k) / count, v + ((n - v) * k) / count)
        if (!bins.has(key)) bins.set(key, new Set())
        bins.get(key).add(seg)
      }
    }
  }
  return (px, pz, dx, dz) => {
    const key = id(px, pz)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        for (const q of bins.get(key + i * 65536 + j) || []) {
          if (Math.abs(dx * q.dx + dz * q.dz) < 0.91) continue
          const t = Math.max(0, Math.min(q.len, (px - q.u) * q.dx + (pz - q.v) * q.dz))
          if (Math.hypot(px - q.u - t * q.dx, pz - q.v - t * q.dz) < Math.min(2, q.width * 0.35))
            return true
        }
      }
    return false
  }
}

// Keep the detailed catalog where it already has a line. An absent side
// street, alley or continuation can still be supplied by OpenMapTiles.
export function additionalRoads(known, nearby, x, z, reach = 1100) {
  const present = roadIndex(known, x, z, reach + 10),
    result = []
  for (const road of nearby) {
    if (road.brunnel === 'tunnel') continue
    let run
    for (let i = 1; i < road.line.length; i++) {
      const pair = clipLine(road.line[i - 1], road.line[i], x, z, reach)
      if (!pair) {
        run = null
        continue
      }
      const [[a, b], [c, d]] = pair
      const len = Math.hypot(c - a, d - b)
      if (len < 0.05) continue
      const dx = (c - a) / len,
        dz = (d - b) / len,
        parts = Math.ceil(len / 10)
      for (let j = 0; j < parts; j++) {
        const m = ((j + 0.5) * len) / parts
        if (!road.path && present(a + dx * m, b + dz * m, dx, dz)) {
          run = null
          continue
        }
        if (!run) {
          run = [[a + (dx * j * len) / parts, b + (dz * j * len) / parts]]
          result.push({ ...road, line: run })
        }
        run.push([a + (dx * (j + 1) * len) / parts, b + (dz * (j + 1) * len) / parts])
      }
    }
  }
  return result
}
