// Reviewed verge and tunnel observations. Only an actual OSM way match
// enables a road treatment. Neither a nearby street nor an itinerary
// name can select the tunnel or the one-sided W-beam on the descent.
import field from '../data/corridors/marin-field.json' with { type: 'json' }

import eureka from '../data/districts/eureka-verges.json' with { type: 'json' }
import strip from '../data/districts/breezewood-verges.json' with { type: 'json' }

const streets = new Set([...field.urbanTrunks, ...strip.urbanTrunks, ...eureka.urbanTrunks])
// A route reference on a divided city boulevard does not establish
// continuous freeway barriers. Keep the paired centerlines and curb returns.
export function surveyedBoulevard(row) {
  return row?.highway === 'trunk' && !row.bridge && !row.tunnel && streets.has(row.id)
}
const rural = new Set(field.countryRoads)
export function headlandShoulder(row) {
  return rural.has(row?.id) && row.highway === 'unclassified' && !row.tunnel && !row.bridge
}
export function tunnelSection(row) {
  if (row?.id === field.tunnel.way && row.tunnel && row.lanes === 1) return field.tunnel
}

const mapped = new Map()
for (const rail of field.rails)
  for (const id of rail.roads) {
    if (!mapped.has(id)) mapped.set(id, [])
    mapped.get(id).push(rail)
  }

// Intersect the vehicle cross-section with the nearest nearly parallel
// rail. Use the geographic side even on a reverse trip or a switchback.
export function railSurvey(project) {
  const local = new Map()
  return (p, side) => {
    const id = p.row?.id
    if (!mapped.has(id) || !project) return
    if (!local.has(id)) {
      const rows = mapped.get(id).flatMap((r) => {
        const line = r.line.map(([lon, lat]) => project(lat, lon))
        return line.slice(1).map(([u, v], i) => {
          const [x, z] = line[i]
          return { x, z, dx: u - x, dz: v - z, len: Math.hypot(u - x, v - z), id: r.id }
        })
      })
      local.set(id, rows)
    }
    let best
    for (const r of local.get(id)) {
      const x = r.x - p.x,
        z = r.z - p.z
      if (Math.abs(x) > r.len + 8 || Math.abs(z) > r.len + 8) continue
      const along = r.dx * p.dz - r.dz * p.dx
      if (r.len < 0.01 || Math.abs(along) < r.len * 0.78) continue
      const t = (z * p.dx - x * p.dz) / along
      if (t < 0 || t > 1) continue
      const across = side * ((x + r.dx * t) * p.dx + (z + r.dz * t) * p.dz)
      if (across < p.half - 0.55 || across > p.half + 1.9 || across >= (best?.across ?? Infinity))
        continue
      best = { id: r.id, across }
    }
    if (best) return { id: best.id, offset: side * Math.max(p.half + 0.12, best.across) }
  }
}

export function safetyRail(a, b, side, start, end, clear, rails, pos) {
  if (
    !start ||
    start.id !== end?.id ||
    Math.abs(start.offset - end.offset) > 1.25 ||
    !clear(a, start.offset, 0.13, 1.2) ||
    !clear(b, end.offset, 0.13, 1.2)
  )
    return false
  const section = [
    [0, 0.44, 0.38],
    [-0.06, 0.506, 0.63],
    [0, 0.585, 0.36],
    [-0.06, 0.665, 0.74],
    [0, 0.747, 0.83],
  ]
  const edge = (p, d, [r, h]) => pos(p, d + r * side, h)
  for (let i = 1; i < section.length; i++) {
    const lo = section[i - 1],
      hi = section[i],
      v = hi[2]
    rails.quad(
      edge(a, start.offset, lo),
      edge(a, start.offset, hi),
      edge(b, end.offset, hi),
      edge(b, end.offset, lo),
      0.12,
      0.8,
      [v, v * 0.99, v * 0.96],
    )
  }
  if (b.d % 4 === 0) {
    const d = end.offset + 0.05 * side
    const f = (r, h) => pos(b, d + side * r, h)
    rails.quad(f(0, -0.54), f(0.14, -0.54), f(0.14, 0.7), f(0, 0.7), 0.1, 0.5, [0.28, 0.25, 0.23])
  }
  return true
}

// The alternating lane and two bike shoulders share one vaulted bore.
// Study photos show a central light string. Metal renders the lamps with
// its own emitters. The web renderer gets the same row of luminous lenses.
export function vaultedBore({ a, b, section, structure, rails, curb, ink, quad, web }) {
  const { half, spring, rise, mount } = section
  const ring = [[-half, -0.18]]
  for (let i = 0; i <= 16; i++) {
    const t = (Math.PI * i) / 16
    ring.push([-half * Math.cos(t), spring + rise * Math.sin(t)])
  }
  ring.push([half, -0.18])
  const lamp = Math.cos((Math.PI * b.d) / 5)
  for (let i = 1; i < ring.length; i++) {
    const [x, y] = ring[i - 1],
      [u, v] = ring[i]
    const value = (0.33 + 0.025 * lamp) * (y < 0.25 ? 0.6 : 1)
    quad(
      a,
      b,
      structure,
      () => x,
      () => u,
      y,
      [value, value * 0.96, value * 0.86],
      v,
    )
  }
  for (const side of [-1, 1]) {
    quad(
      a,
      b,
      curb,
      (p) => p.half * side,
      () => half * side,
      -0.012,
      [0.16, 0.155, 0.145],
    )
    quad(
      a,
      b,
      ink,
      () => 1.68 * side,
      () => 1.78 * side,
      0.025,
      [2.25, 2.18, 1.98],
    )
    quad(
      a,
      b,
      rails,
      () => side * (half - 0.12),
      () => side * (half - 0.12),
      0.36,
      [0.21, 0.216, 0.2],
      0.49,
    )
  }
  if (b.d % 10 === 0) {
    quad(
      a,
      b,
      structure,
      () => -0.19,
      () => 0.19,
      mount + 0.064,
      [0.22, 0.21, 0.2],
    )
    if (web)
      quad(
        a,
        b,
        curb,
        () => -0.136,
        () => 0.136,
        mount,
        [11, 8.9, 6.1],
      )
  }
}
