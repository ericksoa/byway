import { welcomeScript } from './welcome.mjs'
// Byway's RoadLore cast. Voice IDs are installation settings, never sent to clients.
// Flash settings and gain follow the same speaker keys used by RoadLore.
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createVoiceService } from './voice.mjs'
import cast from '../data/cast.json' with { type: 'json' }
import scripts from '../data/crew.json' with { type: 'json' }

import interludes from '../data/interludes.json' with { type: 'json' }
import sights from '../data/sights.json' with { type: 'json' }
export const unclear = {
  speaker: 'amanda',
  text: 'I can’t make out a particular landmark from this angle. Try pointing the camera at it, or ask me about a place by name.',
}
export const missing = {
  speaker: 'harold',
  text: 'I don’t have a reliable answer for that one, friend. I can tell you what the map says, or we can keep going.',
}
export { cast, scripts, interludes }
export const castModel = 'eleven_flash_v2_5'
export const castPath = (speaker, text) =>
  '/crew/' +
  speaker +
  '-' +
  createHash('sha256')
    .update(JSON.stringify([speaker, castModel, cast[speaker].settings, text]))
    .digest('hex')
    .slice(0, 24) +
  '.mp3'

export function createEnsemble({ env = process.env, request, cache, stock, recast = false } = {}) {
  // The launcher can clear its temporary environment once the services own
  // their credentials. Capability must stay consistent with those services.
  const online = Boolean(env.ELEVENLABS_API_KEY)
  const services = new Map()
  for (const [speaker, actor] of Object.entries(cast)) {
    const voice = env['ELEVENLABS_VOICE_ID_' + speaker.toUpperCase()]
    if (!voice) continue
    services.set(
      speaker,
      createVoiceService({
        apiKey: env.ELEVENLABS_API_KEY,
        voice,
        model: castModel,
        settings: actor.settings,
        cacheOnly: !online,
        cache,
        request,
      }),
    )
  }
  const live = online && services.size === Object.keys(cast).length
  function authorize(line, options) {
    const { speaker, text } = line
    if (!Object.hasOwn(cast, speaker) || !text?.trim() || text.length > 1200)
      throw Error('Invalid character line.')
    const { name, short, gain } = cast[speaker]
    const recording = castPath(speaker, text)
    const row = { speaker, name, short, gain, text }
    // Only a listener who explicitly recast the crew opts into fresh takes
    // of bundled dialogue. Keep the free recording for a muted reply.
    if ((!recast || !live || options?.live === false) && existsSync('public' + recording))
      return { ...row, audio: recording }
    const service = services.get(speaker)
    const script = { text: line.spoken || text }
    const clip = service?.authorize(script)
    const voice = clip?.voice
    const canPlay =
      voice &&
      ((live && options?.live !== false) || existsSync((cache || '.cache') + '/' + voice + '.mp3'))
    return {
      ...row,
      voice: canPlay ? voice : undefined,
      localVoice: stock?.authorize(script, speaker).localVoice,
    }
  }
  async function render(speaker, id, active) {
    if (!services.has(speaker)) throw Error('Voice unavailable.')
    return services.get(speaker).render(id, active)
  }
  return {
    authorize,
    render,
    services,
    live,
  }
}

export const introductions = {
  deez: 'Deez Nuts. Same spelling as the reservation. I brought snacks.',
  guest_peacock: 'Chris Peacock, my friend. I teach ballroom dancing in Queens.',
  amanda: 'Amanda Hugginkiss. I used to plan weddings. Now I paint landscapes.',
  harold: 'Harold Paratestes. It’s Greek, friend.',
}
const union = 'Union Square and Powell Street'
export function conversation(title, opening = false) {
  const script = scripts[title]
  if (!Array.isArray(script)) return []
  if (opening && title === union) return script
  if (opening)
    return script.flatMap((line, i) =>
      i < 4 ? [{ speaker: line.speaker, text: introductions[line.speaker], intro: true }, line] : [line],
    )
  return script
    .filter((line) => line.speaker !== 'guest_peacock')
    .map((line) => {
      if (title !== union) return line
      const text = line.text
        .replace(/^(I’m Deez Nuts|Amanda Hugginkiss|Harold Paratestes)\. /, '')
        .replace(/ Chris Peacock\?$/, '')
      return { ...line, text }
    })
}

export function linesToRecord() {
  return [
    ...new Map(
      Object.keys(scripts)
        .flatMap((title) => [...conversation(title, true), ...conversation(title, false)])
        .concat(
          interludes,
          Object.values(sights).flatMap((site) => site.answers),
          welcomeScript({ country: 'MX', region: 'MX-BCN', kind: 'country' }),
          welcomeScript({ country: 'US', region: 'US-OR', kind: 'state' }),
          welcomeScript({ country: 'US', region: 'US-CA', kind: 'city', name: 'Oakland' }),
          unclear,
          missing,
        )
        .map((line) => [castPath(line.speaker, line.text), line]),
    ).values(),
  ]
}
