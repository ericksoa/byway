import { Color } from 'three'
import { roofline } from './roofs.js'
import { wallFinish } from './cladding.js'

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const shade = (c, gain) => c.map((v) => v * gain)
const rgb = (color) => new Color(color).toArray()
const charcoal = [0.051, 0.059, 0.068]
const mullion = [0.187, 0.202, 0.212]
const dark = [0.019, 0.026, 0.03]
const stone = [0.433, 0.423, 0.381]
const fascias = [0x344642, 0x676460, 0x4c5256, 0x614339, 0x475664, 0x40534f]
const pale = [0xdcd4c4, 0xe5e2df, 0xc7bfb1, 0xbbc5cb, 0xb2b6b4]
const roofColors = [0x817f76, 0x646968, 0x71695f, 0x707475]
const valid = (c) =>
  typeof c === 'string' && (/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(c) || Object.hasOwn(Color.NAMES, c))

// Estimate the architecture only. Tenant signs and photographs have their
// own evidence and are never drawn or assigned by this renderer.
export function drawCommercial({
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
  style,
  front,
  kind,
}) {
  const ring = b.outline
  if (
    !['retail', 'commercial', 'industrial', 'auxiliary'].includes(kind) ||
    b.base > 0 ||
    b.facility ||
    b.survey ||
    b.tapers ||
    meta?.photos ||
    !ring ||
    ring.length < 3 ||
    ring.length > 128 ||
    !grounds.every(Number.isFinite)
  )
    return false
  const shed = kind === 'auxiliary'
  const workshop = shed || kind === 'industrial'
  const shop = kind === 'retail'
  const height = top - base
  if (height < (shed ? 1.75 : 2.4) || height > (shed ? 6.5 : 16.5)) return false
  let twice = 0,
    wide = 0,
    best = 0
  const widths = ring.map(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length]
    twice += x * v - u * z
    const w = Math.hypot(u - x, v - z)
    if (w > wide) {
      wide = w
      best = i
    }
    return w
  })
  if (wide < 1.65 || Math.abs(twice) < 5) return false
  if (!(widths[front] > 1.65)) front = best
  const winding = Math.sign(twice)
  const { structure, aluminum, glazing } = materials
  const shadow = materials.shadow || structure
  const metal = materials.shutter || structure
  const concrete = materials.concreteWall || structure
  const warm = ['arid', 'mediterranean', 'tropical', 'warm'].includes(style)
  const accent = rgb(fascias[(seed >>> 8) % fascias.length])
  const trim = rgb(pale[(seed >>> 14) % pale.length])
  const explicit = b.color || meta?.color
  const tone = valid(explicit) ? rgb(explicit) : explicit && tint ? tint : trim
  const role = meta?.material
    ? wallFinish(design || { style: 'industrial', material: 'concreteWall', seed }, meta)
    : shed
      ? warm
        ? 'stucco'
        : seed % 2
          ? 'timber'
          : 'concreteWall'
      : workshop
        ? seed % 4 === 1
          ? 'kilnRed'
          : 'concreteWall'
        : warm
          ? 'stucco'
          : ['ashlar', 'stucco', 'kilnRed', 'sandstone'][(seed >>> 3) % 4]
  const skin = materials[role] || structure
  const facade = role === 'timber' ? shade(tone, 2.9) : explicit ? shade(tone, 1.8) : [1, 0.975, 0.94]
  const roofColor = b.roofColor || meta?.roofColor
  const shape = b.roofShape ?? meta?.roofShape
  const roofShape =
    typeof shape === 'number'
      ? shape
      : ({ flat: 0, hipped: 1, pyramidal: 1, dome: 2, gabled: 3, gable: 3, skillion: 4, mansard: 5 }[
          shape
        ] ?? (shed && !warm ? 3 : 0))
  const rise = clamp(
    Number(b.rise || meta?.roofHeight) || Math.min(shed ? 0.82 : 1.94, height * 0.21),
    0,
    Math.max(0, height - (shed ? 1.9 : 2.46)),
  )
  const roof = {
    ...b,
    roofShape,
    rise,
    roofColor: valid(roofColor) ? '#' + new Color(roofColor).getHexString() : undefined,
  }
  const pitched = roofShape > 0 && rise > 0.01
  const eave = pitched
    ? roofline({ b: roof, meta, seed, base, top, roofs, polygon, edges, tint: tone, distance })
    : top
  const parapet = Math.min(height * 0.11, shed ? 0.16 : shop ? 0.72 : 0.52)
  const deck = top - parapet
  if (!pitched) polygon(roofs, ring, deck, rgb(roof.roofColor || roofColors[seed % 4]))
  const floors =
    shed || workshop
      ? 1
      : clamp(
          Math.floor(Number(meta?.levels) || height / (shop ? 4.35 : 3.56)),
          1,
          Math.max(1, Math.min(4, Math.floor((eave - base) / 3.1))),
        )
  const storey = (eave - base - (pitched ? 0.12 : parapet)) / floors
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length
    const a = ring[i],
      e = ring[j],
      width = widths[i]
    if (width < 0.01) continue
    const dx = (e[0] - a[0]) / width,
      dz = (e[1] - a[1]) / width,
      nx = winding * dz,
      nz = -winding * dx
    const at = (x, y, d = 0) => [a[0] + dx * x + nx * d, y, a[1] + dz * x + nz * d]
    const grade = (x) => grounds[i] + ((grounds[j] - grounds[i]) * x) / width
    const view = corridor?.wall?.(a, e, nx, nz, width)
    const range = view?.distance ?? distance
    const street = i === front
    const detail = range < 214 && (street || !view || view.facing < 25)
    const close = detail && range < 145
    const face = (batch, l, r, b, t, d, c) => {
      if (t <= b || r <= l) return
      batch.quad(
        at(l, b, d),
        at(r, b, d),
        at(r, t, d),
        at(l, t, d),
        (r - l) / 3,
        (t - b) / 3,
        c,
        l / 3,
        b / 3,
      )
    }
    const cap = (batch, l, r, y, o, d, c) =>
      batch.quad(at(l, y, o), at(r, y, o), at(r, y, d), at(l, y, d), 1, 1, c)
    // Box sections have closed returns where a low camera can see under them.
    function piece(batch, l, r, b, t, d, c, o = 0.008) {
      face(batch, l, r, b, t, d, c)
      if (!detail) return
      for (const x of [l, r])
        batch.quad(at(x, b, o), at(x, b, d), at(x, t, d), at(x, t, o), 1, 1, shade(c, 0.76))
      cap(batch, l, r, t, o, d, c)
      if (b > base + 1.6) cap(batch, l, r, b, o, d, shade(c, 0.56))
    }
    const plinth = Math.min(eave - 0.32, Math.max(base + 0.14, Math.min(grounds[i], grounds[j]) + 0.28))
    face(concrete, 0, width, bottom, plinth, 0, [0.81, 0.8, 0.79])
    face(skin, 0, width, plinth, eave, 0, facade)
    if (!pitched) {
      // Preserve mapped height at the coping. The actual membrane sits
      // below it, with a raised parapet and a metal drip edge.
      face(structure, 0, width, deck, top - 0.04, 0.016, workshop ? accent : shade(trim, 0.66))
      face(edges, 0, width, top - 0.065, top, 0.093, shade(accent, 1.35))
      cap(edges, 0, width, top, -0.06, 0.093, accent)
    }
    if (range > 330 || width < 1.74) continue
    const head = Math.min(eave - (pitched ? 0.12 : parapet + 0.07), base + storey - 0.18)
    const office = kind === 'commercial'
    const service = !street && width >= 9 && i === (front + Math.floor(ring.length / 2)) % ring.length
    const glassColor = design?.glass || [0.22, 0.29, 0.32]
    function lights(l, r, b, t, slot, lobby = false) {
      if (r - l < 0.28 || t - b < 0.25) return
      const panes = clamp(Math.round((r - l) / (lobby ? 1.57 : 1.36)), 1, 18)
      const spacing = (r - l) / panes
      face(shadow, l - 0.04, r + 0.04, b - 0.04, t + 0.045, 0.025, dark)
      for (let k = 0; k < panes; k++) {
        const x = l + spacing * k,
          q = x + spacing
        const room = (seed + 673 * i + slot * 57 + k) % 997
        glazing.quad(
          at(x, b, 0.047),
          at(q, b, 0.047),
          at(q, t, 0.047),
          at(x, t, 0.047),
          1,
          1,
          glassColor,
          2 * room,
          lobby ? 4 : 2,
        )
        if (detail) face(aluminum, x - 0.024, x + 0.024, b, t, 0.093, mullion)
      }
      if (detail) {
        face(aluminum, r - 0.024, r + 0.024, b, t, 0.093, mullion)
        face(aluminum, l, r, b - 0.052, b, 0.103, mullion)
        face(aluminum, l, r, t, t + 0.055, 0.093, mullion)
        if (lobby && t - b > 1.79) face(aluminum, l, r, t - 0.45, t - 0.398, 0.093, mullion)
      }
    }
    function entry(x, w) {
      const l = x - w * 0.5,
        r = x + w * 0.5,
        y = grade(x) + 0.065
      const h = Math.min(head, y + 2.36)
      if (h < y + 1.9 || l < 0.16 || r > width - 0.16) return
      lights(l, r, y, h, 60, true)
      if (!detail) return
      face(structure, l, r, y, y + 0.235, 0.102, accent)
      face(aluminum, x - 0.026, x + 0.026, y, h, 0.119, trim)
      for (const f of [l - 0.126, r + 0.036])
        piece(structure, f, f + 0.09, y - 0.22, h + 0.1, 0.184, accent)
      if (close)
        for (const f of [x - 0.114, x + 0.079])
          piece(edges, f, f + 0.036, y + 0.79, y + 1.23, 0.171, stone, 0.103)
      if (h + 0.32 < eave) {
        const over = Math.min(l - 0.04, width - r - 0.04, shop ? 1.34 : 0.62)
        piece(structure, l - over, r + over, h + 0.123, h + 0.291, 0.986, accent)
        face(aluminum, l - over, r + over, h + 0.128, h + 0.162, 0.991, trim)
        if (close)
          for (const f of [l + 0.09, r - 0.09])
            piece(aluminum, f - 0.039, f + 0.039, h + 0.046, h + 0.198, 0.88, mullion)
      }
    }
    function bay(x, w, maxHeight, slot) {
      const l = x - w * 0.5,
        r = x + w * 0.5
      const y = Math.max(grade(l), grade(r)) + 0.043
      const h = Math.min(eave - (pitched ? 0.12 : parapet + 0.15), y + maxHeight)
      if (h < y + 1.78) return
      face(shadow, l - 0.09, r + 0.09, y - 0.2, h + 0.09, 0.027, dark)
      face(metal, l, r, y, h, 0.045, shade(trim, 1.2))
      if (!detail) return
      for (const a of [l - 0.096, r + 0.01])
        piece(structure, a, a + 0.086, y - 0.13, h + 0.145, 0.158, accent)
      piece(structure, l - 0.11, r + 0.11, h, h + 0.149, 0.186, accent)
      if (close) {
        for (let a = y + 0.43; a < h; a += 0.43) face(aluminum, l, r, a, a + 0.016, 0.055, mullion)
        if (w > 2.64 && h - y > 2.32) lights(l + 0.21, r - 0.21, y + 1.56, y + 1.99, slot)
        if (!shed)
          for (const a of [l - 0.18, r + 0.115])
            piece(structure, a, a + 0.063, y - 0.22, y + 0.77, 0.48, stone, 0.37)
      }
    }
    if (detail && width > 4.5) {
      const pitch = width / Math.max(1, Math.round(width / (workshop ? 6.3 : 8.5)))
      if (!street && !service) {
        for (let x = 0.11; x < width - 0.15; x += pitch)
          piece(structure, x - 0.08, x + 0.08, grade(x) - 0.24, eave - 0.08, 0.096, shade(accent, 0.89))
      }
    }
    if (shed) {
      if (street) bay(width / 2, Math.min(width - 0.65, width >= 3.26 ? 2.85 : 1.37), 2.27, 1)
      continue
    }
    if (workshop) {
      if (street) {
        const reserve = width >= 11 ? 4.65 : 0
        if (reserve) {
          entry(1.12, 1.06)
          lights(2.01, 4.12, grade(3.06) + 0.967, Math.min(head, grade(3.06) + 2.24), 24)
        }
        const available = width - reserve
        const n = clamp(Math.floor(available / 5.15), 1, 8)
        const cell = available / n
        for (let k = 0; k < n; k++)
          bay(reserve + (k + 0.5) * cell, Math.min(3.37, cell - 0.74), 4.12, 5 + k)
      } else if (service && width > 12) bay(width * 0.31, 3.2, 3.89, 33)
      // Ventilation slots sit high on the blank side walls.
      else if (detail && width > 9 && height > 4.5)
        for (let k = 0; k < 2; k++) {
          const x = width * 0.33 + k * 1.45
          face(metal, x, x + 1.13, eave - 1.97, eave - 1.25, 0.049, [0.37, 0.39, 0.43])
        }
      continue
    }
    if (!street) {
      if (service) entry(width * 0.72, 1.07)
      else if (office && width > 8 && i === (front + 1) % ring.length)
        lights(0.89, Math.min(6.4, width - 0.83), base + 1.16, head, 56)
      continue
    }
    // Street-facing retail receives a glazed entrance and a few display
    // sections. Blank returns and loading lanes are not imaginary tenants.
    const center = width * (width > 8 ? [0.31, 0.5, 0.69][seed % 3] : 0.5)
    const opening = width > 4.6 ? 1.78 : 1.03
    entry(center, opening)
    const strips = [
      [0.34, center - opening / 2 - 0.28],
      [center + opening / 2 + 0.28, width - 0.34],
    ]
    for (const [lo, hi] of strips) {
      if (hi - lo < 1.04) continue
      const n = clamp(Math.round((hi - lo) / 6.3), 1, 10)
      const bayWidth = (hi - lo) / n
      for (let k = 0; k < n; k++) {
        const l = lo + k * bayWidth + 0.104,
          r = l + bayWidth - 0.104
        const sill = Math.max(grade(l), grade(r)) + (shop ? 0.32 : 0.78)
        const t = Math.min(head, sill + (shop ? 2.51 : 1.89))
        if (t - sill < 0.82) continue
        lights(l, r, sill, t, k + 3, true)
        if (detail) {
          piece(structure, l - 0.098, l + 0.004, sill - 0.3, t + 0.1, 0.168, shade(trim, 0.66))
          piece(structure, l - 0.098, r + 0.056, t + 0.052, t + 0.17, 0.19, accent)
        }
      }
    }
    if (detail && height > 3.97) piece(structure, 0, width, head + 0.029, head + 0.182, 0.155, accent)
    for (let n = 1; n < floors; n++) {
      const y = base + n * storey
      const bays = clamp(Math.floor(width / 4.12), 1, 14)
      for (let k = 0; k < bays; k++) {
        const span = width / bays
        if (span > 1.65)
          lights(
            span * (k + 0.119),
            span * (k + 0.881),
            y + 0.76,
            y + Math.min(storey - 0.44, 2.48),
            n * 19 + k,
          )
      }
    }
  }
  return true
}
