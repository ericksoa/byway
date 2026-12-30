// Extract the pinned OpenCities Bay connector. Usage: node scripts/bridge.mjs
// An optional first argument points to a local copy of examples/bay/bridge.
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const catalog = JSON.parse(await readFile('public/cities/catalog.json'))
const revision = 'ff94e7d4a9fc7b6e3d74c744cf20e0ba331206af'
assert.equal(
  catalog.revision,
  revision,
  'Check deck row assignments before changing the source revision.',
)
const base =
  'https://raw.githubusercontent.com/william-wei-zhu/opencities/' + revision + '/examples/bay/bridge/'
async function asset(name) {
  if (process.argv[2]) return readFile(process.argv[2] + '/' + name)
  const response = await fetch(base + name)
  if (!response.ok) throw Error('Bridge asset ' + name + ' failed: ' + response.status)
  return Buffer.from(await response.arrayBuffer())
}
const scene = JSON.parse(await asset('scene.json'))
const { center, sources, tunnels } = JSON.parse(await asset('place.json'))
const rawTrees = await asset('trees.bin')
const treeData = new Int16Array(rawTrees.buffer, rawTrees.byteOffset, rawTrees.byteLength / 2)
const trees = []
for (let i = 0; i < treeData.length; i += 3) {
  const x = treeData[i],
    n = treeData[i + 1]
  if (x > -6700 && x < -2800 && n > -970 && n < 5050) trees.push(x, n, treeData[i + 2] % 1000)
}
const { decks, deckColors, beams, hills } = scene
// A row starts with its width followed by half-meter (east, north, height)
// triples. Pinned row numbers here are the output of examples/bay/bridge-shapes.mjs.
assert.equal(decks.length, 542)
assert.equal(deckColors[507], '#64717f')
assert.equal(deckColors[519], '#d8dddc')
assert.equal(deckColors[528], '#88949f')
function path(indices) {
  const list = []
  for (const i of indices) {
    const row = decks[i]
    for (let k = 1; k < row.length; k += 3) {
      const item = row.slice(k, k + 3)
      if (list.length && list.at(-1)[0] === item[0] && list.at(-1)[1] === item[1]) continue
      list.push(item)
    }
  }
  return list
}
// Store only the two USGS terrain windows needed between the city maps.
const step = (2 * hills.half) / (hills.across - 1)
let running = 0
const heights = hills.steps.map((delta) => (running += delta))
const window = (left, south, right, north) => {
  const ix = Math.floor((left + hills.half) / step),
    iy = Math.floor((hills.half - north) / step)
  const w = Math.ceil((right + hills.half) / step) - ix + 1,
    h = Math.ceil((hills.half - south) / step) - iy + 1
  const data = []
  for (let j = 0; j < h; j++) {
    const row = (j + iy) * hills.across + ix
    data.push(...heights.slice(row, row + w))
  }
  return { x: ix * step - hills.half, n: hills.half - iy * step, step, w, h, data }
}
// The one-lane 1st Street on-ramp curves under a separate westbound
// viaduct. Interpolate from street grade at the entrance to the explicitly
// modeled connector. A nearest-road lookup can jump onto the ramp above it.
const route = JSON.parse(await readFile('data/routes/sf-oakland.json'))
const enter = route.coordinates.findIndex(([x, y]) => x === -122.393003 && y === 37.786036)
const merge = route.coordinates.findIndex(([x, y]) => x === -122.39158 && y === 37.785582)
assert.ok(enter >= 0 && merge > enter, 'Update 1st Street ramp stations after a route refresh.')
const ramp = route.coordinates.slice(enter, merge + 1)
const first = ramp.map(([x, y], i) => [
  Math.round((x - center[1]) * 222640 * Math.cos((center[0] * Math.PI) / 180)),
  Math.round((y - center[0]) * 222640),
  Math.round(10 * (56 + (2.4 * i) / (ramp.length - 1))) / 10,
])
const subset = {
  first,
  center,
  east: path([507, 508, 509, 510, 511, 512, 513, 519, 520, 521, 522]),
  west: path([523, 524, 525, 526, 527, 514, 515, 516, 517, 518]),
  fremont: path([333, 160, 475, 456, 438, 360, 338, 309, 274]),
  cables: decks.slice(528).map((row) => row.slice(1)),
  // The overhead example assumes vertical ties on one plan axis. The
  // driver model rebuilds them for each deck and clears the lane opening.
  beams: beams.filter((row) => ![0.22, 0.24, 0.25, 0.43].includes(row[1])),
  tunnels,
  trees,
  island: window(-3340, -480, -1400, 2440),
  landing: window(730, 90, 2830, 2300),
}
assert.equal(subset.east[0][2], 58.4)
assert.equal(subset.west.at(-1)[2], 79.3)
await writeFile('data/bay-bridge.json', JSON.stringify(subset) + '\n')
await writeFile(
  'public/bridge/sources.json',
  JSON.stringify({ revision, base, sources }, null, 2) + '\n',
)
await writeFile('public/bridge/shore.webp', await asset('far.webp'))
console.log('Wrote ' + subset.beams.length + ' supports and ' + trees.length / 3 + ' trees.')
