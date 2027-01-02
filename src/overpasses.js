// Both ways are in the source extract. Only draw a separate upper slab when
// travelling on the matched lower motorway. The profile of an upper trip
// is owned by the road renderer, including its traffic and lane markings.
import { Batch } from './batch.js'

// OSM can split a viaduct in the middle of the crossing at a merge or
// lane-count change. Only extend a blocked end when one actual bridge
// segment continues the same route on the same level from that endpoint.
function continuation(span, city, end, along, across, length) {
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05
  if (!span.id) return []
  const ways = city.bridgeWays?.length ? city.bridgeWays : city.roads
  const source = ways?.find(
    (r) =>
      r.id === span.id && r.bridge && near(r.line[0], span.line[0]) && near(r.line.at(-1), span.line[1]),
  )
  if (!source || (!source.name && !source.ref)) return []
  const choices = []
  for (const road of ways) {
    if (
      road.id === source.id ||
      !road.id ||
      !road.bridge ||
      road.layer !== source.layer ||
      road.class !== source.class ||
      road.name !== source.name ||
      road.ref !== source.ref ||
      road.oneway !== source.oneway ||
      road.line.length < 2 ||
      city.overpasses?.some((other) => other.id === road.id)
    )
      continue
    const endpoint = span.line[end]
    const forward = near(road.line[0], endpoint)
    const backward = near(road.line.at(-1), endpoint)
    if (forward === backward || (road.oneway && forward !== Boolean(end))) continue
    const line = forward ? road.line : road.line.toReversed()
    const knots = []
    let t = end ? length : 0,
      offset = 0
    for (const [x, z] of line.slice(1)) {
      const next = along({ x, z }),
        side = across({ x, z })
      const advance = (next - t) * (end ? 1 : -1)
      if (advance < 0.01 || Math.abs(side - offset) > advance * 0.36 || Math.abs(side) > 12) break
      knots.push([next, side])
      t = next
      offset = side
    }
    if (knots.length === line.length - 1) choices.push(knots)
  }
  return choices.length === 1 ? choices[0] : []
}

export function fitSpan(span, points, city, clearance) {
  const [[x, z], [u, v]] = span.line
  const len = Math.hypot(u - x, v - z)
  if (!(len >= 36 && len <= 255 && span.width >= 3 && span.width <= 32)) return
  const dx = (u - x) / len,
    dz = (v - z) / len,
    half = span.width / 2
  const along = (p) => (p.x - x) * dx + (p.z - z) * dz
  const across = (p) => (p.x - x) * dz - (p.z - z) * dx
  // Match the actual lower way within a few metres of the OSM intersection.
  const lower = points.find(
    (p) =>
      p.freeway &&
      !p.row?.tunnel &&
      !p.row?.bridge &&
      Math.abs(across(p)) < 3 &&
      Math.abs(p.dx * dx + p.dz * dz) > 0.55 &&
      span.crosses.some(([id, f]) => p.row?.id === id && Math.abs(along(p) - len * f) < 5),
  )
  if (!lower) return
  const knots = [
    [0, 0],
    [len, 0],
  ]
  for (const end of [0, 1]) {
    const [px, pz] = span.line[end]
    if (!clearance.point(px, pz, undefined, half + 1)) continue
    const path = continuation(span, city, end, along, across, len)
    if (!path.length) continue
    const terminal = path.at(-1)[0]
    if (end ? terminal - knots[0][0] > 255 : len - terminal > 255) continue
    if (end) knots.push(...path)
    else knots.unshift(...path.reverse())
  }
  const origin = knots[0][0],
    length = knots.at(-1)[0] - origin
  // Follow every continuation vertex in the original deck frame.
  const offset = (t) => {
    if (knots.length === 2) return 0
    let i = 1
    while (i < knots.length - 1 && knots[i][0] < t) i++
    const [a, lo] = knots[i - 1],
      [b, hi] = knots[i]
    return lo + ((hi - lo) * (t - a)) / (b - a)
  }
  const ground = (t) => city.ground(x + t * dx + offset(t) * dz, z + t * dz - offset(t) * dx)
  const a = ground(origin),
    b = ground(origin + length)
  const slope = Math.max(-0.065, Math.min(0.065, (b - a) / length))
  let start = (a + b - length * slope) / 2 + 0.25
  const lanes = [points, ...(points.opposite || []), ...(points.feeders || [])]
  for (const path of lanes)
    for (const p of path) {
      const t = along(p) - origin
      if (
        t < -p.half ||
        t > length + p.half ||
        Math.abs(across(p) - offset(t + origin)) > half + p.half + 1.5
      )
        continue
      // Maintain headroom over the full ribbon, including the uphill shoulder.
      start = Math.max(start, p.y + 7.55 - slope * t + Math.abs(slope) * p.half)
    }
  // Avoid suspended or implausibly tilted structures at multilevel junctions.
  if (!Number.isFinite(start) || Math.max(Math.abs(start - a), Math.abs(start + slope * length - b)) > 9)
    return
  const point = (t, w, h = 0) => {
    const s = t + origin,
      r = w + offset(s)
    return [x + s * dx + r * dz, start + slope * t + h, z + s * dz - r * dx]
  }
  const clear = (t, radius) => {
    const [a, , b] = point(t, 0)
    return !clearance.point(a, b, undefined, radius)
  }
  return { point, len: length, half, clear, cuts: knots.slice(1, -1).map(([t]) => t - origin) }
}

function slab(batch, point, left, right, base, top, tint) {
  const slice = (t) => [
    point(t, left, base),
    point(t, left, top),
    point(t, right, top),
    point(t, right, base),
  ]
  return (s, end, cuts = []) => {
    let a = slice(s)
    batch.quad(...a, 1, 0.5, tint)
    for (const e of [...cuts, end]) {
      const b = slice(e)
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        const shade = i === 3 ? 0.46 : i === 1 ? 1 : 0.86
        batch.quad(
          a[i],
          b[i],
          b[j],
          a[j],
          (e - s) / 4,
          (i % 2 ? right - left : top - base) / 4,
          tint.map((c) => c * shade),
        )
      }
      a = b
      s = e
    }
    batch.quad(...a.toReversed(), 1, 0.5, tint)
  }
}

export function overpasses(group, city, p, points, clearance, surface) {
  if (!city.overpasses?.length) return 0
  const concrete = new Batch(),
    asphalt = new Batch()
  let count = 0
  for (const span of city.overpasses) {
    if (Math.hypot(p.x - span.line[0][0], p.z - span.line[0][1]) > 650) continue
    const fit = fitSpan(span, points, city, clearance)
    if (!fit) continue
    const { point, len, half: w, clear, cuts } = fit
    const stone = [0.6, 0.58, 0.54]
    slab(concrete, point, -w, w, -0.41, -0.08, stone)(0, len, cuts)
    slab(asphalt, point, 0.32 - w, w - 0.32, -0.08, 0, [0.34, 0.34, 0.34])(0, len, cuts)
    slab(concrete, point, 0.67 - w, w - 0.67, -1.32, -0.4, [0.47, 0.45, 0.42])(0, len, cuts)
    for (const side of [-1, 1]) {
      const edge = side * (w - 0.17)
      slab(concrete, point, edge - 0.17, edge + 0.17, -0.09, 0.88, [0.74, 0.72, 0.66])(0, len, cuts)
      slab(concrete, point, edge - 0.21, edge + 0.21, 0.86, 0.95, [0.86, 0.83, 0.78])(0, len, cuts)
    }
    const intervals = Math.ceil(len / 29)
    for (let i = 0; i <= intervals; i++) {
      // Fit a flared concrete bent only where its entire footprint clears
      // every approach. Keep a wide median open if no safe placement exists.
      const end = i === 0 || i === intervals
      const t = (end ? [0] : [0, 3, -3, 6, -6])
        .map((k) => (len * i) / intervals + k)
        .find((k) => clear(k, end ? w + 1 : 3.5))
      if (t == null) continue
      const [x, y, z] = point(t, 0)
      const h = y - surface.ground(x, z)
      if (!(h > 1.25 && h < 25)) continue
      if (end) {
        // A coarse DEM can lose both embankments under a bridge. Carry
        // each wing wall out into the ground, tapering where it rejoins it.
        const sign = i === 0 ? -1 : 1
        const run = Math.min(36, 5 * h)
        const toe = (d, r) => {
          const [a, , b] = point(t + d * sign, r)
          return [a, surface.ground(a, b) - 0.34, b]
        }
        const edge = (d, r) => {
          const foot = toe(d, r),
            q = d / run
          return [foot[0], (y - 0.08) * (1 - q) + foot[1] * q, foot[2]]
        }
        slab(concrete, point, -w, w, -h - 1, -0.3, stone)(t - 0.65, t + 0.65)
        for (let d = 0; d < run; d += 2) {
          const k = Math.min(run, d + 2)
          if (!clear(t + sign * k, w + 1)) break
          for (const r of [-w, w]) {
            concrete.quad(toe(d, r), edge(d, r), edge(k, r), toe(k, r), h / 4, 0.5, stone)
          }
          asphalt.quad(edge(d, -w), edge(d, w), edge(k, w), edge(k, -w), w / 2, 0.5, [0.34, 0.34, 0.34])
        }
        continue
      }
      if (h < 3.6) continue
      const ring = (e, r) => {
        const l = point(t - r, -r, e),
          a = point(t - r, r, e),
          b = point(t + r, r, e),
          c = point(t + r, -r, e)
        return [l, a, b, c]
      }
      const base = ring(-h - 1, 0.86),
        shaft = ring(-3.2, 0.86),
        cap = ring(-1.8, 1.52)
      for (let j = 0; j < 4; j++) {
        const k = (j + 1) % 4
        concrete.quad(base[j], shaft[j], shaft[k], base[k], h / 4, 0.5, stone)
        concrete.quad(shaft[j], cap[j], cap[k], shaft[k], 0.5, 0.5, stone)
      }
      slab(
        concrete,
        point,
        Math.max(-3, w * -0.74),
        Math.min(3, w * 0.74),
        -1.83,
        -1.28,
        stone,
      )(t - 1.54, t + 1.54)
    }
    count++
  }
  concrete.draw(group, 'concreteWall', true)
  asphalt.draw(group, 'asphalt', true)
  return count
}
