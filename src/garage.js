// A sectional door sits behind a returned jamb. The threshold extends down
// the low side of the lot so the concrete never floats on a cross slope.
export function garageDoor({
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
  coastal = false,
  trim,
  wood,
  glass,
  near,
  detailed,
}) {
  const { structure, glazing, aluminum } = materials
  const dark = materials.shadow || structure
  const tint = (c, k) => c.map((x) => x * k)
  const width = r - l,
    top = h + 2.15
  // Narrow attached garages have several common door treatments. Use the
  // same footprint key at every distance and keep the opening itself fixed.
  const style = coastal ? (seed >>> 21) % 5 : 0
  const timber = style === 2 || (seed >>> 11) % 5 === 1
  const color = timber
    ? style === 2
      ? [0.266, 0.124, 0.063]
      : tint(wood, 1.55)
    : coastal && (seed >>> 3) % 3
      ? [
          [0.082, 0.121, 0.111],
          [0.19, 0.223, 0.255],
          [0.457, 0.405, 0.306],
          [0.117, 0.105, 0.099],
        ][(seed >>> 13) % 4]
      : tint(trim, 0.81)
  const seal = [0.043, 0.038, 0.033]
  plane(dark, l - 0.09, r + 0.09, h - 0.029, top + 0.054, 0.032, seal)
  plane(structure, l, r, h + 0.028, top, 0.054, color)
  if (!detailed) return
  const sill = Math.max(bottom, h - 1.1)
  solid(edges, l - 0.18, r + 0.18, sill, h, 0.825, [0.33, 0.314, 0.28])
  for (const x of [l - 0.197, r + 0.047]) solid(structure, x, x + 0.15, sill, top, 0.182, trim)
  solid(structure, l - 0.21, r + 0.21, top, top + 0.136, 0.215, trim)
  dark.quad(at(l, top, 0.05), at(r, top, 0.05), at(r, top, 0.21), at(l, top, 0.21), 1, 1, seal)
  for (const x of [l - 0.047, r + 0.047])
    structure.quad(
      at(x, h, 0.045),
      at(x, h, 0.185),
      at(x, top, 0.185),
      at(x, top, 0.045),
      1,
      1,
      tint(trim, 0.45),
    )
  if (style === 1 || style === 2) {
    // Carriage doors pair vertical boards and divided lights. A flush
    // timber tilt-up has horizontal boards, with individual stain variation.
    const horizontal = style === 2
    const n = horizontal ? 12 : 16
    const inset = horizontal ? 0.045 : 0.125
    const high = horizontal ? top - 0.048 : top - 0.64
    for (let j = 0; j < n; j++) {
      const u = j / n,
        v = (j + 1) / n
      const tone = tint(color, 0.77 + 0.31 * ((Math.imul(seed + j, 0x9e3779b1) >>> 0) / 4294967296))
      const x0 = horizontal ? l + inset : l + inset + (width - inset * 2) * u
      const x1 = horizontal ? r - inset : l + inset + (width - inset * 2) * v
      const y0 = h + 0.074 + (horizontal ? (high - h - 0.074) * u : 0)
      const y1 = horizontal ? h + 0.074 + (high - h - 0.074) * v : high
      plane(structure, x0, x1, y0, y1, 0.082, tone)
      plane(
        dark,
        x0,
        horizontal ? x1 : x0 + 0.018,
        y0,
        horizontal ? y0 + 0.018 : y1,
        0.093,
        tint(color, 0.29),
      )
    }
    if (horizontal) {
      solid(aluminum, r - 0.31, r - 0.14, h + 0.84, h + 0.887, 0.161, seal, 0.081)
      return
    }
    const mid = (l + r) / 2
    for (const x of [l + 0.105, mid + 0.075]) {
      const end = x + width / 2 - 0.18
      plane(dark, x, end, top - 0.573, top - 0.109, 0.077, seal)
      const low = top - 0.545,
        high = top - 0.137
      glazing.quad(
        at(x + 0.027, low, 0.087),
        at(end - 0.027, low, 0.087),
        at(end - 0.027, high, 0.087),
        at(x + 0.027, high, 0.087),
        1,
        1,
        glass,
        2 * (seed % 983),
        2,
      )
      for (const part of [1 / 3, 2 / 3]) {
        const bar = x + part * (end - x)
        plane(structure, bar - 0.024, bar + 0.024, low, high, 0.109, trim)
      }
    }
    solid(structure, l, r, top - 0.675, top - 0.595, 0.117, color, 0.054)
    solid(structure, mid - 0.063, mid + 0.063, h + 0.026, top, 0.121, color, 0.054)
    for (const x of [mid - 0.145, mid + 0.105])
      solid(aluminum, x, x + 0.04, h + 0.78, h + 1.06, 0.157, seal, 0.081)
    return
  }
  const columns = width > 4 ? 6 : style === 3 ? 2 : 4
  const rows = 4,
    pitch = (top - h) / rows
  for (let row = 1; row < rows; row++) {
    const y = h + row * pitch
    plane(dark, l, r, y - 0.014, y + 0.012, 0.068, tint(color, 0.29))
  }
  const lights = style !== 4 && (seed >>> 5) % 4 !== 2
  for (let column = 0; column < columns; column++) {
    const x = l + ((column + 0.5) * width) / columns,
      half = (width * 0.402) / columns
    if (lights) {
      const low = top - pitch * 0.77,
        high = top - pitch * 0.24
      plane(dark, x - half, x + half, low - 0.032, high + 0.032, 0.079, seal)
      glazing.quad(
        at(x - half + 0.03, low, 0.098),
        at(x + half - 0.03, low, 0.098),
        at(x + half - 0.03, high, 0.098),
        at(x - half + 0.03, high, 0.098),
        1,
        1,
        glass,
        2 * ((seed + column + 131) % 983),
        2,
      )
      if (near && timber) plane(structure, x - 0.016, x + 0.016, low, high, 0.117, color)
    }
    if (!near) continue
    // Bevels catch the sun at different angles as the car goes past.
    for (let row = 0; row < rows - Number(lights); row++) {
      const low = h + row * pitch + 0.095,
        high = low + 0.34
      const corners = (k, d) => [
        at(x - half + k, low + k, d),
        at(x + half - k, low + k, d),
        at(x + half - k, high - k, d),
        at(x - half + k, high - k, d),
      ]
      const outer = corners(0, 0.055),
        inner = corners(0.044, 0.097)
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        structure.quad(outer[i], outer[j], inner[j], inner[i], 1, 1, tint(color, i === 0 ? 0.48 : 0.86))
      }
      structure.quad(...inner, 1, 1, tint(color, 1.07))
    }
  }
  if (near) {
    const mid = (l + r) / 2
    solid(aluminum, mid - 0.108, mid + 0.108, h + 0.765, h + 0.813, 0.149, seal, 0.055)
    if (timber) plane(dark, mid - 0.014, mid + 0.014, h, top, 0.078, seal)
  }
}
