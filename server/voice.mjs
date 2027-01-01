import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { spokenText } from './spoken-location.mjs'
import { synthesize, storeFile } from './voice-model.mjs'

// The synthesized take is reusable on this computer when a temporary key
// expires. Include the entire sound profile in the cache identity.
const format = 'mp3_44100_128'
const voiceSettings = { stability: 0.5, similarity_boost: 0.8, speed: 0.95 }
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
  model = 'eleven_v4',
  settings = voiceSettings,
  cacheOnly = false,
  cache = '.cache',
  local = synthesize,
  request = fetch,
} = {}) {
  const enabled = !!(voice && (apiKey || cacheOnly))
  const profile = JSON.stringify([voice, model, format, settings])
  const allowed = new Map()
  const inFlight = new Map()

  function permit(text, paid, speaker = '') {
    const fallback =
      { amanda: 'af_heart', deez: 'bm_george', harold: 'am_onyx', guest_peacock: 'am_fenrir' }[
        speaker
      ] || 'am_michael'
    const generator = paid ? profile : 'kokoro-v1-q8/' + fallback + '/0.97'
    const id = createHash('sha256')
      .update(generator + '\0' + text)
      .digest('hex')
    if (allowed.size >= 2000) allowed.delete(allowed.keys().next().value)
    allowed.set(id, { text, paid, fallback })
    return id
  }

  function authorize(chapter, speaker) {
    const speech = spokenText(chapter.text)
    return {
      ...chapter,
      localVoice: phrases(speech).map((text) => permit(text, false, speaker)),
      ...(enabled ? { voice: permit(speech, true), configuredNarrator: true } : {}),
    }
  }

  async function eleven(text) {
    if (!apiKey) throw Error('This chapter is not cached.')
    const upstream = await request(
      'https://api.elevenlabs.io/v1/text-to-speech/' +
        encodeURIComponent(voice) +
        '?output_format=' +
        format,
      {
        method: 'POST',
        headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: model, voice_settings: settings }),
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
      },
    )
    if (!upstream.ok || upstream.headers.get('content-type')?.includes('json'))
      throw Error('ElevenLabs unavailable.')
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
          bytes = paid ? await eleven(text) : await local(text, needed, spec.fallback)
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
