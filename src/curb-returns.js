// Draw the same cross-section on both carriageways. Stations and setbacks
// are metres. The turn stays wholly inside the already-cleared footway.
const width = 2.65,
  radius = 2.54,
  bevel = 0.024,
  lip = 0.218
const grey = (n) => [n, n, n]
const mix = (a, b, t) => a + (b - a) * t
const bands = [1, 0.034, lip - bevel, width - lip, 1]
const tones = [0.37, 0.54, 0.94, 0.74, 0.31].map(grey)

export function footway(
  run,
  side,
  { first, last, walk, curb, pavement, asphaltInfo, curbHeight, apronGrade },
) {
  const start = run[0].a.d,
    end = run.at(-1).b.d
  if (end - start < 7 && start > first && end < last) return
  const r = end - start < 0.5 ? 0 : Math.min(radius, (end - start) * 0.45)
  const lo = start + (start > first ? r : 0),
    hi = end - (end < last ? r : 0)
  // Interpolate the actual pavement edge including parking tapers. Do not
  // re-sample the OSRM spline or a DEM underneath the street at a corner.
  function frame({ a, b, edge, backA = 0, backB = 0 }, d) {
    const t = (d - a.d) / (b.d - a.d),
      offsetA = edge(a),
      offsetB = edge(b)
    const x = mix(a.x + a.dx * offsetA, b.x + b.dx * offsetB, t)
    const z = mix(a.z + a.dz * offsetA, b.z + b.dz * offsetB, t)
    const dx = side * mix(a.dx, b.dx, t),
      dz = side * mix(a.dz, b.dz, t)
    const y = mix(a.y, b.y, t)
    const extra = mix(backA, backB, t)
    return (w, h) => {
      const offset = w === width ? w + extra : w
      return [x + offset * dx, y + h, z + offset * dz]
    }
  }
  function section(point, h, back = h) {
    return [
      point(0, -0.85),
      point(0, h - bevel),
      point(bevel, h),
      point(lip, h),
      point(width, back),
      point(width, -0.85),
    ]
  }
  function connect(a, b, length, sign = 1, cap = false) {
    if (sign * side < 0) [a, b] = [b, a]
    for (let i = 0; i < (cap ? 3 : 5); i++) {
      const batch = i === 2 || i === 3 ? walk : curb
      batch.quad(a[i], a[i + 1], b[i + 1], b[i], bands[i] / 6, length / 6, tones[i])
    }
  }
  function turn(at, sign) {
    const frameAt = (s) => {
      const d = at + sign * s
      const seg = run.find(({ b }) => b.d >= d) || run.at(-1)
      return frame(seg, d)
    }
    // The first/last station of a streamed window is not a junction.
    if ((sign > 0 ? lo === start : hi === end) || r <= lip) {
      const p = frameAt(0),
        h = curbHeight(at)
      curb.quad(
        p(0, h - bevel),
        p(width, 0.143),
        p(width, -0.85),
        p(0, -0.85),
        width / 6,
        1 / 6,
        grey(0.4),
      )
      return
    }
    // Match the elevation at the side street. Preserve a small lip and
    // ease back to the main walk without opening a crack below the turn.
    const drop = apronGrade(at, side, frameAt(0)(width, 0))
    const tip = Math.min(curbHeight(at), 0.052 + drop)
    const endSection = section((k, h) => frameAt(Math.min(k, lip))(width, h), tip)
    let previous, base, previousAngle, tipPoint
    // Include the exact road vertices in the apron, even on a tight bend.
    const angles = new Set(Array.from({ length: 11 }, (_, i) => (i * Math.PI) / 20))
    for (const { b } of run) {
      const d = sign * (b.d - at)
      if (d > 0 && d < r) angles.add(Math.acos(1 - d / r))
    }
    for (const theta of [...angles].sort((a, b) => a - b)) {
      const c = Math.cos(theta),
        s = Math.sin(theta)
      const along = (k) => r - (r - k) * c
      const back = tip + (0.143 - tip) * s * s
      const h = Math.min(curbHeight(at + sign * along(0)), back)
      const point = (k, lift) =>
        frameAt(along(Math.min(k, lip)))(k === width ? width : r - (r - k) * s, lift)
      const current = section(point, h, back)
      // Only the newly exposed corner receives asphalt. Its own attributes
      // keep the gutter and tyre-wear shader off the side-street connection.
      const p = frameAt(along(0))
      const next = [p(0, -0.004), p(r * (1 - s), -0.004 + drop * (1 - s))]
      if (!previous) {
        tipPoint = next[1]
        connect(endSection, current, width - r, sign, true)
        curb.quad(endSection[0], endSection[1], endSection[2], endSection[3], 1, 1, grey(0.4))
        curb.quad(endSection[0], endSection[3], current[4], current[5], 1, 1, grey(0.4))
      } else {
        connect(previous, current, r * (theta - previousAngle), sign)
        pavement.quad(base[0], base[1], next[1], next[0], r / 6, r / 6, grey(0.42))
        for (let j = 0; j < 6; j++) asphaltInfo.push(0, 0, 0, 0)
      }
      previousAngle = theta
      previous = current
      base = next
    }
    return tipPoint
  }
  const entry = turn(start, 1)
  const exit = turn(end, -1)
  for (const seg of run) {
    const from = Math.max(seg.a.d, lo),
      to = Math.min(seg.b.d, hi)
    if (to - from < 1e-6) continue
    const startFace = section(frame(seg, from), curbHeight(from), 0.143)
    const endFace = section(frame(seg, to), curbHeight(to), 0.143)
    connect(startFace, endFace, to - from)
  }
  return { lo, hi, entry, exit }
}
