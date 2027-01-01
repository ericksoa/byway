// A viewpoint may be on a walking path. Always start at the mapped station
// on the car route. Only the line of sight leaves the road.
export function overlookAt(route, at) {
  if (!route?.corridor || !(at > 0) || at >= route.distance) return
  return route.overlooks?.find((s) => Math.abs(s.at - at) < 0.05)
}

export function openingView(route, at, city) {
  const stop = overlookAt(route, at)
  if (!stop?.lookAt || !city) return
  const [lon, lat] = stop.lookAt
  const [x, z] = city.project(lat, lon)
  const y = stop.targetElevationM ?? city.ground(x, z) + 2.7
  if (![x, y, z].every(Number.isFinite)) return
  return { position: [x, y, z], fov: Math.max(14, Math.min(60, stop.fovDegrees ?? 40)) }
}

export function stopId(stop) {
  return stop.name
    .toLowerCase()
    .replaceAll('’', '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
