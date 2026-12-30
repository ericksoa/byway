import { fireEscape, bayWindow } from './facade-depth.js'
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
  deep = false,
  parking = false,
  escape = false,
}) {
  const { style, material, seed, glass } = design
  const stone = explicitColor ? tint : design.stone
  const { glazing, structure, aluminum, shadow } = materials
  const skin = materials[material]
  const glassy = style === 'curtain' || style === 'ribbon' || style === 'fin'
  const domestic = style === 'house' || style === 'residential' || style === 'courtyard'
  const warm = style === 'masonry' || style === 'stone'
  const shade = (c, t) => c.map((v) => v * t)
  const classic = warm || domestic || style === 'plaster'
  const casing = warm
    ? shade(stone, style === 'stone' ? 1.08 : 0.62)
    : glassy
      ? shade(zinc, style === 'fin' ? 1.36 : 0.52)
      : shade(stone, 0.86)
  const lintel = shade(casing, 0.65)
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
  const baysOut = deep && (domestic || (warm && (seed >>> 8) % 3 === 0)) && span > 2.12 && width > 4.9
  const escapeWidth = Math.min(5.15, span * 2 - 0.38)
  const escapeBay = Math.floor(((bays - 2) * ((seed >>> 10) % 3)) / 2)
  const escapeX = (escapeBay + 1) * span
  const access =
    deep && escape && !mass && classic && floors >= 2 && floors <= 11 && bays >= 3 && escapeWidth > 3
  if (top - lobby > 0.25) {
    face(skin, 0, width, lobby, top, 0.001, body)
    if (parking && top - lobby > 2.1 && width > 5) {
      // Open concrete parking decks have shaded horizontal voids and
      // guard beams, unlike offices or the solid walls of utility sheds.
      const count = Math.max(1, Math.round(width / 7.2))
      for (let n = 0; n < floors; n++) {
        const y = lobby + n * pitch
        face(shadow, 0, width, y + 0.88, y + pitch - 0.42, 0.034, [0.014, 0.015, 0.017])
        band(structure, 0, width, y + 0.12, y + 0.89, 0.235, shade(stone, 0.63), true)
        band(aluminum, 0, width, y + 1.14, y + 1.18, 0.19, metal)
      }
      for (let i = 0; i <= count; i++)
        band(
          structure,
          Math.max(0, (i * width) / count - 0.23),
          Math.min(width, (i * width) / count + 0.23),
          lobby,
          top,
          0.27,
          stone,
          true,
        )
    }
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
          if (deep && n < 12 && style !== 'fin' && (style === 'ribbon' || n % 3 === 0)) {
            // Horizontal solar shelves and a narrow exposed leading edge.
            band(aluminum, 0, width, b - 0.05, b + 0.022, 0.44, shade(casing, 0.46), true)
            face(aluminum, 0, width, b - 0.035, b + 0.016, 0.451, shade(zinc, 1.9))
          }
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
          const fireBay = access && (k === escapeBay || k === escapeBay + 1)
          if (baysOut && pitch > 2.1 && !fireBay && (k + seed) % 2 === 0 && n < 7) {
            bayWindow({
              pt,
              materials,
              width,
              l: l - 0.16,
              r: r + 0.16,
              a,
              b,
              floor,
              pitch,
              first: n === 0,
              last: n === Math.min(floors, 7) - 1,
              glass,
              roomID,
              tone: shade(stone, 1.06),
              depth: 0.65 + 0.09 * (seed % 4),
              skin,
            })
            continue
          }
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
          if (!near || n > 9 || pitch < 1.98) continue
          if (deep && n < 7 && !glassy) {
            // Solid sill, jamb, recessed sash and lintel. Use a darker
            // inner edge where stone returns occlude the room behind it.
            const w = Math.min(span * recess * 0.49, style === 'stone' ? 0.19 : 0.105)
            const depth = warm ? 0.206 : 0.143
            for (const [left, right] of [
              [l - w, l],
              [r, r + w],
            ]) {
              face(structure, left, right, a, b, depth, casing)
              const x = (left === r ? r : l) / width
              structure.quad(
                pt(x, a, 0.039),
                pt(x, a, depth),
                pt(x, b, depth),
                pt(x, b, 0.039),
                1,
                1,
                shade(casing, 0.4),
              )
            }
            band(structure, l - w, r + w, b, b + 0.114, depth, lintel, true)
            if (warm && span > 2.67) {
              const c = (l + r) * 0.5
              band(structure, c - 0.065, c + 0.065, a, b, 0.108, shade(casing, 0.54), true)
            }
          }
          if (!glassy) {
            band(structure, l - 0.055, r + 0.055, a - 0.087, a + 0.028, 0.224, casing)
            if (!deep && (style === 'stone' || style === 'house'))
              band(structure, l - 0.084, r + 0.084, b - 0.015, b + 0.13, 0.16, casing)
          }
          if (balcony && !fireBay) {
            band(structure, l - 0.18, r + 0.18, a - 0.32, a - 0.17, 0.84, stone, true)
            face(aluminum, l - 0.15, r + 0.15, a + 0.64, a + 0.699, 0.804, metal)
            for (let j = 0; j <= 6; j++) {
              const u = l - 0.143 + ((r - l + 0.29) * j) / 6
              face(aluminum, u, u + 0.031, a - 0.176, a + 0.66, 0.807, metal)
            }
          }
        }
      }
      if (access)
        fireEscape({
          pt,
          materials,
          width,
          left: escapeX - escapeWidth / 2,
          right: escapeX + escapeWidth / 2,
          lobby,
          pitch,
          floors,
        })
      if ((near || glassy) && top - lobby > 0.6) {
        for (let k = 0; k <= bays; k++) {
          const main = deep && k % (2 + (seed % 3)) === 0
          const thickness =
            style === 'fin'
              ? 0.29
              : style === 'stone'
                ? main
                  ? 0.35
                  : 0.17
                : glassy
                  ? main
                    ? 0.16
                    : 0.07
                  : main
                    ? 0.23
                    : 0.049
          const center = span * k
          const l = Math.max(0, center - thickness / 2),
            r = Math.min(width, center + thickness / 2)
          if (!glassy && !warm) continue
          if (!glassy && !main && style !== 'stone') continue
          const depth = style === 'fin' ? 0.51 : glassy ? 0.21 : main ? 0.292 : 0.164
          band(metalwork, l, r, lobby, top - 0.19, depth, main ? casing : shade(casing, 0.78), true)
          if (main && warm && top - lobby > 1.65) {
            band(
              structure,
              Math.max(0, l - 0.085),
              Math.min(width, r + 0.085),
              lobby,
              lobby + 0.31,
              0.38,
              stone,
              true,
            )
            band(
              structure,
              Math.max(0, l - 0.12),
              Math.min(width, r + 0.12),
              top - 0.61,
              top - 0.36,
              0.43,
              stone,
              true,
            )
          }
        }
      }
    }
    if (warm && near && width > 3 && top - lobby > 1.21) {
      band(structure, 0, width, top - 0.35, top - 0.25, 0.49, lintel, true)
      band(structure, 0, width, top - 0.235, top - 0.164, 0.59, stone, true)
      if (deep) {
        const brackets = Math.min(22, Math.floor(width / 1.27))
        for (let i = 0; i < brackets; i++) {
          const c = (width * (i + 0.5)) / brackets
          band(structure, c - 0.103, c + 0.103, top - 0.64, top - 0.35, 0.388, casing, true)
        }
      }
    }
    // Upper trim is relative to the eave, never above the source height.
    band(metalwork, 0, width, top - 0.21, top, warm ? 0.41 : 0.18, casing)
    if (warm && near && top - lobby > 2)
      band(structure, 0, width, top - 0.454, top - 0.365, 0.309, stone)
  }
  if (!near || width < 2.4 || lobby <= Math.max(y1, y2) + 0.8) return
  const bottom = Math.min(y1, y2) - 0.25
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
  if (deep && width > 4 && classic && !hasTenants) {
    band(structure, 0, width, lobby - 0.41, lobby - 0.16, 0.49, shade(stone, 0.82), true)
    band(structure, 0, width, lobby - 0.445, lobby - 0.417, 0.548, lintel, true)
    band(structure, 0, width, lobby - 0.154, lobby - 0.072, 0.594, stone, true)
  }
  if (width > 5 && hasTenants) {
    for (const k of [0, width - 0.24])
      band(metalwork, k, k + 0.24, bottom, lobby - 0.06, 0.245, casing, true)
    band(metalwork, 0, width, lobby - 0.24, lobby - 0.09, 0.315, casing)
  }
}
