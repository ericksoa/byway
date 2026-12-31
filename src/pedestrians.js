import { parkingWidth } from './parking.js'
import * as T from 'three'
import { shoulderClearance } from './roadway.js'

const { PI, sin, cos, hypot } = Math
const tau = 2 * PI
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
function random(index, salt) {
  let n = Math.imul(index, 0x7feb352d) ^ Math.imul(salt, 0x846ca68b)
  n = Math.imul(n ^ (n >>> 16), 0x9e3779b1)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
const wardrobes = [
  0x414b56, 0x857058, 0x6b2520, 0x23404d, 0xc99a45, 0x24352f, 0x794c53, 0xa2a59f, 0xd1c3a3, 0x2c3137,
]
const trousers = [0x22282c, 0x2a3e51, 0x334a64, 0x4b4342, 0x92866a, 0x272626]
const skin = [0xe0a579, 0x884f35, 0x553426, 0xb97852, 0xd9ad8b, 0xe4b68e]
const hair = [0x352b26, 0x231c1b, 0x534037, 0x211a18, 0x887469, 0xbb8951]

// The anchor is an actual commercial block. Keep the whole walking interval
// clear of the route, intersecting streets, curbs, crosswalks and fixtures.
const cachedAreas = new WeakMap()
// Intersecting service aisles can interrupt even a long straight footway.
// Use only mapped footprints and line widths, never a parking point's name.
function* parkingAreas(city) {
  for (const outline of city.parkingLots || []) yield { outline, margin: 1.1 }
  for (const road of city.roads || []) {
    if (
      road.brunnel ||
      !road.line ||
      (road.class !== 'service' && road.service !== 'parking_aisle' && road.subclass !== 'parking_aisle')
    )
      continue
    // A segment with a radius includes the turning space at both ends.
    const margin = (Number(road.width) || 3) * 0.5 + 0.61
    for (let i = 1; i < road.line.length; i++) {
      yield { outline: [road.line[i - 1], road.line[i]], margin }
    }
  }
}
function obstacles(city, records, furniture, p) {
  const last = cachedAreas.get(records)
  if (last && last.furniture === furniture && Math.hypot(last.x - p.x, last.z - p.z) < 460) return last
  const bins = new Map(),
    shops = []
  const key = (x, z) => Math.floor(x / 8) * 65536 + Math.floor(z / 8)
  function add(x, z, item) {
    const k = key(x, z)
    if (!bins.has(k)) bins.set(k, [])
    bins.get(k).push(item)
  }
  const near = (x, z) => Math.abs(x - p.x) < 860 && Math.abs(z - p.z) < 860
  for (const entries of records.values())
    for (const s of entries) {
      if (s.name && near(s.frontX, s.frontZ)) shops.push(s)
    }
  if (!shops.length) return
  for (const t of city.trees) {
    if (near(t.x, t.z)) add(t.x, t.z, { ...t, radius: 0.72 })
  }
  for (const f of furniture)
    if (near(f.x, f.z)) add(f.x, f.z, { ...f, radius: f.kind === 'bench' ? 1.38 : 0.96 })
  for (const set of [city.buildings, records.additionalBuildings || [], parkingAreas(city)])
    for (const b of set) {
      if (!b.outline.length || b.base > 2.2 || (!b.margin && !near(b.outline[0][0], b.outline[0][1])))
        continue
      const margin = b.margin ?? 0.61
      const xx = b.outline.map((a) => a[0]),
        zz = b.outline.map((a) => a[1])
      const x0 = Math.max(p.x - 860, Math.min(...xx)),
        x1 = Math.min(p.x + 860, Math.max(...xx))
      const z0 = Math.max(p.z - 860, Math.min(...zz)),
        z1 = Math.min(p.z + 860, Math.max(...zz))
      for (let x = Math.floor((x0 - margin) / 8); x <= Math.floor((x1 + margin) / 8); x++)
        for (let z = Math.floor((z0 - margin) / 8); z <= Math.floor((z1 + margin) / 8); z++)
          add(x * 8, z * 8, b)
    }
  function wall(b, x, z) {
    const ring = b.outline
    let inside = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, c] = ring[j],
        [u, v] = ring[i]
      if (c > z !== v > z && x < a + ((u - a) * (z - c)) / (v - c)) inside = !inside
      const t = clamp(((x - a) * (u - a) + (z - c) * (v - c)) / ((u - a) ** 2 + (v - c) ** 2 || 1), 0, 1)
      if ((x - a - (u - a) * t) ** 2 + (z - c - (v - c) * t) ** 2 < (b.margin ?? 0.61) ** 2) return true
    }
    return inside
  }
  function blocked(x, z) {
    const k = key(x, z)
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const items = bins.get(k + dx * 65536 + dz)
        if (!items) continue
        for (const item of items) {
          if (item.outline) {
            if (!dx && !dz && wall(item, x, z)) return true
          } else if ((x - item.x) ** 2 + (z - item.z) ** 2 < item.radius ** 2) return true
        }
      }
    return false
  }
  const area = { x: p.x, z: p.z, shops, blocked, furniture }
  cachedAreas.set(records, area)
  return area
}
function sample(points, d, side) {
  let lo = 0,
    hi = points.length - 1
  while (hi - lo > 1) {
    const i = (lo + hi) >> 1
    if (points[i].d > d) hi = i
    else lo = i
  }
  const a = points[lo],
    b = points[hi],
    t = clamp((d - a.d) / (b.d - a.d || 1), 0, 1)
  // drawOpposite builds an outer sidewalk on the paired urban way.
  // Its tangent, grade and curb can diverge from the driver's lane.
  // Do not join the two sidewalks across the start or end of a median.
  const outer = (p) => (p.paired?.arterial && side === -p.paired.direction ? p.paired : p)
  const start = outer(a),
    end = outer(b),
    paired = start !== a
  if (paired !== (end !== b) || start.bridge || end.bridge) return
  const mix = (k) => start[k] * (1 - t) + end[k] * t
  const angle = Math.atan2(mix('dz'), mix('dx'))
  return {
    d,
    x: mix('x'),
    z: mix('z'),
    y: mix('y') + (paired ? 0.14 : 0.143),
    dx: cos(angle),
    dz: sin(angle),
    angle,
    half: mix('half'),
    grade: paired ? (end.y - start.y) / (b.d - a.d || 1) : mix('grade'),
    paired,
    row: a.row,
    bay: a.bay,
    freeway: a.freeway || b.freeway,
  }
}
export function walkingPaths({ city, records, points, clearance, p, signs, furniture = [], span }) {
  if (!city || !records?.size || !points?.length || !p || (city.tiled && city.buildings.length <= 15))
    return []
  const area = obstacles(city, records, furniture, p)
  if (!area) return []
  const first = points[0].d,
    last = points.at(-1).d
  const events = (signs?.junctions?.(first, last) || []).concat(
    signs?.crossingPaint?.(first, last) || [],
  )
  const clear = shoulderClearance(points)
  const entries = []
  // A native export spans a full clip plus the camera's sight lines at
  // either end. Include entire 32 m blocks so a handoff cannot shorten a
  // path and thereby change the person's gait period or turn position.
  const start = Math.max(first + 2, Math.floor((span?.start ?? p.d - 42) / 32) * 32),
    end = Math.min(last - 2, Math.ceil((span?.end ?? p.d + 325) / 32) * 32)
  for (let side of [-1, 1]) {
    let path = []
    function flush() {
      if (path.length >= 8) {
        const mid = path[Math.floor(path.length / 2)]
        const shop = area.shops.find((s) => (s.frontX - mid.x) ** 2 + (s.frontZ - mid.z) ** 2 < 39 ** 2)
        const id = Math.round(path[0].d * side)
        if (shop && random(id, 15) > 0.19) {
          entries.push({
            path,
            id,
            side,
            scale: 0.902 + 0.15 * random(id, 31),
            speed: 1.024 + 0.36 * random(id, 61),
          })
        }
      }
      path = []
    }
    // Split long clear walks into stable 32-meter blocks, so a new streamed
    // district produces the same residents at the same simulation time.
    for (let d = Math.ceil(start / 32) * 32; d < end; d++) {
      if (d % 32 === 0) flush()
      const q = sample(points, d, side)
      if (!q) {
        flush()
        continue
      }
      if (!q.paired) q.half += parkingWidth(points.parking, d, side)
      const lateral = side * (q.half + 1.61)
      const x = q.x + lateral * q.dx,
        z = q.z + lateral * q.dz
      const prev = path.at(-1)
      if (
        q.bay ||
        q.freeway ||
        q.row?.bridge ||
        q.row?.tunnel ||
        q.row?.highway?.endsWith('_link') ||
        Math.abs(q.grade) > 0.2 ||
        Math.abs(q.y - city.ground(q.x, q.z)) > 2.1 ||
        events.some((e) => Math.abs(d - e.at) < (e.type === 'crossing' ? 6 : 12)) ||
        !clear(q, side * (q.half + 2.65)) ||
        !clear(q, side * q.half) ||
        clearance.point(x, z, q.y, 0.72, 2.3) ||
        area.blocked(x, z) ||
        (prev &&
          (prev.paired !== q.paired ||
            hypot(x - prev.x, z - prev.z) > 1.9 ||
            Math.abs(prev.y - q.y) > 0.19 ||
            Math.abs(prev.dx - q.dx) + Math.abs(prev.dz - q.dz) > 0.13))
      ) {
        flush()
        continue
      }
      path.push({ ...q, x, z })
    }
    flush()
  }
  // The browser has fixed-size instance buffers. Native batches grow with
  // the visible sidewalk count, so distance sorting must never evict a
  // walker on the next section's approach.
  if (span) return entries
  return entries.sort((a, b) => Math.abs(a.path[0].d - p.d) - Math.abs(b.path[0].d - p.d)).slice(0, 24)
}

// Elliptical sections with shared, smooth normals. Mesh coordinates are in
// meters for a 1.74 m adult. Accessories are separate colored instances.
function shape(rings, n = 10, exponent = 1) {
  const pos = [],
    index = []
  for (const [i, [y, w, r, f = 0]] of rings.entries()) {
    for (let k = 0; k < n; k++) {
      const t = (k * tau) / n
      const sx = sin(t),
        sz = cos(t)
      pos.push(
        Math.sign(sx) * Math.abs(sx) ** exponent * w,
        y,
        Math.sign(sz) * Math.abs(sz) ** exponent * r - f,
      )
      if (i > 0) {
        const a = (i - 1) * n + k,
          b = (i - 1) * n + ((k + 1) % n)
        index.push(a, b, a + n, b, b + n, a + n)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
function pieces() {
  return {
    coat: shape([
      [-0.075, 0, 0],
      [-0.06, 0.183, 0.116],
      [0.065, 0.174, 0.117],
      [0.075, 0.164, 0.108],
      [0.088, 0.168, 0.11],
      [0.19, 0.154, 0.099],
      [0.354, 0.185, 0.121, 0.022],
      [0.452, 0.203, 0.107, 0.018],
      [0.5, 0.173, 0.092, 0.019],
      [0.551, 0.081, 0.078, 0.024],
      [0.535, 0, 0],
    ]),
    trim: shape(
      [
        [0, 1, 1],
        [1, 1, 1],
      ],
      6,
    ),
    pack: shape(
      [
        [-0.206, 0.066, 0.036, -0.006],
        [-0.19, 0.132, 0.082, -0.002],
        [-0.157, 0.15, 0.087],
        [0.075, 0.148, 0.083],
        [0.091, 0.145, 0.081],
        [0.105, 0.148, 0.09],
        [0.157, 0.136, 0.078, 0.006],
        [0.195, 0.108, 0.059, 0.02],
        [0.205, 0.03, 0.017, 0.02],
      ],
      12,
      0.54,
    ),
    sleeve: shape(
      [
        [-0.08, 0, 0],
        [0, 0.89, 1],
        [0.13, 0.99, 0.99],
        [0.31, 0.94, 0.92],
        [0.76, 0.84, 0.84],
        [0.83, 0.72, 0.72],
        [0.86, 0.85, 0.84],
        [1, 0.77, 0.78],
        [1.08, 0, 0],
      ],
      8,
    ),
    pant: shape(
      [
        [-0.054, 0, 0],
        [0, 0.95, 0.91],
        [0.3, 1.07, 1],
        [0.63, 0.97, 0.91],
        [0.96, 0.83, 0.82],
        [1.02, 0.75, 0.77],
        [1.06, 0, 0],
      ],
      8,
    ),
    head: shape(
      [
        [-0.186, 0.061, 0.061, -0.036],
        [-0.106, 0.05, 0.054, -0.028],
        [-0.092, 0.047, 0.064, 0.011],
        [-0.084, 0.049, 0.082, 0.018],
        [-0.061, 0.066, 0.092, 0.005],
        [-0.016, 0.079, 0.103, -0.004],
        [0.013, 0.078, 0.098, -0.005],
        [0.033, 0.078, 0.104, -0.005],
        [0.067, 0.078, 0.1, -0.006],
        [0.106, 0.064, 0.071, -0.011],
        [0.126, 0.008, 0.016, -0.01],
      ],
      16,
      0.91,
    ),
    hair: shape(
      [
        [-0.066, 0.032, 0.029, -0.071],
        [-0.048, 0.065, 0.052, -0.056],
        [0.007, 0.083, 0.072, -0.039],
        [0.049, 0.087, 0.101, -0.015],
        [0.062, 0.084, 0.111, -0.002],
        [0.092, 0.081, 0.099, -0.009],
        [0.121, 0.059, 0.071, -0.015],
        [0.134, 0.023, 0.038, -0.016],
        [0.136, 0.004, 0.009, -0.017],
      ],
      13,
    ),
    sole: shape([
      [0.005, 0, 0],
      [0.013, 0.049, 0.137, 0.067],
      [0.035, 0.055, 0.14, 0.071],
      [0.061, 0.054, 0.13, 0.068],
      [0.088, 0.049, 0.089, 0.033],
      [0.112, 0.046, 0.061],
      [0.12, 0, 0],
    ]),
    oval: shape(
      [
        [-1, 0, 0],
        [-0.6, 0.8, 0.8],
        [0, 1, 1],
        [0.6, 0.8, 0.8],
        [1, 0, 0],
      ],
      9,
    ),
  }
}
const v = new T.Vector3(),
  q = new T.Quaternion(),
  euler = new T.Euler(),
  size = new T.Vector3(),
  m = new T.Matrix4()
const color = new T.Color()
const axis = new T.Matrix4()
function draw(batches, id, x, y, f, sx, sy, sz, tint, rx = 0, ry = 0, rz = 0) {
  const mesh = batches[id]
  q.setFromEuler(euler.set(rx, ry, rz, 'YXZ'))
  m.compose(v.set(x, y, -f), q, size.set(sx, sy, sz))
  m.premultiply(axis)
  const i = mesh.count++
  mesh.setMatrixAt(i, m)
  mesh.setColorAt(i, color.set(tint))
}
function segment(batches, id, x, y0, f0, y1, f1, r, tint) {
  const dy = y1 - y0,
    df = f1 - f0
  draw(batches, id, x, y0, f0, r, hypot(dy, df), r, tint, Math.atan2(-df, dy))
}

// Foot forward displacement is exactly opposite the moving pelvis during
// stance. Quintic return and sinusoidal clearance lift the toe during swing.
export function footfall(cycle, stride) {
  const t = cycle - Math.floor(cycle),
    u = clamp((t - 0.56) / 0.44, 0, 1)
  return {
    f: (0.28 - t + u * u * u * (10 + u * (-15 + u * 6))) * stride,
    lift: 0.107 * sin(PI * u) ** 2,
  }
}
function human(batches, entry, time) {
  const { path, id, scale, speed } = entry
  const length = path.length - 3,
    walk = length / speed,
    period = walk + 1.45
  const now = time + random(id, 67) * period * 2
  const pass = Math.floor(now / period),
    age = now - pass * period
  const turn = clamp((age - walk) / 1.45, 0, 1)
  const move = pass % 2 === 0 ? 1 : -1
  const dist = 1 + (move === 1 ? Math.min(age * speed, length) : Math.max(0, length - age * speed))
  const i = Math.floor(dist),
    a = path[i],
    b = path[i + 1],
    t = dist - i
  const lerp = (key) => a[key] + t * (b[key] - a[key])
  const heading =
    Math.atan2(lerp('dz'), lerp('dx')) + turn * turn * (3 - 2 * turn) * PI + (move < 0 ? PI : 0)
  const amplitude = clamp(Math.min(age, walk - age) / 0.42, 0, 1)
  const beat = (tau * age * speed) / (entry.stride * scale)
  const sway =
    0.022 * sin(beat + 0.14) * amplitude + 0.012 * sin(time * 2 + entry.glance) * (1 - amplitude)
  const hip = 0.95 - (0.021 + 0.021 * cos(2 * beat)) * amplitude
  // During the turn each foot also moves uphill or downhill laterally.
  const tiltPhase = turn * turn * (3 - 2 * turn) * PI
  const grade = lerp('grade') * move * cos(tiltPhase)
  const crossGrade = -lerp('grade') * move * sin(tiltPhase)
  const wide = 0.89 + 0.25 * random(id, 9)
  const pick = (list, k) => list[Math.floor(random(id, k) * list.length)]
  const fabric = pick(wardrobes, 4),
    pants = pick(trousers, 5),
    tone = pick(skin, 6),
    cut = pick(hair, 7)
  const bag = random(id, 2) > 0.6,
    style = Math.floor(random(id, 35) * 4),
    trim = pick(wardrobes, 71)
  const swing = cos(beat - 0.29) * amplitude + 0.16 * sin(turn * tau)
  const twist = 0.116 * swing
  const tilt = 0.043 * amplitude + (bag ? 0.064 : 0.009)
  const glance = 0.206 * sin(0.87 * time + entry.glance) + 0.054 * sin(beat + 0.36) * amplitude
  axis.makeRotationY(-heading).scale(size.set(scale, scale, scale))
  axis.setPosition(lerp('x'), lerp('y'), lerp('z'))
  const look = 0.635 * tilt + 0.037
  draw(batches, 'coat', sway, hip, 0, wide, 1, 1, fabric, -tilt, twist, 0.034 * sin(beat) * amplitude)
  draw(batches, 'oval', sway, hip + 0.51, 0.51 * tilt, 0.092, 0.047, 0.087, style === 1 ? trim : fabric)
  draw(batches, 'head', sway, hip + 0.635, look, 1, 1, 1, tone, 0.03 * sin(beat * 2), glance)
  draw(batches, 'hair', sway, hip + 0.635, look, 1, 1, 1, cut, 0, glance)
  if (random(id, 1) > 0.68)
    draw(batches, 'hair', sway, hip + 0.546, look - 0.042, 1.09, 1.46, 0.71, cut, 0, glance)
  if (random(id, 41) < 0.28) {
    draw(batches, 'oval', sway, hip + 0.732, look, 0.099, 0.061, 0.116, trim)
    draw(
      batches,
      'oval',
      sway - 0.09 * sin(glance),
      hip + 0.699,
      look + 0.1,
      0.085,
      0.009,
      0.075,
      trim,
      0,
      glance,
    )
  }
  if (style === 1)
    segment(
      batches,
      'trim',
      sway + 0.062,
      hip + 0.49,
      0.1 + 0.49 * tilt,
      hip + 0.28,
      0.138 + 0.28 * tilt,
      0.021,
      trim,
    )
  if (style === 2)
    draw(batches, 'oval', sway, hip + 0.446, 0.446 * tilt - 0.091, 0.141, 0.119, 0.076, fabric)
  if (bag) {
    const x = sway + 0.18 * sin(twist),
      front = 0.267 * tilt - 0.18
    draw(
      batches,
      'pack',
      x,
      hip + 0.267,
      front,
      wide,
      0.97,
      1,
      style === 2 ? 0x755641 : 0x41494a,
      -tilt,
      twist,
    )
    draw(
      batches,
      'pack',
      x + 0.084 * sin(twist),
      hip + 0.184,
      front - 0.088,
      0.794 * wide,
      0.39,
      0.29,
      0x303838,
      -tilt,
      twist,
    )
    draw(batches, 'oval', x - 0.07, hip + 0.24, front - 0.112, 0.006, 0.019, 0.005, 0xb69b72)
  }
  segment(
    batches,
    'trim',
    sway,
    hip + 0.068,
    0.113 + 0.068 * tilt,
    hip + 0.361,
    0.138 + 0.361 * tilt,
    0.005,
    0x45413e,
  )
  draw(batches, 'oval', sway, hip + 0.624, look + 0.105, 0.012, 0.025, 0.014, tone, 0.1, glance)
  draw(batches, 'oval', sway, hip + 0.583, look + 0.101, 0.022, 0.003, 0.004, 0x73443b)
  for (const sign of [-1, 1]) {
    const side = sway + sign * 0.032
    draw(
      batches,
      'oval',
      side - 0.092 * sin(glance),
      hip + 0.642,
      look + 0.092,
      0.011,
      0.005,
      0.005,
      0x2d2723,
      0,
      glance,
    )
    draw(
      batches,
      'oval',
      side - 0.093 * sin(glance),
      hip + 0.657,
      look + 0.093,
      0.019,
      0.003,
      0.005,
      cut,
      0,
      glance,
    )
    draw(batches, 'oval', sway + sign * 0.078, hip + 0.624, look, 0.013, 0.026, 0.018, tone)
    if (bag) {
      const x = sway + sign * 0.119 * wide
      segment(batches, 'trim', x, hip + 0.459, -0.127, hip + 0.49, 0.068, 0.021, 0x33332f)
      segment(batches, 'trim', x, hip + 0.49, 0.068, hip + 0.29, 0.147, 0.02, 0x33332f)
    }
    const cyc = beat / tau + (sign > 0 ? 0.5 : 0)
    const leg = footfall(cyc, entry.stride)
    const f = leg.f * amplitude + sign * 0.046 * (1 - amplitude)
    const lift = leg.lift * amplitude
    const u = clamp((cyc - Math.floor(cyc) - 0.56) / 0.44, 0, 1)
    const slope = Math.atan(grade) - 0.22 * sin(PI * u) * sin(tau * u) * amplitude
    const x = sign * 0.085 * wide
    const soleY = lift + f * grade + x * crossGrade
    const y = soleY + 0.088 * cos(slope)
    const ankleF = f - 0.088 * sin(slope)
    const pelvic = -sign * 0.028 * swing
    const dx = hypot(ankleF - pelvic, y - hip)
    const bend = Math.sqrt(Math.max(0, 0.434 ** 2 - 0.25 * dx ** 2))
    const kneeF = (pelvic + ankleF) * 0.5 + (bend * (hip - y)) / dx
    const kneeY = (y + hip) * 0.5 + (bend * (ankleF - pelvic)) / dx
    segment(batches, 'pant', x, hip, pelvic, kneeY, kneeF, 0.09 * wide, pants)
    segment(batches, 'pant', x, kneeY, kneeF, y, ankleF, 0.071 * wide, pants)
    draw(batches, 'oval', x, kneeY, kneeF, 0.061 * wide, 0.062, 0.064, pants)
    draw(batches, 'sole', x, soleY, f, 1, 1, 1, style % 2 ? 0x513b2a : 0x222326, slope)
    draw(batches, 'sole', x, soleY, f, 1.04, 0.22, 1.01, style === 0 ? 0x9b9b95 : 0x1e1c1b, slope)
    const upper = sway + sign * 0.193 * wide
    const arm =
      entry.swing * sign * swing - 0.075 + 0.035 * sin(time * 1.6 + entry.glance) * (1 - amplitude)
    const elbowY = hip + 0.427 - 0.294 * cos(arm)
    const shoulderF = 0.427 * tilt + sign * 0.191 * wide * sin(twist)
    const elbowF = shoulderF + 0.294 * sin(arm)
    const crook = 0.365 + 0.085 * sin(beat + 0.46) * amplitude * sign
    const wristF = elbowF + 0.256 * sin(arm + crook)
    const wristY = elbowY - 0.256 * cos(arm + crook)
    draw(batches, 'oval', upper, hip + 0.427, shoulderF, 0.073, 0.063, 0.072, fabric)
    segment(batches, 'sleeve', upper, hip + 0.427, shoulderF, elbowY, elbowF, 0.071, fabric)
    segment(batches, 'sleeve', upper, elbowY, elbowF, wristY, wristF, 0.058, fabric)
    draw(batches, 'oval', upper, elbowY, elbowF, 0.054, 0.054, 0.056, fabric)
    draw(
      batches,
      'oval',
      upper,
      wristY - 0.047,
      wristF + 0.014,
      0.028,
      0.069,
      0.04,
      tone,
      0.23 + arm * 0.46,
    )
  }
}
export function createPedestrians(scene) {
  const group = new T.Group()
  group.name = 'Sidewalk pedestrians'
  scene.add(group)
  const material = new T.MeshStandardMaterial({ roughness: 0.85 })
  const meshes = {}
  for (const [name, geometry] of Object.entries(pieces())) {
    const count = { sleeve: 4, pant: 4, oval: 24, pack: 2, trim: 6, sole: 4, hair: 2 }[name] || 1
    const mesh = new T.InstancedMesh(geometry, material, 24 * count)
    mesh.name = 'Walking · ' + name
    mesh.frustumCulled = false
    mesh.castShadow = mesh.receiveShadow = true
    mesh.count = 0
    group.add(mesh)
    meshes[name] = mesh
  }
  let paths = []
  return {
    build(options) {
      paths = walkingPaths(options || {}).map((entry) => ({
        ...entry,
        stride: 1.13 + 0.26 * random(entry.id, 51),
        swing: 0.22 + 0.2 * random(entry.id, 52),
        glance: (2 * random(entry.id, 53) - 1) * PI,
      }))
    },
    update(d, mode, night, elapsedSeconds) {
      for (const mesh of Object.values(meshes)) mesh.count = 0
      for (const item of paths) {
        const a = item.path[0].d,
          b = item.path.at(-1).d
        if (a > d + 176 || b < d - (mode === 2 ? 176 : 25)) continue
        if (night > 0.75 && random(item.id, 99) > 0.29) continue
        human(meshes, item, Number.isFinite(elapsedSeconds) ? elapsedSeconds : d / 11)
      }
      for (const mesh of Object.values(meshes)) {
        mesh.visible = mesh.count > 0
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
    },
    dispose() {
      group.removeFromParent()
      for (const mesh of Object.values(meshes)) {
        mesh.removeFromParent()
        mesh.dispose()
        mesh.geometry.dispose()
      }
      material.dispose()
    },
  }
}
