import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createVoiceService, phrases } from './voice.mjs'
import { DriveAudio } from '../src/audio.js'

test('custom narration stays local and caches short phrases independently of paid voices', async (t) => {
  const cache = await mkdtemp(join(tmpdir(), 'byway-voice-test-'))
  t.after(() => rm(cache, { recursive: true, force: true }))
  const text =
    'Seattle has a waterfront market. ' +
    'The Bay Bridge spans two sections of the bay, '.repeat(6) +
    'joined by an island.'
  const parts = phrases(text)
  assert.equal(parts.join(' '), text)
  assert.ok(parts.length > 2 && parts.every((part) => part.length <= 154))
  const local = t.mock.fn(async (phrase) => Buffer.from(phrase))
  const request = t.mock.fn(async () => new Response('simulated provider response'))
  const guide = createVoiceService({ cache, local, request })
  const { localVoice, voice } = guide.authorize({ text })
  assert.equal(voice, undefined)
  assert.equal(localVoice.length, parts.length)
  await assert.rejects(guide.render('arbitrary text'))
  await Promise.all([guide.render(localVoice[0]), guide.render(localVoice[0])])
  const { bytes, mime } = await guide.render(localVoice[0])
  assert.equal(mime, 'audio/wav')
  assert.equal(bytes.toString(), parts[0])
  assert.equal(local.mock.callCount(), 1)
  assert.equal(request.mock.callCount(), 0)
  const paid = createVoiceService({
    cache,
    local,
    request,
    apiKey: 'sample-key',
    voice: 'authorized-voice',
  })
  const chapter = paid.authorize({ text })
  assert.ok(!JSON.stringify(chapter).includes('sample-key'))
  assert.equal((await paid.render(chapter.localVoice[0])).mime, 'audio/wav')
  assert.equal(local.mock.callCount(), 1)
  assert.equal((await paid.render(chapter.voice)).mime, 'audio/mpeg')
  assert.equal(request.mock.callCount(), 1)
})

function player() {
  const notices = [],
    starts = []
  const audio = new DriveAudio((text) => notices.push(text))
  audio.ctx = {
    currentTime: 0,
    decodeAudioData: async (data) => ({ duration: 5, label: Buffer.from(data).toString() }),
    createBufferSource: () => ({
      connect() {},
      disconnect() {},
      stop() {},
      start(_, offset) {
        starts.push([this.buffer.label, offset])
      },
    }),
  }
  audio.voiceGain = { gain: { value: 1 } }
  return { audio, notices, starts }
}
test('failed premium or bundled audio uses the local voice, then stops at the transcript on error', async (t) => {
  const { audio, notices, starts } = player()
  t.mock.method(globalThis, 'fetch', async (url, options) =>
    url === '/api/voice' && JSON.parse(options.body).id === 'local'
      ? new Response('local')
      : new Response(null, { status: 503 }),
  )
  await audio.read({ voice: 'paid', audio: 'missing.mp3', localVoice: ['local'] }, true)
  assert.match(notices[0], /ElevenLabs unavailable/)
  assert.deepEqual(starts, [['local', 0]])
  await audio.read({ localVoice: ['unavailable'] }, false)
  assert.equal(starts.length, 1)
  assert.match(notices.at(-1), /Open the chapter to read/)
})
test('pausing, muting and replacing a pending chapter never restart stale audio', async (t) => {
  let complete
  const delayed = new Promise((resolve) => {
    complete = resolve
  })
  t.mock.method(globalThis, 'fetch', (url) =>
    url === 'delayed' ? delayed : Promise.resolve(new Response(url)),
  )
  const { audio, notices, starts } = player()
  const old = audio.read({ audio: 'delayed' })
  await audio.read({ audio: 'new' })
  audio.ctx.currentTime = 1.5
  audio.pause(true)
  audio.mute(true)
  audio.pause(false)
  assert.equal(audio.voiceGain.gain.value, 0)
  complete(new Response('old'))
  await old
  assert.deepEqual(starts, [
    ['new', 0],
    ['new', 1.5],
  ])
  assert.deepEqual(notices, [])
})
