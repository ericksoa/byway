import { randomUUID } from 'node:crypto'
import { cast, createEnsemble } from './ensemble.mjs'

const members = Object.keys(cast)
const pendingMs = 10 * 60_000
const activeMs = 90 * 60_000
const fail = (statusCode, message) => Object.assign(Error(message), { statusCode })

// Short samples come from the catalog, never a browser-supplied target.
// Keep URLs (which can contain private voice IDs) on the server.
function sampleUrl(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return
  if (
    url.hostname === 'elevenlabs.io' ||
    url.hostname.endsWith('.elevenlabs.io') ||
    (url.hostname === 'storage.googleapis.com' && url.pathname.startsWith('/eleven-public-prod/'))
  )
    return url.href
}

const preferred = {
  deez: ['george', 'callum', 'roger'],
  amanda: ['talia', 'sarah', 'laura'],
  harold: ['adam', 'wyatt', 'bill'],
  guest_peacock: ['chris', 'baxter', 'charlie'],
}

function suggest(voices) {
  const choices = {}
  const used = new Set()
  for (const speaker of members) {
    const gender = speaker === 'amanda' ? 'female' : 'male'
    const score = (v, i) => {
      const rank = preferred[speaker].indexOf(v.name.split(/[\s–—-]/, 1)[0].toLowerCase())
      return (used.has(i) ? -20 : 0) + (v.gender === gender ? 1 : 0) + (rank < 0 ? 0 : 10 - rank)
    }
    const best = voices.reduce((pick, v, i) => (score(v, i) > score(voices[pick], pick) ? i : pick), 0)
    choices[speaker] = best
    used.add(best)
  }
  return choices
}

async function catalog(apiKey, request, signal) {
  const url = new URL('https://api.elevenlabs.io/v2/voices?page_size=100')
  const seen = new Map()
  const timeout = AbortSignal.timeout(15_000)
  const stop = signal ? AbortSignal.any([signal, timeout]) : timeout
  for (let page = 0; page < 5; page++) {
    let response, data
    try {
      response = await request(url.href, {
        headers: { 'xi-api-key': apiKey },
        redirect: 'error',
        signal: stop,
      })
      if (response.ok) data = await response.json()
      else await response.body?.cancel()
    } catch {
      // Network errors, abort reasons and provider details can echo key material.
    }
    if (response?.status === 401 || response?.status === 403)
      throw fail(401, 'Check your ElevenLabs key and enable Voices read access and Text to Speech.')
    if (response?.status === 429)
      throw fail(429, 'ElevenLabs is busy. Try connecting again in a moment.')
    if (!Array.isArray(data?.voices) || stop.aborted)
      throw fail(502, 'Couldn’t load your ElevenLabs voices. Try again.')
    for (const v of data.voices.slice(0, 100)) {
      const id = v?.voice_id
      if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id) || seen.has(id)) continue
      const name = typeof v.name === 'string' ? v.name.trim() : ''
      if (!name || name.includes(apiKey) || name.includes(id) || /[\p{Cc}\p{Cf}]/u.test(name)) continue
      seen.set(id, {
        id,
        name: name.slice(0, 100),
        gender: v.labels?.gender,
        preview: sampleUrl(v.preview_url),
      })
    }
    if (!data.has_more || typeof data.next_page_token !== 'string' || !data.next_page_token) break
    url.searchParams.set('next_page_token', data.next_page_token)
  }
  if (!seen.size) throw fail(422, 'Add voices to My Voices in ElevenLabs, then reconnect.')
  return [...seen.values()]
}

// now is injectable for deterministic expiration tests. Timers also remove
// credentials when the user closes the tab without explicitly disconnecting.
export function createCasting({ stock, request = fetch, now = Date.now } = {}) {
  const sessions = new Map()
  function drop(token) {
    const entry = sessions.get(token)
    if (!entry) return false
    clearTimeout(entry.timer)
    return sessions.delete(token)
  }
  function keep(token, entry) {
    clearTimeout(entry.timer)
    const ttl = entry.ensemble ? activeMs : pendingMs
    entry.expires = now() + ttl
    entry.timer = setTimeout(() => drop(token), ttl)
    entry.timer.unref()
    sessions.delete(token)
    sessions.set(token, entry)
  }
  function lookup(token) {
    const entry = sessions.get(token)
    if (entry && entry.expires <= now()) {
      drop(token)
      return
    }
    return entry
  }
  function required(token) {
    const entry = lookup(token)
    if (!entry) throw fail(410, 'This cast session expired. Connect ElevenLabs again.')
    return entry
  }
  return {
    async connect(apiKey, signal) {
      if (typeof apiKey !== 'string' || !/^[\x21-\x7E]{1,512}$/.test(apiKey.trim()))
        throw fail(400, 'Enter your ElevenLabs API key.')
      const key = apiKey.trim()
      const voices = await catalog(key, request, signal)
      if (sessions.size >= 12) drop(sessions.keys().next().value)
      const token = randomUUID()
      keep(token, { key, voices })
      return {
        token,
        voices: voices.map((v) => ({ name: v.name, preview: !!v.preview })),
        choices: suggest(voices),
      }
    },
    apply(token, choices) {
      const entry = required(token)
      if (
        !choices ||
        typeof choices !== 'object' ||
        Array.isArray(choices) ||
        Object.keys(choices).length !== members.length ||
        !members.every(
          (m) => Object.hasOwn(choices, m) && Number.isInteger(choices[m]) && entry.voices[choices[m]],
        )
      )
        throw fail(400, 'Choose an available voice for each character.')
      const env = { ELEVENLABS_API_KEY: entry.key }
      for (const m of members)
        env['ELEVENLABS_VOICE_ID_' + m.toUpperCase()] = entry.voices[choices[m]].id
      entry.ensemble = createEnsemble({ stock, request, env, recast: true })
      keep(token, entry)
      return { choices: { ...choices } }
    },
    get(token) {
      const entry = lookup(token)
      if (!entry?.ensemble) return
      keep(token, entry)
      return entry.ensemble
    },
    async preview(token, index, signal) {
      const entry = required(token)
      const url = Number.isInteger(index) && entry.voices[index]?.preview
      if (!url) throw fail(404, 'No sample is available for this voice.')
      const timeout = AbortSignal.timeout(10_000)
      const maxBytes = 3 * 1024 * 1024
      try {
        const response = await request(url, {
          redirect: 'error',
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        })
        if (
          !response.ok ||
          !/^audio\/(mpeg|mp3)\b/i.test(response.headers.get('content-type')) ||
          Number(response.headers.get('content-length')) > maxBytes
        ) {
          await response.body?.cancel()
          throw Error()
        }
        let size = 0
        const chunks = []
        for await (const chunk of response.body) {
          size += chunk.length
          if (size > maxBytes) throw Error()
          chunks.push(chunk)
        }
        if (size) return Buffer.concat(chunks)
      } catch {
        // Keep the upstream URL and any signed query string private.
      }
      throw fail(502, 'Sample unavailable. You can still choose this voice.')
    },
    drop,
  }
}
