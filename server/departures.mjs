// Personal approaches stay outside the repository and the public assets.
// The only connector accepted here joins an existing public start exactly.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { corridors } from './corridor-atlas.mjs'
import { withCitySigns } from './route-cities.mjs'

const rad = Math.PI / 180
export function prependApproach(route, link) {
  const path = link?.coordinates
  if (
    !Array.isArray(path) ||
    path.length < 2 ||
    path.length > 500 ||
    !path.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        p.every(Number.isFinite) &&
        Math.abs(p[0]) <= 180 &&
        Math.abs(p[1]) < 85,
    ) ||
    path.at(-1).some((value, i) => value !== route.coordinates[0][i])
  )
    throw Error('Local departure does not join this route.')
  let length = 0
  for (let i = 1; i < path.length; i++) {
    const [x, y] = path[i - 1],
      [u, v] = path[i]
    const delta = 111195 * Math.hypot((u - x) * Math.cos((v + y) * rad * 0.5), v - y)
    if (delta < 0.01 || delta > 1000) throw Error('Check the local approach geometry.')
    length += delta
  }
  if (length > 15000) throw Error('Local approach too long.')
  const [lon, lat] = path[0]
  const offset = (rows) => rows.map((r) => ({ ...r, at: +(r.at + length).toFixed(1) }))
  const roads = offset(route.roads)
  if (roads[0]?.name === link.street) roads[0].at = 0
  else roads.unshift({ at: 0, name: link.street || 'Local road' })
  const sides = offset(route.drivingSides)
  if (sides.length) sides[0].at = 0
  return {
    ...route,
    from: { lat, lon, name: 'Home', detail: 'Local departure' },
    departure: 'home',
    distance: +(route.distance + length).toFixed(1),
    duration: +(
      route.duration + (Number.isFinite(link.duration) && link.duration > 0 ? link.duration : length / 8)
    ).toFixed(1),
    coordinates: [...path.slice(0, -1), ...route.coordinates],
    roads,
    exits: offset(route.exits ?? []),
    overlooks: offset(route.overlooks ?? []),
    drivingSides: sides,
  }
}

const local = new Map()
export function hasHomeDeparture(route) {
  try {
    return Boolean(selectedDrive(route.corridor, 'home'))
  } catch {
    return false
  }
}
export function selectedDrive(id, departure) {
  const route = corridors.find((r) => r.corridor === id)
  if (!route) throw Error('Unknown scenic drive.')
  if (!departure) return withCitySigns(route)
  if (departure !== 'home') throw Error('Unknown departure.')
  try {
    const source = readFileSync(join(homedir(), '.config/byway/departure.json'), 'utf8')
    if (local.get(id)?.source !== source) {
      const drive = withCitySigns(prependApproach(route, JSON.parse(source)))
      local.set(id, { source, drive })
    }
    return local.get(id).drive
  } catch {
    local.delete(id)
    throw Error('This drive has no matching home departure on this computer. Select the public start.')
  }
}
