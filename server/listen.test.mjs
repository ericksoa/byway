import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { Readable } from 'node:stream'
import { listeningAvailable, transcribeRequest } from './listen.mjs'
import { maxSamples, questionWav, sampleRate } from '../src/question-audio.js'
import { startListening } from '../src/microphone.js'

function request(bytes, length = bytes.length, type = 'audio/wav') {
  const req = Readable.from([bytes.subarray(0, 35), bytes.subarray(35)])
  req.headers = { 'content-length': String(length), 'content-type': type }
  return req
}

test('only the bounded mono PCM format reaches the offline decoder', async () => {
  const wav = Buffer.from(questionWav(Int16Array.of(-32768, 32767)))
  assert.equal(wav.length, 32044)
  assert.equal(wav.readUInt32LE(24), 16000)
  assert.equal(wav.readInt16LE(44), -32768)
  assert.equal(wav.readInt16LE(46), 32767)
  assert.equal(wav.readInt16LE(48), 0)
  assert.throws(() => questionWav(new Int16Array(maxSamples + 1)))
  await assert.rejects(transcribeRequest(request(wav, wav.length, 'text/plain')), { statusCode: 415 })
  await assert.rejects(transcribeRequest(request(wav, 480046)), { statusCode: 413 })
  await assert.rejects(transcribeRequest(request(wav, wav.length + 2)), { statusCode: 400 })
  await assert.rejects(transcribeRequest(request(Buffer.concat([wav, wav]), wav.length)), {
    statusCode: 413,
  })
  for (const offset of [0, 4, 8, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const malformed = Buffer.from(wav)
    malformed[offset] ^= 2
    await assert.rejects(transcribeRequest(request(malformed)), { statusCode: 400 })
  }
})

test('silence is discarded and a second upload is never queued', async () => {
  const silence = questionWav(new Int16Array(maxSamples))
  const first = transcribeRequest(request(silence))
  await assert.rejects(transcribeRequest(request(silence)), { statusCode: 429 })
  await assert.rejects(first, { statusCode: 422 })
  await assert.rejects(transcribeRequest(request(silence)), { statusCode: 422 })
})

test('the audio thread stops on a pause, a manual stop or 15 seconds of input', async (t) => {
  let Recorder
  const frames = []
  globalThis.sampleRate = sampleRate
  globalThis.AudioWorkletProcessor = class {
    port = { postMessage: (pcm) => frames.push(pcm.length) }
  }
  globalThis.registerProcessor = (_, ctor) => (Recorder = ctor)
  t.after(() => {
    delete globalThis.sampleRate
    delete globalThis.AudioWorkletProcessor
    delete globalThis.registerProcessor
  })
  await import('../src/microphone-processor.js')
  const make = () => new Recorder({ processorOptions: { maxSamples } })
  const speech = [[new Float32Array(1600).fill(0.1)]]
  const auto = make()
  assert.ok(auto.process(speech))
  assert.equal(auto.process([[new Float32Array(sampleRate)]]), false)
  const manual = make()
  manual.process(speech)
  manual.port.onmessage()
  assert.equal(manual.process(speech), false)
  assert.equal(make().process([[new Float32Array(maxSamples + 128).fill(0.1)]]), false)
  assert.equal(make().process([[new Float32Array(maxSamples)]]), false)
  assert.deepEqual(frames, [sampleRate + 1600, 1600, maxSamples, 0])
})

test('an abort while requesting permission discards even a late microphone grant', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  t.after(() => {
    Object.defineProperty(globalThis, 'navigator', original)
    delete globalThis.window
    delete globalThis.AudioContext
  })
  const permission = Promise.withResolvers()
  const getUserMedia = t.mock.fn(() => permission.promise)
  const stop = t.mock.fn()
  const navigator = { mediaDevices: { getUserMedia }, userActivation: { isActive: false } }
  Object.defineProperty(globalThis, 'navigator', { value: navigator, configurable: true })
  globalThis.AudioContext = class {
    audioWorklet = { addModule: async () => {} }
    async resume() {}
    async close() {}
  }
  globalThis.window = Object.assign(new EventTarget(), { AudioContext, AudioWorkletNode: class {} })
  await assert.rejects(startListening().result, /Tap the microphone/)
  assert.equal(getUserMedia.mock.callCount(), 0)
  navigator.userActivation.isActive = true
  const controller = new AbortController()
  const states = []
  const { result } = startListening({ signal: controller.signal, onState: (s) => states.push(s) })
  assert.equal(getUserMedia.mock.callCount(), 1)
  controller.abort()
  await assert.rejects(result, { name: 'AbortError' })
  permission.resolve({ getTracks: () => [{ stop }] })
  await permission.promise
  assert.equal(stop.mock.callCount(), 1)
  assert.deepEqual(states, ['requesting'])
})

test('local Whisper transcribes a bundled guide without the microphone', async (t) => {
  const ffmpeg = '/opt/homebrew/bin/ffmpeg'
  if (!listeningAvailable() || !existsSync(ffmpeg)) return t.skip('Needs local Whisper and ffmpeg')
  const pcm = execFileSync(ffmpeg, [
    '-loglevel',
    'error',
    '-i',
    'public/guide/seattle-snoqualmie-3-history.mp3',
    '-t',
    '8',
    '-ar',
    String(sampleRate),
    '-ac',
    '1',
    '-f',
    's16le',
    'pipe:1',
  ])
  const wav = questionWav(new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2))
  const { text } = await transcribeRequest(request(wav))
  assert.match(text, /New Deal.*creek/i)
})
