import * as T from 'three'

// OSM tower centers in the San Francisco map frame. Positive station runs
// from Marin to San Francisco. See public/bridge/golden-gate.md for sources.
const north = [37.825502555, -122.479233575]
const south = [37.814014355, -122.477891275]
const east = 111320 * Math.cos((37.80090373 * Math.PI) / 180)
const dx = (south[1] - north[1]) * east,
  dz = (north[0] - south[0]) * 111320
const span = Math.hypot(dx, dz),
  side = (span * 1125) / 4200
const start = -side,
  end = span + side

// Fit the bundled OpenCities deck heights (75 m at either tower, ~81.5
// at midspan) with a continuous vertical curve. Approach controls are
// [station, midpoint between the OSM carriageways, OpenCities deck height].
// The first southbound control extends just beyond the bundled Marin deck.
const marin = [
  [-766, -64.88, 69],
  [-745, -50.85, 69.75],
  [-715, -34.23, 70.85],
  [-690, -23.08, 71.85],
  [-665, -14.46, 71.1],
  [-645, -9.25, 70.9],
  [-625, -5.22, 70.5],
  [-605, -2.47, 70.22],
  [-585, -0.9, 69.67],
  [-565, -0.45, 69.25],
  [-540, -0.3, 68.7],
  [-495, -0.37, 67.55],
  [-448, -0.48, 66.85],
  [-411, -0.46, 65.6],
  [-385, -0.45, 65.4],
  [start, 0, 66.35],
]
const presidio = [
  [end, 0, 66.35],
  [1710, 0.16, 64],
  [1770, 0.05, 62.4],
  [1795, 1.19, 61.7],
  [1818, 4.06, 61.1],
  [1846, 10.29, 60.4],
  [1875, 19.69, 59.5],
  [1900, 30.55, 58.6],
  [1928, 45.1, 57.5],
  [1948, 56.94, 56.75],
]
function frame(s) {
  if (s >= start && s <= end) return { center: 0, width: 1, y: elevation(s) }
  const points = s < start ? marin : presidio
  const i = points.findIndex((p) => p[0] >= s)
  const lo = Math.max(0, i - 1),
    hi = lo + 1
  const [a, x, h] = points[lo],
    [b, u, v] = points[hi]
  const run = b - a,
    t = (s - a) / run
  // Use a shared tangent across approach segments. A discontinuous
  // tangent would step the curb, as width includes the road's skew.
  const slope = (j) => {
    const p = points[Math.max(0, j - 1)],
      q = points[Math.min(points.length - 1, j + 1)]
    if (points[j][0] === start || points[j][0] === end) return 0
    return (q[1] - p[1]) / (q[0] - p[0])
  }
  const m = slope(lo) * run,
    n = slope(hi) * run
  const c = 3 * (u - x) - 2 * m - n,
    d = m + n - 2 * (u - x)
  const center = x + t * (m + t * (c + t * d))
  return { center, width: Math.hypot(1, (m + t * (2 * c + 3 * t * d)) / run), y: h + (v - h) * t }
}

function elevation(s) {
  if (s < 0) return 75 + (8.65 * s) / side
  if (s > span) return 75 - (8.65 * (s - span)) / side
  const t = s / span
  return 75 + 26 * t * (1 - t)
}

export function goldenGateHeight(lon, lat, bearing, name) {
  return goldenGateSection(lon, lat, bearing, name)?.y ?? null
}

// The two mapped carriageways drift relative to the rigid median on the
// shared bridge. Resolve the live road in the deck's perpendicular frame.
// Positive shift is right of the driver in either direction.
export function goldenGateSection(lon, lat, bearing, name) {
  if (
    lon < -122.482 ||
    lon > -122.476 ||
    lat < 37.807 ||
    lat > 37.833 ||
    !/Golden Gate Bridge|\bUS[- ]?101\b|\bCA[- ]?1\b/i.test(name)
  )
    return null
  const x = (lon - north[1]) * east,
    z = (north[0] - lat) * 111320
  const s = (x * dx + z * dz) / span
  if (s < marin[0][0] || s > presidio.at(-1)[0]) return null
  const across = (x * dz - z * dx) / span,
    angle = (bearing * Math.PI) / 180
  const along = (Math.sin(angle) * dx - Math.cos(angle) * dz) / span
  const { center, width, y } = frame(s)
  const shift = 4.7 + (Math.sign(along) * (across - center)) / width
  if (Math.abs(along) < 0.76 || Math.abs(shift) > 1.45) return null
  return { y, shift }
}

const orange = 0xd44726,
  vermilion = 0xbc3d21,
  edge = 0xe96942,
  shadow = 0x893222
const pale = 0xb6b4a9,
  concrete = 0x8c8982,
  charcoal = 0x494849,
  yellow = 0xf6c657
const up = new T.Vector3(0, 1, 0)

// The same instanced members go to WebGL and Godot MultiMesh. Keep the
// static approach geometry separate from the moving, route-specific road.
export function addGoldenGate(group, city, skip) {
  const bridge = new T.Group()
  bridge.name = 'Golden Gate Bridge'
  const [x, z] = city.project(...north)
  bridge.position.set(x, 0, z)
  bridge.rotation.y = Math.atan2(dx, dz)
  group.add(bridge)
  // These multi-part tower records otherwise acquire office finishes.
  skip.add('w1330586852')
  skip.add('w1330832666')
  skip.add('w1560010149')
  skip.add('w1560010167')
  const boxes = [],
    ropes = [],
    lamps = []
  function box(x, y, z, w, h, d, color, grade = 0, batch = boxes) {
    const m = new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z)
    m.elements[9] = grade * d
    batch.push([m, color])
  }
  function member(a, b, width, color, round = false) {
    const point = new T.Vector3(...a)
    const delta = new T.Vector3(...b).sub(point)
    const length = delta.length()
    const m = new T.Matrix4().compose(
      point.addScaledVector(delta, 0.5),
      new T.Quaternion().setFromUnitVectors(up, delta.normalize()),
      new T.Vector3(width, length, width),
    )
    const rows = round ? ropes : boxes
    rows.push([m, color])
  }
  function section(a, b, x, y, w, h, c) {
    const lo = elevation(a),
      hi = elevation(b)
    box(x, (lo + hi) / 2 + y, (a + b) / 2, w, h, b - a, c, (hi - lo) / (b - a))
  }

  // Sloped viaduct slabs follow the curve into each anchorage. Shear each
  // short section to join its neighbours without exposing a vertical seam.
  for (const points of [marin, presidio]) {
    const first = points[0][0],
      last = points.at(-1)[0]
    const n = Math.ceil((last - first) / 4)
    for (let i = 0; i < n; i++) {
      const a = first + ((last - first) * i) / n,
        b = first + ((last - first) * (i + 1)) / n
      const lo = frame(a),
        hi = frame(b)
      function strip(x, y, w, h, c) {
        const ax = lo.center + x * lo.width,
          bx = hi.center + x * hi.width
        box((ax + bx) / 2, (lo.y + hi.y) / 2 + y, (a + b) / 2, w, h, b - a, c, (hi.y - lo.y) / (b - a))
        boxes.at(-1)[0].elements[8] = bx - ax
      }
      // On the skewed approaches a lane edge can be almost 10 cm
      // below the slab's center plane. Recess its shared underlay and
      // distant striping so neither pokes through the driver's surface.
      strip(0, -0.65, (27.4 * (lo.width + hi.width)) / 2, 1, charcoal)
      strip(0, 0.33, 0.35, 0.81, pale)
      for (const sign of [-1, 1]) {
        strip(sign * 11.75, 0.045, 4.35, 0.36, concrete)
        strip(sign * 13.27, -0.35, 0.27, 1.32, vermilion)
        for (const h of [0.48, 0.75, 1.02, 1.29]) strip(sign * 9.73, h, 0.16, 0.14, orange)
        for (const offset of [0, 0.5]) {
          const s = a + (b - a) * offset,
            p = frame(s)
          box(p.center + sign * 9.73 * p.width, p.y + 0.73, s, 0.17, 1.28, 0.19, vermilion)
        }
        if (i % 3 === 1) for (const stripe of [3.2, 6.13]) strip(sign * stripe, -0.127, 0.13, 0.02, pale)
        if (i % 10 === 3) {
          const x = lo.center + sign * 10.23 * lo.width
          box(x, lo.y + 4.1, a, 0.21, 8.2, 0.22, orange)
          box(x - sign * 1.35, lo.y + 7.96, a, 2.84, 0.2, 0.21, orange)
          box(x - sign * 2.51, lo.y + 7.79, a, 1.07, 0.22, 0.37, shadow)
          box(x, lo.y * 0.5 - 1, a, 3.1, lo.y, 4.7, concrete)
        }
      }
    }
  }

  function tower(s) {
    box(0, 5, s, 41, 16, 20, concrete)
    box(0, 13, s, 41.5, 0.55, 20.6, pale)
    // Every setback removes a longitudinal cell in the tower shaft.
    // Heights and the cross girder levels follow the mapped building parts.
    for (const sign of [-1, 1]) {
      const x = sign * 13.82
      for (const [base, top, w, d] of [
        [13, 21, 10, 16],
        [21, 74, 7.8, 14],
        [74, 123, 7.55, 12],
        [123, 162, 7.4, 10],
        [162, 195, 5.85, 9],
        [195, 225, 4.85, 6.3],
      ]) {
        const h = top - base,
          y = base + h / 2
        box(x, y, s, w - 0.26, h, d * 0.56, vermilion)
        box(x, y, s, w * 0.72, h, d * 0.81, orange)
        box(x, y, s, w * 0.45, h, d, orange)
        for (const face of [-1, 1]) {
          for (const k of [-1, 1]) {
            box(x + k * (w * 0.36 - 0.13), y, s + face * d * 0.408, 0.26, h, 0.17, edge)
            box(x + k * (w * 0.225 - 0.12), y, s + face * d * 0.504, 0.24, h, 0.2, edge)
            box(x + face * (w * 0.5 - 0.08), y, s + k * d * 0.265, 0.22, h, 0.32, orange)
          }
          // Closely spaced joints and trim catch grazing side light.
          for (let j = base + 3; j < top - 0.12; j += 3) {
            box(x + face * (w * 0.5 - 0.105), j, s, 0.09, 0.075, d * 0.51, shadow)
            box(x, j, s + face * (d * 0.5 + 0.014), w * 0.43, 0.075, 0.07, shadow)
          }
        }
      }
      box(x, 225.3, s, 4.55, 1.2, 5.7, vermilion)
      box(x, 226.32, s, 3.4, 0.86, 4.65, orange)
      box(x, 227, s, 0.58, 0.55, 0.58, 0xff3721, 0, lamps)
    }
    for (const [low, h] of [
      [24, 2],
      [50, 2],
      [111, 10],
      [151, 10],
      [185, 8],
      [215, 8],
    ]) {
      box(0, low + h / 2, s, 27.6, h, 3.72, vermilion)
      for (const sign of [-1, 1]) {
        for (const y of [low + 0.22, low + h - 0.22])
          box(0, y, s + sign * 1.98, 27.6, 0.45, 0.39, orange)
        for (let j = -8; j <= 8; j++)
          box(j * 1.19, low + h / 2, s + sign * 1.92, 0.105, h - 0.4, 0.14, shadow)
        if (h > 2) {
          for (const side of [-1, 1])
            for (let j = 0; j < 3; j++)
              box(
                side * (9.65 + j * 0.52),
                low - 0.45 - j * 0.64,
                s + sign * 0.03,
                1.4,
                0.96 + 1.3 * j,
                3.73,
                orange,
              )
        }
      }
    }
  }
  tower(0)
  tower(span)
  // Paired ropes straddle a clamp at each 50-foot panel. At both ends
  // of each tower the first and last panels meet a rigid bracket.
  const cable = (s) => {
    if (s >= 0 && s <= span) return 85 + 139 * Math.pow((2 * s) / span - 1, 2)
    const u = s < 0 ? -s / side : (s - span) / side
    return 224 - 121 * u - 31 * u * u
  }
  const pitch = span / 84
  for (const side of [-1, 1]) {
    const x = 13.82 * side
    for (const [a, b, n] of [
      [start, 0, 46],
      [0, span, 168],
      [span, end, 46],
    ]) {
      for (let i = 0; i < n; i++) {
        const lo = a + ((b - a) * i) / n,
          hi = a + ((b - a) * (i + 1)) / n
        member([x, cable(lo), lo], [x, cable(hi), hi], 0.92, orange, true)
      }
    }
    for (let i = -21; i <= 105; i++) {
      if (i === 0 || i === 84) continue
      const s = i * pitch,
        top = cable(s),
        bottom = elevation(s) - 0.35
      member([x, cable(s - 0.36), s - 0.36], [x, cable(s + 0.36), s + 0.36], 1.13, vermilion, true)
      for (const shift of [-0.19, 0.19])
        member([x, bottom, s + shift], [x, top, s + shift], 0.069, orange, true)
      box(x, bottom + 0.33, s, 0.51, 1.09, 0.85, vermilion)
      box(side * 13.35, bottom, s, 2, 0.43, 1, shadow)
    }
  }

  // Each half panel supports the continuous curb, median barrier, outer
  // sidewalk railing, orange fascia and triangulated stiffening truss.
  for (let i = 0; i < 258; i++) {
    const a = start + (i * pitch) / 2,
      b = a + pitch / 2,
      mid = (a + b) * 0.5
    section(a, b, 0, -0.39, 26.9, 0.68, charcoal)
    section(a, b, 0, 0.355, 0.32, 0.81, pale)
    section(a, b, 0, 0.785, 0.345, 0.05, concrete)
    box(0, elevation(a) + 0.39, a, 0.34, 0.72, 0.04, concrete)
    box(0, elevation(a) + 0.72, a, 0.355, 0.081, 0.14, yellow)
    for (const sign of [-1, 1]) {
      const px = sign * 9.61,
        ox = sign * 13.1
      section(a, b, sign * 11.52, 0.035, 4.06, 0.36, concrete)
      section(a, b, px, 0.255, 0.35, 0.16, pale)
      for (const h of [0.53, 0.8, 1.07, 1.34]) section(a, b, px, h, 0.16, 0.13, orange)
      for (const h of [0.49, 1.72]) section(a, b, ox, h, 0.14, 0.12, vermilion)
      for (let j = 0; j < 4; j++) {
        const s = a + ((b - a) * j) / 4
        box(px, elevation(s) + 0.84, s, 0.135, 1.19, 0.158, vermilion)
        box(ox, elevation(s) + 0.96, s, 0.12, 1.56, 0.17, orange)
      }
      // Opposite carriageway and distant approach stripes are just under
      // the live asphalt ribbon. No duplicate paint on the driver's side.
      section(a, b, sign * 0.32, -0.032, 0.1, 0.02, yellow)
      section(a, b, sign * 9.17, -0.032, 0.13, 0.02, pale)
      for (const stripe of [3.19, 6.12]) section(a, mid, stripe * sign, -0.032, 0.123, 0.02, pale)
      section(a, b, ox, -0.51, 0.52, 0.77, orange)
      section(a, b, ox, -7.55, 0.52, 0.65, vermilion)
      member([ox, elevation(a) - 0.5, a], [ox, elevation(a) - 7.5, a], 0.35, vermilion)
      member(
        [ox, elevation(a) - (i % 2 ? 0.5 : 7.5), a],
        [ox, elevation(b) - (i % 2 ? 7.5 : 0.5), b],
        0.33,
        orange,
      )
    }
  }
  // Plated portal frames around each anchorage and projecting light arms.
  for (const s of [start, end]) {
    for (const sign of [-1, 1]) {
      box(sign * 14.1, elevation(s) / 2 - 2, s, 7, elevation(s) + 15, 22, concrete)
      box(sign * 14.1, elevation(s) + 5.6, s, 7.3, 0.42, 22.4, pale)
    }
  }
  for (let i = 0; i < 64; i++)
    for (const sign of [-1, 1]) {
      const s = start + ((i + 0.5) * (end - start)) / 64
      if (Math.min(Math.abs(s), Math.abs(s - span)) < 7) continue
      const x = sign * 10.11,
        h = elevation(s)
      box(x, h + 0.85, s, 0.44, 1.4, 0.47, vermilion)
      box(x, h + 4.68, s, 0.21, 7.6, 0.21, orange)
      box(x, h + 8.42, s, 0.37, 0.37, 0.37, edge)
      box(x - sign * 1.34, h + 8.06, s, 2.75, 0.18, 0.19, orange)
      member([x, h + 6.95, s], [x - sign * 2, h + 8.07, s], 0.128, vermilion)
      box(x - sign * 2.6, h + 7.95, s, 1.04, 0.3, 0.4, shadow)
      box(x - sign * 2.6, h + 7.77, s, 0.93, 0.085, 0.33, 0xffebc8, 0, lamps)
    }
  function draw(rows, name, geometry, properties) {
    const mat = new T.MeshStandardMaterial(properties)
    const mesh = new T.InstancedMesh(geometry, mat, rows.length)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = rows !== lamps
    const color = new T.Color()
    rows.forEach(([transform, tint], i) => {
      mesh.setMatrixAt(i, transform)
      mesh.setColorAt(i, color.setHex(tint))
    })
    bridge.add(mesh)
    return mesh
  }
  draw(boxes, 'Golden Gate · towers and roadway', new T.BoxGeometry(), {
    roughness: 0.57,
    metalness: 0.15,
  })
  draw(ropes, 'Golden Gate · cables and suspenders', new T.CylinderGeometry(0.5, 0.5, 1, 10), {
    roughness: 0.51,
    metalness: 0.15,
  })
  const light = draw(lamps, 'Golden Gate · lighting', new T.BoxGeometry(), {
    emissive: 0xffc77b,
    emissiveIntensity: 0,
  })
  return (dark) => {
    light.material.emissiveIntensity = dark * 3
  }
}
