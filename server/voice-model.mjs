// Local Kokoro synthesis with the same American English voice as the bundled
// MP3s. Setup downloads four versioned files. Guide text stays on this machine.
import { fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile, rename, unlink } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const revision = '1939ad2a8e416c0acfeecc08a694d14ef25f2231'
const root = resolve('.cache/kokoro-v1')
const base = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/' + revision + '/'
const assets = {
  'config.json': 'df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f',
  'tokenizer_config.json': 'be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20',
  'tokenizer.json': '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34',
  'onnx/model_quantized.onnx': 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478',
}
const digest = (data) => createHash('sha256').update(data).digest('hex')

export async function storeFile(path, data) {
  const tmp = path + '.' + process.pid + '.part'
  await mkdir(dirname(path), { recursive: true })
  try {
    await writeFile(tmp, data, { mode: 0o600 })
    await rename(tmp, path)
  } finally {
    await unlink(tmp).catch(() => {})
  }
}

async function ensureAsset([name, expected]) {
  const path = resolve(root, name)
  const current = await readFile(path).catch(() => null)
  if (current && digest(current) === expected) return
  const response = await fetch(base + name, { signal: AbortSignal.timeout(150000) })
  if (!response.ok) throw Error('Kokoro download unavailable.')
  const bytes = Buffer.from(await response.arrayBuffer())
  if (digest(bytes) !== expected) throw Error('Kokoro download was incomplete or failed verification.')
  await storeFile(path, bytes)
}

async function load() {
  const [{ KokoroTTS, env }] = await Promise.all([
    import('kokoro-js'),
    Promise.all(Object.entries(assets).map(ensureAsset)),
  ])
  env.cacheDir = root
  return KokoroTTS.from_pretrained(root, { dtype: 'q8', device: 'cpu' })
}

let loading
function engine() {
  return (loading ??= load().catch((error) => {
    loading = null
    throw error
  }))
}

// Run ONNX and the waveform pass in a separate process. Native inference
// can hold a JS thread for several seconds and cannot respond to an abort
// message during that call. A process also isolates native-addon teardown.
async function generate(text, voice) {
  const model = await engine()
  const clip = await model.generate(text, { voice, speed: 0.97 })
  let energy = 0
  for (const v of clip.audio) energy += v * v
  if (!(energy > 0)) throw Error('Silent voice output.')
  const gain = Math.min(2.5, 0.12 / Math.sqrt(energy / clip.audio.length))
  for (let i = 0; i < clip.audio.length; i++)
    clip.audio[i] = 0.91 * Math.tanh((clip.audio[i] * gain) / 0.91)
  return Buffer.from(clip.toWav())
}

const changed = () => Error('Chapter changed.')
const failed = () => Error('Local narration unavailable.')

export function createSpeechQueue({ launch = fork, timeout = 180000, poll = 100 } = {}) {
  const pending = []
  let worker,
    running,
    timer,
    idle,
    serial = 0,
    retiring = false

  function terminate() {
    if (worker?.pid) worker.kill('SIGKILL')
  }
  function retire() {
    if (!worker || retiring) return
    retiring = true
    // Keep the exit listener live if a new CLI request arrives as an
    // idle model is being released.
    worker.ref()
    terminate()
  }
  function complete(error, bytes) {
    if (!running) return
    const current = running
    running = null
    clearTimeout(current.deadline)
    if (error) current.reject(error)
    else current.resolve(bytes)
  }
  function start() {
    const child = launch(new URL(import.meta.url), ['--synthesis-worker'], {
      // Keep provider credentials, launch arguments and private text out of
      // the environment, process command line and captured diagnostics.
      env: { LANG: 'C' },
      execArgv: [],
      serialization: 'advanced',
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    worker = child
    process.once('exit', terminate)
    function exited() {
      if (worker !== child) return
      process.off('exit', terminate)
      clearTimeout(idle)
      worker = null
      retiring = false
      complete(failed())
      pump()
    }
    child.once('exit', exited)
    child.on('error', () => {
      if (worker !== child) return
      if (!child.pid) exited()
      else retire()
    })
    child.once('disconnect', () => {
      if (worker === child) retire()
    })
    child.on('message', (message) => {
      if (worker !== child || retiring || !running || message?.id !== running.id) return
      if (!needed(running)) complete(changed())
      else if (Buffer.isBuffer(message.wav) && message.wav.length > 44) complete(null, message.wav)
      else complete(failed())
      pump()
    })
  }
  function needed(job) {
    try {
      return job.active()
    } catch {
      return false
    }
  }
  function cancel(error) {
    complete(error)
    // Never overlap a replacement model with a terminating process.
    retire()
  }
  function check() {
    for (let i = pending.length - 1; i >= 0; i--) {
      if (!needed(pending[i])) pending.splice(i, 1)[0].reject(changed())
    }
    if (running && !needed(running)) cancel(changed())
  }
  function pump() {
    if (running || retiring) return
    clearTimeout(idle)
    while (pending.length) {
      const job = pending.shift()
      if (!needed(job)) {
        job.reject(changed())
        continue
      }
      running = job
      try {
        if (!worker) start()
        worker.ref()
        worker.channel?.ref()
        job.deadline = setTimeout(() => cancel(Error('Local narration timed out.')), timeout)
        if (!timer) timer = setInterval(check, poll)
        worker.send({ id: job.id, text: job.text, voice: job.voice }, (err) => {
          if (err && running === job) cancel(failed())
        })
      } catch {
        cancel(failed())
        if (!worker) continue
      }
      return
    }
    clearInterval(timer)
    timer = null
    if (worker) {
      // Keep the model warm between sentences without keeping a CLI alive.
      worker.channel?.unref()
      worker.unref()
      idle = setTimeout(retire, 120000)
      idle.unref()
    }
  }
  return (text, active = () => true, voice = 'am_michael') =>
    new Promise((resolve, reject) => {
      pending.push({ id: ++serial, text, active, voice, resolve, reject })
      pump()
    })
}

export const synthesize = createSpeechQueue()

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--synthesis-worker' && process.send) {
    process.once('disconnect', () => process.exit(0))
    process.on('message', async ({ id, text, voice }) => {
      // Only one job is sent at a time. Discard provider and model error
      // details, which can include text, URLs and local file names.
      const wav = await generate(text, voice).catch(() => null)
      if (process.connected)
        process.send({ id, wav }, (err) => {
          if (err) process.exit(1)
        })
    })
  } else {
    await engine()
    console.log('Local Kokoro am_michael narration is ready.')
  }
}
