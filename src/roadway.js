import { addLights } from './lighting.js'
const grey = (n) => [n, n, n]
export const pos = (p, w, y = 0) => [p.x + p.dx * w, p.y + y, p.z + p.dz * w]

// The renderer and building-clearance pass must use identical stations.
export function roadPoints(track, sample, d) {
  return track.stations(d - 315, d + 890, 2).map(sample)
}

// Index the occupied pavement, not the entire block. At tight turns the
// inside edge can meet an adjacent segment farther along the route. Check
// vertical clearance too, especially where ramps pass under another deck.
export function shoulderClearance(points) {
  const cells = new Map(),
    cell = (v) => Math.floor(v / 16),
    key = (x, z) => x * 65536 + z
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    const width = Math.max(a.half, b.half) + 1
    const x0 = cell(Math.min(a.x, b.x) - width),
      x1 = cell(Math.max(a.x, b.x) + width)
    const z0 = cell(Math.min(a.z, b.z) - width),
      z1 = cell(Math.max(a.z, b.z) + width)
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const id = key(x, z)
        if (!cells.has(id)) cells.set(id, [])
        cells.get(id).push(i)
      }
  }
  return (p, offset, radius = 0, height = 1) => {
    const x = p.x + p.dx * offset,
      z = p.z + p.dz * offset
    const candidates = cells.get(key(cell(x), cell(z)))
    if (!candidates) return true
    for (const i of candidates) {
      const a = points[i - 1],
        b = points[i]
      const dx = b.x - a.x,
        dz = b.z - a.z
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
      const dy = a.y + (b.y - a.y) * t - p.y
      if (dy > height + 1 || dy < -3) continue
      // Quantized approach bends can put the next turn less than two
      // meters away. Only exempt the immediate edge's numerical tolerance.
      const local = Math.abs(a.d + (b.d - a.d) * t - p.d) < 2
      const width = a.half + t * (b.half - a.half) + radius - (local ? 0.08 : 0)
      if ((a.x + t * dx - x) ** 2 + (a.z + t * dz - z) ** 2 < width * width) return false
    }
    return true
  }
}

// Faded stretches remain fixed on the road when a neighborhood is rebuilt.
function wear(d) {
  return 0.87 + 0.07 * Math.sin(d * 0.37) + 0.045 * Math.cos(d * 2.21) + 0.03 * Math.sin(d * 0.019)
}
function marker(batch, p, offset, yellow) {
  const shell = yellow ? [1, 0.64, 0.12] : [0.92, 0.91, 0.84]
  const lens = yellow ? [3.9, 2.25, 0.31] : [3.3, 3.3, 3.15]
  function point(x, f, y) {
    const w = offset + x
    return [p.x + p.dx * w + p.dz * f, p.y + f * p.grade + y, p.z + p.dz * w - p.dx * f]
  }
  // Low trapezoid, with a beveled reflector facing each approach.
  const a = point(-0.057, -0.055, 0.012),
    b = point(0.057, -0.055, 0.012)
  const c = point(0.057, 0.055, 0.012),
    d = point(-0.057, 0.055, 0.012)
  const e = point(-0.043, -0.027, 0.039),
    f = point(0.043, -0.027, 0.039)
  const g = point(0.043, 0.027, 0.039),
    h = point(-0.043, 0.027, 0.039)
  batch.quad(e, f, g, h, 1, 1, shell)
  batch.quad(a, b, f, e, 1, 1, lens)
  batch.quad(b, c, g, f, 1, 1, shell)
  batch.quad(c, d, h, g, 1, 1, lens)
  batch.quad(d, a, e, h, 1, 1, shell)
}

export function roadRibbon({ Batch, group, track, sample, signs, d, materials, city, route }) {
  const { asphalt, paint, solid, trim, concrete } = materials
  const pavement = new Batch(),
    ink = new Batch(),
    rails = new Batch(),
    curb = new Batch(),
    walk = new Batch(),
    structure = new Batch()
  const lights = []
  const us =
    /United States|, (?:WA|CA)$/.test(route.from.detail + ' ' + route.from.name) ||
    city?.id?.startsWith('us/')
  const points = roadPoints(track, sample, d)
  const clear = shoulderClearance(points)
  signs.draw(d, sample(d).half)
  // Use the actual offset and station at BOTH ends of each band. A constant
  // quad width reset the asphalt UVs at every join through a lane taper.
  function quad(a, b, batch, near, far, h, tone, high = h) {
    const al = near(a),
      ar = far(a),
      bl = near(b),
      br = far(b)
    const p = pos(a, al, h),
      q = pos(a, ar, high),
      r = pos(b, br, high),
      s = pos(b, bl, h)
    const ca = batch === ink ? tone.map((c) => c * wear(a.d)) : tone
    const cb = batch === ink ? tone.map((c) => c * wear(b.d)) : tone
    // On a vertical curb use height as the other UV axis.
    const v = ar === al && br === bl ? high - h : 0
    batch.vertex(p, al / 6, a.d / 6, ca)
    batch.vertex(q, (ar + v) / 6, a.d / 6, ca)
    batch.vertex(r, (br + v) / 6, b.d / 6, cb)
    batch.vertex(r, (br + v) / 6, b.d / 6, cb)
    batch.vertex(s, bl / 6, b.d / 6, cb)
    batch.vertex(p, al / 6, a.d / 6, ca)
  }
  const left = (p) => -p.half,
    right = (p) => p.half
  const yellow = [2.4, 1.29, 0.11],
    white = grey(2.58)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    if (b.d - a.d < 0.00001) continue
    const strip = (batch, near, far, h, color, high) => quad(a, b, batch, near, far, h, color, high)
    const bay = b.bay,
      row = b.row
    const bridge = bay || row?.bridge || (city && b.y - city.ground(b.x, b.z) > 2.25)
    const junction = signs.junction((a.d + b.d) / 2) && !bay
    const hasRail = b.freeway || bridge || row?.highway?.endsWith('_link')
    const street = city && !b.freeway && !hasRail && (!city.tiled || city.buildings.length > 15)
    const tunnel = row?.tunnel && !bay
    strip(pavement, left, right, 0, grey(row?.surface === 'concrete' ? 0.58 : 0.35))
    if (bridge && !bay) {
      strip(structure, left, right, -0.72, grey(0.18))
      if (b.d % 36 === 0) {
        structure.quad(
          pos(b, -1.3, -b.y - 2),
          pos(b, 1.3, -b.y - 2),
          pos(b, 1.3, -0.7),
          pos(b, -1.3, -0.7),
          1,
          1,
          grey(0.21),
        )
      }
    }
    if (tunnel) strip(structure, left, right, 6.2, grey(0.14))
    if (junction) {
      if (i > 1 && !signs.junction((points[i - 2].d + a.d) / 2)) {
        const start = (p) => (p.oneway || p.left ? -p.half + 0.35 : p.divider)
        const stop = (p) => (p.oneway || !p.left ? p.half - 0.35 : p.divider)
        const end = sample(Math.min(a.d + 0.35, b.d))
        quad(a, end, ink, start, stop, 0.026, grey(2.9), 0.026)
      }
      continue
    }
    // Index stripes relative to the driver's lane rather than always
    // recounting from the left edge. At a merge the surviving lane lines
    // stay connected and the extra stripe ends as the shoulder closes.
    const dashed = Math.floor(a.d / 4) % 3 === 0
    const raised = us && b.lanes > 1 && b.d % 12 === 8
    const usable = (p) => p.half - 0.58
    const median =
      !b.oneway && b.lanes > 1 && Math.abs(a.divider) < usable(a) && Math.abs(b.divider) < usable(b)
    if (median) {
      if (us) {
        for (const s of [-1, 1])
          strip(
            ink,
            (p) => p.divider + s * 0.06,
            (p) => p.divider + s * 0.18,
            0.022,
            yellow,
          )
        if (raised) marker(curb, b, b.divider, true)
      } else if (Math.floor(a.d / 4) % 2 === 0)
        strip(
          ink,
          (p) => p.divider - 0.07,
          (p) => p.divider + 0.07,
          0.022,
          white,
        )
    }
    if (dashed || raised) {
      const count = Math.ceil(b.half / b.lane) + 1
      for (let lane = -count; lane < count; lane++) {
        if (median && lane === (b.left ? 0 : -1)) continue
        const offset = (p) => p.offset + (lane + 0.5) * p.lane
        if (Math.abs(offset(a)) >= usable(a) || Math.abs(offset(b)) >= usable(b)) continue
        if (dashed)
          strip(
            ink,
            (p) => offset(p) - 0.066,
            (p) => offset(p) + 0.066,
            0.02,
            white,
          )
        if (raised) marker(curb, b, offset(b), false)
      }
    }
    for (const side of [-1, 1]) {
      const edge = (p) => side * p.half
      const line = (n) => (p) => edge(p) + n * side
      if (hasRail || b.lanes > 1)
        strip(ink, line(-0.26), line(-0.125), 0.019, b.oneway && side < 0 && us ? yellow : white)
      if (bay) continue
      if (tunnel) {
        strip(structure, edge, edge, -0.2, grey(0.26), 6.25)
        continue
      }
      if (!clear(a, edge(a)) || !clear(b, edge(b))) continue
      if (hasRail) {
        strip(rails, edge, edge, 0.38, grey(0.4), 0.68)
        strip(rails, edge, line(0.14), 0.68, grey(0.65))
        if (bridge) strip(structure, edge, edge, -0.73, grey(0.29), 0.38)
        if (b.d % 4 === 0)
          curb.quad(
            pos(b, edge(b), 0),
            pos(b, edge(b) + 0.13 * side, 0),
            pos(b, edge(b) + 0.13 * side, 0.68),
            pos(b, edge(b), 0.68),
            1,
            1,
            grey(0.2),
          )
      } else if (street) {
        if (!clear(a, line(2.65)(a)) || !clear(b, line(2.65)(b))) continue
        strip(curb, edge, line(0.18), 0, grey(0.21), 0.14)
        strip(walk, line(0.18), line(2.65), 0.14, grey(0.79))
        strip(curb, line(2.65), line(2.65), 0.14, grey(0.31), -0.85)
      } else strip(walk, edge, line(0.58), 0, grey(0.41), -0.25)
      if (
        (street || b.freeway) &&
        b.d % 38 === 0 &&
        (b.half >= 4 || side === 1) &&
        clear(b, edge(b) + 0.62 * side, 0.26, 8)
      ) {
        const [x, y, z] = pos(b, edge(b) + 0.62 * side)
        lights.push({ x, y, z, dx: b.dx, dz: b.dz, side, grade: b.grade })
      }
    }
  }
  rails.draw(group, trim, true)
  walk.draw(group, concrete)
  curb.draw(group, solid, true)
  structure.draw(group, concrete, true)
  pavement.draw(group, asphalt)
  ink.draw(group, paint)
  return { points, lights: addLights(group, lights) }
}
