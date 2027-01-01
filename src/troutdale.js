// The Troutdale city limits include enclaves. Always test the route
// position, independent of map tile, vehicle heading or origin address.
import boundary from '../data/troutdale-boundary.json' with { type: 'json' }

export function inTroutdale(lon, lat) {
  if (!(lon >= -122.430956 && lon <= -122.367462 && lat >= 45.506402 && lat <= 45.565612)) return false
  let inside = false
  for (const ring of boundary.geometry.coordinates) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x, y] = ring[i],
        [a, b] = ring[j]
      if (y > lat !== b > lat && lon < x + ((a - x) * (lat - y)) / (b - y)) inside = !inside
    }
  }
  return inside
}

// Ford's 1974 four-door Gran Torino specifications. The front and rear
// treads are slightly different, measured between the wheel centerlines.
export const sedan = {
  length: 5.52704,
  width: 2.01422,
  height: 1.3589,
  wheelbase: 2.9972,
  track: [1.61036, 1.6129],
  radius: 0.351,
}
