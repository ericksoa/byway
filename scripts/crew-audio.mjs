// Explicit, metered offline build. Only lines from the public character scripts
// are eligible. The personal narrator is never used to produce public files.
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { castPath, createEnsemble, linesToRecord } from '../server/ensemble.mjs'

export async function record(env = process.env) {
  const missing = linesToRecord().filter((l) => !existsSync('public' + castPath(l.speaker, l.text)))
  console.log(
    'Missing character clips',
    missing.length,
    'characters',
    missing.reduce((n, l) => n + l.text.length, 0),
  )
  if (!missing.length) return
  const voices = new Set(missing.map((l) => env['ELEVENLABS_VOICE_ID_' + l.speaker.toUpperCase()]))
  if (
    !env.ELEVENLABS_API_KEY ||
    voices.has(undefined) ||
    voices.has('') ||
    voices.has(env.ELEVENLABS_VOICE_ID)
  ) {
    throw Error('Configure dedicated character voices and a valid ElevenLabs key.')
  }
  let cost = 0
  const ensemble = createEnsemble({
    env,
    request: async (url, options) => {
      const response = await fetch(url, options)
      cost += Number(response.headers.get('character-cost') || 0)
      if (!response.ok) throw Error('ElevenLabs returned status ' + response.status)
      return response
    },
  })
  await mkdir('public/crew', { recursive: true })
  for (const [i, { speaker, text }] of missing.entries()) {
    const service = ensemble.services.get(speaker)
    const { bytes } = await service.render(service.authorize({ text }).voice)
    if (
      bytes.length < 2000 ||
      !(bytes.slice(0, 3).toString() === 'ID3' || (bytes[0] === 255 && (bytes[1] & 224) === 224))
    )
      throw Error('Invalid MP3')
    await writeFile('public' + castPath(speaker, text), bytes, { flag: 'wx' })
    if ((i + 1) % 8 === 0 || i === missing.length - 1)
      console.log(i + 1, 'of', missing.length, 'reported credits', cost)
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  if (existsSync('.env')) process.loadEnvFile('.env')
  await record()
}
