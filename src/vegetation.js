import { richardsonWay } from './richardson-grove.js'
import { fern, flutedStem, stemCenter } from './redwood-grove.js'
import { canopyLimit, forest, treeForm, understory } from './coastal-plants.js'
import { reliefMaps, terrainOrigin, applyRelief, outcrop } from './relief.js'
import { landscapePatch } from './landscape-regions.js'
import * as T from 'three'
import { Batch } from './batch.js'
import broadleaf from './broadleaf.json' with { type: 'json' }
const PI = Math.PI
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const hue = (color, n) => color.map((c) => c * n)
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t)
const fract = (n) => n - Math.floor(n)
function hash(i, j) {
  let n = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801)
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

// The local map origin changes on streamed routes. Scatter cells are anchored
// to geographic coordinates, with longitude spacing corrected at each row.
export function cells(city, x, z, radius, pitch, visit) {
  const [lat, lon] = city.unproject(x, z)
  const rows = 111320 / pitch,
    count = Math.ceil(radius / pitch) + 1
  const row = Math.round(rows * lat)
  for (let j = row - count; j <= row + count; j++) {
    const cols = rows * Math.cos(((j / rows) * PI) / 180)
    const col = Math.round(cols * lon)
    for (let i = col - count; i <= col + count; i++) {
      const n = hash(i, j)
      const [u, v] = city.project((j + (n - 0.5) * 0.86) / rows, (i + (hash(j, i) - 0.5) * 0.86) / cols)
      if ((u - x) ** 2 + (v - z) ** 2 < radius ** 2) visit(u, v, hash(i + 371, j))
    }
  }
}

// Generate tapered, round stems along a vector, with a continuous bark seam.
function limb(batch, a, b, r0, r1, count, seed, shade) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    z = b[2] - a[2]
  const len = Math.hypot(x, y, z)
  if (len < 0.01) return
  const side = Math.hypot(x, z),
    sx = side ? z / side : 1,
    sz = side ? -x / side : 0
  const vx = (-sz * y) / len,
    vy = (sz * x - sx * z) / len,
    vz = (sx * y) / len
  function ring(v, k, r) {
    const t = seed * PI + (2 * PI * k) / count,
      h = r * Math.cos(t),
      s = r * Math.sin(t)
    return [v[0] + h * sx + s * vx, v[1] + s * vy, v[2] + h * sz + s * vz]
  }
  let p = ring(a, 0, r0),
    q = ring(b, 0, r1)
  const scale = 1.5
  for (let k = 1; k <= count; k++) {
    const u = ring(a, k, r0),
      v = ring(b, k, r1)
    batch.quad(p, u, v, q, 1 / count, len / scale, shade, (k - 1) / count, seed)
    p = u
    q = v
  }
}

// Each alpha patch depicts a single spray or blade clump. Its position and
// plane follow the 3D branch, with occlusion baked from the stem to the tip.
function spray(batch, kind, a, b, width, angle, tint, verge = false) {
  const hx = width * 0.5 * Math.cos(angle),
    hz = width * 0.5 * Math.sin(angle)
  const p = [a[0] - hx, a[1], a[2] - hz],
    q = [a[0] + hx, a[1], a[2] + hz],
    u = [b[0] + hx, b[1], b[2] + hz],
    v = [b[0] - hx, b[1], b[2] - hz]
  const s = (verge ? kind * 0.25 : (kind % 2) * 0.5) + 0.004,
    t = kind < 2 && !verge ? 0.504 : 0.004,
    right = s + (verge ? 0.242 : 0.492),
    top = t + (verge ? 0.992 : 0.492)
  const low = hue(tint, kind < 2 && !verge ? 0.56 : 0.34),
    high = hue(tint, 1.08)
  batch.vertex(p, s, t, low)
  batch.vertex(q, right, t, low)
  batch.vertex(u, right, top, high)
  batch.vertex(u, right, top, high)
  batch.vertex(v, s, top, high)
  batch.vertex(p, s, t, low)
}

// Each form is an actual low-detail trunk mesh and six depth grids derived
// from the same high-resolution source, in two perpendicular projections.
function deciduous(set, tree, form, radius, close) {
  const { u, v, y, height, seed } = tree
  const { vertices, faces, depth } = broadleaf[form]
  const dx = Math.cos(2 * PI * seed),
    dz = Math.sin(2 * PI * seed)
  const point = (x, h, z) => {
    let r = radius
    if (tree.inferred) {
      // Keep a clear trunk and low branches at street level. The high
      // canopy can extend beyond the curb into the air over the road.
      const high = clamp((h * height - 4.65) / 1.6, 0, 1)
      const limit = Math.max(0.33, tree.gap - 0.42) / Math.max(0.01, Math.hypot(x, z))
      r = Math.min(radius, limit + high * radius)
    }
    return [u + r * (x * dx - z * dz), y - 0.055 + h * height, v + r * (x * dz + z * dx)]
  }
  const shade = fract(seed * 43.127)
  const tint = hue(
    tree.stand?.tint ?? mix([0.49, 0.78, 0.59], [1.04, 0.87, 0.48], shade * 0.54 + tree.dry * 0.46),
    0.84 + 0.34 * fract(seed * 13.8),
  )
  if (close) {
    const wood = hue(tree.stand?.gum ? [1.8, 1.86, 1.68] : [1.07, 0.99, 0.88], 0.93 + 0.35 * shade)
    const positions = []
    for (let i = 0; i < vertices.length; i += 3) {
      const h = vertices[i + 1] / 10000
      const pos = point(vertices[i] / 10000, h, vertices[i + 2] / 10000)
      if (h < 0.015) pos[1] -= 0.18
      positions.push(pos)
    }
    // Local planar UVs follow the steepest face axis and preserve bark scale.
    for (let i = 0; i < faces.length; i += 3) {
      const a = positions[faces[i]],
        b = positions[faces[i + 1]],
        c = positions[faces[i + 2]]
      const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
      const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      const side = Math.abs(nx) > Math.abs(nz) ? 2 : 0
      for (const p of [a, b, c])
        set.bark.vertex(p, (p[side] - (side ? v : u)) * 0.71, (p[1] - y) * 0.63, wood)
    }
  }
  for (let axis = 0; axis < 2; axis++) {
    for (const layer of close ? [0, 1, 2] : [3]) {
      const depths = depth[axis * 3 + layer]
      const count = close ? 3 : 1
      const s = form * 0.25 + 0.0007,
        t = (7 - axis * 4 - layer) * 0.125 + 0.00035
      const w = 0.2486 / count,
        h = 0.1243 / count
      function leaf(i, j) {
        const x = (2 * i) / count - 1,
          z = close ? depths[j * 4 + i] / 1000 : 0
        return axis ? point(-z, j / count, x) : point(x, j / count, z)
      }
      for (let j = 0; j < count; j++)
        for (let i = 0; i < count; i++)
          set.broadleaf.quad(
            leaf(i, j),
            leaf(i + 1, j),
            leaf(i + 1, j + 1),
            leaf(i, j + 1),
            w,
            h,
            tint,
            s + i * w,
            t + j * h,
          )
    }
  }
}

// Three disjoint depth slices preserve the relative position of overhanging
// foliage and interior branches. A second orientation fills the side view.
// These remain fixed in the world when the camera turns.
export function crown(batch, x, y, z, h, r, broad, seed, close, redwood = false) {
  const species = redwood ? 0 : broad ? 3 : Math.min(2, Math.floor(fract(seed * 19.11) * 2.71))
  const shift = fract(seed * 31.52)
  const tint = hue(
    redwood
      ? [0.43, 0.7, 0.59]
      : broad
        ? [0.71, 0.95, 0.77]
        : species === 2
          ? [0.89, 1.19, 1.04]
          : [0.83, 1.11, 0.95],
    0.75 + 0.48 * shift,
  )
  const angle = seed * 2 * PI
  for (let axis = 0; axis < 2; axis++) {
    const a = angle + (axis * PI) / 2,
      dx = Math.cos(a),
      dz = Math.sin(a)
    const reach = r * (axis ? 0.85 + 0.12 * shift : 0.99)
    const u = species * 0.25 + 0.0006
    for (const layer of close ? [0, 1, 2] : [3]) {
      const off = close ? (layer - 1) * 0.41 * r : 0
      const baseX = x - dz * off,
        baseZ = z + dx * off
      const v = (3 - layer) * 0.25 + 0.0006
      const bottom = close ? (broad ? 0.16 : 0.09) : 0
      const root = y - 0.23 + bottom * h
      const top = y + h * (axis ? 0.935 + 0.048 * shift : 1)
      const p = (side, height) => [baseX + side * dx * reach, height, baseZ + side * dz * reach]
      batch.quad(
        p(-1, root),
        p(1, root),
        p(1, top),
        p(-1, top),
        0.2488,
        0.2488 * (1 - bottom),
        tint,
        u,
        v + 0.2488 * bottom,
      )
    }
  }
}

function canopy(set, x, y, z, h, shape, seed, radius, clearance, within) {
  const { bark, leaves } = set
  const pine = shape === 2,
    palm = shape === 3
  const rot = seed * 2 * PI
  const bole = Math.min(0.42, Math.max(0.066, h * (pine ? 0.014 : palm ? 0.013 : 0.018)))
  const trunkColor = hue([0.94, 0.87, 0.78], 0.67 + 0.49 * seed)
  const trunk = (t) => [
    x + Math.sin(rot) * t * t * radius * 0.045,
    y + h * t,
    z + Math.cos(rot) * t * t * radius * 0.048,
  ]
  const join = trunk(0.28)
  limb(bark, [x, y - 0.46, z], join, bole * 1.31, bole * 0.83, 8, seed, trunkColor)
  limb(bark, join, trunk(0.908), bole * 0.83, bole * (palm ? 0.71 : 0.16), 7, seed, trunkColor)
  for (let i = 0; i < 5; i++) {
    const a = rot + i * 2.4
    const length = Math.min(bole * (2.8 + fract(seed * i)), radius * 0.9)
    const tip = [x + Math.cos(a) * length, y - 0.086, z + Math.sin(a) * length]
    if (within(tip[0], tip[2]))
      limb(bark, [x, y + bole * 1.4, z], tip, bole * 0.71, bole * 0.27, 4, seed, trunkColor)
  }
  if (!palm) crown(set.distant, x, y, z, h, radius, !pine, seed, true)
  const first = palm ? 0.85 : Math.max(clearance / h + 0.045, pine ? 0.215 + 0.18 * seed : 0.28)
  const tint = shape === 10 ? [1.3, 0.56, 0.22] : pine ? [0.89, 1.19, 1.09] : [0.65, 0.92, 0.68]
  const count = palm ? 16 : pine ? 23 : 15
  for (let k = 0; k < count; k++) {
    const s = fract(seed * 17.618 + k * 0.75488),
      f = fract(seed * 2.719 + k * 0.438)
    const t = (k + 0.36 * s) / count,
      theta = rot + k * 2.39996 + 0.62 * (s - 0.5)
    const dx = Math.cos(theta),
      dz = Math.sin(theta)
    const reach =
      radius * (0.61 + 0.36 * f) * (palm ? 1 : pine ? 1 - 0.62 * t : 0.84 + 0.14 * Math.sin(PI * t))
    const base = first + (palm ? 0 : t * ((pine ? 0.88 : 0.69) - first))
    const joint = trunk(base)
    const tipY = palm
      ? 0.72 + s * 0.28
      : pine
        ? base + 0.086 * s - 0.042
        : base + 0.15 * (1 - t) + 0.075 * f
    const tip = [x + reach * dx, y + h * Math.min(1, tipY), z + reach * dz]
    if (!within(tip[0], tip[2])) continue
    const mid = mix(joint, tip, 0.52)
    mid[1] += reach * (palm ? 0.44 : pine ? -0.087 : 0.057)
    const shade = hue(tint, 0.43 + 0.52 * t + 0.46 * s)
    if (palm) {
      spray(leaves, 1, joint, mid, reach * 0.48, theta + PI / 2, shade)
      spray(leaves, 1, mid, tip, reach * 0.52, theta + PI / 2, shade)
      continue
    }
    limb(bark, joint, mid, bole * (pine ? 0.16 : 0.48), bole * 0.105, 3, s, trunkColor)
    limb(bark, mid, tip, bole * 0.105, 0.014, 3, f, trunkColor)
    // Smaller hanging sprays grow off each side of the branch. Avoid using
    // a single leaf many metres wide or placing every twig in the same plane.
    for (let j = 0; j < 4; j++) {
      const side = j % 2 === 0 ? -1 : 1
      const root = mix(mid, tip, j * 0.168)
      const width = Math.min(pine ? 1.18 : 0.86, reach * (0.28 + 0.17 * s))
      const a = theta + side * (0.77 + 0.49 * f)
      const end = [
        root[0] + Math.cos(a) * width,
        root[1] + width * (pine ? -0.39 + 0.63 * f : 0.46 + 0.69 * s),
        root[2] + Math.sin(a) * width,
      ]
      spray(leaves, pine ? 0 : 1, root, end, width * (0.79 + 0.29 * f), a + PI / 2, shade)
    }
  }
}

// The terrain and the contact patch share the same slope interpolation.
// Keep these small and sparse, particularly on a crowded city sidewalk.
function contact(batch, x, y, z, r, ground, curb) {
  const point = (dx, dz) => [x + dx, curb ? y + 0.009 : ground(x + dx, z + dz) + 0.038, z + dz]
  batch.quad(point(-r, -r), point(r, -r), point(r, r), point(-r, r), 1, 1, [0.05, 0.043, 0.032])
}

// A redwood stand has a darker crown high over a relatively clear trunk.
// Keep the measured top even when only the distant layers are drawn.
function redwood(set, tree, close, ground) {
  const { u, v, y, height: h, radius: r, seed, gap } = tree
  const bole = Math.min(Math.max(0.19, h * (0.011 + 0.006 * seed)), Math.max(0.15, gap - 0.24))
  const foot = [u, y - 0.34, v],
    knee = [u, y + h * 0.09, v]
  const wood = hue([1.18, 0.69, 0.49], 0.7 + seed * 0.37)
  const p = (t) => [
    u + r * t * t * (seed - 0.5) * 0.31,
    y + h * t,
    v + r * t * t * (fract(seed * 3.21) - 0.5) * 0.32,
  ]
  if (tree.stand.bole) flutedStem(set.bark, tree, close, ground)
  else if (close) {
    limb(set.bark, foot, knee, bole * 1.46, bole, 9, seed, wood)
    limb(set.bark, knee, p(0.86), bole, bole * 0.29, 8, seed, wood)
  } else limb(set.bark, foot, p(0.67), bole, bole * 0.42, 4, seed, wood)
  const bottom = tree.stand.bole
    ? tree.stand.complex
      ? 0.38 + 0.16 * seed
      : Math.max(0.195 + 0.17 * seed, 5.7 / h)
    : 0.27 + 0.17 * seed
  crown(set.distant, u, y + bottom * h, v, h * (1 - bottom), r, false, seed, close, true)
  if (!close) return
  for (let j = 0; j < 29; j++) {
    const t = j / 29,
      s = fract(seed * 17.11 + j * 0.7568)
    const angle = seed * 6.28 + 2.39996 * j + s * 0.4,
      dx = Math.cos(angle),
      dz = Math.sin(angle)
    const level = bottom + t * (0.96 - bottom)
    const joint = tree.stand.bole ? stemCenter(tree, level) : p(level)
    const len = r * (0.65 + 0.49 * s) * (1 - 0.63 * t)
    const tip = [joint[0] + dx * len, joint[1] + (0.5 - s) * len * 0.25, joint[2] + dz * len]
    limb(set.bark, joint, tip, 0.065, 0.013, 3, s, wood)
    for (let k = -1; k <= 1; k++) {
      const fan = tree.stand.bole ? fract(seed * 29.2 + j * 7.58 + k * 0.38) - 0.5 : 0
      const a = mix(joint, tip, 0.52 + 0.19 * k + 0.17 * fan)
      const b = [
        a[0] + len * (0.27 * dx - 0.24 * k * dz),
        a[1] + len * (0.12 + 0.25 * s + 0.56 * fan),
        a[2] + len * (0.27 * dz + 0.24 * k * dx),
      ]
      spray(
        set.leaves,
        0,
        a,
        b,
        len * (0.69 + fan * 0.48),
        angle + PI / 2 + fan,
        hue([0.36, 0.64, 0.55], 0.73 + t * 0.57),
      )
    }
  }
}

export function vegetation(group, city, x, z, clearance, surface) {
  const set = {
    bark: new Batch(),
    leaves: new Batch(),
    shade: new Batch(),
    distant: new Batch(),
    broadleaf: new Batch(),
    verge: new Batch(),
    herbs: new Batch(),
    blades: new Batch(),
    crags: new Batch(),
  }
  const { ground, type, blocked, closest } = surface
  const climate = surface.landscape || landscapePatch(city, x, z)
  const candidates = []
  // Keep observed trunks and canopy detections ahead of woodland infill.
  const occupied = new Set()
  const trunkCell = (u, v) => Math.floor(u / 5) * 65536 + Math.floor(v / 5)
  function tree(
    u,
    v,
    h,
    shape,
    seed,
    mapped,
    inferred = false,
    dry = climate.dry,
    street = false,
    observed,
  ) {
    if (!street && (!mapped || inferred) && surface.streetscape?.near(u, v)) return
    if (!type(u, v) || blocked(u, v, 0, mapped && !inferred)) return
    if (!Number.isFinite(h) || h <= 0) return
    const height = mapped ? h : clamp(h, 2.6, 30)
    const stand =
      observed && (observed.canopy || observed.standShape)
        ? treeForm(observed.community, height, seed, observed.standShape)
        : undefined
    if (stand?.complex && observed.bole) stand.bole = observed.bole
    const terrain = ground(u, v)
    const trunkClearance = stand?.bole ? 1.66 * stand.bole + 0.085 : 0.78
    if (clearance.point(u, v, terrain, trunkClearance, height)) return
    if (stand?.bole && blocked(u, v, trunkClearance, false)) return
    const p = closest(u, v)
    const gap = p ? Math.hypot(u - p.x, v - p.z) - p.half : Infinity
    const curb =
      !stand?.bole &&
      gap < 2.67 &&
      gap > 0.64 &&
      mapped &&
      p &&
      !p.freeway &&
      !p.bay &&
      !p.row?.tunnel &&
      !p.row?.bridge &&
      Math.abs(p.y - terrain) < 1.9
    const y = curb ? p.y + 0.14 : terrain
    if (mapped) {
      if (city.districtGrid?.canopy || city.woods?.length || surface.yards || street)
        occupied.add(trunkCell(u, v))
      // An unknown shape in a city inventory does not imply an evergreen
      // forest. Give street trees a smaller conifer share than woodlands.
      if (stand) shape = stand.shape
      else if (!shape || (inferred && !street)) {
        const local = climate.at(u, v, city.ground?.(u, v) ?? terrain)
        const natural = type(u, v) === 3 || p?.freeway || (city.tiled && city.buildings.length < 20)
        const share = local.pine * (natural ? 1 : height > 14 ? 0.46 : 0.16)
        shape = fract(seed * 217.53) < share ? 2 : 1
        dry = local.dry
      }
    }
    const conifer = shape === 2,
      palm = shape === 3
    const radius =
      height *
      (palm
        ? 0.24
        : conifer
          ? 0.245
          : shape === 4 || shape === 5
            ? 0.198
            : shape === 6 || shape === 13 || shape === 14
              ? 0.44
              : 0.365) *
      (0.91 + 0.22 * seed)
    const distance = Math.hypot(u - x, v - z)
    candidates.push({
      u,
      v,
      y,
      height,
      shape,
      seed,
      mapped,
      radius: stand?.radius ?? radius,
      stand,
      distance,
      gap,
      curb,
      conifer,
      inferred,
      dry,
    })
  }
  for (const { u, v, height, seed, shape } of surface.streetscape?.trees || []) {
    tree(u, v, height, shape, seed, true, true, climate.dry, true)
  }
  for (const t of city.trees) {
    if ((t.x - x) ** 2 + (t.z - z) ** 2 > 405 ** 2) continue
    let s = hash(Math.round(t.x * 2), Math.round(t.z * 2))
    let u = t.x,
      v = t.z
    if (t.inferred) {
      if (city.unproject) {
        const [lat, lon] = city.unproject(u, v)
        s = hash(Math.round(lon * 1e6), Math.round(lat * 1e6))
      }
      const p = closest(u, v)
      if (p && !(p.bay || p.freeway || p.row?.bridge || p.row?.tunnel)) {
        // A peak is a canopy observation, not a surveyed trunk. A trunk
        // near the curb can only move a short distance under that crown.
        const distance = Math.hypot(u - p.x, v - p.z)
        const margin = p.half + 1.68 - distance
        if (margin > 0 && distance > 1.2 && margin < Math.min(3.3, t.height * 0.26)) {
          u += ((u - p.x) * margin) / distance
          v += ((v - p.z) * margin) / distance
        }
      }
    }
    tree(u, v, t.height, t.shape, s, true, t.inferred, climate.dry, false, t)
  }
  // Closely interlocking crowns in a grove have few distinct peaks.
  // Fill only where the height raster supports canopy, never by
  // extrapolating from a neighboring stand across a dune or clearing.
  const raster = city.districtGrid
  if (raster?.canopy && surface.habitat) {
    const { size, step, x0, z0, canopy: heights } = raster
    cells(city, x, z, 385, 7.65, (u, v, s) => {
      const i = Math.round((u - x0) / step),
        j = Math.round((v - z0) / step)
      if (i < 0 || j < 0 || i >= size || j >= size) return
      const h = heights[i + j * size]
      if (h < 5) return
      const pixel = surface.habitat(u, v),
        community = pixel & 15
      if (pixel === 255 || pixel >> 4 < 4 || [5, 8, 10].includes(community)) return
      const key = trunkCell(u, v)
      if (occupied.has(key)) return
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) if (occupied.has(key + a * 65536 + b)) return
      const p = closest(u, v)
      if (p && Math.hypot(p.x - u, p.z - v) < p.half + 2.7) return
      if (type(u, v) === -1 || blocked(u, v, 0.62, false)) return
      const [lat, lon] = city.unproject(u, v)
      const pine = lat > 36.54 && lat < 36.627 && lon < -121.918 && lon > -121.99
      tree(u, v, Math.min(canopyLimit(community), h), 0, s, true, true, climate.dry, false, {
        canopy: true,
        community,
        standShape: pine ? 2 : undefined,
      })
    })
  }
  for (const { u, v, height, seed, dry, pine } of surface.yards?.trees || []) {
    const k = trunkCell(u, v)
    if (occupied.has(k)) continue
    tree(u, v, height, fract(seed * 117.2) < pine ? 2 : 1, seed, false, true, dry)
    occupied.add(k)
  }
  if (city.woods?.length)
    cells(city, x, z, 430, 6.3, (u, v, s) => {
      if (type(u, v) !== 3) return
      // Preserve grass openings and gaps in the observed crowns. A coarse
      // woodland boundary alone cannot establish that a tree is present.
      if (surface.habitat && surface.habitat(u, v) !== 255) return
      if (occupied.size) {
        const cell = trunkCell(u, v)
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++) if (occupied.has(cell + i * 65536 + j)) return
      }
      const p = closest(u, v)
      if (p && Math.hypot(p.x - u, p.z - v) < p.half + 2.25) return
      const local = climate.at(u, v, city.ground(u, v))
      if (s >= local.density) return
      const conifer = fract(s * 217.53) < local.pine
      const gap = p ? Math.hypot(p.x - u, p.z - v) - p.half : Infinity
      const height = Math.min(
        local.height * (0.41 + 0.73 * fract(s * 19.708)),
        gap * (conifer ? 3 : 2.4),
      )
      tree(u, v, height, conifer ? 2 : 1, s, false, false, local.dry)
    })
  // Prioritize the visible verge over the order of the source arrays.
  // The next patch is built 166 meters ahead. Keep both ends of that
  // interval in the high-detail range even in dense forests.
  candidates.sort((a, b) => a.distance - b.distance)
  let count = 0
  for (const tree of candidates) {
    const { u, v, y, height, shape, seed, mapped, radius, distance, gap, curb, conifer } = tree
    const close = distance < 275 && gap < 18 && count < 190
    // Use the same form across both detail levels. Keep the distinct palm,
    // conifer and flowering profiles. Woodland gets more low, spreading trees.
    if (tree.stand?.redwood) {
      redwood(set, tree, close, ground)
      if (close && tree.stand.bole)
        contact(set.shade, u, y, v, Math.min(gap - 0.08, tree.stand.bole * 2.3), ground, false)
      if (close) count++
      continue
    }
    const pick = fract(seed * 19.11)
    if (
      !conifer &&
      shape !== 3 &&
      shape !== 10 &&
      (tree.stand || pick < 0.83 || (tree.inferred && close))
    ) {
      const form =
        tree.stand?.form ??
        (pick < 0.29 ? 0 : pick < 0.55 ? 1 : pick < 0.65 && (!mapped || height < 6) ? 2 : 3)
      const spread = radius * (form === 1 || form === 3 ? 1.23 : 1)
      const r = tree.inferred ? spread : Math.min(spread, Math.max(0.32, (gap - 0.08) * 0.69))
      deciduous(set, tree, form, r, close)
      if (close) {
        count++
        contact(set.shade, u, y, v, Math.min(gap - 0.11, curb ? 0.85 : r * 0.7), ground, curb)
      }
      continue
    }
    if (!close) {
      const scale = Math.min(radius, Math.max(0.4, gap - 0.44))
      crown(set.distant, u, y, v, height, scale, !conifer, seed, false)
      continue
    }
    const skirt =
      gap < radius + 1.05
        ? Math.min(height * 0.58, Math.max(3.8, height * 0.26))
        : conifer
          ? 0.095 * height
          : 0.22 * height
    const r = skirt < 6 ? Math.min(radius, Math.max(0.33, (gap - 0.1) * 0.6)) : radius
    count++
    canopy(set, u, y, v, height, shape, seed, r, skirt, (a, b) => !blocked(a, b, 0.35, mapped))
    contact(set.shade, u, y, v, Math.min(gap - 0.11, curb ? 0.85 : r * 0.7), ground, curb)
  }
  if (surface.habitat) {
    // Broken groups of coyote brush, waxy manzanita, dune cover and
    // understory. Phase stays fixed in map coordinates at every rebuild.
    const hasProfile = city.trees.some((t) => t.source === 'richardson-profile')
    cells(city, x, z, 335, 2.75, (u, v, s) => {
      const datum = surface.habitat(u, v)
      const raw = datum & 15
      const local = raw === forest.redwood && hasProfile ? closest(u, v) : undefined
      const kind = local?.row?.id === richardsonWay ? forest.complexRedwood : raw
      const plant = understory[kind]
      if (!plant || !type(u, v) || type(u, v) < 0 || type(u, v) === 4) return
      const [height, width, tint, density] = plant
      const coverage = (datum >> 4) / 15
      const grove = kind === forest.complexRedwood || kind === forest.secondRedwood
      if (s > density * (grove ? 0.54 + 0.46 * coverage : 1 - 0.46 * coverage)) return
      const p = local || closest(u, v)
      const gap = p ? Math.hypot(u - p.x, v - p.z) - p.half : Infinity
      if (gap < 2.15 || gap > 85 || blocked(u, v, 0.75, false)) return
      const Y = ground(u, v)
      if (Y < 0.45 || clearance.point(u, v, Y, 1.1, height * 2)) return
      const a = fract(s * 751.03)
      const h = height * (0.55 + 1.16 * a)
      const w = width * h
      const close = gap < 25 && Math.hypot(u - x, v - z) < 175
      if (grove && a > 0.15) {
        fern(set.herbs, u, Y, v, Math.min(1.04, h), a, close)
        return
      }
      for (let i = 0; i < (close ? 5 : 2); i++) {
        const theta = i * 2.38 + a * 6.28,
          dx = Math.cos(theta),
          dz = Math.sin(theta)
        const d = i > 1 ? w * 0.21 : 0
        const root = [u + dx * d, Y - 0.065, v + dz * d]
        const tip = [u + dx * d * 1.6, Y + h * (i > 1 ? 0.71 : 1), v + dz * d * 1.6]
        spray(
          set.verge,
          3,
          root,
          tip,
          w * (i > 1 ? 0.67 : 1.1),
          theta + 0.55,
          hue(tint, 0.7 + 0.46 * fract(a * 5.7)),
          true,
        )
      }
    })
  }
  // Woodland, park and rural-verge ground cover. Projected road clearance, building
  // footprint masks and the water mask exclude hard surfaces.
  if (city.parks?.length || city.woods?.length || city.tiled || surface.covering)
    cells(city, x, z, 246, 1.12, (u, v, s) => {
      const district = type(u, v)
      if (!district || s < 0.075 || district === 4) return
      const p = closest(u, v)
      if (!p || p.bay || p.row?.bridge || p.row?.tunnel) return
      const gap = Math.hypot(u - p.x, v - p.z) - p.half
      const habitat = surface.habitat?.(u, v) ?? 255
      const surveyed =
        (p.freeway || (habitat !== 255 && (habitat & 15) !== 0)) &&
        district === 1 &&
        surface.covering?.(u, v)
      const verge =
        surveyed || (city.tiled && gap < 11 && gap > 1.3 && (p.freeway || city.buildings.length < 20))
      if (gap > 20 || gap < 1.15 || (district < 2 && !verge) || blocked(u, v, 0.48, false)) return
      const y = ground(u, v)
      if (clearance.point(u, v, y, 1.49, 2.5)) return
      if (surface.streetscape?.near(u, v, 0.4)) return
      const gx = ground(u + 0.5, v) - ground(u - 0.5, v)
      const gz = ground(u, v + 0.5) - ground(u, v - 0.5)
      const grade = Math.hypot(gx, gz)
      if (grade > 0.48) {
        if (s > 0.67 && gap > 2.05) {
          const radius = 0.13 + 0.89 * Math.pow(fract(s * 38.1), 2)
          outcrop(set.crags, u, y, v, gx, gz, radius, s, ground)
        }
        if (grade > 0.72 || s > 0.67) return
      }
      // Breezy, sun-exposed verges tend to dry before shaded woodland.
      // The dry grass and shrub are separate scanned atlas cells.
      const dryness =
        (habitat & 15) === forest.complexRedwood || (habitat & 15) === forest.secondRedwood
          ? 0.14
          : surveyed === 2
            ? 0.87
            : surveyed === 1
              ? 0.22
              : climate.dry * (district === 3 ? 0.54 : district === 2 ? 0.71 : 1)
      if (fract(s * 59.7) < Math.max(0, dryness - 0.5) * 1.45) return
      const kind = district === 3 && s > 0.72 + dryness * 0.27 ? 3 : 2
      const vergeArt = kind !== 3 && fract(s * 71.241) < 0.72
      const variant = fract(s * 54.627)
      const grass =
        district === 3 && variant > 0.68 ? 3 : variant < dryness ? 1 : fract(s * 11.4) < 0.5 ? 0 : 2
      const scale =
        (district === 3 ? 0.12 + 0.37 * s : district === 2 ? 0.13 + 0.18 * s : 0.12 + 0.27 * s) *
        (1.12 - 0.36 * dryness)
      const tint = kind === 2 ? [1.13 + s * 0.71, 1.19 + s * 0.63, 0.76 + s * 0.73] : [0.94, 1.14, 0.94]
      // Broken vegetation at the shoulder grades into patches of taller
      // groundcover. Single blades keep grazing-light edges irregular.
      if (gap < 10.5) {
        const b = set.blades
        const dry = fract(s * 873.33) < dryness
        const sun = hue(dry ? [0.29, 0.233, 0.104] : [0.114, 0.175, 0.055], 0.65 + 0.51 * s)
        const foot = hue(sun, 0.19)
        for (let j = 0; j < 13; j++) {
          const a = s * 28.17 + j * 2.4
          const dx = Math.cos(a),
            dz = Math.sin(a),
            r = 0.49 * fract(s * 18.24 + j * 0.61)
          const bx = u + r * dx,
            bz = v + r * dz,
            by = ground(bx, bz) - 0.037
          const h = scale * (0.37 + 0.68 * fract(s * 6.83 + j * 0.751))
          const w = 0.009 + 0.016 * fract(s * 92.176 + j * 0.811)
          b.vertex([bx - w * dz, by, bz + w * dx], 0, 0, foot)
          b.vertex([bx + w * dz, by, bz - w * dx], 1, 0, foot)
          b.vertex([bx + h * 0.52 * dx, by + h, bz + h * 0.52 * dz], 0.5, 0.46, sun)
        }
      }
      if (district === 3 && s > 0.95) {
        const a = s * 149.35,
          dx = 0.83 * Math.cos(a),
          dz = 0.83 * Math.sin(a)
        limb(
          set.bark,
          [u - dx, ground(u - dx, v - dz) + 0.045, v - dz],
          [u + dx, ground(u + dx, v + dz) + 0.03, v + dz],
          0.086,
          0.034,
          5,
          s,
          [0.61, 0.53, 0.42],
        )
      }
      if (s < 0.41) return
      if (gap < 13) contact(set.shade, u, y, v, 0.64 + s * 0.27, ground, false)
      for (let i = 0; i < (kind === 3 ? 5 : 3); i++) {
        const a = s * 2 * PI + i * 2.39
        const dx = Math.cos(a),
          dz = Math.sin(a)
        const radius = 0.24 + 0.21 * fract(s * 6.87 + i * 0.61)
        const bx = u + radius * dx,
          bz = v + radius * dz
        const root = [bx, ground(bx, bz) - 0.045, bz]
        const size = scale * (0.48 + 0.73 * fract(s * 119.1 + i * 0.51))
        spray(
          vergeArt ? set.verge : set.herbs,
          vergeArt ? grass : kind,
          root,
          [bx + 0.47 * dx * size, root[1] + size * (1.04 + 0.18 * dx), bz + 0.47 * dz * size],
          size * (0.59 + 0.48 * fract(s * 17.41 + i * 0.487)) * (vergeArt && grass !== 3 ? 1.65 : 1),
          a + PI / 2,
          vergeArt ? [0.77 + 0.32 * dryness, 1.04 - 0.16 * dryness, 0.89 - 0.34 * dryness] : tint,
          vergeArt,
        )
      }
    })
  for (const { foot, tip, size, angle, tint } of surface.yards?.sprays || []) {
    if (!surface.streetscape?.near(foot[0], foot[2], 0.75))
      spray(set.leaves, 1, foot, tip, size, angle, tint)
  }
  for (const { foot, tip, size, angle } of surface.streetscape?.sprays || []) {
    spray(set.leaves, 1, foot, tip, size, angle, [0.64, 0.91, 0.65])
  }
  set.distant.draw(group, 'canopies', true)
  set.broadleaf.draw(group, 'broadleaf', true)
  set.verge.draw(group, 'verge', true)
  set.bark.draw(group, 'bark', true)
  set.leaves.draw(group, 'boughs', true)
  set.herbs.draw(group, 'herbs', true)
  set.blades.draw(group, 'blades')
  set.crags.draw(group, 'crags', true)
  set.shade.draw(group, 'treeShade')
}

export function vegetationMaterials({ trees, soil, stage, renderer }) {
  const wind = { value: 0 }
  const owned = []
  let disposed = false
  const load = (id, srgb = true) => {
    const tex = new T.TextureLoader().load('/vegetation/' + id + '.webp', (map) => {
      if (!disposed) renderer.initTexture(map)
    })
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
    if (srgb) tex.colorSpace = T.SRGBColorSpace
    owned.push(tex)
    return tex
  }
  const needles = load('branches'),
    canopyAtlas = load('canopies'),
    broadleafAtlas = load('broadleaf'),
    vergeAtlas = load('verge'),
    detail = load('meadow'),
    barkTexture = load('bark')
  const bark = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    map: barkTexture,
    roughness: 0.96,
  })
  if (stage >= 2) bark.normalMap = load('bark-normal', false)
  function foliage(strength, map = needles) {
    const rows = map === broadleafAtlas ? 8 : map === canopyAtlas ? 4 : map === vergeAtlas ? 1 : 2
    const m = new T.MeshLambertMaterial({
      map,
      side: T.DoubleSide,
      alphaTest: rows === 8 ? 0.28 : rows === 1 ? 0.26 : rows === 4 ? 0.34 : 0.41,
      vertexColors: true,
    })
    m.customProgramCacheKey = () => 'vegetation-' + rows + '-' + strength
    m.onBeforeCompile = (shader) => {
      shader.uniforms.bywayWind = wind
      shader.vertexShader =
        'uniform float bywayWind;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
       #include <begin_vertex>
       float tip=fract(${rows}.*uv.y);
       #ifdef BYWAY_ICE
       // East wind bends the tips westward. Glaze weighs them down.
       iceTip=tip;
       float front=sin(.19*position.x+bywayWind*1.7+.08*position.z);
       float ripple=sin(dot(position,vec3(.72,.87,-.53))+bywayWind*2.32);
       transformed+=vec3(-1.95-.95*front-.35*ripple,-1.26,.14)*tip*tip*${strength.toFixed(4)};
       #else
       float gust=sin(.73*bywayWind+.34*position.x+.135*position.z)+.33*sin(1.9*bywayWind+position.z*.47);
       transformed.xz+=vec2(.86,.41)*gust*tip*tip*${strength.toFixed(4)};
       #endif
     `,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        #include <map_fragment>
        // Restore colour diluted by transparent neighbours in the mip chain.
        diffuseColor.rgb*=1./max(.53,diffuseColor.a);
        `,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `
       #include <normal_fragment_begin>
       normal=normalize(normal*.47+mat3(viewMatrix)*vec3(0.,.78,0.));
     `,
        )
    }
    return m
  }
  const treeShade = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    vertexShader: `varying vec2 st;void main(){st=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 st;void main(){float a=max(0.,1.-dot(st,st));gl_FragColor=vec4(.009,.008,.005,.61*a*a);}`,
  })
  const relief = reliefMaps(load, stage)
  const ground = () => {
    const m = new T.MeshStandardMaterial({
      map: soil.map,
      vertexColors: true,
      roughness: 0.94,
      side: T.DoubleSide,
    })
    m.userData.meadow = detail
    applyRelief(m, relief)
    return m
  }
  const materials = {
    bark,
    canopies: foliage(0.053, canopyAtlas),
    broadleaf: foliage(0.053, broadleafAtlas),
    verge: foliage(0.047, vergeAtlas),
    boughs: foliage(0.037),
    herbs: foliage(0.047),
    blades: foliage(0.021, null),
    treeShade,
    crags: ground(),
    terrain: ground(),
    earth: ground(),
  }
  return {
    materials,
    origin: (city) => terrainOrigin(relief, city),
    prepare(scene, camera) {
      // A trip can start on bare pavement. Prepare every foliage shader before
      // playback, including variants first seen in an off-screen reflection.
      if (trees.map.image) renderer.initTexture(trees.map)
      const geometry = new T.PlaneGeometry()
      const samples = new T.Group()
      // Three resolves shader uniforms on first draw even after compileAsync.
      // Submit no triangles, then detach once the initial render is complete.
      geometry.setDrawRange(0, 0)
      for (const mat of [
        trees,
        bark,
        materials.canopies,
        materials.broadleaf,
        materials.verge,
        materials.boughs,
        materials.herbs,
        materials.blades,
        treeShade,
      ]) {
        const sample = new T.Mesh(geometry, mat)
        sample.frustumCulled = false
        samples.add(sample)
      }
      samples.children[0].onAfterRender = () => {
        samples.removeFromParent()
        queueMicrotask(() => geometry.dispose())
      }
      scene.add(samples)
      // The photography pass and cube cameras both render to linear targets.
      const target = stage >= 1 ? new T.WebGLRenderTarget(1, 1) : null
      const previous = renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(target)
        return renderer.compileAsync(samples, camera, scene)
      } finally {
        renderer.setRenderTarget(previous)
        target?.dispose()
      }
    },
    update(_d, seconds) {
      wind.value = seconds
    },
    dispose() {
      disposed = true
      for (const m of Object.values(materials)) m.dispose()
      for (const tex of owned) tex.dispose()
    },
  }
}
