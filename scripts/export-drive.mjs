import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { Euler, Quaternion } from 'three'
import { routeBetween } from '../server/routes.mjs'
import { signsFor, signsWindow } from '../server/signs.mjs'
import { roadProfile } from '../src/profile.js'
import { projection, heightSampler } from '../src/geography.js'
import { terrain } from '../src/cities.js'
import { trackFor, roadAt } from '../src/trip.js'
import { inBay } from '../src/bay-bridge.js'

const file = (name) => new URL('../' + name, import.meta.url)
const json = async (name) => JSON.parse(await readFile(file(name), 'utf8'))
const degrees = 180 / Math.PI
const instructions = `node scripts/export-drive.mjs --preset sf-oakland --start 100 --length 250 --out previews/drive
node scripts/export-drive.mjs --from "Pike Place Market, Seattle" --to "Space Needle" --out previews/seattle
Options: --fps 30 --speed 12 (meters/second) --width 1920 --height 1080 --start 0 --length 250|all
Use --offline with a preset to skip remote elevation tiles.
Add -reverse to a preset ID for the opposite direction. See docs/export-drive.md.`

// A layer has one origin, even when the browser would switch city tiles.
// Decode the same half-meter bridge vertices and decimeter terrain as cities.js.
async function groundModel(track, start, end, frame, online, sources, warnings) {
  const { places, revision } = await json('public/cities/catalog.json')
  const credits = await json('public/cities/sources.json')
  const maps = []
  const samples = track.stations(Math.max(0, start - 660), end + 1450, 500).map(track.point)
  for (const city of places.filter((c) => c.local)) {
    const [lat, lon] = city.center
    const grid = projection(lat, lon)
    const contains = (x, y) => grid.project(y, x).every((v) => Math.abs(v) <= city.reach)
    if (!samples.some(([x, y]) => contains(x, y))) continue
    const compressed = await readFile(file('public/cities/' + city.id.replace('/', '-') + '.json.gz'))
    const data = JSON.parse(gunzipSync(compressed))
    const bridges = []
    for (const [width, ...points] of data.decks || []) {
      if (width < 2) continue
      const line = []
      for (let i = 0; i < points.length; i += 3) {
        const [x, z] = frame.project(...grid.unproject(points[i] / 2, -points[i + 1] / 2))
        line.push([x, z, points[i + 2] / 2])
      }
      bridges.push({ width, line })
    }
    maps.push({ ...city, grid, bridges, ground: data.hills && terrain(data.hills) })
    sources.push(
      {
        name: 'OpenCities · ' + city.name,
        url: 'https://github.com/william-wei-zhu/opencities/tree/' + revision + '/places/' + city.id,
      },
      ...(credits[city.id] || []).filter((c) => /terrain|ground heights|elevation/i.test(c.used)),
    )
  }
  if (samples.some(([x, y]) => inBay(x, y)))
    sources.push({
      name: 'OpenCities · Bay Bridge engineering profile',
      url: 'https://github.com/william-wei-zhu/opencities/tree/' + revision + '/examples/bay',
    })
  function local(lat, lon) {
    let best = Infinity,
      y
    for (const m of maps) {
      if (!m.ground) continue
      const [x, z] = m.grid.project(lat, lon)
      const d = x * x + z * z
      if (Math.abs(x) <= m.reach && Math.abs(z) <= m.reach && d < best) {
        best = d
        y = m.ground(x, z)
      }
    }
    return y
  }
  // Outside the offline city grids, request only the Terrarium tiles touched
  // by this clip. The app's existing bilinear interpolator handles the samples.
  const zoom = Math.max(
    9,
    Math.round(12 + Math.log2(Math.max(0.1, Math.cos(track.point(start)[1] / degrees)))),
  )
  const n = 2 ** zoom
  function tile(lat, lon) {
    const x = Math.floor(((lon + 180) / 360) * n) % n
    const y = Math.floor(((1 - Math.asinh(Math.tan(lat / degrees)) / Math.PI) * n) / 2)
    return { x, y, id: zoom + '/' + x + '/' + y }
  }
  const needed = new Map()
  if (online)
    for (const [x, y] of samples) {
      if (local(y, x) != null || Math.abs(y) > 85) continue
      const t = tile(y, x)
      needed.set(t.id, t)
    }
  const tiles = new Map()
  for (const { x, y, id } of needed.values()) {
    try {
      const { default: sharp } = await import('sharp')
      const response = await fetch(
        'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + id + '.png',
        { signal: AbortSignal.timeout(10000) },
      )
      if (!response.ok) throw Error('Missing elevation tile')
      const rgb = await sharp(Buffer.from(await response.arrayBuffer()))
        .removeAlpha()
        .raw()
        .toBuffer()
      if (rgb.length !== 256 * 256 * 3) throw Error('Unexpected tile size')
      const h = new Float32Array(256 * 256)
      for (let i = 0; i < h.length; i++)
        h[i] = rgb[i * 3] * 256 + rgb[i * 3 + 1] + rgb[i * 3 + 2] / 256 - 32768
      tiles.set(id, heightSampler([{ x, y, h }], n))
    } catch {
      warnings.add(
        'Remote terrain unavailable for one or more tiles. Check elevationSource before rendering.',
      )
      break
    }
  }
  if (tiles.size)
    sources.push({
      name: 'Terrain Tiles · Mapzen via AWS',
      url: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md',
    })
  function elevation(lat, lon) {
    const known = local(lat, lon)
    if (known != null) return { y: known, source: 'OpenCities' }
    const dem = tiles.get(tile(lat, lon).id)
    return dem ? { y: dem(lat, lon), source: 'Terrarium' } : { y: 0, source: 'estimated' }
  }
  return {
    bridges: maps.flatMap((m) => m.bridges),
    ground: (x, z) => elevation(...frame.unproject(x, z)).y,
    elevation,
  }
}

export async function buildDrive(route, events, options = {}) {
  const {
    width = 1920,
    height = 1080,
    fps = 30,
    speed = 12,
    start = 0,
    length = 250,
    online = false,
  } = options
  const end = Math.min(route.distance, start + length)
  if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 65536))
    throw Error('Invalid image size')
  if (!(
    fps >= 1 &&
    fps <= 1000 &&
    Number.isFinite(speed) &&
    speed > 0 &&
    start >= 0 &&
    Number.isFinite(length) &&
    end > start
  ))
    throw Error('Invalid frame rate, speed or route interval')
  const steps = Math.max(1, Math.ceil(((end - start) * fps) / speed))
  if (steps > 500000)
    throw Error('Export up to 500,000 intervals per shot. Use --start and --length to split the drive.')
  const track = trackFor(route)
  const [longitude, latitude] = track.point(start)
  const frame = projection(latitude, longitude)
  const warnings = new Set()
  const sources = [...(route.attribution || [])]
  const map = await groundModel(track, start, end, frame, online, sources, warnings)
  const profile = roadProfile(route, track)
  profile.setMap(map, frame.project)
  profile.events(events)
  const fovYDeg = height > width ? 79 : 60
  const fy = height / (2 * Math.tan(fovYDeg / (2 * degrees)))
  const camera = {
    width,
    height,
    fx: fy,
    fy,
    cx: width / 2,
    cy: height / 2,
    fovYDeg,
    nearM: 0.31,
    farM: 5800,
    heightM: 1.64,
    model: 'pinhole',
    prim: '/Byway/Camera',
  }
  const frames = []
  const q = new Quaternion()
  let built = -Infinity
  for (let i = 0; i <= steps; i++) {
    // Stretch to a whole number of frame intervals so the endpoint is exact.
    const d = i === steps ? end : start + ((end - start) * i) / steps
    if (d - built > 165) {
      profile.build(d)
      built = d
    }
    const p = profile.pose(d)
    const [lat, rawLongitude] = frame.unproject(p.x, p.z)
    const lon =
      rawLongitude > 180 ? rawLongitude - 360 : rawLongitude < -180 ? rawLongitude + 360 : rawLongitude
    const pitch = p.pitch - 0.024
    const previous = frames.at(-1)?.quaternion
    q.setFromEuler(new Euler(pitch, -p.dir, 0, 'YXZ'))
    let quaternion = q.toArray()
    if (previous && previous.reduce((sum, v, j) => sum + v * quaternion[j], 0) < 0)
      quaternion = quaternion.map((v) => -v)
    const altitudeM = p.y + camera.heightM
    const elevationSource = p.bay ? 'Bay Bridge' : map.elevation(lat, lon).source
    if (elevationSource === 'estimated')
      warnings.add('Terrain missing along part of this clip. Uncovered ground defaults to zero meters.')
    const position = [p.x, altitudeM, p.z]
    if (![...position, ...quaternion, p.grade].every(Number.isFinite))
      throw Error('Non-finite camera pose at ' + d + ' m')
    frames.push({
      frame: i,
      timeS: i / fps,
      timestampUs: Math.round((1e6 * i) / fps),
      distanceM: d,
      longitude: lon,
      latitude: lat,
      altitudeM,
      elevationSource,
      position,
      quaternion,
      headingDeg: (p.dir * degrees + 360) % 360,
      pitchDeg: pitch * degrees,
      grade: p.grade,
      road: roadAt(route, d),
      laneOffsetM: p.offset,
      wayId: p.row?.id ?? null,
    })
  }
  const ways = events.filter((e) => e.type === 'road' && e.at <= end && e.until >= start)
  if (!ways.length) warnings.add('No matched road tags in this interval. Lane dimensions are estimated.')
  return {
    schema: 'byway.drive.v1',
    route: {
      from: route.from,
      to: route.to,
      distanceM: route.distance,
      coordinates: route.coordinates,
      roads: route.roads,
      ways,
    },
    origin: {
      latitude,
      longitude,
      altitudeM: 0,
      projection: 'local equirectangular',
      metersPerDegree: 111320,
      axes: ['east', 'up', 'south'],
    },
    camera,
    // NVIDIA sensorsim.CameraSpec (protobuf JSON accepts proto field names).
    // The exported pinhole is ideal, with no simulated lens distortion.
    nurecCameraSpec: {
      logical_id: 'byway_front',
      resolution_w: width,
      resolution_h: height,
      shutter_type: 'GLOBAL',
      opencv_pinhole_param: {
        principal_point_x: camera.cx,
        principal_point_y: camera.cy,
        focal_length_x: camera.fx,
        focal_length_y: camera.fy,
        radial_coeffs: [0, 0, 0, 0, 0, 0],
        tangential_coeffs: [0, 0],
        thin_prism_coeffs: [0, 0, 0, 0],
      },
    },
    fps,
    startM: start,
    endM: end,
    speedMps: ((end - start) * fps) / steps,
    sources: [...new Map(sources.map((s) => [s.url, s])).values()],
    warnings: [...warnings],
    frames,
  }
}

export function cameraLayer({ frames, camera, fps, origin }) {
  // UsdGeom camera filmback and focal length use tenths of a scene unit.
  const aperture = 0.36
  const samples = (fn) =>
    frames.map((f) => '            ' + f.frame + ': (' + fn(f).join(', ') + '),').join('\n')
  return `#usda 1.0
(
    defaultPrim = "Byway"
    metersPerUnit = 1
    upAxis = "Y"
    framesPerSecond = ${fps}
    timeCodesPerSecond = ${fps}
    startTimeCode = 0
    endTimeCode = ${frames.length - 1}
)

def Xform "Byway"
{
    custom double byway:latitude = ${origin.latitude}
    custom double byway:longitude = ${origin.longitude}
    custom double byway:altitudeM = ${origin.altitudeM}
    custom string byway:axes = "east, up, south"
    def Camera "Camera"
    {
        token projection = "perspective"
        float horizontalAperture = ${aperture}
        float verticalAperture = ${(aperture * camera.height) / camera.width}
        float focalLength = ${(aperture * camera.fx) / camera.width}
        float2 clippingRange = (${camera.nearM}, ${camera.farM})
        custom int2 byway:resolution = (${camera.width}, ${camera.height})
        double3 xformOp:translate.timeSamples = {
${samples((f) => f.position)}
        }
        quatd xformOp:orient.timeSamples = {
${samples((f) => [f.quaternion[3], ...f.quaternion.slice(0, 3)])}
        }
        uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:orient"]
    }
}
`
}

export async function exportDrive(args) {
  const fields = ['preset', 'from', 'to', 'out', 'length', 'speed', 'start', 'width', 'height', 'fps']
  const { values: v } = parseArgs({
    args,
    options: {
      ...Object.fromEntries(fields.map((k) => [k, { type: 'string' }])),
      help: { type: 'boolean' },
      offline: { type: 'boolean' },
    },
  })
  if (v.help) {
    console.log(instructions)
    return
  }
  if (v.preset ? v.from || v.to : !(v.from && v.to)) throw Error(instructions)
  if (v.offline && !v.preset) throw Error('--offline requires --preset')
  let route
  if (v.preset) {
    if (!/^(sf-oakland|sf-monterey|seattle-snoqualmie|seattle-rainier)(-reverse)?$/.test(v.preset))
      throw Error('Unknown preset')
    route = {
      ...(await json('data/routes/' + v.preset + '.json')),
      preset: v.preset.replace(/-reverse$/, ''),
      reverse: v.preset.endsWith('-reverse'),
    }
  } else route = await routeBetween(v.from, v.to)
  const options = { online: !v.offline }
  for (const k of ['length', 'speed', 'start', 'width', 'height', 'fps'])
    if (v[k] != null) options[k] = k === 'length' && v[k] === 'all' ? route.distance : Number(v[k])
  let events
  if (route.preset) events = await signsFor(route.preset, route.reverse)
  else {
    try {
      events = (await signsWindow(route, options.start || 0)).rows
    } catch {
      events = []
    }
  }
  const drive = await buildDrive(route, events, options)
  if (!route.preset && [v.from, v.to].some((s) => /[a-z]/i.test(s)))
    drive.sources.push({ name: 'Nominatim', url: 'https://nominatim.org/' })
  const dir = resolve(v.out || 'previews/drive-export')
  await mkdir(dir, { recursive: true })
  await writeFile(resolve(dir, 'drive.usda'), cameraLayer(drive))
  await writeFile(resolve(dir, 'drive.json'), JSON.stringify(drive) + '\n')
  for (const message of drive.warnings) console.warn(message)
  console.log(drive.frames.length + ' poses exported to ' + dir)
  return drive
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  exportDrive(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
