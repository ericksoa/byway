import { projector } from './storefronts.js'

// Two CC BY-SA 4.0 photographs of this building. Corners are on 960px
// reference images, clockwise from top left. See /landmarks/credits.html.
const crop = (height, corners) => projector(corners.map(([x, y]) => [x / 960, y / height]))
const arch = crop(720, [
  [518, 154],
  [646, 100],
  [646, 341],
  [518, 355],
])
const rooms = crop(640, [
  [512, 286],
  [748, 286],
  [924, 602],
  [569, 602],
])
const attic = crop(640, [
  [505, 216],
  [710, 216],
  [742, 284],
  [511, 284],
])
const white = [1, 1, 1]
const stone = [0.35, 0.3, 0.25]
const patina = [0.09, 0.17, 0.14]

// Front faces of the historic wings and their recessed returns. Guard the
// actual map part: one way also describes two low infills and a modern tower.
export function stFrancisWing(city, b) {
  return (
    city.id === 'us/san-francisco' &&
    b.id === 'w332378158' &&
    b.height === 60 &&
    b.outline.length === 24 &&
    b.outline[6][0] === 1456 &&
    b.outline[6][1] === 1501
  )
}

// Retain the normal storey below lobby, including independently verified
// tenant names. Above that, the edge itself is the plane of rectification.
// Never stamp a photo onto an edge newly created by road clearance clipping.
export function hotelFacade({ i, pt, width, lobby, top, realSurface, edges, shell }) {
  const upper = realSurface({ image: '/landmarks/st-francis-upper.jpg' })
  const arcades = realSurface({ image: '/landmarks/st-francis-arcade.jpg' })
  const face = (u, y, d = 0) => pt(u, y, d)
  // A stone backing keeps the wall opaque while the two photographs decode.
  shell.quad(
    face(0, lobby),
    face(1, lobby),
    face(1, top),
    face(0, top),
    width / 3,
    (top - lobby) / 3,
    stone,
  )
  function panel(batch, uv, x, right, y, high, nx, ny, depth) {
    const put = (u, v) => {
      const h = high - (high - y) * v
      batch.vertex(face(x + (right - x) * u, h, 0.045 + (depth?.(u, v) || 0)), ...uv(u, v), white)
    }
    for (let a = 0; a < nx; a++)
      for (let b = 0; b < ny; b++) {
        const u = a / nx,
          v = b / ny,
          r = (a + 1) / nx,
          s = (b + 1) / ny
        put(u, v)
        put(u, s)
        put(r, s)
        put(r, s)
        put(r, v)
        put(u, v)
      }
  }
  const street = [5, 6, 10, 14].includes(i)
  const sill = top - 50
  if (street) {
    const bays = { 5: 10, 6: 3, 10: 3, 14: 7 }[i]
    // The awning is a projecting half dome. Its rim returns to the
    // window below it. Keep the entire projection inside the 1.2 m setback.
    function hood(u, v) {
      const a = (u - 0.47) / 0.34,
        b = (v - 0.48) / 0.275
      return 0.96 * Math.sqrt(Math.max(0, 1 - a * a - b * b)) * Math.min(1, Math.max(0, (0.56 - v) * 30))
    }
    for (let j = 0; j < bays; j++)
      panel(arcades, arch, j / bays, (j + 1) / bays, lobby, sill, 16, 20, hood)
  }
  // Reuse actual three-bay room sections. Each wing has a separate return,
  // with the stone string courses and oxidised copper coping in relief.
  const sections = Math.max(1, Math.round(width / 16))
  const start = street ? sill : lobby
  const ledge = top - 10.7
  for (let j = 0; j < sections; j++) {
    const a = j / sections,
      b = (j + 1) / sections
    panel(upper, rooms, a, b, start, ledge, 8, 14)
    panel(upper, attic, a, b, ledge, top, 6, 5)
  }
  for (const [h, depth, c] of [
    [sill, 0.43, stone],
    [ledge, 0.28, stone],
    [top - 0.24, 0.74, patina],
  ]) {
    for (const level of [h, h + 0.24])
      edges.quad(face(0, level), face(1, level), face(1, level, depth), face(0, level, depth), 1, 1, c)
    edges.quad(
      face(0, h, depth),
      face(1, h, depth),
      face(1, h + 0.24, depth),
      face(0, h + 0.24, depth),
      1,
      1,
      c,
    )
  }
}

// The licensed Geary view shows the red nameplate and doors. The map
// places the tenant on Powell. Side glazing and trim are estimates.
export function hotelShop({ r, realSurface, pt, edges, center, width, span, ground, h }) {
  if (
    r.id !== 'n12850136757' ||
    r.name !== 'Nintendo SAN FRANCISCO' ||
    r.address !== '331 Powell Street' ||
    r.edge !== 6
  )
    return false
  const image = realSurface({ image: '/landmarks/st-francis-arcade.jpg' })
  const half = Math.min(1.18 / width, span * 0.5)
  const y = ground + h - 0.23
  const ink = [0.63, 0.004, 0.006]
  const left = center - span / 2,
    right = center + span / 2
  edges.quad(
    pt(left, y - 0.34, 0.148),
    pt(right, y - 0.34, 0.148),
    pt(right, y + 0.34, 0.148),
    pt(left, y + 0.34, 0.148),
    1,
    1,
    ink,
  )
  for (const h of [y - 0.34, y + 0.34]) {
    edges.quad(pt(left, h), pt(right, h), pt(right, h, 0.148), pt(left, h, 0.148), 1, 1, ink)
  }
  const tl = [-1, 0.34, 730, 487],
    tr = [1, 0.34, 797, 482],
    br = [1, -0.34, 797, 513],
    bl = [-1, -0.34, 730, 518]
  for (const [sign, offset, x, v] of [tl, bl, br, br, tr, tl])
    image.vertex(pt(center + sign * half, y + offset, 0.17), x / 1280, 1 - v / 960, white)
  const door = Math.min(1.73 / width, span * 0.4)
  const wall = (a, b, d, c) =>
    edges.quad(
      pt(a, ground - 0.25, d),
      pt(b, ground - 0.25, d),
      pt(b, y - 0.34, d),
      pt(a, y - 0.34, d),
      1,
      1,
      c,
    )
  wall(left, right, 0.06, [0.052, 0.077, 0.086])
  for (const [a, b] of [
    [left, center - door],
    [center + door, right],
  ]) {
    for (let j = 0; j <= 3; j++) {
      const x = a + ((b - a) * j) / 3
      const w = (j === 0 || j === 3 ? 0.09 : 0.035) / width
      wall(x - w, x + w, 0.14, [0.48, 0.49, 0.47])
    }
  }
  image.quad(
    pt(center - door, ground - 0.09, 0.1),
    pt(center + door, ground - 0.09, 0.1),
    pt(center + door, y - 0.34, 0.1),
    pt(center - door, y - 0.34, 0.1),
    99 / 1280,
    130 / 960,
    white,
    735 / 1280,
    1 - 667 / 960,
  )
  return true
}
