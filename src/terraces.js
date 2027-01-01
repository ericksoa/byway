import { Color } from 'three'
import { roofline } from './roofs.js'
import { bayWindow } from './facade-depth.js'
import { garageDoor } from './garage.js'
import { wallFinish } from './cladding.js'
import { metrics } from './neighborhood.js'

// Painted wood, muted plaster and contrasting trim for attached West Coast
// homes. An inventoried paint, roof or material always takes precedence.
const coastal = [0x9db0b6, 0xb2ac97, 0xe0d0ac, 0xc08972, 0xe0e1d7, 0x8b9d93, 0x8792a2, 0xb6a3a4]
const enamel = [0x243e47, 0x55332a, 0x6c2525, 0x283d30, 0x252427, 0x69725b, 0xc1bdb0]
const shadow = [0.029, 0.027, 0.025],
  coping = [0.39, 0.36, 0.3],
  iron = [0.059, 0.056, 0.05]
const rgb = (n) => new Color(n).toArray()
const shade = (tone, k) => tone.map((c) => c * k)
const valid = (c) =>
  typeof c === 'string' && (/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(c) || Object.hasOwn(Color.NAMES, c))
const shapes = { flat: 0, hipped: 1, gabled: 3, gable: 3, skillion: 4, mansard: 5 }

// Keep a continuous roof and footprint, including rows that turn a corner.
// Unit widths and fittings are estimates. No address or tenant is invented.
export function drawTerrace({
  b,
  meta,
  kind,
  grounds,
  bottom,
  base,
  top,
  seed = 0,
  style = 'temperate',
  front,
  street: frontage,
  roofs,
  edges,
  polygon,
  materials,
  corridor,
  design,
  distance = 0,
}) {
  const ring = b.outline
  if (
    !ring ||
    ring.length < 3 ||
    ring.length > 95 ||
    b.base ||
    b.tapers ||
    b.survey ||
    b.facility ||
    meta?.photos ||
    (kind && kind !== 'terrace') ||
    /^(commercial|industrial|office|retail|school|apartments|garage|hotel|warehouse)$/.test(
      meta?.use || b.use,
    ) ||
    grounds.length !== ring.length ||
    !grounds.every(Number.isFinite)
  )
    return false
  const shape = metrics(ring),
    high = Math.max(...grounds),
    room = top - high
  if (
    !shape ||
    shape.area < 19 ||
    shape.area > 4600 ||
    shape.narrow < 2.7 ||
    shape.long > 210 ||
    room < 2.55 ||
    top - base > 16
  )
    return false
  const widths = ring.map(([x, z], i) => {
    const [a, c] = ring[(i + 1) % ring.length]
    return Math.hypot(a - x, c - z)
  })
  const longest = Math.max(...widths)
  if (!(widths[front] >= 3)) front = widths.indexOf(longest)
  if (widths[front] < 3) return false
  const sf = style === 'san-francisco'
  const brick = ['temperate', 'cold', 'pacific-northwest'].includes(style)
  const sunny = ['arid', 'warm', 'mediterranean', 'tropical'].includes(style)
  const simple = shape.area > 0.85 * shape.long * shape.narrow
  const surface = meta?.material || b.material
  const finish = surface
    ? wallFinish({ material: 'stucco', seed }, { material: surface })
    : brick
      ? 'kilnRed'
      : style === 'east-asia'
        ? 'ashlar'
        : 'stucco'
  const { structure, glazing, aluminum } = materials
  const painted = sf && !surface && materials.paintedPlaster
  const skin = painted || materials[finish] || structure
  const body = valid(meta?.color || b.color)
    ? rgb(meta?.color || b.color)
    : sf && !surface
      ? rgb(coastal[(seed >>> 8) % coastal.length])
      : [1, 0.985, 0.965]
  const tile = meta?.roofColor || b.roofColor
  const roofColor = valid(tile) ? tile : sunny ? '#9b5841' : style === 'oceania' ? '#777974' : '#474950'
  const explicit = b.roofShape ?? meta?.roofShape
  const roofShape =
    (typeof explicit === 'string' ? shapes[explicit] : explicit) ??
    (sf || style === 'arid' ? 0 : simple ? 3 : 1)
  const levels = Math.max(
    1,
    Math.min(
      4,
      Math.floor(room / 2.45),
      Math.round(meta?.levels || b.levels || Math.max(1, room / 3.45)),
    ),
  )
  const pitch = sunny ? 0.14 : style === 'oceania' ? 0.18 : 0.235
  const rise = roofShape
    ? Math.max(
        0,
        Math.min(
          Number(b.rise || meta?.roofHeight) || Math.min(2.7, shape.narrow * pitch),
          room - levels * 2.45,
        ),
      )
    : 0
  // A single narrow dwelling shares its long side walls with its neighbours.
  const turn = b.turn ?? (widths[front] < shape.long * 0.66 && shape.long < 19 ? 1 : 0)
  const eave = roofline({
    b: { ...b, roofShape, roofColor, rise, turn },
    meta,
    seed,
    base,
    top,
    roofs,
    polygon,
    edges,
    tint: body,
    distance,
  })
  const connections = {}
  const narrowUnit = widths[front] < 7.5 && longest < 19
  for (const [i, width] of widths.entries()) {
    if (width < 0.02) continue
    const j = (i + 1) % ring.length,
      [x, z] = ring[i],
      [u, v] = ring[j]
    const dx = (u - x) / width,
      dz = (v - z) / width,
      nx = shape.winding * dz,
      nz = -shape.winding * dx
    const view = corridor?.wall?.(ring[i], ring[j], nx, nz, width)
    const range = view?.distance ?? distance
    const street = i === front || (!sf && !narrowUnit && width >= 13 && (!view || view.facing < 0))
    const detail = range < 177 && street && (!view || view.facing < 16),
      near = detail && range < 108
    const point = (s, h, d = 0) => [x + s * dx + d * nx, h, z + s * dz + d * nz]
    // terrainPatch reserves 32 cm beneath the surveyed elevation for the
    // street deck. Set urban stoops and level garage slabs on that lowered
    // surface. The roof and upper floors retain the surveyed vertical datum.
    const pavementDrop = sf && street && frontage ? 0.32 : 0
    const grade = (s) => grounds[i] - pavementDrop + ((grounds[j] - grounds[i]) * s) / width
    // Keep scanned brick courses at the same physical scale across units.
    function face(batch, l, r, a, b, d, color) {
      batch.quad(
        point(l, a, d),
        point(r, a, d),
        point(r, b, d),
        point(l, b, d),
        (r - l) / 3,
        (b - a) / 3,
        color,
        l / 3,
        a / 3,
      )
    }
    function block(batch, l, r, a, b, d, color, back = 0) {
      face(batch, l, r, a, b, d, color)
      batch.quad(
        point(l, b, back),
        point(r, b, back),
        point(r, b, d),
        point(l, b, d),
        (r - l) / 3,
        (d - back) / 3,
        color,
      )
      for (const s of [l, r])
        batch.quad(
          point(s, a, back),
          point(s, b, back),
          point(s, b, d),
          point(s, a, d),
          (b - a) / 3,
          (d - back) / 3,
          shade(color, 0.78),
        )
      if (back < 0) face(batch, l, r, a, b, back, color)
    }
    const span = sf ? 7.65 : brick ? 4.95 : style === 'east-asia' ? 4.6 : 5.85
    const units = Math.max(1, Math.round(width / span))
    const bay = width / units
    // A high point far back on a hillside lot is unrelated to the sidewalk.
    // Work down from the common roof to the high end of the address wall.
    const wallGrade = sf ? Math.max(grounds[i], grounds[j]) : high
    const stories =
      sf && !meta?.levels && !b.levels
        ? Math.max(levels, Math.min(4, Math.round((eave - wallGrade) / 3.27)))
        : levels
    const pitchY = (eave - wallGrade) / stories
    if (!street || width < 3 || range >= 300) {
      face(skin, 0, width, bottom, eave, 0, body)
      if (range >= 300 || width < 3 || ((narrowUnit || sf) && width > widths[front] * 1.3)) continue
    }
    if (detail) {
      block(edges, 0, width, eave - 0.15, eave, 0.25, iron)
      face(structure, 0, width, eave - 0.22, eave - 0.15, 0.09, coping)
      if (stories > 1)
        block(structure, 0, width, wallGrade + pitchY - 0.08, wallGrade + pitchY + 0.015, 0.105, coping)
      if (sf) {
        const crown = rgb((seed >>> 6) % 3 === 1 ? 0x464d4c : 0xe2d9c7)
        block(structure, 0, width, eave - 0.189, eave - 0.077, 0.433, crown)
        block(structure, 0, width, eave - 0.316, eave - 0.198, 0.174, shade(crown, 0.74))
        if (near && seed % 3 !== 0) {
          const brackets = Math.ceil(width / 0.64)
          for (let m = 0; m < brackets; m++) {
            const mid = ((m + 0.5) * width) / brackets
            block(structure, mid - 0.059, mid + 0.059, eave - 0.397, eave - 0.189, 0.331, crown)
          }
        }
      }
    }
    for (let k = 0; k < units; k++) {
      const n = Math.imul(seed + 79 * i + 97 * k, 0x9e3779b1) >>> 0
      const left = k * bay,
        right = left + bay
      const timber = (n >>> 11) % 5 === 0 ? rgb(0x494847) : rgb(0xe4ded0)
      const tint = shade(body, 0.89 + ((n >>> 8) % 6) * 0.041)
      const pair = (k + seed) % 2 === 0
      const entry = left + (pair ? 0.21 : 0.79) * bay
      const window = left + (pair ? 0.646 : 0.354) * bay
      const foot = sf ? Math.max(grade(entry - 0.47), grade(entry + 0.47)) + 0.12 : grade(entry) + 0.14
      const glass = design?.glass || [0.14, 0.195, 0.21]
      const id = n % 983
      if (street) face(skin, left, right, bottom, eave, 0, tint)
      if (detail) {
        face(
          structure,
          left,
          right,
          Math.max(bottom, Math.min(grade(left), grade(right)) - 0.38),
          foot + 0.06,
          0.017,
          shade(coping, 0.68),
        )
        if (k && pair)
          block(
            aluminum,
            left - 0.047,
            left + 0.047,
            Math.max(bottom, foot - 0.3),
            eave - 0.1,
            0.13,
            iron,
          )
      }
      // Paired stacks stand inside the wall, with clay pots below the
      // building's crown. Omit them on explicit flat roofs and in hot regions.
      if (street && brick && eave < top - 0.93 && range < 235 && (k % 2 === 1 || units === 1)) {
        const s = units === 1 ? bay * 0.23 : left
        const brickBatch = materials.kilnRed || structure
        block(brickBatch, s - 0.41, s + 0.41, eave - 0.065, top - 0.45, -0.62, [0.88, 0.78, 0.74], -1.14)
        block(edges, s - 0.46, s + 0.46, top - 0.45, top - 0.33, -0.56, coping, -1.2)
        if (detail)
          for (const m of [-0.2, 0.2]) {
            block(
              structure,
              s + m - 0.105,
              s + m + 0.105,
              top - 0.33,
              top - 0.075,
              -0.77,
              [0.265, 0.094, 0.046],
              -0.99,
            )
            block(
              structure,
              s + m - 0.124,
              s + m + 0.124,
              top - 0.075,
              top,
              -0.75,
              [0.33, 0.124, 0.065],
              -1.01,
            )
          }
      }
      function pane(l, r, a, b, slot, depth = 0.058) {
        glazing.quad(
          point(l, a, depth),
          point(r, a, depth),
          point(r, b, depth),
          point(l, b, depth),
          1,
          1,
          glass,
          2 * (id + slot),
          0,
        )
      }
      function sash(mid, w, sill, head, slot) {
        const l = mid - w / 2,
          r = mid + w / 2
        pane(l, r, sill, head, slot)
        if (!detail) return
        face(materials.shadow || structure, l - 0.104, r + 0.104, sill - 0.09, head + 0.1, 0.032, shadow)
        for (const s of [l - 0.068, r])
          face(structure, s, s + 0.068, sill - 0.044, head + 0.053, 0.105, timber)
        face(structure, l, r, head, head + 0.057, 0.104, timber)
        const joint = head - (head - sill) * 0.4
        face(structure, l, r, joint, joint + 0.05, 0.089, timber)
        if (!near) return
        block(structure, l - 0.14, r + 0.14, sill - 0.09, sill + 0.014, 0.21, coping)
        block(structure, l - 0.135, r + 0.135, head + 0.065, head + 0.18, 0.134, coping)
        if (w > 1.05) face(structure, mid - 0.023, mid + 0.023, sill, head, 0.096, timber)
        if (sunny)
          for (const s of [l - 0.28, r + 0.09])
            face(materials.shutter || structure, s, s + 0.19, sill, head, 0.09, iron)
      }
      if (street) {
        const l = entry - 0.455,
          r = entry + 0.455
        const color = rgb(enamel[(n >>> 12) % enamel.length])
        face(structure, l, r, foot, foot + 2.07, 0.063, color)
        if (detail) {
          const base = Math.max(bottom, Math.min(grade(l - 0.17), grade(r + 0.17)) - 0.82)
          block(edges, l - 0.17, r + 0.17, base, foot, 0.49, coping)
          if (sf && foot - grade(entry) > 0.18)
            block(edges, l - 0.17, r + 0.17, base, foot - 0.136, 0.765, shade(coping, 0.84), 0.49)
          for (const s of [l - 0.092, r])
            block(structure, s, s + 0.092, foot, foot + 2.08, 0.155, timber)
          block(structure, l - 0.12, r + 0.12, foot + 2.07, foot + 2.19, 0.185, coping)
          pane(l + 0.135, r - 0.135, foot + 1.15, foot + 1.887, 1, 0.081)
          if (near) {
            for (const s of [l + 0.1, entry + 0.045])
              face(structure, s, s + 0.312, foot + 0.14, foot + 0.79, 0.09, shade(color, 1.55))
            face(aluminum, l + 0.26, r - 0.26, foot + 0.9, foot + 0.97, 0.105, [0.42, 0.26, 0.09])
          }
        }
      }
      const sashWidth = Math.min(1.7, bay * 0.365)
      // A level threshold must fit entirely between grade and the floor belt.
      const garageWidth = Math.min(3.04, bay * 0.512)
      const gl = window - garageWidth / 2,
        gr = window + garageWidth / 2
      const threshold = Math.max(grade(gl), grade(gr)) + 0.053
      const garage =
        sf &&
        street &&
        !frontage?.road?.major &&
        stories >= 2 &&
        garageWidth >= 2.56 &&
        n % 5 !== 1 &&
        threshold + 2.38 < wallGrade + pitchY &&
        Math.abs(grade(gl) - grade(gr)) < 0.45
      if (sf && street && frontage && units === 1) {
        const anchor = (s, width, y) => {
          const [x, , z] = point(s, y)
          return { x, y, z, nx, nz, width, edge: i, ground: grade(s) }
        }
        connections.door = anchor(entry, 0.91, foot)
        if (garage) connections.garage = anchor(window, garageWidth, threshold)
      }
      if (garage)
        garageDoor({
          at: point,
          plane: face,
          solid: block,
          materials,
          edges,
          l: gl,
          r: gr,
          h: threshold,
          bottom,
          seed: n,
          coastal: true,
          trim: timber,
          wood: rgb(enamel[(n >>> 14) % enamel.length]),
          glass,
          near,
          detailed: detail,
        })
      for (let floor = 0; floor < stories; floor++) {
        if (!floor && garage) continue
        const y = floor ? wallGrade + pitchY * floor : sf ? grade(window) + 0.14 : foot
        const sill = y + 0.64,
          head = Math.min(eave - (sf ? 0.53 : 0.36), y + Math.min(sf ? 2.42 : 2.09, pitchY - 0.36))
        if (sf && floor && street && range < 245 && bay > 4.62 && (n >>> 3) % 7 !== 0) {
          const half = Math.min(2.12, bay * 0.274)
          const inset = Math.min(0.52, half * 0.48)
          const l = window - half + inset,
            r = window + half - inset
          const depth = 0.64 + (n % 3) * 0.095
          const cap = y + pitchY - (floor === stories - 1 ? 0.32 : 0)
          bayWindow({
            pt: (s, h, d) => point(s * width, h, d),
            materials,
            width,
            l: window - half,
            r: window + half,
            a: sill,
            b: head,
            floor: y,
            pitch: cap - y,
            first: floor === 1,
            last: floor === stories - 1,
            glass,
            roomID: id + floor * 8,
            tone: tint,
            depth,
            skin,
          })
          // The window band wraps continuously around both angled cheeks.
          if (detail) {
            const joint = head - (head - sill) * 0.31
            for (const s of [l, r])
              block(
                structure,
                s - 0.052,
                s + 0.052,
                y + 0.075,
                cap,
                depth + 0.058,
                timber,
                depth - 0.052,
              )
            const panes = r - l > 2.36 ? 3 : 2
            for (let m = 1; m < panes; m++) {
              const s = l + (m * (r - l)) / panes
              face(structure, s - 0.034, s + 0.034, sill, head, depth + 0.037, timber)
            }
            for (const h of [joint, sill - 0.072, head]) {
              face(structure, l, r, h, h + 0.058, depth + 0.044, timber)
              for (const [edge, inner] of [
                [window - half, l],
                [window + half, r],
              ])
                structure.quad(
                  point(edge, h, 0.054),
                  point(inner, h, depth + 0.044),
                  point(inner, h + 0.058, depth + 0.044),
                  point(edge, h + 0.058, 0.054),
                  1,
                  1,
                  timber,
                )
            }
            block(edges, l - 0.075, r + 0.075, y, y + 0.088, depth + 0.109, timber, depth - 0.041)
            if (floor === stories - 1)
              block(
                edges,
                l - 0.099,
                r + 0.099,
                cap - 0.106,
                cap + 0.025,
                depth + 0.117,
                timber,
                depth - 0.044,
              )
            if (near && n % 3 !== 2) {
              const c = shade(timber, 0.64)
              for (let m = 0; m < panes; m++) {
                const a = l + (m * (r - l)) / panes + 0.09,
                  b = l + ((m + 1) * (r - l)) / panes - 0.09
                face(structure, a, b, y + 0.158, sill - 0.165, depth + 0.031, c)
                face(skin, a + 0.041, b - 0.041, y + 0.197, sill - 0.206, depth + 0.062, tint)
              }
            }
          }
        } else if (!floor && detail && brick && bay > 4.25 && (seed >>> 4) % 3 !== 0) {
          const half = Math.min(1.21, bay * 0.246)
          bayWindow({
            pt: (s, h, d) => point(s * width, h, d),
            materials,
            width,
            l: window - half,
            r: window + half,
            a: sill,
            b: head,
            floor: foot - 0.14,
            pitch: head - foot + 0.31,
            first: true,
            last: true,
            glass,
            roomID: id + 5,
            tone: tint,
            depth: 0.53,
            skin,
          })
          // The centre pane meets the angled cheeks of the projecting bay.
          const inset = Math.min(0.52, half * 0.48)
          const l = window - half + inset,
            r = window + half - inset
          for (const s of [l, window, r])
            face(structure, s - 0.028, s + 0.028, sill, head, 0.549, timber)
          face(structure, l, r, head - 0.41, head - 0.36, 0.547, timber)
          block(edges, l - 0.074, r + 0.074, head + 0.108, head + 0.19, 0.65, iron, 0.515)
        } else sash(window, sashWidth, sill, head, 10 + 2 * floor)
        if (floor || !street) sash(entry, Math.min(0.96, bay * 0.246), sill, head, 11 + 2 * floor)
      }
    }
  }
  return connections.door ? connections : true
}
