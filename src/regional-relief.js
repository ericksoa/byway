import survey from '../data/corridors/redwood-area.json' with { type: 'json' }

// The bounding rectangle spans hundreds of unsurveyed towns. Only switch
// horizon sources in the actual one-mile strip. Derive its z9 groups using
// the same neighboring quadrants as the offline relief compiler.
const cells = new Set(),
  horizons = new Set()
for (const [y, first, last] of survey.bands) {
  for (let x = first; x <= last; x++) {
    cells.add(y * 65536 + x)
    const i = Math.round(x / 128),
      j = Math.round(y / 128)
    for (const u of [i - 1, i]) for (const v of [j - 1, j]) horizons.add(v * 512 + u)
  }
}
function inSurvey(lat, lon) {
  if (lat < 37 || lat > 41 || lon < -125 || lon > -122) return false
  const x = Math.floor(((lon + 180) * 65536) / 360)
  const y = Math.floor((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 32768)
  return cells.has(y * 65536 + x)
}

// The two cameras read different zoom levels of the same bare-earth
// mosaic. Select a complete area at once to avoid vertical seams.
export function coastalRelief(lat, lon) {
  return (
    inSurvey(lat, lon) ||
    (lat >= 39.93 && lat <= 40.07 && lon >= -78.33 && lon <= -78.17) ||
    (lat >= 35.2 && lat <= 36.68 && lon >= -122.02 && lon <= -120.6)
  )
}
export function reliefPath(z, x, y) {
  if (z !== 9 && z !== 10) return
  const i = z === 9 ? x : x >> 1,
    j = z === 9 ? y : y >> 1
  if (
    !horizons.has(j * 512 + i) &&
    !(i >= 144 && i <= 145 && j >= 193 && j <= 194) &&
    (i < 82 || i > 84 || j < 199 || j > 202)
  )
    return
  return 'geography/9/' + i + '/' + j + '/relief' + (z === 9 ? '' : '-' + (x % 2) + (y % 2)) + '.png'
}
