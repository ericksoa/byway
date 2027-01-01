// Capture one native scene with the simulation clock, independent of render speed.
// Publish only a complete clip with a matching absolute route timeline.
import { execFile } from 'node:child_process'
import { copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import { campaignFor } from '../src/campaigns.js'
import { trackFor } from '../src/trip.js'

const run = promisify(execFile)
const root = fileURLToPath(new URL('../', import.meta.url))
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
const help = `node scripts/native-film.mjs --scene <prepared scene folder> --out <new clip folder>
  [--camera chase|driver] [--hour 16.45] [--cycle 0] [--damp 0.45] [--weather clear|ice] [--width 1920] [--height 1080]
  [--landmark <exported mesh name>] [--at <seconds>] [--frames <count>] [--warmup 28] [--title "My drive"]`

function check(ok, message) {
  if (!ok) throw Error(message)
}

async function unused(out) {
  const info = await lstat(out).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  check(!info, 'Output already exists. Choose a new camera clip directory.')
}

function credits(scene, camera, first, last) {
  const items = new Map()
  const add = ({ name, url, author, license, licenseUrl, used }) => {
    if (name && /^https?:\/\//.test(url) && !items.has(url))
      items.set(url, { name, url, author, license, licenseUrl, used })
  }
  add({
    name: 'OpenCities',
    url: 'https://opencities.dev',
    license: 'ODbL 1.0',
    licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  })
  add({
    name: '© OpenStreetMap contributors',
    url: 'https://www.openstreetmap.org/copyright',
    license: 'ODbL 1.0',
  })
  for (const source of [...(scene.route.attribution || []), ...(scene.sources || [])]) add(source)
  if (scene.horizon) add({ name: scene.horizon.source, url: scene.horizon.url })
  if (scene.surveyCredits?.length)
    add({
      name: scene.surveyCredits.join(' · '),
      url: 'https://www.mlit.go.jp/plateau/',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    })
  if (camera === 'chase')
    add({
      name: 'Car Concept',
      author: 'Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, design by Unity Fan',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      url: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
    })
  const slots = new Set()
  for (const f of scene.frames.slice(first, last + 1))
    for (const car of f.cars || [])
      if (car.kind === 'van' && car.opacity > 0.001) slots.add(Math.abs(Math.imul(car.id, 31) + 3) % 6)
  for (const id of slots) {
    const art = campaignFor({ id })
    add({ ...art, name: art.title, url: art.source })
  }
  for (const hdr of ['kloppenheim_06_puresky', 'kloofendal_38d_partly_cloudy_puresky'])
    add({
      name: 'Poly Haven sky · ' + hdr,
      author: 'Greg Zaal and Jarod Guest',
      license: 'CC0',
      url: 'https://polyhaven.com/a/' + hdr,
    })
  add({
    name: 'Poly Haven material scans, vegetation and street furniture',
    url: 'https://polyhaven.com/license',
    license: 'CC0',
  })
  return { items, add }
}

export function timeline(scene, at, frames) {
  const { route, fps } = scene
  const track = trackFor(route)
  const samples = []
  for (let frame = 0; frame <= frames; frame++) {
    // drive.gd interpolates between the same neighboring frame pairs.
    const timeS = frame / fps
    const u = Math.min((at + timeS) * fps, scene.frames.length - 1)
    const i = Math.min(Math.floor(u), scene.frames.length - 2)
    const a = scene.frames[i],
      b = scene.frames[i + 1]
    const distanceM = a.distanceM + (b.distanceM - a.distanceM) * (u - i)
    const [longitude, latitude] = track.point(distanceM)
    check(
      [distanceM, longitude, latitude].every(Number.isFinite) &&
        distanceM >= 0 &&
        distanceM <= route.distance + 0.001 &&
        (!frame ||
          distanceM > samples.at(-1).distanceM ||
          (distanceM === samples.at(-1).distanceM &&
            (a.stopped || b.stopped) &&
            at + timeS <= scene.frames.at(-1).timeS)),
      'Invalid route timeline',
    )
    samples.push({ frame, timeS, distanceM, longitude, latitude })
  }
  return samples
}

async function verify(path, job) {
  const { stdout } = await run('ffprobe', [
    '-v',
    'error',
    '-count_frames',
    '-show_entries',
    'stream=codec_type,codec_name,width,height,pix_fmt,nb_read_frames,avg_frame_rate,duration,color_range,color_space,color_transfer,color_primaries:format_tags=title,comment',
    '-of',
    'json',
    path,
  ])
  const { streams, format } = JSON.parse(stdout)
  const s = streams[0]
  const [num, den] = s.avg_frame_rate.split('/').map(Number)
  check(
    streams.length === 1 &&
      s.codec_type === 'video' &&
      s.codec_name === 'h264' &&
      s.pix_fmt === 'yuv420p',
    'Unexpected MP4 format',
  )
  check(
    s.width === job.width && s.height === job.height && Number(s.nb_read_frames) === job.count,
    'Encoded size or frame count differs from capture',
  )
  check(
    Math.abs(num / den - job.fps) < 1e-6 &&
      Math.abs(Number(s.duration) - job.count / job.fps) < 0.5 / job.fps,
    'Incorrect playback rate or duration',
  )
  check(
    s.color_space === 'bt709' &&
      s.color_range === 'tv' &&
      s.color_primaries === 'bt709' &&
      s.color_transfer === 'iec61966-2-1',
    'Incorrect color metadata',
  )
  check(format.tags.title === job.title && format.tags.comment === job.comment, 'Missing MP4 credits')
}

async function film(args) {
  const names = [
    'scene',
    'out',
    'camera',
    'hour',
    'cycle',
    'damp',
    'weather',
    'width',
    'height',
    'at',
    'frames',
    'warmup',
    'landmark',
    'title',
  ]
  const { values: v } = parseArgs({
    args,
    options: {
      help: { type: 'boolean' },
      ...Object.fromEntries(names.map((k) => [k, { type: 'string' }])),
    },
  })
  if (v.help) {
    console.log(help)
    return
  }
  check(v.scene && v.out, help)
  const folder = resolve(v.scene),
    out = resolve(v.out)
  check(
    /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(basename(out)),
    'Use a camera folder name containing letters, digits, underscores or hyphens.',
  )
  await unused(out)
  const scene = await json(join(folder, 'scene.json'))
  check(
    scene.schema === 'byway.native.v1' &&
      scene.frames.length >= 2 &&
      (await stat(join(folder, 'scene.bin'))).size === scene.byteLength,
    'Expected a complete native scene',
  )
  const { fps, route } = scene
  const camera = v.camera ?? 'chase',
    hour = Number(v.hour ?? scene.hour ?? 16.45),
    cycle = Number(v.cycle ?? 0),
    weather = v.weather ?? 'clear',
    damp = Number(v.damp ?? 0.45)
  const width = Number(v.width ?? 1920),
    height = Number(v.height ?? 1080),
    warmup = Number(v.warmup ?? 28)
  const at = Number(v.at ?? 0)
  const available = Math.floor(scene.frames.length - 1 - at * fps + 1e-7)
  const count = Number(v.frames ?? available)
  check(
    cycle >= 0 &&
      cycle <= 720 &&
      ['chase', 'driver'].includes(camera) &&
      hour >= 0 &&
      hour <= 24 &&
      ['clear', 'ice'].includes(weather) &&
      damp >= 0 &&
      damp <= 1,
    'Invalid camera, time of day, weather or dampness',
  )
  check(
    [width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 8192 && n % 2 === 0),
    'Use even output dimensions up to 8192 pixels',
  )
  check(
    Number.isInteger(warmup) &&
      warmup >= 0 &&
      fps >= 1 &&
      fps <= 120 &&
      at >= 0 &&
      Number.isInteger(count) &&
      count > 0 &&
      count <= available,
    'Invalid frame range or warmup. The requested clip must fit inside the prepared scene.',
  )
  if (v.landmark)
    check(
      camera === 'driver' && scene.meshes.some((m) => m.layer === 'landmarks' && m.name === v.landmark),
      'Use driver view and a landmark from this scene',
    )
  const title = (v.title || 'Byway · ' + basename(out)).trim()
  check(title.length > 0 && title.length <= 400, 'Choose a shorter, nonempty title')
  const frames = timeline(scene, at, count)
  const { items, add } = credits(scene, camera, Math.floor(at * fps), Math.ceil(at * fps) + count)
  for (const source of Object.values(await json(join(root, 'public', 'campaigns', 'credits.json')))) {
    if (source.title && source.source) add({ ...source, name: source.title, url: source.source })
  }
  const used = new Set(scene.meshes.map((m) => m.name))
  for (const catalog of ['brands/index', 'storefronts/index', 'storefronts/online', 'landmarks/index']) {
    for (const entry of Object.values(await json(join(root, 'public', catalog + '.json'))))
      if (used.has('store:' + entry.image)) add(entry)
  }
  const sources = [...items.values()]
  const attribution = sources
    .map((s) => [s.name, s.author, s.license].filter(Boolean).join(' · '))
    .join(' • ')
  const comment = [
    'Byway · Simulated drive rendered with Godot 4.8 Forward+',
    'Map data and visual assets adapted for simulation. Advertising is illustrative.',
    ...sources.map((s) =>
      [s.name, s.author, s.license, s.licenseUrl, s.url].filter(Boolean).join(' · '),
    ),
  ].join('\n')
  const manifest = {
    schema: 'byway.drive.v1',
    kind: 'rendered',
    title,
    description: 'Simulated ' + camera + ' view on a mapped route. Rendered in Godot Forward+.',
    attribution,
    sourceUrl: sources[0].url,
    sources,
    fps,
    route: {
      from: route.from,
      to: route.to,
      distanceM: route.distance,
      coordinates: route.coordinates,
      roads: route.roads,
      drivingSides: route.drivingSides,
    },
    frames,
    render: {
      camera,
      landmark: v.landmark,
      width,
      height,
      at,
      hour,
      cycle,
      damp: weather === 'ice' ? 1 : damp,
      weather,
      warmup,
      frames: count,
      renderer: 'Godot 4.8 Forward+ · Metal',
    },
  }
  const metadata = JSON.stringify(manifest) + '\n'
  check(
    Buffer.byteLength(metadata) <= 64 * 1024 * 1024,
    'Clip metadata exceeds the camera library limit',
  )
  const godot = process.env.BYWAY_GODOT || join(root, '.cache/godot/Godot.app/Contents/MacOS/Godot')
  await Promise.all([
    run('ffmpeg', ['-version']),
    run('ffprobe', ['-version']),
    run(godot, ['--version']).then(({ stdout }) =>
      check(/^4\.8\./.test(stdout.trim()), 'Godot 4.8 required'),
    ),
  ])
  await mkdir(dirname(out), { recursive: true })
  const temp = await mkdtemp(join(dirname(out), '.byway-film-'))
  try {
    const capture = join(temp, 'frames'),
      ready = join(temp, 'clip')
    await mkdir(ready)
    console.log('Rendering', count, 'frames at', fps, 'fps')
    const { stdout, stderr } = await run(
      godot,
      [
        '--position',
        '-6000,-6000',
        '--rendering-driver',
        'metal',
        '--audio-driver',
        'Dummy',
        '--path',
        join(root, 'native'),
        '--',
        '--scene=' + folder,
        '--output=' + capture,
        '--camera=' + camera,
        ...(v.landmark ? ['--landmark=' + v.landmark] : []),
        '--hour=' + hour,
        '--cycle=' + cycle,
        '--damp=' + damp,
        ...(weather === 'ice' ? ['--weather=ice'] : []),
        '--width=' + width,
        '--height=' + height,
        '--warmup=' + warmup,
        '--frames=' + count,
        '--at=' + at,
      ],
      { maxBuffer: 16 * 1024 * 1024 },
    )
    check(
      stdout.includes('forward_plus / metal') &&
        stdout.includes('BYWAY wrote ' + count + ' frames') &&
        !/^(SCRIPT )?ERROR:/m.test(stderr),
      'Native capture failed. ' + stderr.slice(-1400),
    )
    const movie = join(ready, 'drive.mp4')
    console.log('Encoding', width + '×' + height, 'H.264')
    // Godot JPEGs are full-range BT.601. Convert matrix and range and keep
    // the source sRGB transfer. No scaling, interpolation or rate conversion.
    await run('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-xerror',
      '-framerate',
      String(fps),
      '-start_number',
      '0',
      '-i',
      join(capture, '%06d.jpg'),
      '-an',
      '-fps_mode',
      'passthrough',
      '-vf',
      'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p,setparams=range=limited:color_primaries=bt709:color_trc=iec61966-2-1:colorspace=bt709',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '15',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'iec61966-2-1',
      '-color_range',
      'tv',
      '-metadata',
      'title=' + title,
      '-metadata',
      'artist=Byway',
      '-metadata',
      'comment=' + comment,
      '-movflags',
      '+faststart',
      movie,
    ])
    await verify(movie, { width, height, count, fps, title, comment })
    await copyFile(join(capture, '000000.jpg'), join(ready, 'poster.jpg'))
    await writeFile(join(ready, 'drive.json'), metadata)
    await unused(out)
    await rename(ready, out)
    console.log('Verified camera clip', out)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  film(process.argv.slice(2)).catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
