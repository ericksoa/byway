import { rampGeometry } from './ramps.js'
import { Float32BufferAttribute } from 'three'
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

// The OpenCities and vector tile street layers provide junction arms even
// where the route only traverses one of them. Cache line bearings per city.
const roadNodes = new WeakMap()
function armLookup(city) {
  if (!city?.roads) return
  if (roadNodes.has(city)) return roadNodes.get(city)
  const grid = new Map()
  const key = (x, z) => Math.floor(x / 8) * 65536 + Math.floor(z / 8)
  for (const road of city.roads) {
    if (road.brunnel || road.width < 2.5) continue
    for (let i = 0; i < road.line.length; i++) {
      const [x, z] = road.line[i],
        k = key(x, z)
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push({ road, i })
    }
  }
  const arms = (p) => {
    const list = [],
      center = key(p.x, p.z)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const bucket = grid.get(center + i * 65536 + j)
        if (!bucket) continue
        for (const { road, i: k } of bucket) {
          const [x, z] = road.line[k]
          if (Math.hypot(p.x - x, p.z - z) > 1.7) continue
          for (const end of [road.line[k - 1], road.line[k + 1]]) {
            if (!end) continue
            const dx = end[0] - x,
              dz = end[1] - z,
              len = Math.hypot(dx, dz)
            if (len < 0.25) continue
            const right = (dx * p.dx + dz * p.dz) / len
            if (Math.abs(right) < 0.61) continue
            const side = Math.sign(right)
            if (list.some((a) => a.side === side)) continue
            list.push({ side, x: dx / len, z: dz / len, half: Math.min(9, (+road.width || 6) / 2) })
          }
        }
      }
    return list
  }
  roadNodes.set(city, arms)
  return arms
}

// Slope the paint along the roadbed. A supplied crossing bearing gives
// the angle of a skew crossing; the fallback is perpendicular to traffic.
export function crossingLayout(event, p) {
  const angle = (event.bearing * Math.PI) / 180
  const skew = Number.isFinite(angle)
    ? Math.max(-0.68, Math.min(0.68, Math.tan(p.dir + Math.PI / 2 - angle)))
    : 0
  const half = Math.min(4.5, (event.width || 3.15) * 0.5)
  const stripeCount = Math.max(
    2,
    Math.round(((p.half - 0.4) * 2) / (event.pattern === 'zebra:paired' ? 1.35 : 0.91)),
  )
  return { at: event.at, pattern: event.pattern, skew, half, stripeCount }
}

export function roadRibbon({
  Batch,
  group,
  track,
  sample,
  signs,
  events,
  project,
  extra,
  d,
  materials,
  city,
  route,
}) {
  const { asphalt, paint, solid, trim, concrete } = materials
  const pavement = new Batch(),
    ink = new Batch(),
    rails = new Batch(),
    curb = new Batch(),
    walk = new Batch(),
    structure = new Batch()
  const lights = [],
    asphaltInfo = [],
    paintInfo = []
  function attributes(batch, a, b, sideCond) {
    const array = batch === ink ? paintInfo : asphaltInfo
    const v = (p, x) => array.push(p.half, p.offset, p.lane, batch === ink ? x : sideCond)
    v(a, -1)
    v(a, 1)
    v(b, 1)
    v(b, 1)
    v(b, -1)
    v(a, -1)
  }
  const us =
    /United States|, (?:WA|CA)$/.test(route.from.detail + ' ' + route.from.name) ||
    city?.id?.startsWith('us/')
  const points = roadPoints(track, sample, d)
  const clear = shoulderClearance(points)
  signs.draw(d, sample(d).half)
  // Use the actual offset and station at BOTH ends of each band. A constant
  // quad width reset the asphalt UVs at every join through a lane taper.
  function quad(a, b, batch, near, far, h, tone, high = h, kind = 0, h2 = h, high2 = high) {
    if (batch === pavement || batch === ink) attributes(batch, a, b, kind)
    const al = near(a),
      ar = far(a),
      bl = near(b),
      br = far(b)
    const p = pos(a, al, h),
      q = pos(a, ar, high),
      r = pos(b, br, high2),
      s = pos(b, bl, h2)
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
  const openRamp = rampGeometry({
    events,
    project,
    sample,
    city,
    extra,
    d,
    pavement,
    ink,
    asphaltInfo,
    paintInfo,
  })
  const first = points[0]?.d || 0,
    last = points.at(-1)?.d || 0
  const crossings = (signs.crossingPaint?.(first, last) || []).map((e) =>
    crossingLayout(e, sample(e.at)),
  )
  const junctions = signs.junctions?.(first, last) || []
  const controls = junctions.filter((e) => e.type === 'signal' || e.type === 'stop')
  const arms = armLookup(city)
  const junctionWindows = []
  for (const event of junctions) {
    if (junctionWindows.some((w) => Math.abs(w.at - event.at) < 1.5)) continue
    const p = sample(event.at)
    if (p.row?.highway === 'motorway' || p.bay || p.row?.bridge || p.row?.tunnel) continue
    const sides = arms?.(p) || []
    let extent = event.type === 'signal' ? 7 : 0
    for (const arm of sides) {
      extent = Math.max(extent, arm.half + 1.15)
      // This short grade transition meets the independently batched side
      // street just beyond the sidewalk. Never raise a lip onto the route.
      const length = p.half + 3.2
      function corner(dist, offset) {
        const x = p.x + dist * arm.x - offset * arm.z,
          z = p.z + dist * arm.z + offset * arm.x
        const y = city.ground(x, z) - 0.14
        return [
          x,
          Math.min(
            p.y - 0.024 + (x - p.x) * p.dz * p.grade - (z - p.z) * p.dx * p.grade,
            dist < 1 ? p.y - 0.084 : y + 0.012,
          ),
          z,
        ]
      }
      // The shared asphalt shader recognizes a zero cross section as
      // the unpainted mouth of a lateral street.
      pavement.quad(
        corner(0, -arm.half),
        corner(0, arm.half),
        corner(length, arm.half),
        corner(length, -arm.half),
        arm.half / 3,
        length / 6,
        grey(0.46),
      )
      for (let i = 0; i < 6; i++) asphaltInfo.push(0, 0, 0, 0)
    }
    if (extent) junctionWindows.push({ at: event.at, extent })
  }

  // Coordinates local to the crossing, in meters. The local road frame is
  // used only for the paint, never to smooth the mapped asphalt centerline.
  for (const c of crossings) {
    const p = sample(c.at)
    if (p.bay || p.row?.highway === 'motorway') continue
    const margin = Math.max(0.38, p.half * 0.07)
    const edge = p.half - margin
    const corner = (x, y) => {
      const s = Math.min(last, Math.max(first, p.d + y + c.skew * x))
      // Interpolate on the same pairs of vertices as the asphalt. On a
      // tight curve the ideal centerline can be above or below its triangles.
      let i = 0,
        j = points.length - 1
      while (j - i > 1) {
        const mid = (j + i) >> 1
        if (points[mid].d <= s) i = mid
        else j = mid
      }
      const a = points[i],
        b = points[j],
        t = (s - a.d) / (b.d - a.d || 1)
      const blend = (k) => a[k] + t * (b[k] - a[k])
      const q = {
        x: blend('x'),
        y: blend('y'),
        z: blend('z'),
        dx: blend('dx'),
        dz: blend('dz'),
        lane: blend('lane'),
        offset: blend('offset'),
        half: blend('half'),
      }
      const w = (x * q.half) / p.half
      const point = pos(q, w, 0.028)
      return { s, w, q, point }
    }
    function mark(x0, x1, y0, y1) {
      const a = corner(x0, y0),
        b = corner(x1, y0),
        f = corner(x1, y1),
        g = corner(x0, y1)
      const put = (m, edge) => {
        ink.vertex(m.point, m.w / 6, m.s / 6, white)
        paintInfo.push(m.q.half, m.q.offset, m.q.lane, edge)
      }
      put(a, -1)
      put(b, 1)
      put(f, 1)
      put(f, 1)
      put(g, -1)
      put(a, -1)
    }
    const lines = c.pattern === 'lines' || c.pattern === 'ladder'
    if (lines)
      for (const end of [-c.half, c.half]) {
        // Divide long transverse stripes into spans no larger than a lane.
        const n = Math.ceil(p.half)
        for (let i = 0; i < n; i++)
          mark(edge * ((2 * i) / n - 1), edge * ((2 * (i + 1)) / n - 1), end - 0.101, end + 0.101)
      }
    if (c.pattern === 'lines') continue
    const n = c.stripeCount,
      step = (edge * 2) / n
    const y = c.half - (lines ? 0.11 : 0)
    for (let i = 0; i < n; i++) {
      const x = -edge + (i + 0.5) * step
      if (c.pattern === 'zebra:paired') {
        for (const dx of [-0.205, 0.205]) mark(x + dx - 0.117, x + dx + 0.117, -y, y)
      } else mark(x - step * 0.253, x + step * 0.253, -y, y)
    }
  }

  // Smooth the curb into each verified crossing. Both neighboring strips
  // share the exact height at a joint, including on sloping streets.
  function curbHeight(at) {
    let h = 0.143
    for (const w of crossings) {
      const dist = Math.abs(at - w.at) - w.half
      h = Math.min(h, 0.025 + 0.118 * Math.max(0, Math.min(1, dist / 1.75)))
    }
    return h
  }

  const stops = []
  for (const event of controls) {
    const crossing = crossings.findLast((e) => e.at < event.at && e.at > event.at - 18)
    const at = crossing
      ? crossing.at - crossing.half - 1.31
      : event.at - (event.type === 'signal' ? 7.7 : 1.25)
    if (at < first || stops.some((s) => Math.abs(s - at) < 3)) continue
    const p = sample(at)
    if (p.bay || p.row?.highway === 'motorway' || p.row?.tunnel) continue
    const start = (q) => (q.oneway || q.left ? -q.half + 0.35 : q.divider)
    const stop = (q) => (q.oneway || !q.left ? q.half - 0.35 : q.divider)
    quad(p, sample(at + 0.39), ink, start, stop, 0.03, white)
    stops.push(at)
  }

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    if (b.d - a.d < 0.00001) continue
    const strip = (batch, near, far, h, color, high) => quad(a, b, batch, near, far, h, color, high)
    const bay = b.bay,
      row = b.row
    const bridge = bay || row?.bridge || (city && b.y - city.ground(b.x, b.z) > 2.25)
    const mid = (a.d + b.d) * 0.5
    const junction = !bay && junctionWindows.some((w) => Math.abs(mid - w.at) < w.extent)
    const crossing = crossings.some(
      (w) => Math.abs(mid - w.at) < w.half + 0.9 + Math.abs(w.skew) * a.half,
    )
    const stop = stops.some((at) => mid > at - 0.52 && mid < at + 2.5)
    const hasRail = (b.freeway && !crossing) || bridge || row?.highway?.endsWith('_link')
    const street = city && !b.freeway && !hasRail && (!city.tiled || city.buildings.length > 15)
    const tunnel = row?.tunnel && !bay
    const deck = bay || row?.surface === 'concrete' || row?.surface === 'concrete:plates'
    quad(
      a,
      b,
      pavement,
      left,
      right,
      0,
      grey(deck ? 0.61 : 0.4),
      0,
      deck ? 2 : street && !junction ? 1 : 0,
    )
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
    if (junction) continue
    // Index stripes relative to the driver's lane rather than always
    // recounting from the left edge. At a merge the surviving lane lines
    // stay connected and the extra stripe ends as the shoulder closes.
    const dashed = Math.floor(a.d / 4) % 3 === 0
    const raised = us && b.lanes > 1 && b.d % 12 === 8
    const usable = (p) => p.half - 0.58
    const median =
      !b.oneway && b.lanes > 1 && Math.abs(a.divider) < usable(a) && Math.abs(b.divider) < usable(b)
    if (median && !crossing && !stop) {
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
    if ((dashed || raised) && !crossing && !stop) {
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
      const exit = openRamp(mid, side)
      if ((hasRail || b.lanes > 1) && !crossing && !stop && (!exit || Math.floor(mid / 2) % 3 === 0))
        strip(ink, line(-0.26), line(-0.125), 0.019, b.oneway && side < 0 && us ? yellow : white)
      if (bay || exit) continue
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

        const h = curbHeight(a.d),
          h2 = curbHeight(b.d)
        quad(a, b, curb, edge, edge, -0.17, grey(0.17), h - 0.024, 0, -0.17, h2 - 0.024)
        quad(a, b, curb, edge, line(0.024), h - 0.024, grey(0.35), h, 0, h2 - 0.024, h2)
        quad(a, b, walk, line(0.024), line(0.218), h, grey(0.94), h, 0, h2, h2)
        quad(a, b, walk, line(0.218), line(2.65), h, grey(0.74), 0.143, 0, h2, 0.143)
        strip(curb, line(2.65), line(2.65), 0.143, grey(0.31), -0.85)
        if (b.d % 4 === 0) {
          const joint = sample(Math.max(b.d - 0.024, a.d))
          quad(joint, b, curb, edge, line(2.65), h2 + 0.002, grey(0.055), 0.145)
        }
        if (!crossing && (b.d + (side > 0 ? 14 : 38)) % 54 === 0 && b.d - a.d > 0.78) {
          // Drain slots sit flush in the gutter, below the longitudinal
          // paint. Both leading and trailing edges follow the actual grade.
          const grate = sample(b.d - 0.72)
          quad(grate, b, rails, line(-0.274), line(-0.008), 0.008, grey(0.095))
          for (let j = 0; j < 10; j++) {
            const top = sample(b.d - 0.685 + j * 0.069)
            const end = sample(top.d + 0.04)
            quad(top, end, curb, line(-0.25), line(-0.03), 0.011, grey(0.008))
          }
        }
      } else strip(walk, edge, line(0.58), 0, grey(0.41), -0.25)
      if (
        (street || b.freeway) &&
        !crossing &&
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
  const paved = pavement.draw(group, asphalt),
    lines = ink.draw(group, paint)
  if (paved) paved.geometry.setAttribute('roadSection', new Float32BufferAttribute(asphaltInfo, 4))
  if (lines) lines.geometry.setAttribute('roadSection', new Float32BufferAttribute(paintInfo, 4))
  return { points, lights: addLights(group, lights) }
}
