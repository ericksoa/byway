import * as T from 'three'
import { Batch } from './batch.js'
import { crown } from './vegetation.js'

// The local OpenCities mesh includes the First Street underpass. Only apply
// this interpretation to the measured mesh, never to an extruded footprint.
const id = 'w542375290'
export function isTransitCenter(city) {
  if (city?.id !== 'us/san-francisco') return false
  const model = city.models?.find((m) => m.id === id)
  return (
    model?.name === 'salesforce-park' &&
    model.corners.length === 7944 &&
    model.corners[0] === 24473 &&
    model.corners[2] === -12968
  )
}

// Procedurally perforate sheet metal with a golden triangle subdivision.
// Each triangle contributes the two equal sides of a half-rhombus. A narrow
// frame closes the repeat and the alpha channel opens the interstices to
// the structural steel behind it. One shared map, no per-hole geometry.
const size = 512
let stencil
function pattern() {
  const n = size,
    texels = new Uint8Array(n * n * 4)
  const phi = (Math.sqrt(5) - 1) / 2
  const split = (a, b) => [a[0] + (b[0] - a[0]) * phi, a[1] + (b[1] - a[1]) * phi]
  function strand([x, z], [u, v]) {
    const dx = u - x,
      dz = v - z
    const w = 1 / (dx * dx + dz * dz)
    const minX = Math.max(0, Math.floor(Math.min(x, u) - 3))
    const minZ = Math.max(0, Math.floor(Math.min(z, v) - 3))
    const maxX = Math.min(n - 1, Math.ceil(Math.max(x, u) + 3))
    const maxZ = Math.min(n - 1, Math.ceil(Math.max(z, v) + 3))
    for (let j = minZ; j <= maxZ; j++)
      for (let i = minX; i <= maxX; i++) {
        const t = Math.max(0, Math.min(1, ((i - x) * dx + (j - z) * dz) * w))
        const a = i - x - dx * t,
          b = j - z - dz * t
        const squared = a * a + b * b
        if (squared < 2.6 * 2.6) {
          const p = (j * n + i) * 4 + 3
          texels[p] = Math.max(texels[p], Math.min(255, Math.round((2.6 - Math.sqrt(squared)) * 255)))
        }
      }
  }
  function triangle(a, b, c, wide, depth) {
    if (depth === 0) {
      strand(a, b)
      strand(a, c)
      return
    }
    if (!wide) {
      const p = split(a, b)
      triangle(c, p, b, false, depth - 1)
      triangle(p, c, a, true, depth - 1)
    } else {
      const q = split(b, a),
        r = split(b, c)
      triangle(r, c, a, true, depth - 1)
      triangle(q, r, b, true, depth - 1)
      triangle(r, q, a, false, depth - 1)
    }
  }
  const rim = (i) => [
    n * (0.5 + 0.83 * Math.cos((i * Math.PI) / 5)),
    n * (0.5 + 0.83 * Math.sin((i * Math.PI) / 5)),
  ]
  for (let i = 0; i < 10; i++) {
    const prev = rim(i - 0.5),
      next = rim(i + 0.5)
    triangle([n * 0.5, n * 0.5], i % 2 ? prev : next, i % 2 ? next : prev, false, 6)
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const at = (y * n + x) * 4
      const border = Math.min(x, y, n - 1 - x, n - 1 - y)
      if (border < 4) texels[at + 3] = 255
      const tone = border === 3 ? 168 : 112 + Math.round(texels[at + 3] * 0.56)
      texels[at] = texels[at + 1] = texels[at + 2] = tone
    }
  return texels
}
function metalScreen() {
  // A session exports consecutive sections in the same page. The pixels
  // stay immutable, and each scene owns its disposable GPU resource.
  const texture = new T.DataTexture((stencil ??= pattern()), size, size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.colorSpace = T.SRGBColorSpace
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

// Keep the original planted deck and tree trunks but replace the angular
// green crowns above it when the normal street foliage atlas is available.
export function transitShell(model, vertices) {
  return model.faces.map((face) => {
    if (face[0] !== '#5d7f45') return face
    const deck = face.slice(0, 2)
    for (let i = 2; i < face.length; i += 3) {
      if (
        vertices[3 * face[i] + 1] <= 30.2 &&
        vertices[3 * face[i + 1] + 1] <= 30.2 &&
        vertices[3 * face[i + 2] + 1] <= 30.2
      )
        deck.push(face[i], face[i + 1], face[i + 2])
    }
    return deck
  })
}

// The first two source vertices are the southwest jamb. The opposite
// jamb and soffit share those stations on the inside of the street portal.
// Work along First Street (s), across it (u), and above the model datum (h).
export function transitCenter(mesh, vertices, group, canopy, glazing) {
  const corner = (i) => vertices.subarray(i * 3, i * 3 + 3)
  const a = corner(0),
    b = corner(1),
    other = corner(135)
  const x = (a[0] + other[0]) / 2,
    z = (a[2] + other[2]) / 2
  const length = Math.hypot(b[0] - a[0], b[2] - a[2])
  const dx = (b[0] - a[0]) / length,
    dz = (b[2] - a[2]) / length
  const sill = corner(108)[1],
    top = corner(56)[1]
  const pt = (s, u, h) => [x + s * dx + u * dz, h, z + s * dz - u * dx]
  const windows = new Batch()
  const details = new Batch(),
    plants = new Batch()
  const silver = [0.71, 0.73, 0.74],
    post = [0.48, 0.46, 0.43],
    graphite = [0.069, 0.078, 0.083]
  const bronze = [0.29, 0.21, 0.15],
    light = [2.6, 2.38, 1.94],
    ledge = [0.35, 0.35, 0.33]
  const pane = (a, b, c, d, color) => details.quad(a, b, c, d, 0, 0, color)
  function beam(a, b, r, c = post) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b)
    const tangent = end.clone().sub(start).normalize()
    const right = new T.Vector3()
      .crossVectors(
        tangent,
        Math.abs(tangent.y) < 0.98 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0),
      )
      .normalize()
    const up = new T.Vector3().crossVectors(tangent, right)
    const edge = (p, i) => {
      const angle = (i * Math.PI) / 4
      return p
        .clone()
        .addScaledVector(right, Math.cos(angle) * r)
        .addScaledVector(up, Math.sin(angle) * r)
        .toArray()
    }
    for (let i = 0; i < 8; i++)
      pane(edge(start, i), edge(start, i + 1), edge(end, i + 1), edge(end, i), c)
  }

  // A pair of panes shares one stable room projection. The street-facing
  // lower bays use the same glazed-lobby treatment as the nearby blocks.
  function glassBay(point, l, r, b, t, depth, slot, identity, upper) {
    windows.quad(
      point(l, b, depth),
      point(r, b, depth),
      point(r, t, depth),
      point(l, t, depth),
      0.49,
      0.99,
      [0.088, 0.138, 0.15],
      2 * identity + 0.5 * slot + 0.005,
      upper ? 2.005 : 4.005,
    )
  }
  function dressing(batch, template, name) {
    const material = template.clone()
    material.name = name
    material.onBeforeCompile = template.onBeforeCompile
    material.customProgramCacheKey = template.customProgramCacheKey
    const obj = batch.draw(group, material, name === 'canopies')
    obj.userData.id = id
  }

  // Read the existing scalloped outline on both sides. The ornamental
  // curvature between floor lines, joint sizes and brackets are estimates.
  function elevation(indices, out) {
    const line = indices
      .map((i) => {
        const [cx, , cz] = corner(i)
        return [(cx - x) * dz - (cz - z) * dx, (cx - x) * dx + (cz - z) * dz]
      })
      .sort((a, b) => a[0] - b[0])
    function edge(u) {
      const index = line.findIndex(([w]) => w >= u)
      const i = index < 0 ? line.length - 1 : Math.max(1, index)
      const [l, a] = line[i - 1],
        [r, b] = line[i]
      return a + ((u - l) * (b - a)) / (r - l)
    }
    function panel(u, t, bias = 0) {
      const bulge = Math.sin(t * Math.PI) * (0.86 + 0.34 * Math.cos(0.245 * u))
      return pt(edge(u) + out * (0.72 + bulge + bias), u, sill + t * (top - sill))
    }
    const bays = 60,
      w = 2.2,
      rows = 9
    for (let k = 0; k < bays; k++) {
      const u = (k - bays / 2) * w,
        v = u + w
      for (let j = 0; j < rows; j++) {
        const h = j / rows,
          g = (j + 1) / rows
        const tone = 0.86 + 0.037 * ((k * 37 + j * 23) % 5)
        const left = out < 0 ? v : u,
          right = out < 0 ? u : v
        // Offset UVs by two whole repeats to identify only the perforated
        // metal in the shared landmark shader, leaving plain faces at zero.
        details.quad(
          panel(left, h),
          panel(right, h),
          panel(right, g),
          panel(left, g),
          1,
          1,
          [tone, tone, 0.99 * tone],
          2,
        )
        pane(panel(u, h, -0.29), panel(v, h, -0.29), panel(v, g, -0.29), panel(u, g, -0.29), graphite)
        // Behind the openings the floor truss alternates at each bay.
        if ((k + j) % 6 === 0 || (k - j) % 6 === 0) {
          const rise = (k - j) % 6 === 0
          const low = rise ? u : v,
            high = rise ? v : u
          const gap = rise ? 0.33 : -0.33
          pane(
            panel(low - gap, h, -0.18),
            panel(low + gap, h, -0.18),
            panel(high + gap, g, -0.18),
            panel(high - gap, g, -0.18),
            post,
          )
        }
        pane(
          panel(u, h, 0.014),
          panel(v, h, 0.014),
          panel(v, h + 0.002, 0.014),
          panel(u, h + 0.002, 0.014),
          ledge,
        )
      }
      pane(panel(u, 1, 0.11), panel(v, 1, 0.11), panel(v, 1, -1), panel(u, 1, -1), silver)
      pane(panel(u, 0, 0.03), panel(v, 0, 0.03), panel(v, 0, -1.2), panel(u, 0, -1.2), ledge)
      if (Math.abs(u + w * 0.5) < 11.1) continue
      const glass = (q, h, off = 0) => pt(edge(q) + out * (0.17 + off), q, h)
      const tint = k % 5 === 1 ? [0.084, 0.145, 0.138] : [0.064, 0.099, 0.103]
      pane(glass(u, -1.7), glass(v, -1.7), glass(v, 11.55), glass(u, 11.55), tint)
      if (glazing)
        for (const [row, y] of [0.12, 3.78, 7.63].entries()) {
          const k0 = out < 0 ? bays - 1 - k : k
          glassBay(
            glass,
            out < 0 ? v : u,
            out < 0 ? u : v,
            y,
            [3.65, 7.5, 10.72][row],
            0.035,
            k0 % 2,
            100 + Math.floor(k0 / 2) + row * 30 + (out + 1) * 50,
            row > 0,
          )
        }
      for (const h of [3.65, 7.5, 10.72])
        pane(
          glass(u, h, 0.05),
          glass(v, h, 0.05),
          glass(v, h + 0.13, 0.05),
          glass(u, h + 0.13, 0.05),
          post,
        )
      pane(
        glass(u, -0.4, 0.055),
        glass(u + 0.115, -0.4, 0.055),
        glass(u + 0.115, 11.6, 0.055),
        glass(u, 11.6, 0.055),
        silver,
      )
    }
    for (const side of [-1, 1])
      for (const at of [13, 26, 39, 52]) {
        const base = pt(edge(side * at) + out * 0.93, side * at, -1.4)
        for (const d of [-4.8, 0, 4.8]) {
          const u = side * (at + d)
          beam(base, pt(edge(u) + out * 0.39, u, sill), d === 0 ? 0.51 : 0.38)
        }
      }
    // A planted roof rim, layered crowns and slender trunks. Reuse the
    // source park's tree line behind this foreground parapet.
    if (canopy)
      for (let i = 0; i < 46; i++) {
        const u = -65 + i * 2.85,
          s = edge(u) - out * (1.4 + Math.sin(i * 2.65) * 0.7)
        const [x, y, z] = pt(s, u, top)
        const h = 2.6 + ((i * 131) % 7) * 0.29
        beam(pt(s, u, top - 0.15), pt(s, u, top + h * 0.48), 0.11, bronze)
        crown(plants, x, y, z, h, 1.9, true, (i * 0.61803 + out * 0.237) % 1, true)
      }
  }
  elevation([10, 7, 8, 5, 6, 3, 4, 0, 113, 108, 131, 132, 133, 150, 147, 128, 129, 130, 146, 125], -1)
  elevation([42, 41, 46, 45, 44, 48, 47, 2, 1, 114, 110, 109, 137, 136, 148, 140, 139, 138, 143, 142], 1)

  // Two storefront galleries along the inside of the open bus deck.
  // Keep their lower columns and door frames behind the sidewalk edge.
  for (const sign of [-1, 1]) {
    const wall = (s, h, depth = 0) => pt(s, sign * (10.97 - depth), h)
    const panel = (l, r, b, t, depth, color) =>
      pane(wall(l, b, depth), wall(r, b, depth), wall(r, t, depth), wall(l, t, depth), color)
    for (let bay = 0; bay < 20; bay++) {
      const left = bay * 2.65,
        right = left + 2.65
      panel(left, right, -1.3, 11.59, 0, [0.033, 0.059, 0.063])
      const warm = bay % 6 === 1 || bay % 7 === 3
      for (let row = 0; row < 3; row++) {
        const y = 0.26 + 3.57 * row
        const k = sign > 0 ? bay : 19 - bay
        const l = left + 0.064,
          r = right - 0.064
        if (glazing)
          glassBay(
            wall,
            sign > 0 ? l : r,
            sign > 0 ? r : l,
            y,
            y + 3.42,
            0.056,
            k % 2,
            480 + Math.floor(k / 2) + 17 * row + 75 * sign,
            row > 0,
          )
        else
          panel(
            l,
            r,
            y,
            y + 3.42,
            0.032,
            warm && row === 0
              ? [0.29, 0.185, 0.091]
              : [0.063, 0.118 + 0.015 * ((bay + row * 3) % 5), 0.166],
          )
        panel(left, right, y + 3.42, y + 3.57, 0.093, post)
        panel(left + 0.04, left + 0.105, y, y + 3.42, 0.093, silver)
      }
      if (bay % 4 === 1) {
        if (!glazing) panel(left, right, 0.18, 3.5, 0.13, [0.054, 0.083, 0.085])
        panel(left, right, 0.15, 0.3, 0.16, bronze)
        panel(left, right, 2.41, 2.47, 0.16, post)
        for (const x of [left + 0.09, left + 1.325, right - 0.16])
          panel(x, x + 0.07, 0.15, 3.6, 0.17, post)
        for (const x of [left + 1.16, left + 1.48]) panel(x, x + 0.054, 0.85, 1.59, 0.21, silver)
        panel(left, right, 3.48, 4.04, 0.22, bronze)
        panel(left + 0.23, right - 0.23, 3.51, 3.566, 0.24, light)
      }
    }
    for (let k = 0; k <= 5; k++) {
      const along = 1.3 + 10.2 * k
      beam(wall(along, -1.7, 0.75), wall(along, 11.45, 0.75), 0.47)
      beam(wall(along, -0.6, 0.75), wall(along, 0.58, 0.75), 0.55, ledge)
      if (k > 0) beam(wall(along, 0.5, 0.75), wall(along - 4.7, 11.45, 0.75), 0.29)
      if (k < 5 && k % 2 === 0) beam(wall(along, 0.5, 0.75), wall(along + 4.7, 11.45, 0.75), 0.29)
      for (const delta of [-1.2, 1.2]) {
        const at = along + delta
        beam(wall(at, -0.6, 1.57), wall(at, 0.92, 1.57), 0.115, post)
        beam(wall(at, 0.91, 1.57), wall(at, 0.965, 1.57), 0.117, silver)
      }
    }
  }
  // Ribbed aluminum deck with recessed warm lighting ribbons.
  const underside = (l, r, a, b, h, c) => pane(pt(a, l, h), pt(a, r, h), pt(b, r, h), pt(b, l, h), c)
  underside(-11.12, 11.12, -0.08, length, 11.46, graphite)
  for (let i = 0; i < 72; i++) {
    const u = -11.1 + i * 0.308
    underside(u, u + 0.204, 0, length, 11.39, ledge)
  }
  for (let i = 0; i < 10; i++) {
    const s = i * 5.4
    underside(-11.14, 11.14, s, s + 0.28, 10.84, post)
    pane(pt(s, -11.14, 10.84), pt(s, 11.14, 10.84), pt(s, 11.14, 11.48), pt(s, -11.14, 11.48), silver)
    for (const u of [-8.04, -3.24, 3.24, 8.04])
      underside(u - 0.075, u + 0.075, s + 0.46, s + 4.86, 11.24, light)
  }

  if (canopy) {
    // The OpenCities model uses twelve vertices per round trunk. The
    // first and seventh are opposite points on its top ring.
    for (let i = 1604; i < vertices.length / 3; i += 12) {
      const a = corner(i),
        b = corner(i + 6)
      crown(
        plants,
        (a[0] + b[0]) / 2,
        top,
        (a[2] + b[2]) / 2,
        6.6 + Math.sin(i) * 0.76,
        2.72,
        true,
        (i * 0.61803) % 1,
        true,
      )
    }
    // Share the app's atlas while keeping the landmark's material lifetime
    // independent from ordinary streamed street trees.
    dressing(plants, canopy, 'canopies')
  }
  if (glazing) dressing(windows, glazing, 'glazing')
  // Screen and structural frame remain a single clearance-tested object.
  // UV zero on the existing mesh samples the solid white panel corner.
  const geometry = mesh.geometry
  const count = geometry.attributes.position.count
  for (const [attr, values, size] of [
    ['position', details.p, 3],
    ['color', details.c, 3],
    ['uv', details.uv, 2],
  ]) {
    const data = new Float32Array(count * size + values.length)
    if (geometry.attributes[attr]) data.set(geometry.attributes[attr].array)
    data.set(values, count * size)
    geometry.setAttribute(attr, new T.BufferAttribute(data, size))
  }
  geometry.deleteAttribute('normal')
  geometry.computeVertexNormals()
  const screen = metalScreen()
  mesh.material.name = 'transit-metal'
  mesh.material.map = screen
  mesh.material.alphaTest = 0.25
  mesh.material.roughness = 0.51
  mesh.material.metalness = 0.17
  mesh.material.addEventListener('dispose', () => screen.dispose())
}
