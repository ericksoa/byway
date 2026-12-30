// A full landing projects less than one metre. The stair flights switch
// direction at every floor so both ends land against a platform.
export function fireEscape({ pt, materials, width, left, right, lobby, pitch, floors }) {
  const iron = [0.035, 0.032, 0.031],
    rail = [0.088, 0.079, 0.068],
    steel = materials.aluminum
  const p = (x, y, z) => pt(x / width, y, z)
  const bar = (x1, y1, x2, y2, depth, t, color = iron) => {
    const k = t / Math.hypot(x2 - x1, y2 - y1)
    const dx = (y2 - y1) * k,
      dy = (x1 - x2) * k
    steel.quad(
      p(x1, y1, depth),
      p(x2, y2, depth),
      p(x2 + dx, y2 + dy, depth),
      p(x1 + dx, y1 + dy, depth),
      1,
      1,
      color,
    )
  }
  for (let n = 0; n < floors; n++) {
    const y = lobby + pitch * n + 0.25
    bar(left, y, right, y, 0.984, 0.098)
    bar(left, y + 1.02, right, y + 1.02, 0.984, 0.053, rail)
    bar(left, y + 0.42, right, y + 0.42, 0.984, 0.03)
    const posts = Math.ceil((right - left) / 0.22)
    for (let i = 0; i <= posts; i++) {
      const x = left + ((right - left) * i) / posts
      bar(x, y, x, y + 1, 0.98, 0.022)
    }
    steel.quad(p(left, y, 0.1), p(right, y, 0.1), p(right, y, 0.98), p(left, y, 0.98), 1, 1, iron)
    for (const edge of [left, right]) {
      for (const h of [0, 0.42, 1.02])
        steel.quad(
          p(edge, y + h, 0.04),
          p(edge, y + h, 0.99),
          p(edge, y + h - 0.048, 0.99),
          p(edge, y + h - 0.048, 0.04),
          1,
          1,
          rail,
        )
      for (const z of [0.32, 0.57, 0.79])
        steel.quad(
          p(edge, y, z),
          p(edge, y + 1, z),
          p(edge, y + 1, z + 0.031),
          p(edge, y, z + 0.031),
          1,
          1,
          iron,
        )
      steel.quad(
        p(edge, y - 0.49, 0.025),
        p(edge, y, 0.87),
        p(edge, y, 0.758),
        p(edge, y - 0.415, 0.025),
        1,
        1,
        rail,
      )
    }
    if (n + 1 === floors) continue
    const a = n % 2 ? right - 0.48 : left + 0.48,
      b = left + right - a
    for (const z of [0.26, 0.81]) {
      bar(a, y, b, y + pitch, z, 0.092)
      bar(a, y + 0.77, b, y + pitch + 0.77, z, 0.035)
    }
    const steps = Math.ceil(pitch / 0.23)
    for (let i = 1; i < steps; i++) {
      const s = i / steps,
        x = a + (b - a) * s,
        h = y + s * pitch
      steel.quad(
        p(x - 0.12, h, 0.255),
        p(x + 0.12, h, 0.255),
        p(x + 0.12, h, 0.816),
        p(x - 0.12, h, 0.816),
        1,
        1,
        rail,
      )
      bar(x - 0.13, h, x + 0.13, h, 0.821, 0.028)
    }
  }
}

// Three panes, a metal cap and a paneled apron form a single
// projecting bay. Frames share the glass's local tangents for reflection.
export function bayWindow({
  pt,
  materials,
  width,
  l,
  r,
  a,
  b,
  floor,
  pitch,
  first,
  last,
  glass,
  roomID,
  tone,
  depth,
  skin,
}) {
  const inset = Math.min(0.52, (r - l) * 0.24)
  const sections = [
    [l, 0.01],
    [l + inset, depth],
    [r - inset, depth],
    [r, 0.01],
  ]
  const p = ([x, z], y, d = 0) => pt(x / width, y, z + d)
  const frame = [0.193, 0.172, 0.142]
  const top = floor + pitch
  for (let i = 1; i < 4; i++) {
    const from = sections[i - 1],
      to = sections[i]
    const w = Math.hypot(to[0] - from[0], to[1] - from[1])
    function panel(batch, lo, hi, color, d = 0) {
      batch.quad(p(from, lo, d), p(to, lo, d), p(to, hi, d), p(from, hi, d), w / 3, (hi - lo) / 3, color)
    }
    panel(skin, floor, a, tone)
    panel(skin, b, top, tone)
    panel(materials.structure, a - 0.104, a, frame, 0.024)
    panel(materials.structure, b, b + 0.081, frame, 0.024)
    materials.glazing.quad(
      p(from, a),
      p(to, a),
      p(to, b),
      p(from, b),
      1,
      1,
      glass,
      2 * (roomID + i),
      i === 2 ? 0 : 2,
    )
    if (i === 2) {
      // Close the ends of the stack once, avoiding coincident caps.
      const cap = (y, c) =>
        materials.structure.quad(p(sections[0], y), p(sections[3], y), p(to, y), p(from, y), 1, 1, c)
      if (first) cap(floor, [0.07, 0.066, 0.06])
      if (last) cap(top, frame)
    }
  }
}

// A voussoir is a stone in an arch. The underside between the glass
// and the front edge of each stone is what catches raking light.
export function arch({ point, span, head, tone, materials, skin }) {
  const { structure, aluminum } = materials
  const rise = Math.min(0.91, 0.37 * span)
  const spring = head - rise
  const half = span / 2
  const arc = (t, offset, depth) =>
    point(
      half - (half + offset) * Math.cos(Math.PI * t),
      spring + (rise + offset) * Math.sin(Math.PI * t),
      depth,
    )
  for (let i = 0; i < 13; i++) {
    const a = i / 13,
      b = (i + 1) / 13
    const depth = i === 6 ? 0.263 : 0.23
    const tint = tone.map((c) => c * (0.81 + 0.064 * (i % 3)))
    skin.quad(
      arc(a, 0, 0.097),
      arc(b, 0, 0.097),
      point(half - half * Math.cos(Math.PI * b), head + 0.048, 0.097),
      point(half - half * Math.cos(Math.PI * a), head + 0.048, 0.097),
      0.14,
      0.2,
      tone,
    )
    structure.quad(
      arc(a, 0, 0.051),
      arc(b, 0, 0.051),
      arc(b, 0, depth),
      arc(a, 0, depth),
      1,
      1,
      tint.map((c) => c * 0.37),
    )
    structure.quad(
      arc(a, 0, depth),
      arc(b, 0, depth),
      arc(b, 0.132, depth),
      arc(a, 0.132, depth),
      1,
      1,
      tint,
    )
    structure.quad(
      arc(a, 0.132, depth),
      arc(b, 0.132, depth),
      arc(b, 0.132, 0.017),
      arc(a, 0.132, 0.017),
      1,
      1,
      tone,
    )
    if (i > 2 && i < 11 && i % 2 === 0) {
      aluminum.quad(
        arc(a, 0, 0.092),
        arc(a + 0.012, 0, 0.092),
        point(half + 0.018, spring, 0.092),
        point(half - 0.018, spring, 0.092),
        1,
        1,
        [0.082, 0.082, 0.077],
      )
    }
  }
}
