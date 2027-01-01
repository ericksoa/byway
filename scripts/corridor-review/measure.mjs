// Read the same two triangles per rectangular cell as terrainPatch. Sampling
// its output rather than another DEM includes road cuts and graded verges.
export function groundAt(position, x, z) {
  if (!position) return
  const n = Math.sqrt(position.count)
  if (!Number.isInteger(n) || n < 2) return
  const cell = (point, stride, value) => {
    if (value < point(0) || value > point(stride * (n - 1))) return
    let lo = 0,
      hi = n - 1
    while (hi - lo > 1) {
      const i = (lo + hi) >> 1
      if (point(i * stride) < value) lo = i
      else hi = i
    }
    const a = point(lo * stride)
    return [lo, (value - a) / (point(hi * stride) - a)]
  }
  const row = cell((i) => position.getZ(i), n, z),
    col = cell((i) => position.getX(i), 1, x)
  if (!row || !col) return
  const [i, u] = col,
    [j, v] = row,
    k = j * n + i
  const a = position.getY(k),
    b = position.getY(k + 1),
    c = position.getY(k + n),
    d = position.getY(k + n + 1)
  return u > v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u
}

export function stations(start, end, step, final) {
  if (![start, end, step].every(Number.isFinite) || step < 1 || end <= start)
    throw Error('Invalid station interval')
  const n = Math.ceil((end - start) / step)
  const rows = Array.from({ length: n }, (_, k) => ({
    at: start + k * step,
    save: k % 2 === 0 || k === n - 1,
  }))
  if (final) rows.push({ at: end, save: true })
  return rows
}

export function findings(row) {
  const flags = []
  if (!row.map || !row.roads) flags.push('missing-map')
  if (!row.elevation) flags.push('missing-elevation')
  if (!row.aerial) flags.push('missing-aerial')
  if (!row.way) flags.push('missing-road-tags')
  if (row.surface == null) flags.push('no-lane-under-camera')
  else if (Math.abs(row.surface) > 0.26) flags.push('lane-height')
  if (row.intrusion > 0.04 && !row.tunnel) flags.push('terrain-through-lane')
  if (row.stepUp > 0.26) flags.push('height-at-rebuild')
  if (row.sideStep > 0.55) flags.push('lateral-at-rebuild')
  if (row.turnStep > 3.5) flags.push('heading-at-rebuild')
  if (row.maxGrade > (row.freeway ? 0.1 : 0.28)) flags.push('grade')
  if (row.freeway && row.oneway && !row.opposite && !row.tunnel) flags.push('opposite-unmatched')
  return flags
}
