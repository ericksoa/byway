// Store scenery in geographic coordinates, independent of the route that
// first supplied the observation. Each client projects it into its own city.
const rad = Math.PI / 180
const pointOK = (p) =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every(Number.isFinite) &&
  Math.abs(p[0]) <= 180 &&
  Math.abs(p[1]) <= 85
export function tileKey([lon, lat]) {
  if (!pointOK([lon, lat])) throw Error('Invalid observation location.')
  return (
    '16/' +
    Math.min(65535, Math.floor(((lon + 180) / 360) * 65536)) +
    '/' +
    Math.floor((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) * 32768)
  )
}
export function distanceTo([x, y], [u, v]) {
  return Math.hypot((((x - u + 540) % 360) - 180) * Math.cos(((y + v) * rad) / 2), y - v) * 111320
}
export function streetBounds(features) {
  const bounds = [180, 90, -180, -90]
  for (const { geometry: g } of features)
    for (const [lon, lat] of g.type === 'Point' ? [g.coordinates] : g.coordinates) {
      bounds[0] = Math.min(bounds[0], lon)
      bounds[1] = Math.min(bounds[1], lat)
      bounds[2] = Math.max(bounds[2], lon)
      bounds[3] = Math.max(bounds[3], lat)
    }
  return bounds
}
export const sideLabel = {
  left: 'left',
  right: 'right',
  east: 'east',
  west: 'west',
  north: 'north',
  south: 'south',
  both: 'both sides',
}
export const kindLabel = { trees: 'Tree row', path: 'Walking path', hedge: 'Hedge', fence: 'Fence' }

// Work in the direction the driver is looking and freeze those offsets at
// save time. Reject turns where "east" would change sides or become ambiguous.
export function offsetLine(path, side, extra) {
  if (
    !Array.isArray(path) ||
    path.length < 2 ||
    path.length > 90 ||
    !Object.hasOwn(sideLabel, side) ||
    side === 'both'
  )
    throw Error('Choose one side of the road.')
  const scale = 111320 * Math.cos(path[0][1] * rad)
  const cardinal = { north: [0, 1], south: [0, -1], east: [1, 0], west: [-1, 0] }[side]
  let lastSign
  return path.map(([lon, lat, half], i) => {
    const [a, b] = path[Math.max(0, i - 1)],
      [u, v] = path[Math.min(path.length - 1, i + 1)]
    const dx = (u - a) * scale,
      dy = (v - b) * 111320
    const len = Math.hypot(dx, dy)
    if (len < 0.2) throw Error('Choose a continuous stretch away from a turnaround.')
    const rx = dy / len,
      ry = -dx / len
    const dir = cardinal ? rx * cardinal[0] + ry * cardinal[1] : side === 'left' ? -1 : 1
    if (Math.abs(dir) < 0.18 || (lastSign && Math.sign(dir) !== lastSign))
      throw Error('The road bends here. Try left or right, or shorten the section.')
    lastSign = Math.sign(dir)
    const d = lastSign * (half + extra)
    return [+(lon + (rx * d) / scale).toFixed(7), +(lat + (ry * d) / 111320).toFixed(7)]
  })
}
export function featureLines(specs, path, id) {
  const features = []
  for (const spec of specs) {
    for (const side of spec.side === 'both' ? ['left', 'right'] : [spec.side]) {
      const [space, defaults] = {
        trees: [4.2, { spacing: 10, height: spec.species === 'fir' ? 16 : 11 }],
        path: [6.4, { width: 1.9 }],
        hedge: [7.9, { height: 1.5, width: 1.1 }],
        fence: [9, { height: 1.8 }],
      }[spec.kind]
      const coordinates = offsetLine(path, side, space)
      if (
        features.some(
          (f) =>
            f.properties.kind === spec.kind &&
            distanceTo(f.geometry.coordinates[0], coordinates[0]) < 0.5,
        )
      )
        continue
      features.push({
        type: 'Feature',
        id: id + '-' + features.length,
        properties: { ...defaults, ...spec, side, source: 'local', evidence: 'personal observation' },
        geometry: { type: 'LineString', coordinates },
      })
    }
  }
  return features
}
export function toStreetscape(features, project) {
  const seen = new Set(),
    shapes = new Set(),
    lines = []
  for (const { geometry: g, properties: p, id } of features) {
    if (!Object.hasOwn(kindLabel, p?.kind) || seen.has(id) || !['Point', 'LineString'].includes(g?.type))
      continue
    const points = g.type === 'Point' ? [g.coordinates] : g.coordinates
    if (!points.length || !points.every(pointOK)) continue
    const key = p.kind + JSON.stringify(points)
    if (shapes.has(key)) continue
    shapes.add(key)
    seen.add(id)
    lines.push({ ...p, id, line: points.map(([lon, lat]) => project(lat, lon)) })
  }
  return lines
}
