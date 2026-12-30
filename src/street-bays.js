import { arch } from './facade-depth.js'
// All pieces stay inside the retained wall's extent. Distant bays use just
// glass and a reveal. At street level the frame edges catch real side light.
export function streetBay({
  materials,
  pt,
  width,
  start,
  end,
  y,
  entry,
  seed,
  k,
  design,
  near,
  garage,
  elaborate = false,
}) {
  const { glazing, shadow, aluminum, shutter, structure } = materials
  const span = (end - start) * width
  const modern = ['curtain', 'ribbon', 'fin'].includes(design.style)
  const domestic = ['house', 'residential', 'courtyard'].includes(design.style)
  const sill = y + (entry || garage ? -0.065 : domestic ? 0.72 : modern ? 0.18 : 0.43)
  const head = y + (garage ? 3.04 : domestic ? 2.61 : modern ? 3.19 : 2.88)
  const dressed = elaborate && span > 1.42 && start * width > 0.155 && (1 - end) * width > 0.155
  const curved =
    dressed &&
    !garage &&
    !entry &&
    (design.style === 'stone' || (design.style === 'masonry' && (seed >>> 3) % 3 !== 1))
  const frame = modern ? [0.134, 0.142, 0.15] : domestic ? [0.46, 0.42, 0.37] : [0.081, 0.075, 0.067]
  const tone = design.stone.map((c) => c * (modern ? 0.45 : garage ? 0.63 : 0.71))
  const dark = [0.023, 0.021, 0.019]
  function point(x, h, d) {
    return pt(start + x / width, h, d)
  }
  function panel(batch, l, r, b, t, d, c) {
    batch.quad(
      point(l, b, d),
      point(r, b, d),
      point(r, t, d),
      point(l, t, d),
      (r - l) / 3,
      (t - b) / 3,
      c,
    )
  }
  function upright(l, r, b, t, d) {
    panel(aluminum, l, r, b, t, d, frame)
    for (const x of [l, r])
      aluminum.quad(point(x, b, 0.057), point(x, b, d), point(x, t, d), point(x, t, 0.057), 1, 1, frame)
  }
  const inset = garage ? 0.085 : 0.045
  panel(shadow, -0.042, span + 0.042, sill - 0.05, curved ? head - 0.21 : head + 0.06, 0.036, dark)
  if (garage) panel(shutter, 0, span, sill, head, 0.054, tone)
  else {
    const id = ((seed + Math.imul(k + 13, 757)) >>> 0) % 997
    glazing.quad(
      point(0, sill, 0.054),
      point(span, sill, 0.054),
      point(span, head, 0.054),
      point(0, head, 0.054),
      1,
      1,
      design.glass,
      id * 2,
      entry ? 4 : modern ? 2 : domestic ? 0 : 4,
    )
  }
  if (!near && !elaborate) return
  if (dressed) {
    const skin = materials[design.material] || structure
    const cap = curved ? head - Math.min(0.91, 0.37 * span) : head
    if (curved) {
      arch({ point, span, head, tone, materials, skin })
      panel(aluminum, 0, span, cap - 0.031, cap + 0.034, 0.121, frame)
    }
    // Cast piers, a plinth and returned underside make cart entrances
    // and ground-floor showrooms read as sheltered openings.
    const sillColor = tone.map((v) => v * 0.71)
    if (!modern || entry)
      for (const x of [0, span]) {
        const l = x === 0 ? -0.132 : span - 0.033,
          r = x === 0 ? 0.033 : span + 0.132
        for (const [b, t, d, c] of [
          [y - 0.12, y + 0.38, 0.274, sillColor],
          [y + 0.38, cap - 0.112, 0.211, tone],
          [cap - 0.112, cap, 0.247, sillColor],
        ]) {
          panel(structure, l, r, b, t, d, c)
          for (const side of [l, r]) {
            structure.quad(
              point(side, b, 0.025),
              point(side, b, d),
              point(side, t, d),
              point(side, t, 0.025),
              1,
              1,
              sillColor,
            )
          }
          structure.quad(
            point(l, t, 0.025),
            point(r, t, 0.025),
            point(r, t, d),
            point(l, t, d),
            1,
            1,
            tone,
          )
        }
      }
    if (!garage && !domestic && !entry) {
      if (!curved && !modern) {
        panel(structure, -0.13, span + 0.13, head, head + 0.19, 0.235, tone)
        structure.quad(
          point(-0.13, head, 0.04),
          point(span + 0.13, head, 0.04),
          point(span + 0.13, head, 0.235),
          point(-0.13, head, 0.235),
          1,
          1,
          dark,
        )
      }
      if (span > 2.4) upright(span * 0.5 - 0.024, span * 0.5 + 0.024, sill, cap, 0.124)
      panel(aluminum, 0, span, cap - 0.318, cap - 0.27, 0.12, frame)
      panel(aluminum, 0, span, sill + 0.055, sill + 0.082, 0.126, frame)
    }
    if (garage) {
      panel(aluminum, 0, span, y + 1.74, y + 2.18, 0.079, frame)
      for (let i = 0; i < 5; i++)
        panel(shadow, ((i + 0.09) * span) / 5, ((i + 0.91) * span) / 5, y + 1.8, y + 2.12, 0.082, dark)
      for (let i = 0; i < 9; i++)
        panel(aluminum, 0, span, y + 0.149 * i, y + 0.149 * i + 0.018, 0.079, frame)
    }
  }
  for (const at of [0, span])
    upright(at - inset, at + inset, sill, curved ? head - Math.min(0.91, 0.37 * span) : head, 0.15)
  if (!curved) panel(aluminum, -inset, span + inset, head - 0.045, head + 0.035, 0.16, frame)
  panel(aluminum, 0, span, sill, sill + 0.075, 0.14, frame)
  if (garage) {
    panel(aluminum, -0.12, span + 0.12, head + 0.05, head + 0.23, 0.24, frame)
    return
  }
  if (entry) {
    if (dressed) {
      const shade = modern ? [0.094, 0.13, 0.15] : [0.09, 0.098, 0.095]
      const y0 = head - 0.105
      structure.quad(
        point(-0.11, y0, 0.05),
        point(span + 0.11, y0, 0.05),
        point(span + 0.11, y0 - 0.034, 0.912),
        point(-0.11, y0 - 0.034, 0.912),
        1,
        1,
        shade,
      )
      panel(aluminum, -0.11, span + 0.11, y0 - 0.136, y0 - 0.029, 0.912, frame)
      for (const dx of [0.21, span - 0.21]) {
        aluminum.quad(
          point(dx, head + 0.084, 0.016),
          point(dx + 0.019, head + 0.084, 0.016),
          point(dx + 0.019, y0 - 0.028, 0.826),
          point(dx, y0 - 0.028, 0.826),
          1,
          1,
          dark,
        )
      }
    }
    const center = span * 0.5
    const half = Math.min(0.97, span * 0.45)
    for (const at of [center - half, center, center + half])
      upright(at - 0.033, at + 0.033, sill, y + 2.29, 0.122)
    panel(aluminum, 0, span, y + 2.27, y + 2.35, 0.135, frame)
    for (const at of [center - 0.14, center + 0.14])
      panel(aluminum, at - 0.02, at + 0.02, y + 0.85, y + 1.37, 0.19, [0.65, 0.58, 0.45])
    panel(aluminum, 0, span, y - 0.055, y + 0.12, 0.153, frame)
  } else {
    if (!dressed && span > 2.6 && modern)
      upright(span * 0.5 - 0.025, span * 0.5 + 0.025, sill, head, 0.105)
    const lip = domestic ? 0.283 : 0.194
    const c = modern ? frame : tone
    panel(structure, -0.09, span + 0.09, sill - 0.112, sill + 0.026, lip, c)
    structure.quad(
      point(-0.09, sill + 0.026, lip),
      point(span + 0.09, sill + 0.026, lip),
      point(span + 0.09, sill + 0.026, 0.06),
      point(-0.09, sill + 0.026, 0.06),
      1,
      1,
      c,
    )
    if (!modern && !curved) panel(structure, -0.12, span + 0.12, head + 0.04, head + 0.17, 0.19, tone)
  }
}
