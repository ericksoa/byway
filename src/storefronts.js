// Match the actual object, never the nearest restaurant or a similar name.
// The photographed frontage takes precedence over the brand-only sign.
export function applyIdentities(records, photos, logos) {
  if (!records) return
  for (const places of records.values())
    for (const place of places) if (place.id) applyIdentity(place, photos[place.id], logos[place.id])
}

export function applyIdentity(place, photo, logo) {
  delete place.photo
  delete place.logo
  if (
    photo &&
    photo.id === place.id &&
    photo.name === place.name &&
    photo.address &&
    place.address === photo.address
  )
    place.photo = photo
  else if (logo && logo.name === place.name) place.logo = logo
}

// Homography from a unit square into the four surveyed corners in source
// image space. Geometry stays on the original, clearance-tested footprint.
export function projector([[a, b], [c, d], [e, f], [g, h]]) {
  const du = c - e,
    dv = g - e,
    tu = d - f,
    tv = h - f
  const sx = a - c + e - g,
    sy = b - d + f - h,
    det = du * tv - dv * tu
  if (!Number.isFinite(det) || Math.abs(det) < 1e-9) throw Error('Invalid storefront texture corners')
  const k = (sx * tv - sy * dv) / det,
    l = (sy * du - sx * tu) / det
  return (u, v) => {
    const q = 1 + k * u + l * v
    return [
      (a + (c - a + c * k) * u + (g - a + g * l) * v) / q,
      1 - (b + (d - b + d * k) * u + (h - b + h * l) * v) / q,
    ]
  }
}
const white = [1, 1, 1]
function surface(batch, uv, point) {
  const map = projector(uv)
  const emit = (u, v) => batch.vertex(point(u, v), ...map(u, v), white)
  // A subdivided plane keeps the change of projective scale imperceptible.
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 6; j++) {
      const u = i / 10,
        v = j / 6,
        x = (i + 1) / 10,
        y = (j + 1) / 6
      emit(u, v)
      emit(u, y)
      emit(x, y)
      emit(x, y)
      emit(x, v)
      emit(u, v)
    }
}
export function photoFront({ batch, photo, x, z, nx, nz, ground, width, height, trim }) {
  const pt = (right, up, depth) => [
    x + nz * right + nx * depth,
    ground + up,
    z - nx * right + nz * depth,
  ]
  // The texture covers one surveyed tenant bay. It never tiles or extends
  // onto another restaurant sharing this wall.
  surface(batch, photo.uv, (u, v) => pt((u - 0.5) * width, (1 - v) * (height + 0.2) - 0.2, 0.114))
  const steel = [0.09, 0.085, 0.074]
  trim.quad(
    pt(-width / 2, height, 0.04),
    pt(width / 2, height, 0.04),
    pt(width / 2, height, 0.32),
    pt(-width / 2, height, 0.32),
    1,
    0.1,
    steel,
  )
  if (!photo.bladeUv) return
  const [a, b, , d] = photo.bladeUv
  const h = Math.max(
    0.6,
    Math.min(
      1.9,
      (0.96 * Math.hypot(d[0] - a[0], d[1] - a[1])) /
        Math.max(0.01, Math.hypot(a[0] - b[0], a[1] - b[1])),
    ),
  )
  const post = -width * 0.37,
    bottom = Math.max(2.6, height - 0.25)
  for (const side of [-1, 1]) {
    surface(batch, photo.bladeUv, (u, v) =>
      pt(post + side * 0.05, bottom + h * (1 - v), 0.18 + 0.9 * (side === 1 ? 1 - u : u)),
    )
  }
  for (const y of [bottom, bottom + h])
    trim.quad(
      pt(post - 0.05, y, 0.08),
      pt(post + 0.05, y, 0.08),
      pt(post + 0.05, y, 1.08),
      pt(post - 0.05, y, 1.08),
      1,
      0.1,
      steel,
    )
  trim.quad(
    pt(post - 0.05, bottom, 1.08),
    pt(post + 0.05, bottom, 1.08),
    pt(post + 0.05, bottom + h, 1.08),
    pt(post - 0.05, bottom + h, 1.08),
    1,
    1,
    steel,
  )
}
