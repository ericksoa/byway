import { celebration } from '../src/festivity.js'
import { welcomeKey } from './welcome.mjs'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { accessSync, constants, renameSync, statSync, writeFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { sectionCache, sectionLength as lengthM, sectionCount } from './native-cache.mjs'
import { routeWorker } from './native-route.mjs'
import { routeBetween } from './routes.mjs'
import cast from '../data/cast.json' with { type: 'json' }

const speakers = new Map(Object.entries(cast).map(([key, { name }]) => [key, name]))
// The CLI never supplies an answerTitle. Enable Q only for a connected
// browser, and atomically replace the two display labels on transitions.
function publishBadge(job) {
  if (!job.badgeFile || job.controller.signal.aborted) return
  const badge = JSON.stringify({
    speaker: job.speaker,
    answerTitle: job.answerTitle,
    area: job.area,
    ...job.rateCommand,
    welcome: job.welcome,
  })
  if (job.displayed === badge) return
  const staging = job.badgeFile + '.new'
  try {
    writeFileSync(staging, badge, { mode: 0o600 })
    renameSync(staging, job.badgeFile)
    job.displayed = badge
  } catch {
    // A transient badge write must not interrupt driving or expose a path.
    // The next poll retries the pending transition.
  }
}

const root = fileURLToPath(new URL('../', import.meta.url))
const failed = 'Could not prepare the next stretch of road. Try a different route.'
const driverError = 'The native drive stopped unexpectedly. Check Godot and Metal support.'
const valid = (x, min, max) => Number.isFinite(x) && x >= min && x <= max
const label = (value, max = 180) =>
  typeof value === 'string' && value.length <= max && !/[\p{Cc}\u2028\u2029]/u.test(value)

// Only forward the measured projection and identifying information.
export function nativeSight(row) {
  if (
    !label(row?.key, 256) ||
    !row.key ||
    !label(row.name) ||
    !row.name ||
    !['landmark', 'business', 'rail', 'bridge'].includes(row.kind) ||
    !Array.isArray(row.point) ||
    row.point.length !== 2 ||
    !valid(row.point[0], -180, 180) ||
    !valid(row.point[1], -90, 90) ||
    !valid(row.x, 0, 1) ||
    !valid(row.y, 0, 1) ||
    !valid(row.distanceM, 0, 2500) ||
    !valid(row.score, 0, 3)
  )
    return null
  const { key, name, kind, point, x, y, distanceM, score, address, category } = row
  return {
    key,
    name,
    kind,
    point,
    x,
    y,
    distanceM,
    score,
    ...(label(address) && address && { address }),
    ...(label(category) && category && { category }),
  }
}

// Only scalar coverage data can cross from an exported section to the HUD.
export function nativeScenery(row) {
  if (!row || typeof row.partial !== 'boolean') return
  const result = { partial: row.partial }
  for (const field of ['buildings', 'details', 'shops', 'trees', 'facades']) {
    if (!Number.isSafeInteger(row[field]) || row[field] < 0 || row[field] > 1_000_000) return
    result[field] = row[field]
  }
  if (typeof row.release === 'string' && /^20\d\d-\d\d-\d\d\.\d{1,3}$/.test(row.release))
    result.release = row.release
  return result
}

export function nativeExecutable() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return
  const file = process.env.BYWAY_GODOT || join(root, '.cache/godot/Godot.app/Contents/MacOS/Godot')
  if (!isAbsolute(file)) return
  try {
    accessSync(file, constants.X_OK)
    if (statSync(file).isFile()) return file
  } catch {}
}

function reject(code, message) {
  throw Object.assign(new Error(message), { statusCode: code })
}

function options(data) {
  const {
    from,
    to,
    hour = 16.45,
    damp = 0.8,
    weather = 'clear',
    camera = 'chase',
    start = 0,
    cycle = 0,
    quality = 6,
    metric,
  } = data || {}
  const place = (p) =>
    typeof p === 'string'
      ? p.trim() && p.length <= 180
      : p && valid(p.lat, -90, 90) && valid(p.lon, -180, 180)
  if (
    !place(from) ||
    !place(to) ||
    !valid(hour, 0, 24) ||
    !valid(cycle, 0, 720) ||
    ![0, 4, 5, 6].includes(quality) ||
    (metric !== undefined && typeof metric !== 'boolean') ||
    !valid(damp, 0, 1) ||
    !['clear', 'ice'].includes(weather) ||
    !valid(start, 0, Number.MAX_SAFE_INTEGER) ||
    !['driver', 'chase'].includes(camera) ||
    Object.keys(data).some(
      (k) =>
        ![
          'from',
          'to',
          'hour',
          'damp',
          'weather',
          'camera',
          'start',
          'cycle',
          'quality',
          'metric',
        ].includes(k),
    )
  )
    reject(400, 'Invalid native drive settings.')
  return { from, to, hour, damp, weather, camera, start, cycle, quality, metric }
}

// A process group per child also covers the exporter’s Vite subprocesses.
// Never send user-controlled arguments through a shell, or forward API keys.
function run(file, args, signal, onStatus, onConnect) {
  signal.throwIfAborted()
  const env = {}
  for (const key of [
    'HOME',
    'PATH',
    'TMPDIR',
    'LANG',
    'LC_ALL',
    'USER',
    ...(onStatus
      ? []
      : [
          'CHROME',
          'OVERPASS_URL',
          'ROUTING_USER_AGENT',
          'BYWAY_OVERTURE_RELEASE',
          'BYWAY_OVERTURE',
          'BYWAY_CANOPY',
          'BYWAY_STREETS_DIR',
        ]),
  ])
    if (process.env[key]) env[key] = process.env[key]
  const child = spawn(file, args, {
    cwd: root,
    env,
    detached: true,
    stdio: onConnect
      ? ['ignore', 'ignore', 'ignore', 'ipc']
      : ['ignore', onStatus ? 'pipe' : 'ignore', 'pipe'],
  })
  let timer,
    pending = '',
    diagnostic = ''
  child.stderr?.setEncoding('utf8').on('data', (s) => {
    diagnostic = (diagnostic + s).slice(-1200)
  })
  child.stdout?.setEncoding('utf8').on('data', (s) => {
    const lines = (pending + s).split('\n')
    pending = lines.pop().slice(-32768)
    for (const line of lines) {
      if (!line.startsWith('BYWAY_STATUS ')) continue
      try {
        onStatus(JSON.parse(line.slice(13)))
      } catch {}
    }
  })
  function terminate() {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
    const send = (sig) => {
      try {
        process.kill(-child.pid, sig)
      } catch {
        child.kill(sig)
      }
    }
    send('SIGTERM')
    timer = setTimeout(() => send('SIGKILL'), 1800)
    timer.unref()
  }
  signal.addEventListener('abort', terminate, { once: true })
  // A stalled network request in the exporter must not strand the player.
  const watchdog = onStatus || onConnect ? null : setTimeout(terminate, 180000)
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    // The IPC worker has no output pipes to drain. Node 22 may omit
    // 'close' when its channel disconnects before the child exits.
    child.once(onConnect ? 'exit' : 'close', (code) => {
      if (code === 0 || signal.aborted) resolve()
      else {
        console.error('Byway native child stopped', code, onStatus ? diagnostic.trim() : '')
        reject(new Error(onStatus ? driverError : failed))
      }
    })
    onConnect?.(child)
  }).finally(() => {
    clearTimeout(timer)
    clearTimeout(watchdog)
    signal.removeEventListener('abort', terminate)
  })
}

async function sectionProducer(dir, route, start, hour, signal) {
  const routeFile = join(dir, 'route.json')
  await writeFile(routeFile, JSON.stringify(route), { signal })
  const cache = sectionCache(root, route)
  const coverage = new Map()
  const command = (out, offset, length) => [
    join(root, 'scripts/native-scene.mjs'),
    '--route-file',
    routeFile,
    '--out',
    out,
    '--start',
    String(offset),
    '--length',
    String(length),
    '--speed',
    '12',
    '--fps',
    '30',
    '--hour',
    String(hour),
  ]
  // One exporter per drive, including cache misses on a preset. Keep its
  // map, horizon, texture and browser caches warm between road sections.
  const worker = routeWorker({
    signal,
    launch: (lifetime, connect) =>
      run(process.execPath, [...command(dir, start, lengthM), '--session'], lifetime, null, connect),
  })
  async function prepare(n) {
    const out = join(dir, String(n))
    const offset = start + n * lengthM
    const length = Math.min(lengthM, route.distance - offset)
    const settings = { offset, length, speed: 12, fps: 30, hour }
    const result = await cache(settings, out, signal, async () => {
      if (await worker.prepare(n)) return
      // The old exporter is stopped. Remove any partial writes before
      // retrying so READY can never refer to mixed section contents.
      await rm(out, { recursive: true, force: true })
      await run(process.execPath, command(out, offset, length), signal)
    })
    signal.throwIfAborted()
    for (const file of ['scene.bin', 'scene.json']) {
      const data = await stat(join(out, file))
      if (!data.isFile() || !data.size) throw new Error(failed)
    }
    signal.throwIfAborted()
    if (!route.preset && !route.episode) {
      const scene = JSON.parse(await readFile(join(out, 'scene.json'), { signal, encoding: 'utf8' }))
      // Retain the current report even when the exporter is far ahead.
      coverage.delete(n - sectionCount - 2)
      coverage.set(n, nativeScenery(scene.scenery))
    }
    await writeFile(join(out, 'READY'), '', { signal })
    return result
  }
  return { prepare, scenery: (index) => coverage.get(index), close: () => worker.close() }
}

export function sectionLead(rate) {
  return Math.min(sectionCount, Math.max(4, Math.ceil(rate * 4)))
}

export async function prewarmNative({
  preset = 'sf-oakland',
  hour = 16.45,
  sections = 6,
  signal = new AbortController().signal,
} = {}) {
  if (
    !/^(sf-oakland|sf-monterey|seattle-rainier|seattle-snoqualmie)(-reverse)?$/.test(preset) ||
    !valid(hour, 0, 24) ||
    !Number.isInteger(sections) ||
    !valid(sections, 1, sectionCount)
  )
    throw Error('Choose a preset, an hour from 0 to 24, and one to twelve sections.')
  signal.throwIfAborted()
  const { from, to } = JSON.parse(
    await readFile(join(root, 'data/routes/' + preset + '.json'), { encoding: 'utf8', signal }),
  )
  const route = await routeBetween(from, to)
  if (!route.preset) throw Error('Only bundled drives can be prepared in advance.')
  const dir = await mkdtemp(join(tmpdir(), 'byway-prewarm-'))
  let producer
  try {
    producer = await sectionProducer(dir, route, 0, hour, signal)
    for (let n = 0; n < sections && n * lengthM < route.distance; n++) {
      console.log('Preparing', preset, n * lengthM + '–' + (n + 1) * lengthM + ' m')
      const result = await producer.prepare(n)
      if (result === 'uncached') throw Error('Could not cache this section. Check available disk space.')
      console.log(result === 'hit' ? 'Already cached' : 'Cached')
    }
  } finally {
    await producer?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}

async function drive(job, config, executable) {
  const { controller, status } = job
  const { signal } = controller
  const { from, to, hour, camera, damp, start } = config
  let dir,
    producer,
    player,
    route,
    index = 0,
    published = -1,
    removed = -1
  let failure = 'Could not find a drivable route between these places.'
  try {
    // Route resolution can outlive a cancelled start. A late reply must
    // never create files or launch a window belonging to a newer session.
    route = await Promise.race([
      job.plannedRoute ?? routeBetween(from, to),
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
    ])
    signal.throwIfAborted()
    if (!(Number.isFinite(route.distance) && start < route.distance)) {
      failure = 'The starting distance is outside the route.'
      throw new Error(failure)
    }
    failure = 'Could not prepare this drive. Check Chrome, the map connection and available disk space.'
    dir = await mkdtemp(join(tmpdir(), 'byway-drive-'))
    producer = await sectionProducer(dir, route, start, hour, signal)
    async function exportScene(n) {
      await producer.prepare(n)
      published = n
      status.preparedM = Math.min(route.distance, start + (published + 1) * lengthM)
      if (start + (n + 1) * lengthM >= route.distance) await producer.close()
    }
    await exportScene(0)
    job.badgeFile = join(dir, 'roadlore.json')
    publishBadge(job)
    function progress(row) {
      if (
        signal.aborted ||
        status.state === 'error' ||
        status.state === 'done' ||
        !['driving', 'buffering', 'done', 'error'].includes(row?.state)
      )
        return
      if (Number.isSafeInteger(row.index) && row.index >= 0 && row.index <= published) index = row.index
      status.scenery = producer.scenery(index)
      if (valid(row.distanceM, start, route.distance + 0.01))
        status.distanceM = Math.min(row.distanceM, route.distance)
      if (valid(row.rate, 0.25, 3)) status.rate = row.rate
      if (Number.isSafeInteger(row.rateSerial) && row.rateSerial >= 0) status.rateSerial = row.rateSerial
      if (Number.isSafeInteger(row.seekSerial) && row.seekSerial >= 0) status.seekSerial = row.seekSerial
      status.sights = Array.isArray(row.sights)
        ? row.sights.slice(0, 6).map(nativeSight).filter(Boolean)
        : []
      if (Number.isSafeInteger(row.askSerial) && row.askSerial > status.askSerial) {
        status.askSerial = row.askSerial
        status.askedAt = valid(row.askedAt, start, route.distance) ? row.askedAt : status.distanceM
        status.askedSeek = Number.isSafeInteger(row.askedSeek) ? row.askedSeek : status.seekSerial
        status.askedSight = nativeSight(row.askedSight)
      }
      if (typeof row.paused === 'boolean') status.paused = row.paused
      status.state = row.state
      if (row.state === 'error') status.message = driverError
    }
    failure = driverError
    const height = { 6: 1080, 5: 900, 4: 810, 0: 720 }[config.quality]
    player = run(
      executable,
      [
        '--path',
        join(root, 'native'),
        '--rendering-driver',
        'metal',
        '--audio-driver',
        'Dummy',
        '--',
        '--scene=' + join(dir, '0'),
        '--stream=' + dir,
        '--hour=' + hour,
        '--cycle=' + config.cycle,
        '--width=' + (height * 16) / 9,
        '--height=' + height,
        ...(config.metric === undefined ? [] : ['--units=' + (config.metric ? 'km' : 'mi')]),
        ...(config.quality === 0 ? ['--fast'] : []),
        '--camera=' + camera,
        '--damp=' + damp,
        ...(config.weather === 'ice' ? ['--weather=ice'] : []),
      ],
      signal,
      progress,
    )
      .then(
        () => {
          if (!signal.aborted && status.state !== 'error') status.state = 'done'
        },
        () => {
          if (!signal.aborted) Object.assign(status, { state: 'error', message: driverError })
        },
      )
      .finally(() => controller.abort())
    failure = failed
    while (!signal.aborted) {
      // A 3× driver can consume a straight 300 m stretch in 8.3 seconds.
      // Keep disk ahead of the renderer. Only two future scenes enter RAM.
      const lookahead = sectionLead(
        job.rateCommand?.rateSerial > status.rateSerial ? job.rateCommand.rate : status.rate,
      )
      while (removed + 1 < index - 1) {
        await rm(join(dir, String(removed + 1)), { recursive: true, force: true })
        removed++
      }
      if (published < index + lookahead && start + (published + 1) * lengthM < route.distance)
        await exportScene(published + 1)
      else await wait(150, null, { signal })
    }
  } catch {
    if (!signal.aborted) {
      // A distant failure must not erase the kilometers already ready.
      // Godot reports it once it actually reaches the unavailable section.
      const marked =
        player &&
        (await writeFile(join(dir, 'error.txt'), failure).then(
          () => true,
          () => false,
        ))
      if (marked) await player
      else Object.assign(status, { state: 'error', message: failure })
    }
  } finally {
    controller.abort()
    await Promise.all([player, producer?.close()])
    if (dir)
      await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() =>
        console.warn('Could not remove native drive cache.'),
      )
    job.finished = true
  }
}

export function nativeSession() {
  let session
  function lookup(data) {
    if (!session || data?.id !== session.id) reject(404, 'Native drive not found.')
    return session
  }
  async function close() {
    if (!session || session.finished) return
    if (session.status.state !== 'error') session.status.state = 'done'
    session.controller.abort()
    await session.done
  }
  return {
    get available() {
      return !!nativeExecutable()
    },
    start(data, plannedRoute) {
      const config = options(data)
      const exe = nativeExecutable()
      if (!exe) reject(503, 'Native Metal playback is unavailable on this machine.')
      if (session && !session.finished)
        reject(409, 'End the current native drive before starting another.')
      session = {
        plannedRoute,
        id: randomUUID(),
        speaker: '',
        displayed: '',
        controller: new AbortController(),
        status: {
          state: 'preparing',
          distanceM: config.start,
          paused: false,
          rate: 1,
          rateSerial: 0,
          sights: [],
          askSerial: 0,
          askedSight: null,
        },
      }
      session.done = drive(session, config, exe)
      return { id: session.id }
    },
    status(data) {
      const job = lookup(data)
      if (Object.hasOwn(data, 'answerTitle') && data.answerTitle !== null && !label(data.answerTitle))
        reject(400, 'Invalid RoadLore answer title.')
      if (Object.hasOwn(data, 'area')) {
        const a = data.area
        job.area =
          a && label(a.title, 100) && label(a.stats, 130) && label(a.nearby, 120) && label(a.source, 110)
            ? { title: a.title, stats: a.stats, nearby: a.nearby, source: a.source }
            : undefined
      }
      if (Object.hasOwn(data, 'speaker')) {
        const name = data.speaker === null ? '' : speakers.get(data.speaker)
        if (name === undefined) reject(400, 'Unknown RoadLore speaker.')
        job.speaker = name
      }
      if (data.welcome && data.welcome.seekSerial === (job.status.seekSerial ?? 0)) {
        const { kind, name, country, seekSerial } = data.welcome
        // A stale label (for example after a catalog update) must never
        // stop the drive or interrupt rate and seek commands.
        let validWelcome
        try {
          validWelcome = label(name) && welcomeKey(data.welcome)
        } catch (error) {
          if (error.statusCode !== 400) throw error
        }
        if (validWelcome)
          job.welcome = {
            kind,
            name,
            country,
            art: celebration(data.welcome),
            seekSerial,
            serial: (job.welcome?.serial ?? 0) + 1,
          }
      }
      if (Object.hasOwn(data, 'setRate')) {
        if (!valid(data.setRate, 0.25, 3) || !Number.isInteger(data.setRate * 4))
          reject(400, 'Invalid playback speed.')
        job.rateCommand = { rateSerial: (job.rateCommand?.rateSerial ?? 0) + 1, rate: data.setRate }
      }
      if (Object.hasOwn(data, 'answerTitle')) job.answerTitle = data.answerTitle?.trim() || ''
      publishBadge(job)
      return { ...job.status, requestedRateSerial: job.rateCommand?.rateSerial ?? 0 }
    },
    async stop(data) {
      const job = lookup(data)
      await close()
      return { ...job.status }
    },
    close,
  }
}
