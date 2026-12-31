// Attach details only to mapped terminal walls and the separately observed
// lower deck. Airport labels describe the identified building, never an
// airline assignment or an inferred pickup door.
export function terminalWall({ facility, materials, pt, width, top, bottom, near, ground, sign }) {
  const { glazing, aluminum, structure, shadow } = materials
  const garage = facility.type === 'parking'
  const pale = [0.49, 0.55, 0.56],
    beam = [0.25, 0.28, 0.31],
    rim = [0.56, 0.58, 0.56]
  function band(mat, left, right, y, h, depth, color) {
    if (h <= y) return
    mat.quad(
      pt(left, y, depth),
      pt(right, y, depth),
      pt(right, h, depth),
      pt(left, h, depth),
      (width * (right - left)) / 3,
      (h - y) / 3,
      color,
    )
  }
  band(shadow, 0, 1, bottom, top, 0, [0.027, 0.035, 0.042])
  const stories = Math.max(1, Math.round((top - ground) / (garage ? 3.3 : 5.1)))
  const floor = (top - ground) / stories
  if (floor < 1) return
  const panes = Math.max(1, Math.round(width / (garage ? 7.5 : 2.24)))
  for (let j = 0; j < stories; j++) {
    const h = ground + floor * j,
      cap = h + floor
    band(structure, 0, 1, h - 0.12, h + (garage ? 0.94 : 0.32), 0.28, rim)
    band(aluminum, 0, 1, cap - (garage ? 0.41 : 0.84), cap, 0.31, pale)
    if (!garage) band(structure, 0, 1, cap - 0.98, cap - 0.84, 0.22, beam)
    if (!near && garage) continue
    for (let i = 0; i < panes; i++) {
      const l = i / panes,
        r = (i + 1) / panes
      const dim = 1 + Math.sin(i * 12 + j * 41) * 0.17
      if (!garage) {
        const tint = [0.061 * dim, 0.113 * dim, 0.14 * dim]
        band(glazing, l, r, h + 0.24, cap - 0.91, 0.042, tint)
        if (near) band(aluminum, l, r, h + floor * 0.54, h + floor * 0.54 + 0.074, 0.125, beam)
      }
      if (near)
        band(
          garage ? structure : aluminum,
          l,
          Math.min(r, l + (garage ? 0.56 : 0.105) / width),
          h,
          cap,
          0.15,
          garage ? [0.16, 0.43, 0.37] : pale,
        )
    }
    if (near && j === 0 && !garage && width > 8) {
      const count = Math.max(1, Math.floor(width / 45))
      for (let k = 0; k < count; k++) {
        const center = (k + 0.5) / count,
          t = 1.82 / width
        const y = h + Math.min(floor - 0.73, 3.65)
        for (const x of [center - t, center, center + t])
          band(aluminum, x - 0.045 / width, x + 0.045 / width, h, h + 2.83, 0.195, rim)
        band(aluminum, center - t, center + t, h + 2.8, h + 2.91, 0.2, pale)
        band(structure, center - 2.9 / width, center + 2.9 / width, y - 0.55, y + 0.58, 0.38, beam)
        sign(pt(center, y, 0.41))
      }
    }
  }
}

// A continuous soffit is lofted along the same sampled alignment as the
// roadway. Supports are checked against all other driven portions nearby.
export function arrivalDeck({ points, city, quad, pos, clear, structure, rails, curb }) {
  if (!city?.coveredWays?.size) return
  const white = [0.74, 0.74, 0.69],
    steel = [0.34, 0.39, 0.43],
    line = [0.105, 0.135, 0.15]
  const inDeck = (p) => city.coveredWays.has(p.row?.id) && !p.row?.tunnel && !p.freeway
  const left = (p) => -p.half - 2.3,
    right = (p) => p.half + 9.3
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    if (!inDeck(a)) continue
    quad(a, b, curb, right, left, 5.85, [0.65, 0.73, 0.83])
    // Thin folded metal fascia and a recessed shadow line on the exposed edge.
    quad(a, b, rails, left, left, 5.86, steel, 6.01)
    quad(
      a,
      b,
      rails,
      (p) => left(p) - 0.04,
      (p) => left(p) - 0.04,
      6.01,
      line,
      6.08,
    )
    quad(
      a,
      b,
      rails,
      (p) => left(p) - 0.04,
      (p) => left(p) - 0.04,
      6.08,
      white,
      6.68,
    )
    quad(a, b, structure, left, right, 6.68, steel)
    quad(a, b, structure, right, right, 5.84, white, 6.69)
    for (const offset of [left, right, (p) => p.half + 1.6, (p) => -p.half + 0.55]) {
      const inner = (p) => offset(p) + 0.15
      quad(a, b, rails, offset, inner, 5.745, steel)
      quad(a, b, rails, offset, offset, 5.745, line, 5.86)
    }
    if (a.d % 4 === 0) {
      const gap = 0.036
      const end = (p, w) => {
        const [x, y, z] = pos(p, w, 5.84)
        return [x + p.dz * gap, y, z - p.dx * gap]
      }
      rails.quad(
        pos(a, left(a), 5.84),
        pos(a, right(a), 5.84),
        end(a, right(a)),
        end(a, left(a)),
        1,
        1,
        line,
      )
    }
    if (a.d % 16 !== 0 || !inDeck(b)) continue
    const off = -a.half - 1.21
    if (!clear(a, off, 0.72, 6)) continue
    const corner = (x, z, y) => {
      const [u, h, v] = pos(a, off + x, y)
      return [u + a.dz * z, h, v - a.dx * z]
    }
    const column = (r, s, y, h, tint) => {
      for (let n = 0; n < 4; n++) {
        const pt = (k, size, level) =>
          corner(
            (k === 1 || k === 2 ? 1 : -1) * size,
            (k === 2 || k === 3 ? 1 : -1) * size * 1.25,
            level,
          )
        curb.quad(pt(n, r, y), pt((n + 1) % 4, r, y), pt((n + 1) % 4, s, h), pt(n, s, h), 1, 1, tint)
      }
    }
    column(0.54, 0.54, -0.36, 1.06, steel)
    column(0.53, 0.53, 1.06, 3.93, [0.84, 0.53, 0.025])
    column(0.54, 0.54, 3.93, 4.78, white)
    column(0.54, 0.96, 4.78, 5.88, white)
  }
}
