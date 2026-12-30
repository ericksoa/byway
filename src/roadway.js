import { addLights } from './lighting.js'
const grey = (n) => [n, n, n]
export const pos = (p, w, y = 0) => [p.x + p.dx * w, p.y + y, p.z + p.dz * w]
export function roadRibbon({ Batch, group, track, sample, signs, d, materials, city, route }) {
  const { asphalt, paint, solid, trim, concrete } = materials
  const pavement = new Batch(),
    ink = new Batch(),
    rails = new Batch(),
    curb = new Batch(),
    walk = new Batch(),
    structure = new Batch()
  const lights = []
  const us =
    /United States|, (?:WA|CA)$/.test(route.from.detail + ' ' + route.from.name) ||
    city?.id?.startsWith('us/')
  const start = d - 315,
    end = d + 890
  const points = track.stations(start, end).map(sample)
  signs.draw(d, sample(d).half)
  let nextLight = Math.ceil(start / 38) * 38,
    nextPier = Math.ceil(start / 35) * 35
  function quad(a, b, batch, near, far, h, tone, high = h) {
    batch.quad(
      pos(a, near(a), h),
      pos(a, far(a), high),
      pos(b, far(b), high),
      pos(b, near(b), h),
      (far(a) - near(a)) / 6,
      (b.d - a.d) / 6,
      tone,
      0,
      a.d / 6,
    )
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    if (b.d - a.d < 0.001) continue
    const strip = (batch, near, far, h, tone, high) => quad(a, b, batch, near, far, h, tone, high)
    const bay = b.bay,
      row = b.row
    const bridge = bay || row?.bridge || (city && b.y - city.ground(b.x, b.z) > 2.25)
    const junction = signs.junction((a.d + b.d) / 2) && !bay
    const hasRail = b.freeway || bridge || row?.highway?.endsWith('_link')
    const street = city && !b.freeway && !hasRail && (!city.tiled || city.buildings.length > 15)
    const tunnel = row?.tunnel && !bay
    const left = (p) => -p.half,
      right = (p) => p.half
    strip(pavement, left, right, 0, grey(row?.surface === 'concrete' ? 0.58 : 0.35))
    if (bridge && !bay) {
      strip(structure, left, right, -0.72, grey(0.18))
      if (b.d >= nextPier) {
        structure.quad(
          pos(b, -1.3, -b.y - 2),
          pos(b, 1.3, -b.y - 2),
          pos(b, 1.3, -0.7),
          pos(b, -1.3, -0.7),
          1,
          1,
          grey(0.21),
        )
        nextPier = b.d + 35
      }
    }
    if (tunnel) strip(structure, left, right, 6.2, grey(0.14))
    if (junction) {
      // Road paint breaks at mapped traffic-signal intersections.
      if (i > 1 && !signs.junction((points[i - 2].d + a.d) / 2)) {
        const start = (p) => (p.oneway || p.left ? -p.half + 0.35 : p.divider)
        const stop = (p) => (p.oneway || !p.left ? p.half - 0.35 : p.divider)
        const end = sample(Math.min(a.d + 0.35, b.d))
        quad(a, end, ink, start, stop, 0.026, grey(2.9), 0.026)
      }
      continue
    }
    // A one-way centerline describes one carriageway. Never draw oncoming
    // lanes on a split highway or create a second road at the route ends.
    const yellow = [2.4, 1.28, 0.12],
      white = grey(2.58)
    if (!b.oneway && b.lanes > 1) {
      if (us)
        for (const s of [-1, 1])
          strip(
            ink,
            (p) => p.divider + s * 0.06,
            (p) => p.divider + s * 0.18,
            0.022,
            yellow,
          )
      else if (Math.floor(a.d / 4) % 2 === 0)
        strip(
          ink,
          (p) => p.divider - 0.07,
          (p) => p.divider + 0.07,
          0.022,
          white,
        )
    }
    for (let lane = 1; lane < b.lanes; lane++) {
      const offset = (p) => -p.half + 0.24 + p.lane * lane
      if (!b.oneway && Math.abs(offset(b) - b.divider) < 0.1) continue
      if (Math.floor(a.d / 4) % 3 === 0 && a.lanes === b.lanes)
        strip(
          ink,
          (p) => offset(p) - 0.068,
          (p) => offset(p) + 0.068,
          0.02,
          white,
        )
    }
    for (const side of [-1, 1]) {
      const edge = (p) => side * p.half
      const line = (n) => (p) => edge(p) + n * side
      if (hasRail || b.lanes > 1)
        strip(ink, line(-0.26), line(-0.125), 0.019, b.oneway && side < 0 && us ? yellow : white)
      if (bay) continue
      if (tunnel) {
        strip(structure, edge, edge, -0.2, grey(0.26), 6.25)
        continue
      }
      if (hasRail) {
        strip(rails, edge, edge, 0.38, grey(0.4), 0.68)
        strip(rails, edge, line(0.14), 0.68, grey(0.65))
        if (bridge) strip(structure, edge, edge, -0.73, grey(0.29), 0.38)
        if (Math.floor(a.d / 4) !== Math.floor(b.d / 4))
          curb.quad(
            pos(b, edge(b), 0),
            pos(b, edge(b) + 0.13 * side, 0),
            pos(b, edge(b) + 0.13 * side, 0.68),
            pos(b, edge(b), 0.68),
            1,
            1,
            grey(0.2),
          )
      } else if (street) {
        strip(curb, edge, line(0.18), 0, grey(0.21), 0.14)
        strip(walk, line(0.18), line(2.65), 0.14, grey(0.79))
        strip(curb, line(2.65), line(2.65), 0.14, grey(0.31), -0.85)
      } else strip(walk, edge, line(0.58), 0, grey(0.41), -0.25)
      if ((street || b.freeway) && b.d >= nextLight && (b.half >= 4 || side === 1)) {
        const [x, y, z] = pos(b, edge(b) + 0.62 * side)
        lights.push({ x, y, z, dx: b.dx, dz: b.dz, side, grade: b.grade })
      }
    }
    if (b.d >= nextLight) nextLight = Math.ceil((b.d + 0.001) / 38) * 38
  }
  rails.draw(group, trim, true)
  walk.draw(group, concrete)
  curb.draw(group, solid, true)
  structure.draw(group, concrete, true)
  pavement.draw(group, asphalt)
  ink.draw(group, paint)
  return { points, lights: addLights(group, lights) }
}
