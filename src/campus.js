import { Color } from 'three'
import { metrics } from './neighborhood.js'

const school =
  /^(school|university|college|kindergarten|education|educational|high_school|primary_school|secondary_school)$/
function contains(ring, x, z) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [u, v] = ring[j]
    if (b > z !== v > z && x < ((u - a) * (z - b)) / (v - b) + a) hit = !hit
  }
  return hit
}

// Campus addresses alone are ambiguous. Use surveyed shells, explicit use,
// or a substantial building lying entirely within one mapped school parcel.
export function campusLookup(city) {
  const zones = (city.landUses || []).filter((o) => school.test(o.use))
  return (building, meta) => {
    if (building.survey) return building.survey.shell
    if (building.facility || building.base || building.tapers) return
    let use = meta?.use || building.use
    if (!school.test(use)) {
      if (!zones.length || (use && !['yes', 'building', 'unknown', 'sports_hall'].includes(use))) return
      const ring = building.outline
      const zone = zones.find((o) =>
        ring.every(
          ([x, z]) => contains(o.rings[0], x, z) && !o.rings.slice(1).some((h) => contains(h, x, z)),
        ),
      )
      if (!zone || !(metrics(ring)?.area >= 200)) return
      if (use !== 'sports_hall') use = zone.use
    }
    return { use, material: meta?.material || (use === 'school' ? 'brick' : 'concrete') }
  }
}

// Use an inscribed spherical cap only when the survey records both the
// diameter and the rise. The survey height includes it for road clearance.
export function campusRoof({ b, roofs, polygon, top, groundMax, intact }) {
  const { radius: r, rise, color } = b.survey.shell.dome
  const eave = Math.max(groundMax + 1, top - rise)
  polygon(roofs, b.outline, eave, [0.26, 0.27, 0.26])
  const m = metrics(b.outline)
  if (
    intact &&
    m &&
    eave === top - rise &&
    b.outline.every(([x, z], i) => {
      const [u, v] = b.outline[(i + 1) % b.outline.length]
      return m.winding * ((u - x) * (m.z - z) - (v - z) * (m.x - x)) >= r * Math.hypot(u - x, v - z)
    })
  ) {
    const baseColor = new Color(color).toArray(),
      s = (r * r + rise * rise) / (2 * rise)
    const point = (i, j) => {
      const a = (i * Math.PI) / 32,
        d = r * (1 - j / 12)
      return [
        m.x + d * Math.cos(a),
        Math.min(top, top - s + Math.sqrt(s * s - d * d)),
        m.z + d * Math.sin(a),
      ]
    }
    for (let i = 0; i < 64; i++) {
      const tone = i % 2 ? baseColor.map((c) => c * 0.977) : baseColor
      for (let j = 0; j < 11; j++)
        roofs.quad(point(i, j), point(i, j + 1), point(i + 1, j + 1), point(i + 1, j), 1, 1, tone)
      for (const p of [point(i, 11), point(i, 12), point(i + 1, 11)])
        roofs.vertex(p, p[0] / 4, p[2] / 4, tone)
    }
  }
  return { eave, removed: 0 }
}

// Avoid retail displays and decorative arches on classroom wings. The
// photographed entrance and any real tenants are handled by the caller.
export function campusWall({ campus, pt, width, bottom, top, levels, ground, materials, near, seed }) {
  const hall = campus.use === 'sports_hall'
  const brick = /brick/.test(campus.material)
  const { structure, aluminum, glazing } = materials
  const shell = brick ? materials.kilnRed : materials.concreteWall
  const cap = hall ? [0.31, 0.066, 0.045] : [0.13, 0.15, 0.16]
  const frame = [0.055, 0.064, 0.067]
  function face(batch, l, r, y, h, d, tone) {
    batch.quad(
      pt(l, y, d),
      pt(r, y, d),
      pt(r, h, d),
      pt(l, h, d),
      (width * (r - l)) / 3,
      (h - y) / 3,
      tone,
    )
  }
  function ledge(l, r, y, h, d, tone) {
    face(structure, l, r, y, h, d, tone)
    for (const v of [h, y])
      structure.quad(pt(l, v, 0), pt(l, v, d), pt(r, v, d), pt(r, v, 0), 1, 1, tone)
    for (const u of [l, r])
      structure.quad(pt(u, y, 0), pt(u, y, d), pt(u, h, d), pt(u, h, 0), 1, 1, tone)
  }
  face(shell, 0, 1, bottom, top, 0, brick ? [0.84, 0.76, 0.74] : [0.77, 0.75, 0.71])
  ledge(0, 1, top - 0.105, top, 0.104, cap)
  if (width < 2.7 || top - ground < 2.5) return
  const count = Math.min(40, Math.max(1, Math.round(width / (hall ? 6.1 : 4.8))))
  const floors = Math.min(18, Math.max(1, Math.min(levels, Math.floor((top - ground) / 2.5))))
  const pitch = (top - ground) / floors
  for (let i = 0; i < count; i++) {
    if (hall) {
      const u = (i + 0.5) / count
      ledge(u - 0.18 / width, u + 0.18 / width, bottom, top - 0.105, 0.26, [0.43, 0.42, 0.4])
      continue
    }
    if ((seed + i) % 5 === 0 || width < 4) continue
    const l = (i + 0.17) / count,
      r = (i + 0.83) / count
    for (let floor = 0; floor < floors; floor++) {
      const y = ground + pitch * floor + Math.min(1.1, 0.27 * pitch)
      const h = y + Math.min(2.2, pitch * 0.55)
      face(structure, l, r, y, h, 0.031, frame)
      const dx = 0.076 / width
      const suite = ((seed + i * 31 + floor * 13) % 89) * 2
      glazing.quad(
        pt(l + dx, y + 0.085, 0.06),
        pt(r - dx, y + 0.085, 0.06),
        pt(r - dx, h - 0.085, 0.06),
        pt(l + dx, h - 0.085, 0.06),
        1,
        1,
        [0.13, 0.19, 0.23],
        suite,
        2,
      )
      if (!near) continue
      ledge(l, r, y - 0.083, y + 0.02, 0.18, [0.33, 0.34, 0.33])
      for (const t of [1 / 3, 2 / 3]) {
        const u = l + t * (r - l)
        face(aluminum, u - dx * 0.47, u + dx * 0.47, y, h, 0.098, frame)
      }
      face(aluminum, l, r, h - 0.45, h - 0.38, 0.1, frame)
    }
  }
}
