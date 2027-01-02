// The stem radii and branching are inferred. Never apply these to a town,
// pasture or road based on its name. See docs/field/redwood-forest.md.
const tau = Math.PI * 2
const unit = (x) => x - Math.floor(x)
const tint = (rgb, gain) => rgb.map((c) => c * gain)

export function stemCenter({ u, v, y, height, seed }, t) {
  return [u + (unit(seed * 351.6) - 0.5) * t * t, y + height * t, v + 0.52 * (seed - 0.5) * t * t]
}

// Use a shared longitudinal seam and an even number of sides so the
// buttresses retain their direction all the way up the first log.
export function flutedStem(batch, tree, close, ground) {
  const {
    y,
    height,
    seed,
    stand: { complex, bole },
  } = tree
  const angle = seed * tau,
    sides = close ? (complex ? 16 : 10) : 5
  const bark = complex ? [1.53, 0.89, 0.62] : [1.24, 0.82, 0.61]
  const end = height * (close ? 0.96 : 0.83)
  const levels = close
    ? [
        [-0.6, 1.22, 0],
        [0.42, 1.16, 0.42],
        [height * 0.086, 1, 0.84],
        [height * 0.31, 0.81, 1],
        [height * 0.57, 0.62, 1],
        [end, 0.26, 1],
      ]
    : [
        [-0.83, 1.21, 0.63],
        [height * 0.18, 0.91, 0.91],
        [end, 0.27, 1],
      ]
  const tiles = Math.max(1, Math.round((tau * bole) / 1.55))
  const stride = tiles / sides
  const phase = seed * 17
  let prior
  for (const [h, ratio, light] of levels) {
    const ring = []
    const [cx, , cz] = stemCenter(tree, h / height)
    for (let i = 0; i < sides; i++) {
      const a = angle + (i * tau) / sides
      const ripple = unit((i + 1) * 7.629 + seed * 17.4)
      // The widest buttress stays inside the stem's clearance envelope.
      const foot = close && i % 2 === 0 ? (1 - light) * (0.125 + 0.28 * ripple) : 0
      const radius = bole * (ratio * (0.9 + 0.115 * ripple) + foot)
      const x = cx + radius * Math.cos(a)
      const z = cz + radius * Math.sin(a)
      const level = h < 0 ? Math.min(y + h, ground(x, z) - 0.35) : y + h
      const color = tint(
        bark,
        (0.76 + 0.3 * unit(seed * 8.4)) * (0.29 + 0.71 * light) * (0.62 + 0.52 * ripple),
      )
      ring.push([[x, level, z], color])
    }
    if (prior)
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides
        const vertex = ([pt, c], offset) =>
          batch.vertex(pt, offset * stride + seed, phase + (pt[1] - y) / 2.24, c)
        vertex(prior[i], i)
        vertex(ring[i], i)
        vertex(ring[j], i + 1)
        vertex(ring[j], i + 1)
        vertex(prior[j], i + 1)
        vertex(prior[i], i)
      }
    prior = ring
  }
}

// Lay curved fronds along independent axes. The UVs select the existing
// CC0 Poly Haven Fern 02 cutout from the lower-right branch atlas cell.
export function fern(cluster, x, y, z, height, seed, near) {
  const angle = seed * tau,
    n = near ? 8 : 4
  const dark = tint([0.6, 0.92, 0.43], 0.84 + 0.36 * unit(seed * 83.5))
  const cols = [tint(dark, 0.31), tint(dark, 0.9), tint(dark, 1.23)]
  for (let i = 0; i < n; i++) {
    const a = angle + i * 2.4
    const s = unit(seed * 81 + i * 0.341)
    const h = height * (0.54 + 0.46 * s)
    const dx = Math.cos(a),
      dz = Math.sin(a)
    const reach = height * (1.15 - 0.57 * s),
      width = height * (0.23 + 0.09 * s)
    const row = (f, l, w) =>
      [-1, 1].map((k) => [
        x + dx * reach * f - k * dz * width * w,
        y + h * l,
        z + dz * reach * f + k * dx * width * w,
      ])
    const base = row(0, -0.055, 0.32),
      mid = row(0.41, 0.74, 1),
      tip = row(1, 0.21 + 0.84 * s, 0.76)
    const fan = (b, c, j, k) => {
      const vert = (p, index, level) =>
        cluster.vertex(p, index ? 0.996 : 0.504, 0.004 + level * 0.246, cols[level])
      vert(b[0], 0, j)
      vert(b[1], 1, j)
      vert(c[1], 1, k)
      vert(c[1], 1, k)
      vert(c[0], 0, k)
      vert(b[0], 0, j)
    }
    if (near) {
      fan(base, mid, 0, 1)
      fan(mid, tip, 1, 2)
    } else fan(base, tip, 0, 2)
  }
}
