import { regionAt } from './regions.js'
import { signStandard } from './sign-standards.js'
import { trackFor } from './trip.js'

// Some OSRM profiles report a single default 'right' even for Australian
// streets. Preserve actual switches and explicit left instructions. For a
// uniform default, resolve left-driving countries along the driven polyline.
export function regionalSides(route) {
  if (route.drivingSides?.some((s) => s.side === 'left') || route.drivingSides?.length > 1)
    return route.drivingSides
  const track = trackFor(route),
    result = []
  const at = (d) => {
    const region = regionAt(...track.point(d))
    return region ? (signStandard(region).left ? 'left' : 'right') : null
  }
  let last = 0
  const step = Math.max(400, route.distance / 8000)
  for (let d = 0; d <= route.distance; d = Math.min(route.distance, d + step)) {
    const side = at(d)
    if (side) {
      if (!result.length) result.push({ at: 0, side })
      else if (result.at(-1).side !== side) {
        let a = last,
          b = d
        while (b - a > 4) {
          const m = (a + b) / 2
          if (at(m) === side) b = m
          else a = m
        }
        result.push({ at: Math.round(b), side })
      }
      last = d
    }
    if (d === route.distance) break
  }
  return result.some((s) => s.side === 'left') ? result : route.drivingSides
}

// Brand selection is illustrative. Never apply the US delivery atlas as a
// worldwide default. Keep a van's artwork stable over the whole trajectory.
const vans = new WeakMap()
export function vanSlot(track, id, station) {
  const pick = Math.abs(Math.imul(id, 31) + 3) % 6
  let regions = vans.get(track)
  if (!regions) {
    regions = new Map()
    vans.set(track, regions)
  }
  const d = Math.round(Math.max(0, Math.min(track.distance, station)))
  if (!regions.has(d)) regions.set(d, regionAt(...track.point(d)))
  const region = regions.get(d)
  if (!region.startsWith('US-')) return -1
  if (
    pick === 2 &&
    !['US-CA', 'US-NV', 'US-AZ', 'US-OR', 'US-TX', 'US-UT', 'US-CO', 'US-ID'].includes(region)
  )
    return -1
  return pick
}
