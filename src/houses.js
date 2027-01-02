import { Color, ShapeUtils, Vector2 } from 'three'
import { roofline } from './roofs.js'
import { garageDoor } from './garage.js'

// Inferred details are tied to the footprint, never to the current window.
// Wall treatments, typical rise/run, eave width and roof palettes.
const slate = [0x454b50, 0x625d57, 0x5c6268, 0x49433f]
const clay = [0xa55839, 0x995241, 0xad6751, 0x855547]
const light = [0x879297, 0x716c5a, 0x888273, 0x637379]
const profiles = {
  'pacific-northwest': [['lap', 'lap', 'shingle', 'lap', 'stucco'], 0.46, 0.46, slate],
  'san-francisco': [['lap', 'stucco', 'shingle', 'stucco'], 0.31, 0.23, slate],
  temperate: [['kilnRed', 'stucco', 'lap', 'kiln'], 0.52, 0.31, slate],
  warm: [['stucco', 'stucco', 'kilnRed'], 0.28, 0.52, clay],
  arid: [['stucco', 'sandstone', 'stucco'], 0.21, 0.22, light],
  tropical: [['stucco', 'lap', 'timber'], 0.39, 0.62, light],
  cold: [['lap', 'shingle', 'timber', 'stucco'], 0.69, 0.39, slate],
  'east-asia': [['stucco', 'ashlar', 'timber'], 0.38, 0.54, [0x39404e, 0x504d47, 0x37434c]],
  oceania: [['lap', 'kilnRed', 'stucco'], 0.32, 0.55, light],
  mediterranean: [['stucco', 'sandstone', 'stucco'], 0.36, 0.3, clay],
}
const paint = [0xc5c3ac, 0x84938d, 0xb7b7b6, 0x607b8d, 0xd6cbbb, 0x818281, 0x9b775f, 0x57685f, 0xe0d8c4]
const doors = [0x632c24, 0x253935, 0x374f60, 0x673d29, 0x754831, 0x272c31]
const shade = (c, f) => c.map((v) => v * f)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const rgb = (n) => new Color(n).toArray()
const valid = (n) =>
  typeof n === 'string' && (/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(n) || Object.hasOwn(Color.NAMES, n))
const roofCodes = {
  flat: 0,
  hipped: 1,
  pyramidal: 1,
  dome: 2,
  gabled: 3,
  gable: 3,
  skillion: 4,
  mansard: 5,
}
const shadow = [0.033, 0.031, 0.029],
  stone = [0.28, 0.262, 0.232]
const role = (surface, fallback) => {
  const value = String(surface || '').toLowerCase()
  if (/clapboard|siding|weatherboard/.test(value)) return 'lap'
  if (/wood|timber|plank/.test(value)) return 'timber'
  if (/brick/.test(value)) return /dark/.test(value) ? 'kiln' : 'kilnRed'
  if (/stone|limestone/.test(value)) return 'sandstone'
  if (/concrete|cement/.test(value)) return 'concreteWall'
  if (/stucco|plaster|render/.test(value)) return 'stucco'
  return fallback
}

function plan(ring) {
  let sum = 0,
    max = 0,
    ux = 1,
    uz = 0
  const walls = ring.map(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length]
    const width = Math.hypot(u - x, v - z)
    sum += x * v - u * z
    const dx = (u - x) / (width || 1),
      dz = (v - z) / (width || 1)
    if (width > max) {
      max = width
      ux = dx
      uz = dz
    }
    return { x, z, dx, dz, width, i }
  })
  const winding = Math.sign(sum)
  for (const wall of walls) {
    wall.nx = winding * wall.dz
    wall.nz = -winding * wall.dx
  }
  function span(x, z) {
    const a = ring.map(([u, v]) => u * x + v * z)
    const low = Math.min(...a),
      length = Math.max(...a) - low
    return { x, z, length, frac: ([u, v]) => (u * x + v * z - low) / (length || 1) }
  }
  // Match roofline's tie break for a square lot. Gable trim must meet the ridge.
  const xAxis = span(ux, uz),
    zAxis = span(-uz, ux)
  const axes = xAxis.length >= zAxis.length ? [zAxis, xAxis] : [xAxis, zAxis]
  return { walls, span, axes, area: Math.abs(sum) * 0.5 }
}

// The section at each outside corner uses the same miter on both sides.
// Cap acute corners so even short returns cannot project into the street.
function miter(a, b, depth) {
  const u = a.nx + b.nx,
    v = a.nz + b.nz
  const f = Math.min(
    depth / Math.max(0.01, 1 + a.nx * b.nx + a.nz * b.nz),
    0.88 / (Math.hypot(u, v) || 1),
  )
  return [f * u, f * v]
}

// Intersect roof planes within the triangulated source footprint. Splitting
// first at the primary ridge and then at the valley lines keeps a wing from
// bridging a recess or a courtyard, including on a skewed lot.
function clip(face, side) {
  const points = []
  let a = face.at(-1),
    h = side(a)
  for (const b of face) {
    const k = side(b)
    if (h < 0 !== k < 0) {
      const t = h / (h - k)
      points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
    if (k >= 0) points.push(b)
    a = b
    h = k
  }
  return points
}

function roofFacets(face, planes, emit) {
  for (const pick of planes) {
    let cell = face
    for (const plane of planes) {
      if (pick !== plane) cell = clip(cell, (p) => plane(p) - pick(p))
      if (cell.length < 3) break
    }
    if (cell.length >= 3) emit(cell, pick)
  }
}

function residentialRoof({
  ring,
  walls,
  axis,
  along,
  hip,
  front,
  rise,
  top,
  seed,
  roofs,
  courses,
  roofTone,
  complex,
}) {
  const low = top - rise
  const slopes = [(p) => low + 2 * rise * axis.frac(p), (p) => top + rise - 2 * rise * axis.frac(p)]
  if (hip) {
    const run = Math.min(along.length * 0.44, axis.length * (0.31 + 0.047 * (seed % 3)))
    slopes.push(
      (p) => low + (rise * along.length * along.frac(p)) / run,
      (p) => low + (rise * along.length * (1 - along.frac(p))) / run,
    )
  }
  const wing = []
  let rank = 0
  // Prefer an actual projecting wall with a short return behind it. On a
  // simple wide ranch, an occasional smaller gable shelters the entry bay.
  for (const w of walls) {
    const size = w.width
    if (size < 3.38 || Math.abs(w.nx * axis.x + w.nz * axis.z) < 0.94) continue
    const distance = (point) => (point[0] - w.x) * w.nx + (point[1] - w.z) * w.nz
    const back = distance(ring[(w.i + ring.length - 1) % ring.length])
    const ahead = distance(ring[(w.i + 2) % ring.length])
    const projecting =
      complex &&
      size < along.length * 0.83 &&
      Math.min(back, ahead) < -0.62 &&
      Math.max(back, ahead) < -0.12
    if (!projecting && (w !== front || size < 8.4 || (seed >>> 5) % 3 === 1)) continue
    const half = projecting ? size / 2 : Math.min(3.08, size * 0.215)
    const center = projecting ? half : (seed >>> 10) % 2 ? half + 0.29 : size - half - 0.29
    const middle = [w.x + w.dx * center, w.z + w.dz * center]
    const crown = Math.min(rise * 0.78, half * (0.39 + 0.035 * (seed % 4)))
    const current = Math.min(...slopes.map((f) => f(middle)))
    const score = (projecting ? 4 : 1) + (w === front ? 2 : 0) + Math.min(size / 12, 1)
    if (score <= rank || low + crown < current + 0.46) continue
    rank = score
    const fromCenter = ([x, z]) => (x - w.x) * w.dx + (z - w.z) * w.dz - center
    // The rear plane dies into the main slope before the far eave.
    wing.splice(
      0,
      wing.length,
      (p) => low + crown * (1 + fromCenter(p) / half),
      (p) => low + crown * (1 - fromCenter(p) / half),
      (p) => low + rise * (1 + (distance(p) * 2) / axis.length),
    )
  }
  const height = (p) =>
    Math.max(
      Math.min(...slopes.map((f) => f(p))),
      wing.length ? Math.min(...wing.map((f) => f(p))) : -Infinity,
    )
  // Project one UV frame per plane, including the independent slopes of
  // a projecting wing. Equal heights stay on the same horizontal course
  // across all triangle splits. The measured repeat runs up the rafter.
  const frames = new Map()
  if (courses) {
    const [x, z] = ring[0]
    for (const plane of slopes.concat(wing)) {
      const h = plane([x, z]),
        gx = plane([x + 1, z]) - h,
        gz = plane([x, z + 1]) - h
      const slope = Math.hypot(gx, gz)
      if (slope > 1e-6)
        frames.set(plane, {
          ux: -gz / (3 * slope),
          uz: gx / (3 * slope),
          vy: Math.hypot(1, slope) / (3 * slope),
        })
    }
  }
  const emit = (poly, plane) => {
    const frame = frames.get(plane)
    for (let i = 2; i < poly.length; i++) {
      const a = poly[0],
        b = poly[i - 1],
        c = poly[i]
      if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-8) continue
      for (const p of [a, c, b]) {
        const y = plane(p)
        if (frame)
          courses.vertex(
            [p[0], y, p[1]],
            (p[0] - ring[0][0]) * frame.ux + (p[1] - ring[0][1]) * frame.uz,
            (y - low) * frame.vy,
            roofTone,
          )
        else roofs.vertex([p[0], y, p[1]], p[0] / 3, p[1] / 3, roofTone)
      }
    }
  }
  for (const tri of ShapeUtils.triangulateShape(
    ring.map((p) => new Vector2(...p)),
    [],
  )) {
    roofFacets(
      tri.map((i) => ring[i]),
      slopes,
      (face, plane) => {
        for (const other of wing) {
          const visible = clip(face, (p) => plane(p) - other(p))
          emit(visible, plane)
          face = clip(face, (p) => other(p) - plane(p))
          if (face.length < 3) return
        }
        if (wing.length) roofFacets(face, wing, emit)
        else emit(face, plane)
      },
    )
  }
  // A wall can span both a peak and two valleys. Split its fascia at the
  // same intersections, keeping just the visible changes in inclination.
  function stops(a, b) {
    const planes = slopes.concat(wing)
    const values = [0, 1]
    for (const [i, p] of planes.entries())
      for (const q of planes.slice(i + 1)) {
        const l = p(a) - q(a),
          r = p(b) - q(b)
        if (l * r < 0) values.push(l / (l - r))
      }
    const cuts = []
    for (const t of values.sort((a, b) => a - b)) {
      if (cuts.length && t - cuts.at(-1).t < 1e-7) continue
      const h = height([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      if (cuts.length > 1) {
        const p = cuts.at(-2),
          q = cuts.at(-1)
        if (Math.abs(q.h - p.h - ((h - p.h) * (q.t - p.t)) / (t - p.t)) < 1e-6) cuts.pop()
      }
      cuts.push({ t, h })
    }
    return cuts.map((c) => c.t)
  }
  return { height, stops }
}

export function drawHouse({
  b,
  meta,
  seed = 0,
  grounds,
  bottom,
  base,
  top,
  tint,
  roofs,
  polygon,
  materials,
  edges,
  corridor,
  design,
  distance = 0,
  style = 'temperate',
  intact = true,
  front,
  street,
}) {
  const ring = b.outline
  if (
    !ring ||
    ring.length < 3 ||
    ring.length > 80 ||
    b.base > 0 ||
    b.tapers ||
    b.survey ||
    b.facility ||
    meta?.photos ||
    /^(apartments|hotel|commercial|retail|industrial|office|garage|warehouse|school)$/.test(meta?.use)
  )
    return false
  const { walls, area, axes, span } = plan(ring)
  const [short, long] = axes
  const height = top - base
  if (
    area < 15 ||
    area > 560 ||
    short.length < 3 ||
    long.length > 48 ||
    height < 2.45 ||
    height > 13.6 ||
    !grounds.every(Number.isFinite)
  )
    return false
  const face =
    walls[front]?.width >= 2.15 ? walls[front] : walls.reduce((a, b) => (a.width > b.width ? a : b))
  const [skins, pitch, overhang, palette] = profiles[style] || profiles.temperate
  const finish = role(meta?.material || b.material, skins[(seed >>> 9) % skins.length])
  const wallTint = b.color || meta?.color
  const body = valid(wallTint)
    ? rgb(wallTint)
    : wallTint && tint
      ? tint
      : rgb(paint[(seed >>> 4) % paint.length])
  const trim = (seed >>> 5) % 5 === 0 ? rgb(0x4e4c46) : rgb((seed >>> 7) % 2 ? 0xede5d5 : 0xd7d8ce)
  const wood = rgb(doors[(seed >>> 14) % doors.length])
  const tile = b.roofColor || meta?.roofColor
  const roofColor = valid(tile) ? new Color(tile).getHex() : palette[(seed >>> 2) % palette.length]
  const roofTone = rgb(roofColor)
  // A missing street edge does not change the roof axes. A road cut can,
  // even if the replacement ring still has the same number of corners.
  const observed = intact && b.roofSurvey?.vertices === ring.length ? b.roofSurvey : null
  const explicit = b.roofShape ?? meta?.roofShape
  const fitted = explicit == null && observed?.turn != null && observed.rise > 0
  const floors = clamp(
    Math.floor(Number(meta?.levels || b.levels) || Math.max(1, (height - 0.96) / 3.09)),
    1,
    3,
  )
  const roofShape =
    (typeof explicit === 'string' ? roofCodes[explicit] : explicit) ??
    (observed?.turn != null
      ? 3
      : style === 'arid' && seed % 4 !== 0
        ? 0
        : style === 'tropical' || style === 'oceania' || seed % 5 === 0
          ? 1
          : 3)
  // Keep long buildings under a parallel ridge. A shorter axis can
  // carry a full gable only on approximately square footprints.
  const turn =
    b.turn ??
    (explicit == null ? observed?.turn : undefined) ??
    (roofShape === 3 && short.length / long.length > 0.78 && (seed >>> 7) % 3 === 2 ? 1 : 0)
  const axis =
    roofShape === 4
      ? span(Math.sin((turn * Math.PI) / 180), -Math.cos((turn * Math.PI) / 180))
      : turn === 1
        ? long
        : short
  let availableRise = top - Math.max(...grounds) - 2.39
  if (
    fitted &&
    observed.height &&
    b.estimatedHeight !== false &&
    !meta?.height &&
    !b.rise &&
    !meta?.roofHeight
  ) {
    // A hillside corner may be under the ridge. Reserve room for a doorway
    // at the base datum, then check the actual roof at every corner. The
    // overhang drops at most .36 m, with .144 m of fascia below that.
    // Openings check the local grade separately as each wall is drawn.
    availableRise = height - 2.39
    for (let i = 0; i < ring.length; i++) {
      const drop = Math.abs(2 * axis.frac(ring[i]) - 1)
      if (drop > 1e-6) availableRise = Math.min(availableRise, (top - grounds[i] - 0.36 - 0.144) / drop)
    }
  }
  const northwest = style === 'pacific-northwest'
  // Allow space for a header, soffit and landing below a low ranch roof.
  const wallHeight = northwest && floors === 1 ? 3.03 + ((seed >>> 7) % 3) * 0.075 : floors * 2.73
  const rise =
    roofShape === 0
      ? 0
      : clamp(
          // Fit the floors below the observed eave. Only an explicit roof
          // measurement or the uphill clearance can change a fitted rise.
          Number(b.rise || meta?.roofHeight || (fitted && observed.rise)) ||
            Math.min(
              3.45,
              short.length * pitch * (0.397 + 0.032 * ((seed >>> 13) % 6)),
              height - wallHeight,
            ),
          0,
          Math.max(0, availableRise),
        )
  const roof = { ...b, roofColor: '#' + roofColor.toString(16).padStart(6, '0'), roofShape, rise, turn }
  const layered = explicit == null && rise > 0.31 && (roofShape === 1 || roofShape === 3)
  const pitched = layered
    ? residentialRoof({
        ring,
        // A fitted two-plane roof should not acquire a random cross gable.
        walls: fitted ? [] : walls,
        axis,
        along: turn === 1 ? short : long,
        hip: roofShape === 1,
        front: face,
        rise,
        top,
        seed,
        roofs,
        courses:
          northwest && distance < 324 && !b.roofMaterial && !meta?.roofMaterial
            ? materials.roofSlates
            : null,
        roofTone,
        complex: area < 0.952 * short.length * long.length,
      })
    : null
  const eave = pitched
    ? top - rise
    : roofline({ b: roof, meta, seed, base, top, roofs, polygon, edges, tint: body, distance })
  const gable = roofShape === 3 && eave < top
  const cap = (v) =>
    gable ? top - (top - eave) * Math.abs(2 * v - 1) : roofShape === 4 ? top - (top - eave) * v : eave
  const eaves = walls.map((wall, i) =>
    miter(walls[(i + walls.length - 1) % walls.length], wall, roofShape === 0 ? 0.1 : overhang),
  )
  const count = clamp(floors, 1, Math.max(1, Math.floor((eave - base) / 2.32)))
  const floor = (eave - base) / count
  const { glazing, structure, aluminum } = materials
  const dark = materials.shadow || structure
  const room = design?.glass || [0.184, 0.24, 0.26]
  const result = {}
  const garages = ['pacific-northwest', 'temperate', 'cold', 'oceania', 'san-francisco'].includes(style)
  // On split footprints the garage often occupies its own short wing. Use
  // an actual forward wall, keeping the front door on the address frontage.
  let garageFace = face
  if (northwest && street?.road && !street.road.major && area >= 76) {
    const projection = (w) => (w.x - face.x) * face.nx + (w.z - face.z) * face.nz
    const candidates = walls.filter(
      (w) =>
        w !== face &&
        w.width >= 3.85 &&
        w.width <= 7.85 &&
        w.nx * face.nx + w.nz * face.nz > 0.974 &&
        projection(w) >= (face.width < 6.4 ? -3.5 : 0.63) &&
        projection(w) < street.dist - street.road.width / 2 - 1.5,
    )
    garageFace = candidates.sort((a, b) => projection(b) - projection(a))[0] || face
  }
  const [edgeIndex, fraction, strip] = (front != null && observed?.approach) || []
  const edgeFromPhoto = walls[edgeIndex]
  const surveyedDrive = !!(
    edgeFromPhoto &&
    fraction > 0 &&
    fraction < 1 &&
    strip >= 2.8 &&
    edgeFromPhoto.width >= (edgeFromPhoto === face ? 6.25 : 3.85) &&
    edgeFromPhoto.nx * face.nx + edgeFromPhoto.nz * face.nz > 0.94
  )
  if (surveyedDrive) garageFace = edgeFromPhoto
  let chimney = false
  const allowStack =
    ['cold', 'temperate', 'pacific-northwest'].includes(style) && seed % 3 !== 1 && gable && rise > 1.11
  for (const w of walls) {
    const { x, z, dx, dz, nx, nz, width, i } = w
    if (width < 0.001) continue
    const j = (i + 1) % ring.length
    const facing = w === face
    const view = corridor?.wall?.(ring[i], ring[j], nx, nz, width)
    const range = view?.distance ?? distance
    const detailed = range < 205 && (facing || w === garageFace || !view || view.facing < 24)
    const near = detailed && range < 134
    const at = (u, y, d = 0) => [x + dx * u + nx * d, y, z + dz * u + nz * d]
    const grade = (u) => grounds[i] + ((grounds[j] - grounds[i]) * u) / width
    function plane(batch, l, r, b, t, d, c) {
      if (r <= l || t <= b) return
      batch.quad(
        at(l, b, d),
        at(r, b, d),
        at(r, t, d),
        at(l, t, d),
        (r - l) / 3,
        (t - b) / 3,
        c,
        0,
        b / 3,
      )
    }
    function solid(batch, l, r, b, t, d, c, inset = 0.015) {
      plane(batch, l, r, b, t, d, c)
      for (const u of [l, r])
        batch.quad(at(u, b, inset), at(u, b, d), at(u, t, d), at(u, t, inset), 1, 1, shade(c, 0.79))
      batch.quad(at(l, t, inset), at(r, t, inset), at(r, t, d), at(l, t, d), 1, 1, c)
    }
    const under = Math.min(eave, Math.max(base - 0.02, Math.min(grounds[i], grounds[j]) + 0.21))
    plane(materials.concreteWall || structure, 0, width, bottom, under, 0, [0.86, 0.83, 0.77])
    const panel = finish === 'lap' || finish === 'shingle'
    if (panel && near) {
      const spacing = finish === 'lap' ? 0.169 : 0.225
      const n = Math.ceil((eave - under) / spacing)
      for (let k = 0; k < n; k++) {
        const h = under + k * spacing,
          upper = Math.min(eave, h + spacing)
        const c = shade(body, 0.96 + 0.05 * Math.sin(k * 29 + seed))
        structure.quad(
          at(0, h, 0.022),
          at(width, h, 0.022),
          at(width, upper),
          at(0, upper),
          width / 3,
          (upper - h) / 3,
          c,
        )
        dark.quad(at(0, h), at(width, h), at(width, h, 0.022), at(0, h, 0.022), 1, 1, shade(body, 0.5))
      }
    } else {
      const skin = materials[finish] || structure
      const color = panel
        ? body
        : finish === 'timber'
          ? shade(body, 3.6)
          : wallTint
            ? shade(body, 1.9)
            : [1, 0.985, 0.96]
      plane(skin, 0, width, under, eave, 0, color)
    }
    if (detailed) {
      plane(structure, 0, 0.083, under, eave, 0.041, trim)
      plane(structure, width - 0.083, width, under, eave, 0.041, trim)
      plane(dark, 0, width, under, under + 0.062, 0.04, shade(trim, 0.47))
    }
    const u = axis.frac(ring[i]),
      v = axis.frac(ring[j])
    const values = pitched
      ? pitched.stops(ring[i], ring[j])
      : gable && (u - 0.5) * (v - 0.5) < 0
        ? [0, (0.5 - u) / (v - u), 1]
        : [0, 1]
    const wallTop = (f) =>
      pitched ? pitched.height([x + dx * width * f, z + dz * width * f]) : cap(u + (v - u) * f)
    const edge = (f, down = 0) => {
      const [a, y, b] = at(width * f, wallTop(f))
      const sx = a + eaves[i][0] * (1 - f) + eaves[j][0] * f
      const sz = b + eaves[i][1] * (1 - f) + eaves[j][1] * f
      const boundary = pitched ? clamp(pitched.height([sx, sz]), y - 0.36, y - 0.014) : y - 0.054
      return [sx, boundary - down, sz]
    }
    const peaks = []
    for (let k = 1; k < values.length; k++) {
      const a = values[k - 1],
        b = values[k],
        h1 = wallTop(a),
        h2 = wallTop(b)
      const l = a * width,
        r = b * width
      const gableTone = shade(body, finish === 'stucco' ? 0.86 : 0.94)
      if (pitched && Math.max(h1, h2) > eave + 0.0001) {
        const triangle = (a, b, c) => {
          for (const p of [a, b, c]) structure.vertex(p, p[0] / 3, p[1] / 3, gableTone)
        }
        if (h1 > eave + 0.0001) triangle(at(l, eave), at(l, h1), at(r, h2))
        if (h2 > eave + 0.0001) triangle(at(l, eave), at(r, h2), at(r, eave))
        if (detailed) plane(structure, l, r, eave - 0.075, eave + 0.041, 0.044, trim)
        if (near && panel && r - l > 0.28) {
          // Board-and-batten pediment. Cut each batten to its own rafter.
          for (let s = Math.ceil(l / 0.39) * 0.39; s < r - 0.035; s += 0.39) {
            const h = wallTop(s / width) - 0.226
            if (h > eave + 0.09)
              plane(structure, s, s + 0.033, eave + 0.044, h, 0.026, shade(body, 1.11))
          }
        }
      }
      if (
        k < values.length - 1 &&
        h2 > h1 + 0.04 &&
        h2 > wallTop(values[k + 1]) + 0.04 &&
        h2 > eave + 0.94
      )
        peaks.push(r)
      if (range >= 324) continue
      roofs.quad(at(l, h1), at(r, h2), edge(b), edge(a), 1, 1, roofTone)
      const lip = detailed ? 0.036 : 0
      edges.quad(edge(a, lip), edge(b, lip), edge(b, 0.144), edge(a, 0.144), 1, 1, trim)
      dark.quad(
        at(l, h1 - 0.144),
        at(r, h2 - 0.144),
        edge(b, 0.144),
        edge(a, 0.144),
        1,
        1,
        shade(trim, 0.53),
      )
      if (detailed) {
        edges.quad(edge(a), edge(b), edge(b, lip), edge(a, lip), 1, 1, shade(roofTone, 1.3))
        dark.quad(
          at(l, h1 - 0.215, 0.027),
          at(r, h2 - 0.215, 0.027),
          at(r, h2 - 0.147, 0.027),
          at(l, h1 - 0.147, 0.027),
          1,
          1,
          shade(body, 0.48),
        )
      }
    }
    // Keep the gutter on the level eave. A rectangular downspout with a
    // short offset under the soffit breaks up the broad end of a ranch.
    if (
      near &&
      northwest &&
      pitched &&
      width >= 3.5 &&
      values.length === 2 &&
      Math.abs(wallTop(0) - wallTop(1)) < 0.04 &&
      wallTop(0) < eave + 0.08
    ) {
      const left = edge(0, 0.084),
        right = edge(1, 0.084)
      const lip = ([x, y, z], h) => [x + nx * 0.085, y + h, z + nz * 0.085]
      const zinc = shade(trim, 0.69)
      aluminum.quad(
        lip(left, 0.035),
        lip(right, 0.035),
        lip(right, -0.059),
        lip(left, -0.059),
        1,
        1,
        zinc,
      )
      aluminum.quad(left, right, lip(right, -0.059), lip(left, -0.059), 1, 1, shade(zinc, 0.74))
      const s = (seed + i) % 2 ? 0.126 : width - 0.126
      const over = edge(s / width, 0.13)
      const elbow = over[1] - 0.27
      const foot = Math.max(bottom + 0.12, grade(s) - 0.085)
      solid(aluminum, s - 0.046, s + 0.046, foot, elbow, 0.146, zinc, 0.048)
      const side = (d, h) => [over[0] + dx * d, over[1] + h, over[2] + dz * d]
      aluminum.quad(
        at(s - 0.046, elbow, 0.146),
        at(s + 0.046, elbow, 0.146),
        side(0.046, 0),
        side(-0.046, 0),
        1,
        1,
        zinc,
      )
      for (const k of [-0.046, 0.046]) {
        aluminum.quad(
          at(s + k, elbow, 0.048),
          at(s + k, elbow, 0.146),
          side(k, 0),
          side(k, 0.084),
          1,
          1,
          shade(zinc, 0.77),
        )
      }
      for (const y of [foot + 0.41, elbow - 0.31])
        plane(aluminum, s - 0.071, s + 0.071, y, y + 0.032, 0.16, shade(zinc, 0.61))
    }
    // A low external stack is recessed against the eave rather than rising
    // above the map height. Limit it to intact, near-rectangular side walls.
    if (
      !chimney &&
      allowStack &&
      !facing &&
      width > 5 &&
      area > 0.97 * short.length * long.length &&
      Math.abs(u - v) < 0.01 &&
      cap(u) < eave + 0.05
    ) {
      const atX = width * 0.31
      const chimneySkin = materials.kilnRed || structure
      const inset = -0.69
      solid(
        chimneySkin,
        atX - 0.245,
        atX + 0.245,
        eave - 0.21,
        top - 0.26,
        -0.21,
        [1, 0.85, 0.74],
        inset,
      )
      plane(chimneySkin, atX - 0.245, atX + 0.245, eave - 0.21, top - 0.26, inset, [1, 0.85, 0.74])
      solid(structure, atX - 0.294, atX + 0.294, top - 0.261, top - 0.168, -0.16, stone, inset - 0.05)
      plane(structure, atX - 0.294, atX + 0.294, top - 0.261, top - 0.168, inset - 0.05, stone)
      chimney = true
    }
    if (width < 1.35 || range > 370) continue

    function glass(l, r, b, t, d, id, type = 0) {
      glazing.quad(
        at(l, b, d),
        at(r, b, d),
        at(r, t, d),
        at(l, t, d),
        1,
        1,
        room,
        2 * ((seed + (id + 1) * 167 + 31 * i) % 997),
        type,
      )
    }
    function frame(l, r, b, t, door = false) {
      const c = trim,
        h = 0.067
      plane(dark, l - 0.089, r + 0.089, b - 0.058, t + 0.09, 0.035, shadow)
      for (const side of [l - h, r]) plane(structure, side, side + h, b - 0.04, t + h, 0.108, c)
      plane(structure, l, r, t, t + h, 0.108, c)
      if (!door) plane(structure, l, r, b - h, b, 0.116, c)
      if (near) {
        for (const side of [l, r])
          structure.quad(
            at(side, b, 0.046),
            at(side, b, 0.113),
            at(side, t, 0.113),
            at(side, t, 0.046),
            1,
            1,
            shade(c, 0.61),
          )
        if (!door) solid(structure, l - 0.106, r + 0.106, b - 0.084, b - 0.036, 0.207, c, 0.053)
      }
    }
    // Work in metres along this wall. Keep the entry on the lower floor
    // and fit the surrounding windows to the actual remaining wall spans.
    const zones = [[0.36, width - 0.36]]
    const entry = (center, width, threshold) => {
      const [x, y, z] = at(center, threshold)
      return { x, y, z, nx, nz, width, edge: i, ground: grade(center) }
    }
    if (
      w === garageFace &&
      garages &&
      !street?.road?.major &&
      width >= (facing ? 6.25 : 3.85) &&
      (surveyedDrive || seed % 4 !== 0 || !facing)
    ) {
      const first = surveyedDrive ? fraction > 0.5 : (seed >>> 10) % 2 === 0
      const double =
        width >= (facing ? 9.6 : 5.74) &&
        (surveyedDrive ? strip >= 4.5 : !facing || (northwest ? seed % 3 !== 0 : seed % 3 === 1))
      const garageWidth = double ? 4.86 : 2.95
      const center = surveyedDrive
        ? clamp(
            width * fraction,
            garageWidth / 2 + (facing && first ? 2.38 : 0.31),
            width - garageWidth / 2 - (facing && !first ? 2.38 : 0.31),
          )
        : !facing
          ? width / 2
          : first
            ? width - 0.48 - garageWidth / 2
            : 0.48 + garageWidth / 2
      const l = center - garageWidth / 2,
        r = center + garageWidth / 2
      const h = Math.max(grade(l), grade(r)) + 0.066
      if (h + 2.34 < eave && Math.abs(grade(l) - grade(r)) < 0.455) {
        result.garage = entry(center, garageWidth, h)
        garageDoor({
          at,
          plane,
          solid,
          materials,
          edges,
          l,
          r,
          h,
          bottom,
          seed,
          coastal: style === 'san-francisco',
          trim,
          wood,
          glass: room,
          near,
          detailed,
        })
        if (!facing) zones.length = 0
        else if (first) zones[0][1] = l - 0.39
        else zones[0][0] = r + 0.39
      }
    }
    if (facing && width >= 2.15) {
      const [a, b] = zones.shift()
      const doorX = a + (b - a) * [0.29, 0.5, 0.71][(seed >>> 14) % 3]
      const l = clamp(doorX - 0.47, a, b - 0.94),
        r = l + 0.94,
        mid = (l + r) / 2
      const step = grade(mid) + Math.min(0.38, Math.max(0.14, eave - grade(mid) - 2.51))
      if (eave - step > 2.14) {
        result.door = entry(mid, 0.94, step)
        frame(l, r, step, step + 2.04, true)
        plane(structure, l, r, step, step + 2.04, 0.06, wood)
        glass(l + 0.15, r - 0.15, step + 1.05, step + 1.855, 0.076, 152, 2)
        if (near) {
          plane(structure, l + 0.13, r - 0.13, step + 0.21, step + 0.88, 0.085, shade(wood, 1.35))
          solid(aluminum, l + 0.077, l + 0.12, step + 0.92, step + 1.02, 0.142, [0.42, 0.26, 0.09])
        }
        const porch = Math.min(northwest ? 0.77 : 0.53, l - a + 0.19, b - r + 0.19)
        if (detailed) {
          const stairs = Math.ceil((step - grade(mid)) / 0.16)
          const foot = Math.max(bottom, Math.min(grade(l - porch), grade(r + porch)) - 0.85)
          for (let k = 0; k < stairs; k++)
            solid(
              edges,
              l - porch,
              r + porch,
              foot,
              step - (k * (step - grade(mid))) / stairs,
              1.02 - (stairs - 1 - k) * 0.246,
              shade(stone, 1 - k * 0.1),
              k ? 1.02 - (stairs - k) * 0.246 : 0,
            )
          if (eave - step > 2.53) {
            const left = l - porch,
              right = r + porch
            solid(structure, left, right, step + 2.26, step + 2.41, 1.012, trim)
            if (porch > 0.34) {
              for (const side of [left + 0.17, right - 0.17]) {
                // Return all four sides of each free-standing porch post.
                const post = (w, low, high, color) => {
                  solid(structure, side - w, side + w, low, high, 0.733 + w, color, 0.733 - w)
                  plane(structure, side - w, side + w, low, high, 0.733 - w, shade(color, 0.72))
                }
                post(0.07, foot, step + 2.27, trim)
                if (near) {
                  post(0.119, foot, step + 0.56, shade(body, 0.83))
                  post(0.145, step + 0.56, step + 0.64, trim)
                  post(0.112, step + 2.13, step + 2.26, trim)
                }
              }
            }
            const ceiling = step + 2.41
            const peak = Math.min(eave - 0.12, ceiling + 0.44)
            if (
              pitched &&
              peak > ceiling + 0.11 &&
              !['arid', 'warm', 'tropical'].includes(style) &&
              seed % 3 !== 0
            ) {
              for (const end of [left, right]) {
                const roofEdge = at(end, ceiling, 1.055)
                const crest = at(mid, peak, 1.055)
                roofs.quad(
                  at(end, ceiling, 0.008),
                  at(mid, peak, 0.008),
                  crest,
                  roofEdge,
                  1,
                  1,
                  roofTone,
                )
                edges.quad(
                  roofEdge,
                  crest,
                  at(mid, peak - 0.054, 1.055),
                  at(end, ceiling - 0.054, 1.055),
                  1,
                  1,
                  trim,
                )
              }
              for (const p of [at(left, ceiling, 1), at(right, ceiling, 1), at(mid, peak, 1)])
                structure.vertex(p, 0, 0, shade(body, 0.8))
            } else if (pitched) {
              roofs.quad(
                at(left, peak),
                at(right, peak),
                at(right, ceiling, 1.045),
                at(left, ceiling, 1.045),
                1,
                0.5,
                roofTone,
              )
              for (const end of [left, right])
                for (const p of [at(end, ceiling), at(end, peak), at(end, ceiling, 1.045)])
                  structure.vertex(p, 0, 0, shade(trim, 0.76))
            }
            dark.quad(
              at(left, step + 2.25, 0.01),
              at(right, step + 2.25, 0.01),
              at(right, step + 2.25, 1.012),
              at(left, step + 2.25, 1.012),
              1,
              1,
              shade(trim, 0.6),
            )
          }
        }
        zones.push([a, l - porch - 0.12], [r + porch + 0.12, b])
      } else zones.push([a, b])
    }
    if (detailed && width > 3)
      for (const center of peaks) {
        if (center > 0.61 && center < width - 0.61) {
          const h = eave + 0.38
          plane(dark, center - 0.231, center + 0.231, h, h + 0.33, 0.054, shadow)
          for (let k = 0; k < 5; k++)
            plane(
              structure,
              center - 0.222,
              center + 0.222,
              h + 0.062 * k,
              h + 0.062 * k + 0.022,
              0.074,
              trim,
            )
        }
      }
    for (let level = 0; level < count; level++) {
      for (const [lo, hi] of level ? [[0.36, width - 0.36]] : zones) {
        if (hi - lo < 1.13) continue
        const side = northwest && !facing
        const wallSeed = Math.imul(seed + 29 * i + 43 * level, 0x9e3779b1) >>> 0
        const spacing = side ? 3.37 + (wallSeed % 5) * 0.22 : 2.83 + (seed % 6) * 0.17
        const n = clamp(Math.round((hi - lo) / spacing), 1, 10)
        const unit = (hi - lo) / n
        const utility = side && n > 1 ? (wallSeed >>> 8) % n : -1
        const back = side && nx * face.nx + nz * face.nz < -0.92
        for (let k = 0; k < n; k++) {
          const center = lo + unit * (k + 0.5)
          const small = k === utility
          const picture = side && !small && !level && ((k + wallSeed) % 3 === 0 || back) && unit > 2.84
          const double = (facing && n <= 2 && unit > 2.65) || picture
          const half = Math.min(
            small ? 0.486 : picture ? 1.24 : double ? 1.09 : 0.686,
            unit * 0.5 - 0.157,
          )
          const l = center - half,
            r = center + half
          const floorY = base + floor * level
          const sill = Math.max(floorY + (small ? 1.46 : picture ? 0.6 : 0.832), grade(center) + 0.54)
          const head = Math.min(eave - 0.286, floorY + 2.28, sill + (picture ? 1.66 : 1.406))
          if (head - sill < 0.61) continue
          if (detailed) frame(l, r, sill, head)
          glass(l, r, sill, head, 0.056, level * 37 + k + Math.floor(lo * 5), small ? 2 : 0)
          if (detailed) {
            if (picture) {
              for (const s of [center - half * 0.55, center + half * 0.55])
                plane(structure, s - 0.034, s + 0.034, sill, head, 0.111, trim)
            } else if (double || small)
              plane(structure, center - 0.037, center + 0.037, sill, head, 0.1, trim)
            if (!small && !picture && (!northwest || (wallSeed + k) % 4 !== 0))
              plane(
                structure,
                l,
                r,
                sill + 0.63 * (head - sill),
                sill + 0.63 * (head - sill) + 0.043,
                0.095,
                trim,
              )
            if (style === 'mediterranean' && hi - lo > 2.8 * n)
              for (const left of [l - 0.317, r + 0.118])
                plane(structure, left, left + 0.2, sill, head, 0.105, wood)
          }
        }
      }
    }
  }
  return result
}
