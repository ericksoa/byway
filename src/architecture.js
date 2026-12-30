// Build details in meters on the retained wall itself. None extend beyond
// the 1.2 m pavement setback. A shared mesh per finish keeps draw calls low.
const palette = [
  [0.58, 0.49, 0.38],
  [0.82, 0.81, 0.73],
  [0.56, 0.39, 0.29],
  [0.64, 0.67, 0.64],
  [0.42, 0.49, 0.52],
  [0.77, 0.72, 0.58],
  [0.54, 0.36, 0.25],
  [0.36, 0.39, 0.42],
  [0.89, 0.78, 0.61],
  [0.47, 0.42, 0.36],
]
const glassColors = [
  [0.15, 0.28, 0.35],
  [0.28, 0.3, 0.31],
  [0.26, 0.33, 0.36],
  [0.15, 0.22, 0.27],
  [0.31, 0.27, 0.23],
]
const metal = [0.094, 0.095, 0.089]
const zinc = [0.24, 0.255, 0.268]
const grey = (v) => [v, v, v]
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
export function archetype(b, meta, seed) {
  const use = meta?.use || '',
    finish = meta?.material || ''
  const home = /house|detached|terrace|residential|apartments|dorm/.test(use)
  const modern =
    b.look === 1 ||
    b.look === 2 ||
    /glass|aluminium|metal/.test(finish) ||
    (!home && b.height > 26 && /office|commercial/.test(use))
  const historic = /historic|stone|sandstone|hotel|civic|theatre/.test(use + ' ' + finish)
  const industry = /warehouse|industrial|shed|storage|garage|parking/.test(use)
  const style = modern
    ? b.look === 2
      ? 'ribbon'
      : 'curtain'
    : historic
      ? 'stone'
      : home
        ? b.height < 12
          ? 'house'
          : 'residential'
        : industry
          ? 'industrial'
          : /brick/.test(finish)
            ? 'masonry'
            : b.height > 52
              ? ['curtain', 'ribbon', 'stone', 'fin'][seed % 4]
              : b.height < 12 && b.outline.length < 10
                ? ['house', 'industrial', 'masonry', 'residential'][seed % 4]
                : ['masonry', 'fin', 'stone', 'ribbon', 'residential', 'plaster', 'courtyard'][
                    (seed >>> 4) % 7
                  ]
  const material =
    style === 'masonry' || /brick/.test(finish)
      ? 'kiln'
      : style === 'stone' || style === 'fin'
        ? 'ashlar'
        : 'stucco'
  return {
    style,
    material,
    stone: palette[(seed >>> 12) % palette.length],
    glass: glassColors[(seed >>> 23) % glassColors.length],
    seed,
  }
}
export function detailBatches(Batch, group) {
  const materials = Object.fromEntries(
    ['stucco', 'ashlar', 'kiln', 'glazing', 'structure', 'aluminum', 'shadow'].map((k) => [
      k,
      new Batch(),
    ]),
  )
  return {
    materials,
    flush() {
      for (const [name, batch] of Object.entries(materials))
        batch.draw(group, name, name !== 'glazing' && name !== 'shadow')
    },
  }
}

// Cove, lintel, jamb and sill sections have actual returns. The sill projects
// farthest, catching the sky while the jamb casts a shadow across the glazing.
export function modelWall({
  materials,
  design,
  pt,
  width,
  top,
  lobby,
  levels,
  tint,
  near,
  mass,
  hasTenants,
  y1,
  y2,
  explicitColor,
}) {
  const { style, material, seed, glass } = design
  const stone = explicitColor ? tint : design.stone
  const { glazing, structure, aluminum, shadow } = materials
  const skin = materials[material]
  const glassy = style === 'curtain' || style === 'ribbon' || style === 'fin'
  const domestic = style === 'house' || style === 'residential' || style === 'courtyard'
  const warm = style === 'masonry' || style === 'stone'
  const casing = warm ? stone.map((c) => c * 1.16) : glassy ? zinc : stone.map((c) => c * 0.86)
  const metalwork = glassy ? aluminum : structure
  function face(batch, l, r, b, t, o, color) {
    if (r - l < 0.01 || t - b < 0.01) return
    batch.quad(
      pt(l / width, b, o),
      pt(r / width, b, o),
      pt(r / width, t, o),
      pt(l / width, t, o),
      (r - l) / 3,
      (t - b) / 3,
      color,
    )
  }
  function band(batch, l, r, b, t, depth, color, returns = false) {
    face(batch, l, r, b, t, depth, color)
    const u = l / width,
      v = r / width
    batch.quad(pt(u, t, 0), pt(v, t, 0), pt(v, t, depth), pt(u, t, depth), r - l, depth, color)
    batch.quad(
      pt(u, b, 0),
      pt(v, b, 0),
      pt(v, b, depth),
      pt(u, b, depth),
      r - l,
      depth,
      color.map((c) => c * 0.57),
    )
    if (returns) {
      for (const s of [u, v])
        batch.quad(pt(s, b, 0), pt(s, b, depth), pt(s, t, depth), pt(s, t, 0), depth, t - b, color)
    }
  }
  const floors = clamp(levels, 1, Math.min(50, Math.max(1, Math.floor((top - lobby) / 2.45))))
  const pitch = (top - lobby) / floors
  const nominal = glassy ? 1.94 + (seed % 6) * 0.22 : domestic ? 3.9 : 2.56 + (seed % 5) * 0.28
  const bays = clamp(Math.round(width / nominal), 1, 48),
    span = width / bays
  const body = glassy ? grey(0.125) : material === 'kiln' ? tint : stone.map((c) => c * 1.26)
  if (top - lobby > 0.25) {
    face(skin, 0, width, lobby, top, 0.001, body)
    if (!mass && width > 1.75) {
      for (let n = 0; n < floors; n++) {
        const floor = lobby + n * pitch
        const a = floor + pitch * (style === 'curtain' ? 0.05 : style === 'ribbon' ? 0.24 : 0.2)
        const b = floor + pitch * (style === 'curtain' ? 0.95 : style === 'ribbon' ? 0.93 : 0.84)
        if (b - a < 0.4) continue
        if (glassy) {
          band(
            metalwork,
            0,
            width,
            floor,
            floor + pitch * (style === 'ribbon' ? 0.215 : 0.062),
            style === 'fin' ? 0.25 : 0.145,
            casing,
          )
        } else if (warm && n > 0 && (n === 1 || n === floors - 1 || n % 4 === 0)) {
          band(structure, 0, width, floor - 0.12, floor + 0.07, 0.21, casing)
        }
        for (let k = 0; k < bays; k++) {
          const recess = glassy ? 0.046 : domestic ? 0.195 : 0.146
          const l = span * (k + recess),
            r = span * (k + 1 - recess)
          const variant = (Math.imul(n + 127, 683) + Math.imul(k + 1, 2971) + seed) >>> 0
          const roomID = variant % 997
          const balcony = near && n < 8 && style === 'residential' && n % 3 !== 2 && k % 2 === 0
          // UV's integer part carries a deterministic room index. This
          // holds window shades and light colors steady across streamed meshes.
          glazing.quad(
            pt(l / width, a, 0.046),
            pt(r / width, a, 0.046),
            pt(r / width, b, 0.046),
            pt(l / width, b, 0.046),
            1,
            1,
            glass,
            roomID * 2,
            style === 'curtain' ? 2 : 0,
          )
          if (!near || n > 9) continue
          if (!glassy) {
            band(structure, l - 0.055, r + 0.055, a - 0.087, a + 0.028, 0.224, casing)
            if (style === 'stone' || style === 'house')
              band(structure, l - 0.084, r + 0.084, b - 0.015, b + 0.13, 0.16, casing)
          }
          if (balcony) {
            band(structure, l - 0.18, r + 0.18, a - 0.32, a - 0.17, 0.84, stone, true)
            face(aluminum, l - 0.15, r + 0.15, a + 0.64, a + 0.699, 0.804, metal)
            for (let j = 0; j <= 6; j++) {
              const u = l - 0.143 + ((r - l + 0.29) * j) / 6
              face(aluminum, u, u + 0.031, a - 0.176, a + 0.66, 0.807, metal)
            }
          }
        }
      }
      if (near || glassy) {
        for (let k = 0; k <= bays; k++) {
          const thickness = style === 'fin' ? 0.24 : style === 'stone' ? 0.18 : glassy ? 0.076 : 0.048
          const center = span * k
          const l = Math.max(0, center - thickness / 2),
            r = Math.min(width, center + thickness / 2)
          if (!glassy && !warm) continue
          band(metalwork, l, r, lobby, top, style === 'fin' ? 0.5 : glassy ? 0.179 : 0.13, casing, true)
        }
      }
    }
    // Upper trim is relative to the eave, never above the source height.
    band(metalwork, 0, width, top - 0.21, top, warm ? 0.41 : 0.18, casing)
    if (warm && near && top - lobby > 2) band(structure, 0, width, top - 0.43, top - 0.31, 0.27, stone)
  }
  if (!near || width < 2.4 || lobby <= Math.max(y1, y2) + 0.8) return
  const bottom = Math.min(y1, y2) - 0.25
  face(skin, 0, width, bottom, lobby - 0.09, 0.012, body)
  const baseHeight = (s) => y1 + (y2 - y1) * s
  for (let i = 0; i < bays; i++) {
    const u = i / bays,
      v = (i + 1) / bays
    const h0 = baseHeight(u),
      h1 = baseHeight(v)
    shadow.quad(
      pt(u, h0 - 0.23, 0.02),
      pt(v, h1 - 0.23, 0.02),
      pt(v, h1 + 0.33, 0.02),
      pt(u, h0 + 0.33, 0.02),
      1,
      1,
      grey(0.089),
    )
  }
  if (width > 5 && hasTenants) {
    for (const k of [0, width - 0.24])
      band(metalwork, k, k + 0.24, bottom, lobby - 0.06, 0.245, casing, true)
    band(metalwork, 0, width, lobby - 0.24, lobby - 0.09, 0.315, casing)
  }
}
