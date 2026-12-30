import { roofline } from './roofs.js'

const shade = (c, s) => c.map((a) => a * s)
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
const xyz = ([x, z], y) => [x, y, z]

// A centre inside every oriented edge half-plane is in the kernel of
// the footprint. Only then can we inset a whole storey without bridging
// a courtyard, crossing a re-entrant corner or reversing a road cut.
export function terracePlan(b, seed) {
  const ring = b.outline
  if (
    b.base ||
    b.tapers ||
    b.roofShape != null ||
    b.roofColor ||
    b.height < 10 ||
    ring.length > 24 ||
    ring.length < 3
  )
    return
  let x = 0,
    z = 0,
    area = 0,
    long = 0,
    axis
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      e = ring[(i + 1) % ring.length],
      w = len(a, e)
    x += a[0]
    z += a[1]
    area += a[0] * e[1] - e[0] * a[1]
    if (w > long) {
      axis = [(e[0] - a[0]) / w, (e[1] - a[1]) / w]
      long = w
    }
  }
  if (!axis || Math.abs(area) < 175) return
  x /= ring.length
  z /= ring.length
  let radius = Infinity
  for (let i = 0; i < ring.length; i++) {
    const [a, c] = ring[i],
      [u, v] = ring[(i + 1) % ring.length]
    const d = (Math.sign(area) * ((u - a) * (z - c) - (v - c) * (x - a))) / Math.hypot(u - a, v - c)
    if (!(d > 3.55)) return
    radius = Math.min(radius, d)
  }
  const steps =
    b.height >= 61 ? 1 + ((seed >>> 9) % 2) : b.height >= 19 && (seed >>> 9) % 4 !== 0 ? 1 : 0
  return { x, z, radius, axis, steps }
}

// Draw the terrace and roof plant within the published total height. The
// building still starts on its original footprint. Measured parts and roof
// forms always use their own source rings, including clipping corrections.
export function buildingTop(options) {
  const { b, meta, seed, top, base, distance, design, tint, roofs, polygon, wall, edges } = options
  const plan = terracePlan(b, seed)
  if (
    options.intact === false ||
    !plan ||
    /church|cathedral|chapel|pavilion|stadium|tower|monument/.test(meta?.use || '')
  )
    return { eave: roofline(options), removed: 0 }
  const {
    x,
    z,
    radius,
    axis: [ux, uz],
  } = plan
  const modern = ['curtain', 'ribbon', 'fin'].includes(design.style)
  const restricted = /parking|warehouse|industrial|storage|garage/.test(meta?.use || '')
  const height = top - base
  const levels = Math.max(
    2,
    Math.min(
      Math.floor(height / 2.5),
      Math.round(Number(meta?.levels) || height / (modern ? 3.76 : 3.36)),
    ),
  )
  const steps = restricted ? 0 : Math.min(plan.steps, levels - 2)
  const plant = Math.min(3.9, 1.3 + ((seed >>> 13) % 6) * 0.41, height * 0.148)
  const deck = top - plant
  const pitch = (deck - base) / levels
  const removed = steps
    ? Math.max(steps, Math.min(levels - 2, Math.round(levels * (0.15 + (seed % 5) * 0.04))))
    : 0
  const eave = deck - removed * pitch
  if (eave < (options.groundMax ?? base) + 4.9) return { eave: roofline(options), removed: 0 }
  const stone = shade(tint, 0.73)
  const gray = [0.14, 0.143, 0.151],
    metal = [0.3, 0.302, 0.298],
    dark = [0.054, 0.061, 0.067]
  let ring = b.outline
  const inset = (r, t) => r.map(([a, c]) => [a + (x - a) * t, c + (z - c) * t])
  function belt(batch, outside, inside, y, h, color, windows = 0) {
    for (let i = 0; i < outside.length; i++) {
      const j = (i + 1) % outside.length
      const w = len(outside[i], outside[j])
      batch.quad(
        xyz(outside[i], y),
        xyz(outside[j], y),
        xyz(inside[j], h),
        xyz(inside[i], h),
        windows ? Math.max(1, Math.round(w / 3.3)) / 5 : w / 4,
        windows ? windows / 5 : 1,
        color,
      )
    }
  }
  // Tread, inside return and coping. No overlapping filled roof under
  // the recessed level, even on long, narrow and irregular footprints.
  function terrace(low, next) {
    const lip = inset(ring, 0.17 / radius)
    belt(edges, ring, ring, low, low + 0.36, stone)
    belt(edges, ring, lip, low + 0.36, low + 0.36, metal)
    belt(edges, lip, lip, low + 0.36, low, gray)
    if (next) belt(roofs, lip, next, low, low, gray)
    else polygon(roofs, lip, low, gray)
  }
  let start = eave
  for (let i = 0; i < steps; i++) {
    const floors =
      steps === 1
        ? removed
        : i === 0
          ? removed - Math.max(1, Math.floor(removed * 0.4))
          : Math.max(1, Math.floor(removed * 0.4))
    const next = inset(ring, Math.min(0.27, (1.38 + 0.45 * ((seed >>> (i + 1)) % 4)) / radius))
    terrace(start, next)
    ring = next
    const finish = start + floors * pitch
    belt(wall, ring, ring, start, finish - 0.34, modern ? shade(tint, 0.83) : tint, floors)
    belt(edges, ring, ring, finish - 0.34, finish - 0.21, dark)
    belt(edges, ring, ring, finish - 0.21, finish, stone)
    start = finish
  }
  terrace(deck)
  // Reserve the central disk of the innermost roof for lift overrun,
  // ducts and condenser housings. Dimensions are in real-world metres.
  const r = Math.min(9, radius * 0.47)
  const point = (a, c) => [x + r * (ux * a - uz * c), z + r * (uz * a + ux * c)]
  function box(l, b, w, d, h, body, cap) {
    const footprint = [point(l, b), point(l + w, b), point(l + w, b + d), point(l, b + d)]
    belt(edges, footprint, footprint, deck, deck + h, body)
    polygon(roofs, footprint, deck + h, cap)
    return footprint
  }
  const core = box(-0.58, -0.4, 0.68, 0.84, plant, stone, metal)
  if (distance < 233) {
    for (let i = 1; i <= 3; i++)
      belt(
        edges,
        core,
        inset(core, -0.016),
        top - plant * 0.24 * i,
        top - plant * 0.24 * i + 0.075,
        dark,
      )
    for (let i = 0; i < 2; i++) {
      const unit = box(0.23, -0.45 + i * 0.49, 0.39, 0.37, 0.54 * plant, gray, metal)
      belt(edges, unit, inset(unit, -0.012), deck + 0.33 * plant, deck + 0.49 * plant, dark)
    }
  }
  return { eave, removed }
}
