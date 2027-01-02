// Plant community IDs correspond to scripts/corridor/coast_forest.py.
// The raster class describes the surrounding stand. Individual specimens
// and color are visual interpretations. Keep an explicit trunk authoritative.
export const forest = {
  redwood: 1,
  pine: 2,
  oak: 3,
  riparian: 4,
  dune: 5,
  scrub: 6,
  grass: 7,
  rock: 8,
  eucalyptus: 9,
  marsh: 10,
  manzanita: 11,
  lupine: 12,
  complexRedwood: 13,
  secondRedwood: 14,
}
// Caltrans Richardson Grove EA supplement, Attachment B, 2013. The
// 116 tree descriptions give DBH in inches, including multi-stem trees.
// Use the middle 90% only as a stand-level scale for mature trunks.
const diameter = [
  [0, 36.25],
  [0.1, 45],
  [0.25, 65],
  [0.5, 88.5],
  [0.75, 121],
  [0.9, 148],
  [1, 158.25],
]
function matureRadius(height, seed) {
  let j = 1
  while (j < diameter.length - 1 && seed > diameter[j][0]) j++
  const [a, u] = diameter[j - 1],
    [b, v] = diameter[j]
  return Math.min(1, height / 34) * 0.0127 * (u + ((v - u) * (seed - a)) / (b - a))
}

export function canopyLimit(plant) {
  if (plant == null) return 39
  return plant === forest.complexRedwood || plant === forest.secondRedwood ? 100 : 64
}
export function treeForm(community, height, seed, override) {
  const pick = (seed * 137.39) % 1
  if (community === forest.complexRedwood || community === forest.secondRedwood) {
    // Understory hardwoods and saplings share the mapped forest pixels.
    // A forest structure class cannot tell us an individual tree's age.
    const complex = community === forest.complexRedwood && height >= 22
    if (height < 9 || (height < 22 && pick < 0.22))
      return {
        shape: 1,
        radius: Math.min(5.2, height * 0.37),
        form: pick > 0.48 ? 0 : 3,
        tint: [0.54, 0.75, 0.41],
      }
    return {
      shape: 2,
      redwood: true,
      complex,
      bole: complex ? matureRadius(height, seed) : Math.min(0.74, height * (0.008 + 0.006 * seed)),
      radius: Math.min(complex ? 8.4 : 5.9, height * ((complex ? 0.135 : 0.107) + 0.067 * seed)),
    }
  }
  if (community === forest.redwood && height >= 16 && (height > 28 || pick < 0.74))
    return { shape: 2, radius: Math.min(5.4, height * (0.098 + 0.042 * seed)), redwood: true }
  if (override === 2 || (community === forest.pine && (height > 14 || pick < 0.78)))
    return { shape: 2, radius: Math.min(7.5, height * (0.21 + 0.062 * seed)) }
  if (community === forest.eucalyptus)
    return {
      shape: 1,
      radius: Math.min(6.7, height * 0.2),
      tint: [0.49, 0.65, 0.58],
      form: 0,
      gum: true,
    }
  if (community === forest.riparian)
    return {
      shape: 1,
      radius: Math.min(7, height * 0.37),
      tint: [0.59, 0.81, 0.58],
      form: seed > 0.46 ? 3 : 1,
    }
  if (community === forest.oak || community === forest.redwood || community === forest.pine)
    return {
      shape: 1,
      radius: Math.min(9.3, height * (0.46 + 0.16 * seed)),
      tint: [0.47, 0.58, 0.34],
      form: seed > 0.53 ? 1 : 3,
    }
  if (community > 0)
    return {
      shape: 1,
      radius: Math.min(5.6, height * (0.35 + 0.2 * seed)),
      tint: [0.67, 0.69, 0.44],
      form: seed > 0.58 ? 3 : 2,
    }
}

// Height in metres, characteristic width/height, tint and canopy density.
// Dune and estuary communities stay low enough to leave the ocean visible.
export const understory = {
  1: [0.48, 1.4, [0.44, 0.7, 0.49], 0.43],
  2: [0.65, 1.3, [0.61, 0.72, 0.47], 0.35],
  3: [0.75, 1.5, [0.56, 0.62, 0.38], 0.34],
  4: [1.32, 1.1, [0.51, 0.74, 0.46], 0.59],
  5: [0.32, 2.1, [0.79, 0.78, 0.55], 0.23],
  6: [1.05, 1.72, [0.7, 0.72, 0.5], 0.62],
  7: [0.29, 1.48, [0.89, 0.76, 0.51], 0.17],
  8: [0.23, 1.72, [0.68, 0.67, 0.47], 0.14],
  9: [0.64, 1.62, [0.59, 0.68, 0.48], 0.28],
  10: [0.27, 2.2, [0.65, 0.65, 0.41], 0.71],
  11: [1.47, 1.69, [0.55, 0.69, 0.51], 0.73],
  12: [0.76, 1.86, [0.61, 0.74, 0.59], 0.5],
  13: [0.87, 1.55, [0.46, 0.75, 0.37], 0.65],
  14: [0.68, 1.62, [0.51, 0.76, 0.41], 0.55],
}
