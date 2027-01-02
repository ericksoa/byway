import { forest } from './coastal-plants.js'

export const richardsonWay = 965697081

// Richardson Grove • Caltrans 2013 EA supplement, Attachment A sheets 3–10.
// Interpret the larger roadside trees as a spacing and size profile. The
// plan reports a proposed alignment, so none of these are survey points.
// Metres south of station 85, metres right of centre (negative = west),
// approximate diameter in inches. See docs/field/redwood-forest.md.
const profile = [
  [8, -12, 59],
  [12, -16, 158],
  [17, 9, 64],
  [23, 12, 68],
  [25, -7, 60],
  [26, 15, 79],
  [39, 13, 64],
  [39, -12, 111],
  [39, -15, 70],
  [43, 8, 96],
  [44, 16, 100],
  [48, 15, 62],
  [58, 14, 92],
  [64, 17, 119],
  [68, -12, 98],
  [73, -18, 95],
  [80, 8, 130],
  [81, -15, 85],
  [85, -6, 75],
  [92, -8, 111],
  [108, 15, 73],
  [110, -5, 94],
  [111, 5, 56],
  [118, 15, 86],
  [120, 6, 115],
  [124, -5, 86],
  [128, 6, 93],
  [135, -5, 81],
  [142, 5, 71],
  [143, -12, 66],
  [146, 12, 100],
  [151, 9, 103],
  [157, -12, 87],
  [163, -17, 67],
  [172, -6, 109],
  [177, 16, 236],
  [190, -9, 153],
  [203, 15, 120],
  [204, -6, 130],
  [211, 15, 138],
  [211, -15, 89],
  [215, -5, 73],
  [221, -14, 74],
  [229, -5, 72],
  [230, 8, 165],
  [233, 18, 122],
  [247, -8, 88],
  [250, -6, 93],
  [253, -7, 108],
  [259, 14, 144],
  [264, -14, 150],
  [267, 11, 125],
  [274, 12, 116],
  [294, 17, 98],
  [294, 6, 129],
  [305, -9, 145],
  [312, 7, 75],
  [349, 8, 117],
  [360, 17, 152],
  [377, 16, 87],
  [380, 16, 55],
  [394, 14, 129],
  [423, 6, 70],
  [427, 6, 72],
  [437, -11, 118],
  [439, 16, 90],
  [456, -16, 69],
  [463, 5, 106],
  [473, -5, 71],
  [473, -14, 72],
  [477, -17, 91],
  [510, -9, 149],
  [530, 5, 57],
  [531, 14, 73],
  [532, -6, 73],
  [560, -8, 78],
  [601, 8, 87],
]

// Anchor to the south abutment of Richardson Grove Undercrossing, then
// work backwards down the mapped bends. Do not assume the driver is going
// north or that the visible road tile includes both ends of the way.
export function richardsonGrove(layers, project, trees) {
  const road = []
  for (const layer of layers)
    for (const [id, first, coords] of layer.offlineRoads || []) {
      if (id !== richardsonWay) continue
      for (const [i, point] of coords.entries()) road[first + i] = point
    }
  const end = road.at(-1)
  if (!end || Math.abs(end[1] - 40.0212266) > 0.00001) return 0
  const nearby = trees.filter(
    (t) =>
      !t.inferred ||
      (t.canopy &&
        t.height >= 22 &&
        [forest.redwood, forest.complexRedwood, forest.secondRedwood].includes(t.community)),
  )
  let [a, b] = project(end),
    traversed = 0,
    index = 0
  const added = []
  for (let i = road.length - 2; i >= 0 && road[i]; i--) {
    const [c, d] = project(road[i])
    const length = Math.hypot(c - a, d - b)
    if (!length) continue
    const u = (c - a) / length,
      v = (d - b) / length
    while (index < profile.length && profile[index][0] <= traversed + length) {
      const [south, offset, diameter] = profile[index++]
      const radius = Math.min(2.02, diameter * 0.0127)
      // Do not force a measured offset onto a different road alignment.
      // Keep the entire root flare outside the 9 m OSM road corridor.
      const across = Math.sign(offset) * Math.max(Math.abs(offset), 5.65 + 1.66 * radius)
      const x = a + u * (south - traversed) + across * v
      const z = b + v * (south - traversed) - across * u
      let height = 0,
        distance = 15 ** 2
      for (const t of nearby) {
        const delta = (x - t.x) ** 2 + (z - t.z) ** 2
        if (!t.inferred && delta < 6 ** 2) {
          height = 0
          break
        }
        if (t.inferred && delta < distance) {
          height = t.height
          distance = delta
        }
      }
      if (
        !height ||
        added.some((t) => (x - t.x) ** 2 + (z - t.z) ** 2 < ((radius + t.bole) * 1.29) ** 2)
      )
        continue
      added.push({
        x,
        z,
        height,
        canopy: true,
        inferred: true,
        community: forest.complexRedwood,
        source: 'richardson-profile',
        bole: radius,
      })
    }
    traversed += length
    a = c
    b = d
  }
  for (let i = trees.length - 1; i >= 0; i--) {
    const t = trees[i]
    if (t.inferred && t.canopy && added.some((p) => (t.x - p.x) ** 2 + (t.z - p.z) ** 2 < 23))
      trees.splice(i, 1)
  }
  trees.push(...added)
  return added.length
}
