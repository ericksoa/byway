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
  function point(d) {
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
    return [
      longitudeDelta(p[a][0] + longitudeDelta(p[b][0] - p[a][0]) * t),
      p[a][1] * (1 - t) + p[b][1] * t,
    ]
  }
  function bearing(d, span = 6) {
    const [x, y] = point(d - span),
      [u, v] = point(d + span)
    return (Math.atan2(longitudeDelta(u - x) * Math.cos((y * Math.PI) / 180), v - y) * 180) / Math.PI
  }
  // Insert every original vertex. Extra road samples may subdivide a
  // straight segment but must never replace a surveyed bend with a chord.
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
    bearing,
    distance,
    stations,
    vertexAt: (i) => at[i],
    turnarounds,
    driveSchedule,
    vehicle,
  }
}
