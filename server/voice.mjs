import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { synthesize, storeFile } from './voice-model.mjs'

const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' })
// Short phrases allow playback to begin as soon as the first phrase is ready.
// Keep ample headroom under Kokoro's 512-token phoneme limit.
export function phrases(text) {
  const result = []
  for (const item of segmenter.segment(text)) {
    let part = item.segment.trim()
    while (part.length > 154) {
      const window = part.slice(0, 150)
      const comma = window.lastIndexOf(', ')
      const end = comma > 52 ? comma + 1 : window.lastIndexOf(' ')
      const cut = end > 0 ? end : 150
      result.push(part.slice(0, cut))
      part = part.slice(cut).trimStart()
    }
    if (part) result.push(part)
  }
  return result
}

// The caller receives only opaque IDs for server-issued chapters. Neither
// local nor paid synthesis accepts arbitrary text from the browser.
export function createVoiceService({
  apiKey,
  voice,
  cache = '.cache',
  local = synthesize,
  request = fetch,
} = {}) {
  const enabled = !!(apiKey && voice)
  const allowed = new Map()
  const inFlight = new Map()

  function permit(text, paid) {
    const generator = paid ? voice : 'kokoro-v1-q8/am_michael/0.97'
    const id = createHash('sha256')
      .update(generator + '\0' + text)
      .digest('hex')
    if (allowed.size >= 2000) allowed.delete(allowed.keys().next().value)
    allowed.set(id, { text, paid })
    return id
  }

  function authorize(chapter) {
    return {
      ...chapter,
      localVoice: phrases(chapter.text).map((text) => permit(text, false)),
      ...(enabled ? { voice: permit(chapter.text, true) } : {}),
    }
  }

  async function eleven(text) {
    const upstream = await request(
      'https://api.elevenlabs.io/v1/text-to-speech/' +
        encodeURIComponent(voice) +
        '?output_format=mp3_44100_128',
      {
        method: 'POST',
        headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' }),
        signal: AbortSignal.timeout(30000),
      },
    )
    if (!upstream.ok) throw Error('ElevenLabs unavailable.')
    return Buffer.from(await upstream.arrayBuffer())
  }

  async function render(id, active = () => true) {
    const spec = allowed.get(id)
    if (!spec) throw Error('This chapter is no longer available.')
    const { text, paid } = spec
    const mime = paid ? 'audio/mpeg' : 'audio/wav'
    const path = join(cache, id + (paid ? '.mp3' : '.wav'))
    // A user may replay just as an abandoned request is still finishing.
    // Keep the shared job alive if any listener still needs the result.
    let job = inFlight.get(id)
    if (!job) {
      const listeners = new Set()
      const needed = () => [...listeners].some((isActive) => isActive())
      const pending = (async () => {
        let bytes = await readFile(path).catch(() => null)
        if (!bytes) {
          if (!needed()) throw Error('Chapter changed.')
          bytes = paid ? await eleven(text) : await local(text, needed)
          if (!bytes?.length) throw Error('Empty audio.')
          await storeFile(path, bytes)
        }
        return { mime, bytes }
      })().finally(() => inFlight.delete(id))
      job = { pending, listeners }
      inFlight.set(id, job)
    }
    job.listeners.add(active)
    return job.pending
  }
  return { authorize, render, enabled }
}
