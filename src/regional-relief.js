// The two cameras read different zoom levels of the same bare-earth
// mosaic. Select a complete area at once to avoid vertical seams.
export function coastalRelief(lat, lon) {
  return (
    (lat >= 39.93 && lat <= 40.07 && lon >= -78.33 && lon <= -78.17) ||
    (lat >= 35.2 && lat <= 36.68 && lon >= -122.02 && lon <= -120.6)
  )
}
export function reliefPath(z, x, y) {
  if (z !== 9 && z !== 10) return
  const i = z === 9 ? x : x >> 1,
    j = z === 9 ? y : y >> 1
  if (!(i >= 144 && i <= 145 && j >= 193 && j <= 194) && (i < 82 || i > 84 || j < 199 || j > 202)) return
  return 'geography/9/' + i + '/' + j + '/relief' + (z === 9 ? '' : '-' + (x % 2) + (y % 2)) + '.png'
}
