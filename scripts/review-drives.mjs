// Fixed public field routes only. A change to timing or the number of traffic
// stops must not move a comparison down the road.
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import sharp from 'sharp'
import { nativeExecutable } from '../server/native.mjs'
import { trackFor } from '../src/trip.js'

const run = promisify(execFile)
const root = fileURLToPath(new URL('..', import.meta.url))
const stamp = new Date().toISOString()
const output = resolve(
  process.env.OUTPUT || join(root, 'previews', 'field-drives', stamp.replace(/[:.]/g, '-')),
)
const godot = nativeExecutable()
if (!godot) throw Error('The field review needs Apple Silicon and Godot. Run npm run native:install.')
const settings = {
  width: 1600,
  height: 900,
  fps: 30,
  speed: 12,
  hour: 12.8,
  damp: 0.13,
  camera: 'driver',
  cycle: 0,
}
// Absolute route metres. The first shot in each row is also its export start.
const cases = [
  ['troutdale-south', [0, 33, 66, 99, 132, 165, 210, 255]],
  ['troutdale-north', [0, 45, 66, 99, 132, 180, 231, 280]],
  ['reynolds', [0, 19, 28, 39, 54, 67, 93, 127]],
  ['mhcc', [0, 41, 64, 80, 90, 103, 119, 136]],
  ['ballarat', [0, 49, 110, 147, 164, 178, 191, 217]],
  ['ballarat', [290, 316, 347, 367, 388, 422, 449, 465]],
  ['chartres', [0, 18, 64, 91, 104, 113, 125, 134]],
  ['chartres', [310, 337, 354, 370, 382, 419, 481, 548]],
  ['chartres', [630, 670, 701, 726, 743, 753, 784, 861]],
  ['puebla', [270, 308, 338, 348, 382, 452, 512, 529]],
  ['leadville', [170, 207, 235, 249, 287, 307, 358, 384]],
  ['leadville', [505, 540, 568, 588, 598, 606, 616, 632]],
  ['calgary', [23, 67, 102, 135, 201, 253, 283, 301]],
  ['alfredton', [6, 48, 97, 146, 195, 243, 267, 281]],
  ['hamilton', [14, 62, 98, 127, 178, 206, 251, 295]],
  ['leicester', [97, 144, 202, 225, 248, 303, 341, 381]],
  ['queen-anne', [0, 34, 62, 79, 110, 146, 166, 221]],
  ['sf-oakland', [905, 990, 1035, 1090, 1120, 1134, 1144, 1150]],
  ['sf-oakland', [1300, 1395, 1452, 1498.6, 1500.1, 1521, 1540, 1562]],
  ['sf-oakland', [1975, 2035, 2079.1, 2108.97, 2124.77, 2140.58, 2156.48, 2190]],
  ['seattle-rainier', [21520, 21560, 21602, 21645, 21680, 21704, 21749, 21803]],
]
const presets = new Set(['sf-oakland', 'seattle-rainier'])
// Keep this reproducible public comparison independent of personal edits.
process.env.BYWAY_STREETS_DIR = join(output, '.empty-observations')
const requested = process.argv.slice(2)
const selected = cases.filter(
  ([area, stations]) =>
    !requested.length || requested.includes(area) || requested.includes(area + '-' + stations[0]),
)
for (const name of requested)
  if (!selected.some(([area, stations]) => area === name || area + '-' + stations[0] === name))
    throw Error('Unknown public review drive: ' + name)
const read = async (file) => JSON.parse(await readFile(file, 'utf8'))

// First arrival wins when the car waits at the chosen station. Interpolate
// between neighboring poses exactly as the native driver camera does.
function sample(frames, distanceM) {
  const i = frames.findIndex((f) => f.distanceM >= distanceM)
  if (i < 0 || distanceM < frames[0].distanceM) throw Error('Station outside scene: ' + distanceM)
  const b = frames[i]
  if (b.distanceM === distanceM) return b.timeS
  const a = frames[i - 1]
  return a.timeS + ((b.timeS - a.timeS) * (distanceM - a.distanceM)) / (b.distanceM - a.distanceM)
}

async function command(label, exe, args) {
  let result
  try {
    result = await run(exe, args, { cwd: root, timeout: 240000, maxBuffer: 8 * 1024 * 1024 })
  } catch (e) {
    await writeFile(join(output, label + '.log'), (e.stdout || '') + '\n' + (e.stderr || e.message))
    throw Error('Capture command failed. See ' + join(output, label + '.log'), { cause: e })
  }
  const log = result.stdout + '\n' + result.stderr
  await writeFile(join(output, label + '.log'), log)
  return log
}

async function evidence(scene) {
  const used = new Set(scene.meshes.map((m) => scene.materials[m.material].name))
  const textured = [...used].filter((name) => name.startsWith('store:/geography/'))
  const assets = []
  const tiles = new Map()
  for (const b of scene.buildingObservations || []) {
    if (!tiles.has(b.key))
      tiles.set(b.key, Object.values(await read(join(root, 'public/geography', b.key, 'sources.json'))))
    const matches = tiles
      .get(b.key)
      .filter(
        (photo) =>
          b.photos.some((p) => p.url === photo.sourceURL) &&
          textured.includes('store:/geography/' + b.key + '/' + photo.file),
      )
    if (b.shape === 'screen' && used.has('transit-metal')) {
      assets.push({ name: b.name, osm: b.osm, model: 'transit-metal', references: b.photos })
    } else if (b.walls && matches.length) {
      assets.push({
        name: b.name,
        osm: b.osm,
        images: matches.map(({ file, sourceURL, author, license, licenseURL }) => ({
          file: b.key + '/' + file,
          sourceURL,
          author,
          license,
          licenseURL,
        })),
      })
    }
  }
  return {
    assets,
    wallImages: textured.length,
    photoWalls: scene.photoWalls || [],
    roadsideObjects: scene.streetObjects || [],
    parking: scene.curbParking || [],
    meshCount: scene.meshes.length,
    buildingModels: scene.buildingModels || {},
    context: scene.mappedContext,
    signs: scene.signs.filter(
      (s) =>
        s.at >= scene.startM &&
        s.at <= scene.endM &&
        ['signal', 'stop', 'exit', 'warning'].includes(s.type),
    ).length,
  }
}

async function sheet(name, shots) {
  const width = 480,
    height = 270,
    bar = 34,
    parts = []
  for (const [i, shot] of shots.entries()) {
    const file = join(output, shot.file)
    const image = sharp(file)
    const info = await image.metadata()
    if (info.width !== settings.width || info.height !== settings.height)
      throw Error('Unexpected image dimensions for ' + file)
    const left = (i % 2) * width,
      top = Math.floor(i / 2) * (height + bar)
    parts.push({ input: await image.resize(width, height).toBuffer(), left, top })
    const label = name + '  /  ' + shot.distanceM.toFixed(2) + ' m  /  ' + shot.timeS.toFixed(3) + ' s'
    const caption =
      '<svg width="480" height="34" xmlns="http://www.w3.org/2000/svg"><text x="15" y="23" font-family="Helvetica, sans-serif" font-size="15" fill="#f7f4e8">' +
      label +
      '</text></svg>'
    parts.push({ input: Buffer.from(caption), left, top: top + height })
  }
  await sharp({
    create: {
      width: width * 2,
      height: (height + bar) * Math.ceil(shots.length / 2),
      channels: 3,
      background: '#102824',
    },
  })
    .composite(parts)
    .jpeg({ quality: 92 })
    .toFile(join(output, name + '-sheet.jpg'))
}

await mkdir(output, { recursive: true })
const summary = { created: stamp, settings, windows: [] }
console.log('Writing field review to', output)
for (const [area, stations] of selected) {
  const start = stations[0]
  const name = area + '-' + start
  const folder = join(output, name)
  const source = join(root, 'data/field-drives', area)
  const route = presets.has(area)
    ? ['--preset', area]
    : ['--route-file', join(source, 'route.json'), '--inventory', join(source, 'inventory.json')]
  // Never mix a new scene with old textures or screenshots from an earlier run.
  await mkdir(folder)
  const capture = folder + '-shot'
  await mkdir(capture)
  console.log('Exporting', name)
  await command(name, process.execPath, [
    'scripts/native-scene.mjs',
    ...route,
    '--out',
    folder,
    '--start',
    String(start),
    '--length',
    '300',
    '--fps',
    String(settings.fps),
    '--speed',
    String(settings.speed),
    '--hour',
    String(settings.hour),
  ])
  const scene = await read(join(folder, 'scene.json'))
  if (
    scene.startM !== start ||
    scene.frames.length < 2 ||
    scene.frames.some(
      (f, i, rows) =>
        !Number.isFinite(f.distanceM + f.timeS) ||
        (i > 0 && (f.timeS <= rows[i - 1].timeS || f.distanceM < rows[i - 1].distanceM)),
    )
  )
    throw Error('Invalid native timeline for ' + name)
  const track = trackFor(scene.route)
  const shots = stations.map((distanceM, i) => ({
    file: name + '-shot/' + String(i).padStart(6, '0') + '.jpg',
    distanceM,
    timeS: Number(sample(scene.frames, distanceM).toFixed(7)),
    point: track.point(distanceM),
  }))
  console.log('Scene ready', name)
  const log = await command(name + '-shot', godot, [
    '--position',
    '-6000,-6000',
    '--path',
    join(root, 'native'),
    '--rendering-driver',
    'metal',
    '--audio-driver',
    'Dummy',
    '--',
    '--scene=' + folder,
    '--output=' + capture,
    '--camera=' + settings.camera,
    '--width=' + settings.width,
    '--height=' + settings.height,
    '--cycle=0',
    '--damp=' + settings.damp,
    '--hour=' + settings.hour,
    '--stills=' + shots.map((s) => s.timeS).join(','),
  ])
  const renderer = log.match(/^BYWAY renderer: (forward_plus \/ metal .+)$/m)?.[1]
  if (
    !renderer ||
    !log.includes('BYWAY wrote ' + shots.length + ' frames') ||
    /^(SCRIPT )?ERROR:/m.test(log)
  )
    throw Error('Native capture failed. See ' + capture + '.log')
  await sheet(name, shots)
  const report = await evidence(scene)
  summary.windows.push({
    name,
    area,
    startM: start,
    endM: scene.endM,
    city: scene.city,
    renderer,
    shots,
    ...report,
  })
  await writeFile(join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log(
    name,
    shots.length,
    'stills',
    report.wallImages,
    'wall photos',
    report.assets.map((a) => a.name).join(', '),
  )
}
console.log(
  'Done',
  summary.windows.length,
  'scenes',
  summary.windows.flatMap((r) => r.shots).length,
  'stills',
)
