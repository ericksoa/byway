// Local Kokoro synthesis with the same American English voice as the bundled
// MP3s. Setup downloads four versioned files. Guide text stays on this machine.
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

// Serial inference avoids competing for CPU with the renderer. A seek can
// discard a waiting job before it reaches ONNX, even during first setup.
let queue = Promise.resolve()
export function synthesize(text, active = () => true, voice = 'am_michael') {
  const result = queue.then(async () => {
    const model = await engine()
    if (!active()) throw Error('Chapter changed.')
    const clip = await model.generate(text, { voice, speed: 0.97 })
    // Bring the raw waveform near the loudness of the prerecorded guide,
    // with a soft ceiling to avoid clipping louder words.
    let energy = 0
    for (const v of clip.audio) energy += v * v
    if (!(energy > 0)) throw Error('Silent voice output.')
    const gain = Math.min(2.5, 0.12 / Math.sqrt(energy / clip.audio.length))
    for (let i = 0; i < clip.audio.length; i++)
      clip.audio[i] = 0.91 * Math.tanh((clip.audio[i] * gain) / 0.91)
    return Buffer.from(clip.toWav())
  })
  queue = result.catch(() => {})
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await engine()
  console.log('Local Kokoro am_michael narration is ready.')
}
