const longitudeDelta = (x) => (x > 180 ? x - 360 : x < -180 ? x + 360 : x)
export const mile = 1609.344
export function formatTime(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60))
  return minutes < 60
    ? minutes + ' min'
    : Math.floor(minutes / 60) + ' hr' + (minutes % 60 ? ' ' + (minutes % 60) + ' min' : '')
}
export function formatDistance(meters, metric = false) {
  const n = meters / (metric ? 1000 : mile)
  return (n >= 100 ? n.toFixed() : n.toFixed(1)) + (metric ? ' km' : ' mi')
}
export function roadAt(route, d) {
  return route.roads.findLast((road) => road.at <= d)?.name || 'Local road'
}
export function mainRoad(route) {
  const roads = new Map()
  route.roads.forEach(({ at, name }, i) =>
    roads.set(name, (roads.get(name) || 0) + (route.roads[i + 1]?.at ?? route.distance) - at),
  )
  return [...roads].sort((a, b) => b[1] - a[1])[0]?.[0]
}
// The map, signs and travel time use the supplied polyline. For the
// surface, fit a common tangent at shallow bends using the lengths on
// either side of the vertex. On a circular arc the longer chord accounts
// for proportionally more of the change in heading. A junction, reversal
// or zero-length edge has no reliable through tangent.
function bendOffsets(p) {
  const n = p.length - 1,
    headings = new Float64Array(n),
    lengths = new Float64Array(n)
  const start = new Float64Array(n),
    end = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const [x, y] = p[i],
      [u, v] = p[i + 1]
    const east = longitudeDelta(u - x) * Math.cos(((v + y) * Math.PI) / 360),
      north = v - y
    headings[i] = Math.atan2(east, north)
    lengths[i] = 111320 * Math.hypot(east, north)
    if (!i || lengths[i - 1] < 0.05 || lengths[i] < 0.05) continue
    const change = headings[i] - headings[i - 1]
    const turn = Math.atan2(Math.sin(change), Math.cos(change))
    if (Math.abs(turn) > Math.PI / 5) continue
    const rate = turn / (lengths[i - 1] + lengths[i])
    start[i] = -lengths[i] * Math.tan(rate * lengths[i])
    end[i - 1] = lengths[i - 1] * Math.tan(rate * lengths[i - 1])
  }
  return (i, t, x, y) => {
    // A cubic Hermite curve in signed lateral metres. A smooth bound
    // preserves the tangent at either end and prevents lane-scale bulges
    // even if a map leaves hundreds of metres between successive points.
    const raw = t * (1 - t) * ((1 - t) * start[i] - t * end[i])
    const shift = (0.42 * Math.tanh(raw / 0.42)) / 111320
    const east = (shift * Math.cos(headings[i])) / Math.max(0.00001, Math.cos((y * Math.PI) / 180))
    return [longitudeDelta(x + east), y - shift * Math.sin(headings[i])]
  }
}

// Convert centerline points to distance along the road, keeping OSRM's total
// for synchronization with its road-change and duration metadata.
export function trackFor({ coordinates: p, distance, turnarounds, driveSchedule, vehicle }) {
  const at = new Float64Array(p.length)
  for (let i = 1; i < p.length; i++) {
    const [x, y] = p[i],
      [x0, y0] = p[i - 1]
    at[i] = at[i - 1] + Math.hypot(longitudeDelta(x - x0) * Math.cos(((y + y0) * Math.PI) / 360), y - y0)
  }
  const scale = distance / at.at(-1)
  for (let i = 1; i < at.length; i++) at[i] *= scale
  at[at.length - 1] = distance
  let bends
  function interpolate(d, surface) {
    if (d <= 0) return p[0]
    if (d >= distance) return p.at(-1)
    let a = 0,
      b = p.length - 1
    while (b - a > 1) {
      const i = (a + b) >> 1
      if (at[i] > d) b = i
      else a = i
    }
    const t = (d - at[a]) / (at[b] - at[a])
    const x = longitudeDelta(p[a][0] + longitudeDelta(p[b][0] - p[a][0]) * t)
    const y = p[a][1] * (1 - t) + p[b][1] * t
    if (!surface || t === 0) return [x, y]
    bends ??= bendOffsets(p)
    return bends(a, t, x, y)
  }
  const point = (d) => interpolate(d, false)
  const pavement = (d) => interpolate(d, true)
  function bearing(position, d, span = 6) {
    const [x, y] = position(d - span),
      [u, v] = position(d + span)
    return (Math.atan2(longitudeDelta(u - x) * Math.cos((y * Math.PI) / 180), v - y) * 180) / Math.PI
  }
  // Insert every original vertex. Additional samples can follow the
  // road curvature without discarding any source points.
  function stations(start, end, spacing = 4) {
    const values = new Set()
    for (
      let i = Math.max(0, Math.ceil(start / spacing) * spacing);
      i <= Math.min(end, distance);
      i += spacing
    )
      values.add(i)
    let lo = 0,
      hi = at.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (at[m] < start) lo = m + 1
      else hi = m
    }
    for (let i = lo; i < at.length && at[i] <= end; i++) values.add(at[i])
    if (end >= distance) values.add(distance)
    return [...values].sort((a, b) => a - b)
  }
  return {
    point,
    bearing: (d, span) => bearing(point, d, span),
    pavement: { point: pavement, bearing: (d, span) => bearing(pavement, d, span) },
    distance,
    stations,
    vertexAt: (i) => at[i],
    turnarounds,
    driveSchedule,
    vehicle,
  }
}
