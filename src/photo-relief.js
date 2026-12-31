// Architectural features are registered in the rectified photograph. The
// origin is the top left, including on clockwise and split footprint edges.
// Only the third coordinate (depth along the wall normal) uses metres.
import { Color } from 'three'

const lists = {
  openings: ['door', 'window'],
  bands: ['cornice', 'sill', 'pier', 'lintel', 'sign'],
  awnings: ['flat', 'slope', 'barrel', 'gable'],
  balconies: [],
  steps: [],
}
const limits = {
  openings: [0.06, 0.65],
  bands: [0.04, 0.42],
  awnings: [0.38, 1.1],
  balconies: [0.38, 1.1],
  steps: [0.25, 1.1],
}
const inside = (n, low, high) => Number.isFinite(n) && n >= low && n <= high
const epsilon = 1e-7
export function validRelief(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  let count = 0
  for (const [name, items] of Object.entries(data)) {
    if (!Object.hasOwn(lists, name) || !Array.isArray(items) || items.length > 128) return false
    for (const [i, item] of items.entries()) {
      if (
        !item ||
        !Array.isArray(item.box) ||
        item.box.length !== 4 ||
        !item.box.every((n) => inside(n, 0, 1))
      )
        return false
      const [l, t, r, b] = item.box
      if (r - l < 0.001 || b - t < 0.001 || !inside(item.depth, ...limits[name])) return false
      if (name === 'steps' && (!Number.isInteger(item.count) || !inside(item.count, 2, 14))) return false
      if (item.color !== undefined && !/^#[a-f0-9]{6}$/i.test(item.color)) return false
      if (lists[name].length && !lists[name].includes(name === 'awnings' ? item.style : item.kind))
        return false
      if (item.filled !== undefined && (name !== 'awnings' || typeof item.filled !== 'boolean'))
        return false
      if (item.roof !== undefined) {
        if (
          name !== 'awnings' ||
          item.style !== 'gable' ||
          !Array.isArray(item.roof) ||
          item.roof.length !== 3
        )
          return false
        const [a, b, f] = item.roof
        if (!inside(a, 0.01, 0.99) || !inside(b, a, 0.99) || !inside(f, 0.25, 0.94)) return false
      }
      if (name === 'openings') {
        if (item.arch !== undefined && !inside(item.arch, 0, 0.5)) return false
        for (let k = 0; k < i; k++) {
          const [a, c, d, e] = items[k].box
          if (Math.min(d, r) - Math.max(a, l) > epsilon && Math.min(e, b) - Math.max(c, t) > epsilon)
            return false
        }
      }
      count++
    }
  }
  return count > 0 && count <= 240
}

const white = [1, 1, 1]
const shade = (c, k) => c.map((x) => x * k)
const rgb = (hex) => new Color(hex).toArray()
const lerp = (a, b, t) => a + (b - a) * t

// Sweep the photographic surface between the jambs. Each opening replaces
// its piece of wall with a back plane and four returns. A full backing quad
// here would hide every inset, especially in a grazing driver view.
export function buildRelief(
  { face, pt, width, y1, y2, bottom, top, shell, edges, trim, tint },
  batch,
  project,
) {
  const { openings = [], bands = [], awnings = [], balconies = [], steps = [] } = face.relief
  const lo = Math.min(face.start, face.end),
    hi = Math.max(face.start, face.end)
  const span = hi - lo
  if (span < epsilon) return
  const metres = width / span
  const height = top - (y1 + y2) * 0.5 + 0.06
  const accent = rgb(trim)
  const frac = (u) => (u - face.start) / (face.end - face.start)
  // The district mesh reserves 32 cm below the raw DEM for the pavement.
  // Take the photographic plinth all the way to that surface.
  const foot = (u) => lerp(y1, y2, frac(u)) - 0.36
  // Some photos cut off part of the sidewalk. Register the whole of the
  // lowest hood at pedestrian clearance without changing the image crop.
  const hood = Math.max(0, ...awnings.map((o) => o.box[3]), ...balconies.map((o) => o.box[3]))
  const wallY = (u, v) => {
    const ground = foot(u)
    const low = lerp(top, ground, hood)
    if (hood < 0.1 || hood >= 1 || low >= ground + 2.91) return lerp(top, ground, v)
    const h = Math.min(ground + 2.91, top - 0.14)
    return v < hood ? lerp(top, h, v / hood) : lerp(h, ground, (v - hood) / (1 - hood))
  }
  const module =
    face.shape === 'bay'
      ? [
          [0, 0],
          [0.21, 0.48],
          [0.51, 0.48],
          [0.83, 0],
          [1, 0],
        ]
      : face.shape === 'theatre'
        ? [
            [0, 0],
            [0.24, 0],
            [0.27, 0.21],
            [0.67, 0.21],
            [0.7, 0],
            [1, 0],
          ]
        : [
            [0, 0],
            [1, 0],
          ]
  function reliefAt(u) {
    for (let i = 1; i < module.length; i++) {
      const [a, h] = module[i - 1],
        [b, k] = module[i]
      if (u <= b) return lerp(h, k, (u - a) / (b - a))
    }
    return 0
  }
  // A shared normal across all surviving subedges keeps adjoining extrusions
  // coincident at the split, even where the survey is very slightly curved.
  const [a, b] = face.wall
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const test = pt(0.5, 0, 1),
    base = pt(0.5, 0, 0)
  let nx = -(b[1] - a[1]) / length,
    nz = (b[0] - a[0]) / length
  if (nx * (test[0] - base[0]) + nz * (test[2] - base[2]) < 0) {
    nx = -nx
    nz = -nz
  }
  function point(u, v, push = 0) {
    const pos = pt(frac(u), wallY(u, v), 0)
    // 1.2 m is reserved for protrusions in the road clearance envelope.
    const out = Math.min(1.12, reliefAt(u) + push)
    pos[0] += nx * out
    pos[2] += nz * out
    return pos
  }
  function skin(l, r, tl, tr, bl, br, front, back = front, color = white) {
    if (r - l < epsilon || Math.max(bl - tl, br - tr) < epsilon) return
    const rows = Math.max(1, Math.min(34, Math.ceil((Math.max(bl - tl, br - tr) * height) / 0.78)))
    const put = (u, v, z) => batch.vertex(point(u, v, z), ...project(u, v), color)
    for (let i = 0; i < rows; i++) {
      const a = i / rows,
        b = (i + 1) / rows,
        x = lerp(tl, bl, a),
        y = lerp(tr, br, a),
        u = lerp(tl, bl, b),
        v = lerp(tr, br, b)
      const z = lerp(front, back, a),
        w = lerp(front, back, b)
      if (u - x > epsilon) {
        put(l, x, z)
        put(l, u, w)
        put(r, v, w)
      }
      if (v - y > epsilon) {
        put(r, v, w)
        put(r, y, z)
        put(l, x, z)
      }
    }
  }
  const returnFace = (x, y, u, v, a, b, tone) => {
    if (Math.abs(a - b) < epsilon || Math.hypot(x - u, y - v) < epsilon) return
    edges.quad(point(x, y, a), point(u, v, a), point(u, v, b), point(x, y, b), 1, 1, tone)
  }
  const rise = (o, u) => {
    const [l, t, r, b] = o.box
    if (!o.arch) return t
    const x = (2 * (u - l)) / (r - l) - 1
    return t + o.arch * (b - t) * (1 - Math.sqrt(Math.max(0, 1 - x * x)))
  }
  const cuts = new Set([lo, hi])
  const cut = (u) => {
    if (u > lo + epsilon && u < hi - epsilon) cuts.add(u)
  }
  for (const [x] of module) cut(x)
  const columns = Math.max(1, Math.min(92, Math.ceil(metres / 0.63)))
  for (let i = 1; i < columns; i++) cut(i / columns)
  for (const o of openings) {
    const [l, , r] = o.box
    cut(l)
    cut(r)
    if (o.arch) for (let i = 1; i < 10; i++) cut(lerp(l, r, 0.5 - 0.5 * Math.cos((i * Math.PI) / 10)))
  }
  const xs = [...cuts].sort((a, b) => a - b)
  const reveal = shade(accent, 0.63),
    soffit = shade(accent, 0.39)
  for (let n = 1; n < xs.length; n++) {
    const l = xs[n - 1],
      r = xs[n],
      mid = (l + r) / 2
    if (r - l < epsilon) continue
    const active = openings
      .filter((o) => o.box[0] < mid && mid < o.box[2])
      .sort((a, b) => a.box[1] - b.box[1])
    let last = 0
    for (const o of active) {
      const [left, , right, floor] = o.box
      const t = rise(o, l),
        s = rise(o, r),
        z = -o.depth
      skin(l, r, last, last, t, s, 0)
      skin(l, r, t, s, floor, floor, z, z, o.kind === 'door' ? [0.86, 0.86, 1] : [0.94, 0.94, 0])
      returnFace(l, t, r, s, 0, z, soffit)
      returnFace(l, floor, r, floor, z, 0, reveal)
      if (Math.abs(l - left) < epsilon || l === lo) returnFace(l, t, l, floor, z, 0, reveal)
      if (Math.abs(r - right) < epsilon || r === hi) returnFace(r, s, r, floor, 0, z, reveal)
      last = floor
    }
    skin(l, r, last, last, 1, 1, 0)
  }
  // Seal below the photographed edge; do not extend paving or reflected
  // vehicles in the source down into the exposed foundation on slopes.
  for (let i = 1; i < xs.length; i++) {
    const l = xs[i - 1],
      r = xs[i]
    const low = (u) => pt(frac(u), bottom, 0)
    shell.quad(low(l), low(r), point(r, 1), point(l, 1), ((r - l) * metres) / 3, 1, tint)
  }
  const split = (l, r, parts = 1) => {
    const list = new Set([Math.max(lo, l), Math.min(hi, r)])
    for (const [x] of module) if (x > Math.max(l, lo) && x < Math.min(r, hi)) list.add(x)
    for (let i = 1; i < parts; i++) {
      const x = lerp(l, r, i / parts)
      if (x > lo && x < hi) list.add(x)
    }
    return [...list].sort((a, b) => a - b)
  }
  function box(left, t, right, b, back, out, color) {
    if (left >= hi || right <= lo || right - left < epsilon || b - t < epsilon) return
    const points = split(left, right)
    for (let i = 1; i < points.length; i++) {
      const l = points[i - 1],
        r = points[i]
      edges.quad(point(l, t, out), point(l, b, out), point(r, b, out), point(r, t, out), 1, 1, color)
      returnFace(l, t, r, t, back, out, color)
      returnFace(l, b, r, b, out, back, shade(color, 0.7))
    }
    for (const x of [points[0], points.at(-1)]) returnFace(x, t, x, b, back, out, color)
  }
  // Keep all lettering on the projected front face. Explicit side and bottom
  // panels make the sign and cornice cast shadows into the door below.
  for (const {
    box: [left, t, right, b],
    depth: z,
    kind,
    color,
  } of bands) {
    if (right <= lo || left >= hi) continue
    const side = color ? rgb(color) : accent
    const parts = split(left, right, Math.ceil(((right - left) * metres) / 0.68))
    for (let i = 1; i < parts.length; i++) {
      const l = parts[i - 1],
        r = parts[i]
      skin(l, r, t, t, b, b, z)
      returnFace(l, t, r, t, 0, z, side)
      returnFace(l, b, r, b, z, 0, shade(side, 0.65))
    }
    for (const x of [parts[0], parts.at(-1)]) returnFace(x, t, x, b, 0, z, side)
    if (kind === 'cornice' || kind === 'sill') {
      const h = Math.min(0.062 / height, (b - t) * 0.21)
      box(left, t, right, t + h, z, z + 0.038, side)
      if (kind === 'cornice') box(left, b - h * 0.7, right, b, z, z + 0.022, shade(side, 0.78))
    }
  }
  for (const {
    box: [left, t, right, b],
    depth: z,
    color,
    style,
    filled,
    roof = [0.5, 0.5, 0.62],
  } of awnings) {
    if (right <= lo || left >= hi) continue
    const cloth = color ? rgb(color) : accent,
      underside = shade(cloth, 0.44)
    const curved = style === 'barrel' || style === 'gable'
    const count = Math.max(curved ? 24 : 2, Math.ceil(((right - left) * metres) / 0.52))
    const parts = split(left, right, count)
    if (style === 'gable') {
      for (const peak of roof.slice(0, 2).map((u) => lerp(left, right, u)))
        if (peak > lo && peak < hi && !parts.includes(peak)) parts.push(peak)
      parts.sort((a, b) => a - b)
    }
    const crown = (x) => {
      if (!curved) return 0
      const local = (x - left) / (right - left)
      if (style === 'gable') return Math.min(1, local / roof[0], (1 - local) / (1 - roof[1]))
      const v = Math.abs(2 * local - 1)
      return style === 'barrel' ? Math.sqrt(Math.max(0, 1 - v * v)) : 1 - v
    }
    const head = (x) =>
      curved ? t + (b - t) * (style === 'gable' ? roof[2] - 0.014 : 0.58) * (1 - crown(x)) : t
    const lip = (x) =>
      style === 'gable' && filled
        ? lerp(t, b, roof[2])
        : curved
          ? head(x) + (b - t) * (filled ? 0.08 : 0.32)
          : lerp(t, b, style === 'flat' ? 0.14 : 0.67)
    for (let i = 1; i < parts.length; i++) {
      const l = parts[i - 1],
        r = parts[i],
        a = head(l),
        c = head(r),
        e = lip(l),
        f = lip(r)
      const k = curved && !filled ? e + (b - t) * 0.1 : b,
        h = curved && !filled ? f + (b - t) * 0.1 : b
      skin(l, r, a, c, e, f, 0.01, z)
      skin(l, r, e, f, k, h, z)
      edges.quad(point(l, k, z), point(r, h, z), point(r, h, 0), point(l, k, 0), 1, 1, underside)
      for (const x of [l, r]) {
        if (x !== parts[0] && x !== parts.at(-1)) continue
        const v = x === l ? k : h
        edges.quad(
          point(x, head(x), 0.01),
          point(x, lip(x), z),
          point(x, v, z),
          point(x, v, 0),
          1,
          1,
          cloth,
        )
      }
    }
  }
  // Use the measured run as the bounds of a staircase. The photograph
  // supplies the risers, while the illuminated treads catch moving shadows.
  for (const {
    box: [left, t, right, b],
    depth: z,
    color,
    count,
  } of steps) {
    if (right <= lo || left >= hi) continue
    const tone = color ? rgb(color) : accent
    const parts = split(left, right, Math.ceil(((right - left) * metres) / 0.65))
    for (let j = 0; j < count; j++) {
      const y = lerp(t, b, j / count),
        v = lerp(t, b, (j + 1) / count)
      const front = (z * (j + 1)) / count
      for (let i = 1; i < parts.length; i++) {
        const l = parts[i - 1],
          r = parts[i]
        skin(l, r, y, y, v, v, front)
        returnFace(l, y, r, y, (z * j) / count, front, tone)
      }
      for (const x of [parts[0], parts.at(-1)]) returnFace(x, y, x, v, 0, front, tone)
    }
  }
  for (const {
    box: [l, t, r, b],
    depth: z,
    color,
  } of balconies) {
    if (r <= lo || l >= hi) continue
    const metal = color ? rgb(color) : accent
    const foot = b - Math.min((b - t) * 0.24, 0.14 / height)
    box(l, foot, r, b, 0, z, accent)
    box(l, t, r, t + 0.052 / height, z - 0.077, z, metal)
    box(l, foot - 0.098 / height, r, foot - 0.062 / height, z - 0.063, z, metal)
    const count = Math.max(2, Math.ceil(((r - l) * metres) / 0.16))
    for (let i = 0; i <= count; i++) {
      const post = i === 0 || i === count
      const w = (post ? 0.052 : 0.016) / metres
      const x = lerp(l + w, r - w, i / count)
      box(x - w, t, x + w, foot, post ? z - 0.092 : z - 0.056, z - 0.009, metal)
      if (post) {
        box(x - w, t, x + w, t + 0.052 / height, 0, z, metal)
        // End rails turn in toward the wall. A corner visible through them
        // must not become a solid slab on a glancing pass.
        const divisions = Math.ceil(z / 0.17)
        for (let j = 1; j < divisions; j++) {
          const d = (z * j) / divisions
          box(x - 0.015 / metres, t, x + 0.015 / metres, foot, d - 0.014, d + 0.014, metal)
        }
      }
    }
  }
}

export function configureWallMaterial(material) {
  // The blue vertex component distinguishes pane backs in the same
  // photo batch. Only the glazing receives the sharper sky reflection.
  material.vertexColors = true
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.r;')
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(.18, roughnessFactor, vColor.b);',
      )
  }

  return material
}

export function applyWallPhoto(map, image, photoWindow, maxSize = 4096) {
  const c = document.createElement('canvas')
  const [l, v, r, h] = photoWindow || [0, 0, 1, 1]
  const w = image.naturalWidth,
    height = image.naturalHeight
  const x = Math.floor(w * l),
    y = Math.floor(height * (1 - h))
  const columns = Math.ceil(w * r) - x,
    rows = Math.ceil(height * (1 - v)) - y
  if (photoWindow) {
    // The Three texture transform is preserved by the Metal exporter.
    map.repeat.set(w / columns, height / rows)
    map.offset.set(-x / columns, (y + rows - height) / rows)
    map.userData.facade = true
  }
  const ratio = Math.min(1, maxSize / Math.max(columns, rows))
  c.width = Math.max(1, Math.round(columns * ratio))
  c.height = Math.max(1, Math.round(rows * ratio))
  c.getContext('2d').drawImage(image, x, y, columns, rows, 0, 0, c.width, c.height)
  map.image = c
  map.needsUpdate = true
}
