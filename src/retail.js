// One metric coordinate system per shop. Keep all modules within the
// surviving tenant bay and within the 1.2 m clearance allowance. The
// entrance is recessed relative to the displays, never behind the wall.
export function retailBay({
  materials,
  awnings,
  x,
  z,
  nx,
  nz,
  ground,
  width,
  height,
  seed,
  design,
  kind,
  canopy,
  paint,
  near,
}) {
  const { glazing, aluminum, structure, shadow } = materials
  const p = (u, y, d) => [
    x + nz * (u - width / 2) + nx * d,
    ground + y,
    z - nx * (u - width / 2) + nz * d,
  ]
  const dark = [0.024, 0.022, 0.02],
    brass = [0.62, 0.49, 0.28]
  const light = seed % 7 === 2
  const frame = light ? [0.34, 0.32, 0.28] : seed & 4 ? [0.15, 0.116, 0.076] : [0.057, 0.062, 0.068]
  const jamb = Math.min(0.18, Math.max(0.065, width * 0.044))
  const lintel = height - Math.min(height * 0.24, canopy ? 0.63 : 0.71)
  const glassZ = 0.295
  const glassColor = [design.glass[0], design.glass[1], Math.min(0.99, (0.1 * width) / lintel)]
  const u0 = 2 * (seed % 997),
    v0 = 6 + 2 * (kind - 4)
  function box(batch, left, right, bottom, top, back, front, color) {
    const a = p(left, bottom, front),
      b = p(right, bottom, front),
      c = p(right, top, front),
      d = p(left, top, front)
    const w = (right - left) / 3,
      h = (top - bottom) / 3,
      t = (front - back) / 3
    batch.quad(a, b, c, d, w, h, color)
    if (!near && t < 0.04) return
    const l = p(left, bottom, back),
      r = p(right, bottom, back),
      s = p(right, top, back),
      q = p(left, top, back)
    batch.quad(l, a, d, q, t, h, color)
    batch.quad(b, r, s, c, t, h, color)
    batch.quad(d, c, s, q, w, t, color)
    batch.quad(l, r, b, a, w, t, color)
  }
  function glass(l, r, sill, depth) {
    // The four vertical coordinates of every opening share a single optical
    // volume. Mullions and door frames must not restart the room panorama.
    glazing.quad(
      p(l, sill, depth),
      p(r, sill, depth),
      p(r, lintel, depth),
      p(l, lintel, depth),
      (r - l) / width,
      1 - sill / lintel,
      glassColor,
      u0 + l / width,
      v0 + sill / lintel,
    )
  }
  const pair = width > 5.6 && (kind === 4 || (seed & 1) !== 0)
  const opening = Math.min(width - jamb * 2, pair ? 1.94 : 1.09)
  const room = width - 2 * jamb - opening
  const arrangement = width < 4.6 ? seed % 2 : seed % 3
  const doorL = jamb + room * (arrangement === 0 ? 0 : arrangement === 1 ? 1 : 0.5)
  const doorR = doorL + opening
  const baseH = [0.18, 0.39, 0.54, 0.24][(seed >>> 3) % 4]
  const plinth = kind === 4 || kind === 5 || kind === 7
  const facing = plinth ? materials.timber : materials.granite
  const stain = plinth ? [0.57, 0.42, 0.28] : [0.62, 0.58, 0.56]
  const transom = Math.min(2.23, lintel - 0.19)
  const trim = (l, r, y, h, depth) => box(aluminum, l, r, y, y + h, depth - 0.025, depth + 0.043, frame)
  function display(l, r) {
    if (r - l < 0.002) return
    box(facing, l, r, -0.2, baseH, 0.034, 0.341, stain)
    box(aluminum, l, r, baseH - 0.04, baseH + 0.025, 0.29, 0.39, frame)
    glass(l, r, baseH, glassZ)
    const n = Math.max(1, Math.round((r - l) / (1.55 + (seed % 11) * 0.07)))
    for (let i = 1; i < n; i++) {
      const u = l + ((r - l) * i) / n
      box(aluminum, u - 0.024, u + 0.024, baseH, lintel, glassZ - 0.005, 0.369, frame)
    }
    if (lintel > 2.46 && (seed % 4 !== 2 || plinth)) trim(l, r, transom, 0.05, glassZ)
  }
  display(jamb, doorL)
  display(doorR, width - jamb)
  for (const edge of [0, width - jamb]) {
    box(structure, edge, edge + jamb, -0.23, lintel, 0.018, 0.409, frame)
    if (near) box(aluminum, edge + jamb * 0.26, edge + jamb * 0.74, 0.12, lintel, 0.407, 0.427, frame)
  }
  // Dark returns at each side of the entrance, a metal threshold and a
  // sheltered soffit. Hardware faces the street in either ring orientation.
  const doorZ = 0.071
  glass(doorL, doorR, 0, doorZ)
  for (const u of [doorL, doorR]) {
    box(shadow, u - 0.042, u + 0.042, -0.03, lintel, 0.032, 0.322, dark)
    box(aluminum, u - 0.052, u + 0.052, -0.03, lintel, 0.31, 0.399, frame)
  }
  box(facing, doorL, doorR, -0.09, 0.027, 0.04, 0.465, stain)
  trim(doorL, doorR, 0.025, 0.118, doorZ)
  trim(doorL, doorR, transom, 0.074, doorZ)
  if (pair)
    box(
      aluminum,
      doorL + opening * 0.5 - 0.044,
      doorL + opening * 0.5 + 0.044,
      0.02,
      transom,
      doorZ,
      0.124,
      frame,
    )
  if (near) {
    for (const i of pair ? [-1, 1] : [1]) {
      const u = pair ? doorL + opening * 0.5 + i * 0.13 : doorR - 0.135
      const top = Math.min(1.41, transom - 0.1)
      const bottom = Math.min(0.87, top - 0.25)
      box(aluminum, u - 0.016, u + 0.016, bottom, top, 0.155, 0.19, brass)
      for (const y of [bottom + 0.025, top - 0.045])
        box(aluminum, u - 0.014, u + 0.014, y, y + 0.021, doorZ, 0.16, brass)
    }
  }
  box(structure, 0, width, lintel, height, 0.019, 0.464, paint)
  box(aluminum, 0, width, lintel - 0.033, lintel + 0.023, 0.29, 0.494, frame)
  box(aluminum, 0, width, height - 0.037, height + 0.015, 0.05, 0.514, frame)
  if (!canopy) return { depth: 0.477, signY: (lintel + height) * 0.5, maxSign: height - lintel - 0.09 }
  // Folded awning with an opaque valance and closed ends. Short shops
  // cannot fit a canopy above the pedestrian clearance plane.
  const roll = height - 0.34,
    lip = height - 0.62
  const cloth = paint.map((n) => n * 1.19)
  awnings.quad(
    p(0, height, 0.482),
    p(width, height, 0.482),
    p(width, roll, 1.04),
    p(0, roll, 1.04),
    1,
    1,
    cloth,
  )
  box(awnings, 0, width, lip, roll, 1.008, 1.04, paint)
  for (const u of [0, width]) {
    const a = p(u, height, 0.482),
      b = p(u, roll, 1.04),
      c = p(u, roll, 0.482)
    for (const v of [a, b, c]) awnings.vertex(v, 0, 0, cloth)
  }
  if (near) {
    const ribs = Math.max(1, Math.round(width / 2.3))
    for (let i = 0; i <= ribs; i++) {
      const u = 0.032 + ((width - 0.064) * i) / ribs
      box(aluminum, u - 0.011, u + 0.011, roll - 0.018, roll + 0.003, 0.465, 1.013, frame)
    }
    box(awnings, 0, width, lip + 0.013, lip + 0.029, 1.04, 1.049, light ? dark : [0.81, 0.755, 0.59])
  }
  return { depth: 1.052, signY: (roll + lip) * 0.5, maxSign: height - lintel - 0.15 }
}
