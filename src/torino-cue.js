import { inTroutdale } from './troutdale.js'

// One reveal per drive, including trips that start inside the city. Captured
// video has its own car. No crossing event or camera change is manufactured.
export function torinoCue(track) {
  let seen = false
  return (at, crew, show) => {
    if (seen || !inTroutdale(...track.point(at))) return
    seen = true
    show?.()
    crew?.welcome({ kind: 'vehicle', id: 'torino-74' })
  }
}
