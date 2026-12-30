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
}) {
  const { glazing, shadow, aluminum, shutter, structure } = materials
  const span = (end - start) * width
  const modern = ['curtain', 'ribbon', 'fin'].includes(design.style)
  const domestic = ['house', 'residential', 'courtyard'].includes(design.style)
  const sill = y + (entry || garage ? -0.065 : domestic ? 0.72 : modern ? 0.18 : 0.43)
  const head = y + (garage ? 3.04 : domestic ? 2.61 : modern ? 3.19 : 2.88)
  const frame = modern ? [0.134, 0.142, 0.15] : domestic ? [0.46, 0.42, 0.37] : [0.081, 0.075, 0.067]
  const tone = design.stone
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
  panel(shadow, -0.045, span + 0.045, sill - 0.05, head + 0.06, 0.036, dark)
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
      entry ? 4 : modern ? 2 : 0,
    )
  }
  if (!near) return
  for (const at of [0, span]) upright(at - inset, at + inset, sill, head, 0.15)
  panel(aluminum, -inset, span + inset, head - 0.045, head + 0.035, 0.16, frame)
  panel(aluminum, 0, span, sill, sill + 0.075, 0.14, frame)
  if (garage) {
    panel(aluminum, -0.12, span + 0.12, head + 0.05, head + 0.23, 0.24, frame)
    return
  }
  if (entry) {
    const center = span * 0.5
    const half = Math.min(0.97, span * 0.45)
    for (const at of [center - half, center, center + half])
      upright(at - 0.033, at + 0.033, sill, y + 2.29, 0.122)
    panel(aluminum, 0, span, y + 2.27, y + 2.35, 0.135, frame)
    for (const at of [center - 0.14, center + 0.14])
      panel(aluminum, at - 0.02, at + 0.02, y + 0.85, y + 1.37, 0.19, [0.65, 0.58, 0.45])
    panel(aluminum, 0, span, y - 0.055, y + 0.12, 0.153, frame)
  } else {
    if (span > 2.6 && modern) upright(span * 0.5 - 0.025, span * 0.5 + 0.025, sill, head, 0.105)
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
    if (!modern) panel(structure, -0.12, span + 0.12, head + 0.04, head + 0.17, 0.19, tone)
  }
}
