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

test('premium voice replays offline, isolates new model settings, and stays silent on a miss', async (t) => {
  const cache = await mkdtemp(join(tmpdir(), 'byway-narrator-'))
  t.after(() => rm(cache, { recursive: true, force: true }))
  const text = 'A cable runs beneath the street.'
  const voice = 'private-speaker'
  const request = t.mock.fn(async (url, options) => {
    const body = JSON.parse(options.body)
    assert.equal(body.model_id, 'eleven_v4')
    assert.equal(body.voice_settings.speed, 0.95)
    assert.equal(body.text, text)
    assert.equal(options.redirect, 'error')
    return new Response('test audio', { headers: { 'Content-Type': 'audio/mpeg' } })
  })
  const live = createVoiceService({ voice, apiKey: 'fake', request, cache })
  const chapter = live.authorize({ text })
  assert.ok(!JSON.stringify(chapter).includes(voice))
  await live.render(chapter.voice)
  const offline = createVoiceService({ voice, cacheOnly: true, request, cache })
  assert.equal((await offline.render(offline.authorize({ text }).voice)).bytes.toString(), 'test audio')
  const other = createVoiceService({ voice, cacheOnly: true, model: 'other', request, cache })
  await assert.rejects(other.render(other.authorize({ text }).voice), /not cached/)
  assert.equal(request.mock.callCount(), 1)
  const { audio, notices, starts } = player()
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }))
  await audio.read({ ...chapter, audio: '/fallback.mp3' }, true)
  assert.equal(starts.length, 0)
  assert.match(notices[0], /ElevenLabs chapter unavailable/)
})

test('a trimmed drive at Union Square or Longmire plays the corresponding sourced guide', async () => {
  const { getStories } = await import('./stories.mjs')
  for (const [point, expected] of [
    [[-122.40743, 37.78748], 'Union Square and Powell Street'],
    [[-121.794476, 46.7649], 'Longmire'],
  ]) {
    const chapters = await getStories({
      topic: 'history',
      points: [
        { point, at: 0 },
        { point: [point[0] + 0.001, point[1]], at: 0.92 },
      ],
    })
    assert.equal(chapters[0].title, expected)
    assert.equal(chapters.length, 1)
    assert.ok(chapters[0].sources.length)
    assert.equal(chapters[0].at, 0)
  }
})
