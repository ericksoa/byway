import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { createDirector } from './director.mjs'
import { cast, castPath, linesToRecord, createEnsemble, conversation, interludes } from './ensemble.mjs'
import { CrewPlayer } from '../src/crew-player.js'
import { DriveAudio } from '../src/audio.js'
import { setImmediate as tick } from 'node:timers/promises'

const start = { point: [-122.40742, 37.78748], topic: 'history', at: 0, seq: 0 }
test('the published RoadLore pack plays the complete cast keylessly, each speaker with matching gain', async () => {
  const ensemble = createEnsemble({ env: {} })
  const files = new Set((await readdir('public/crew')).filter((f) => f.endsWith('.mp3')))
  for (const line of linesToRecord()) {
    const clip = ensemble.authorize(line)
    assert.equal(clip.gain, cast[line.speaker].gain)
    assert.equal(clip.audio, castPath(line.speaker, line.text))
    assert(files.delete(clip.audio.split('/').at(-1)))
    const buf = await readFile('public' + clip.audio)
    assert(buf.length > 4000)
    assert.ok(buf[0] === 255 || buf.slice(0, 3).toString() === 'ID3')
  }
  assert.equal(files.size, 0)
  const director = createDirector({
    ensemble,
    nearby: () => {
      throw Error('no external lookup needed')
    },
  })
  const film = await director.next(start)
  assert.deepEqual(
    film.lines.slice(0, 4).map((l) => l.name),
    ['Deez Nuts', 'Chris Peacock', 'Amanda Hugginkiss', 'Harold Paratestes'],
  )
  assert.equal(film.lines.find((l) => l.speaker === 'harold').gain, 0.62)
  const returned = conversation(film.title, false)
  assert(returned.every((l) => l.speaker !== 'guest_peacock' && !l.text.includes('Chris Peacock')))
  const reverse = await director.next({ ...start, id: 'sf-oakland', reverse: true })
  assert.equal(reverse.title, 'Oakland waterfront')
})
test('the director fills the space between route stops, remembers subjects and handles an empty map', async () => {
  const ensemble = createEnsemble({ env: {} })
  const feed = ['bakery', 'steamship'].map((title, i) => ({
    title,
    text: 'A story about ' + title + '.',
    distanceM: 10 + i,
    sources: ['https://en.wikipedia.org/wiki/Test'],
    wiki: true,
  }))
  const director = createDirector({
    ensemble,
    nearby: async () => feed,
    write: async ({ speaker, fact }) => fact.text + ' ' + speaker,
  })
  const context = {
    ...start,
    id: 'sf-oakland',
    at: 0.07,
    topic: 'economy',
    point: [-122.4, 37.79],
    seq: 1,
    last: 'deez',
    introduced: Object.keys(cast),
  }
  const first = await director.next(context)
  assert.equal(first.kind, 'written')
  assert.equal(first.lines[0].speaker, 'amanda')
  const next = await director.next({ ...context, seen: [first.key], last: 'amanda', seq: 2 })
  assert.notEqual(first.key, next.key)
  assert.equal(next.lines[0].speaker, 'harold')
  const all = [first.key, next.key]
  for (let i = 0; i < interludes.length; i++) {
    const other = await director.next({ ...context, seen: all })
    assert.equal(other.kind, 'interlude')
    assert(!all.includes(other.key))
    all.push(other.key)
  }
  await assert.rejects(director.next({ ...context, point: [-222, 13] }), /Invalid/)
  await assert.rejects(director.next({ ...context, seen: ['user-supplied speech'] }), /Invalid/)
})

function harness(request) {
  const audio = new DriveAudio(() => {})
  const nodes = []
  audio.ctx = {
    currentTime: 0,
    decodeAudioData: async () => ({ duration: 18 }),
    createBufferSource() {
      const node = {
        connect() {},
        stop() {},
        disconnect() {},
        start(when, position) {
          nodes.push({ when, position, node })
        },
      }
      return node
    },
  }
  audio.voiceGain = { gain: { value: 1 } }
  const events = []
  const player = new CrewPlayer({
    audio,
    route: { distance: 8000, duration: 800 },
    track: { point: (d) => [d / 1000, 0] },
    topic: 'history',
    request,
    onLine(story, line) {
      events.push(line.text)
    },
    notice: () => {},
  })
  return { player, events, audio, nodes }
}
const sample = (n) => ({
  key: String(n).padStart(20, '0'),
  title: 'test',
  lines: [{ text: 'line ' + n, audio: '/crew/test.mp3', speaker: 'deez', gain: 1 }],
})
test('prefetch does not interrupt spoken lines and pause, resume, skip and stop preserve a single voice', async () => {
  const calls = []
  const { player, events, audio, nodes } = harness(async (url, opts) => {
    if (url !== '/api/crew') return new Response('audio')
    calls.push(JSON.parse(opts.body))
    return Response.json(sample(calls.length))
  })
  player.update(0, false)
  await tick()
  assert.deepEqual(events, ['line 1'])
  assert.equal(calls.length, 2)
  assert.equal(calls[1].point[0], 0.18)
  audio.ctx.currentTime = 3
  audio.pause(true)
  player.update(30, true)
  assert.equal(nodes[0].node.onended, null)
  audio.ctx.currentTime = 10
  audio.pause(false)
  player.update(30, false)
  assert.equal(nodes[1].position, 3)
  audio.ctx.currentTime = 25
  nodes[1].node.onended()
  await tick()
  assert.deepEqual(events, ['line 1', 'line 2'])
  player.skip()
  assert.deepEqual(events, ['line 1', 'line 2', 'line 3'])
  player.stop()
  assert.equal(audio.current, null)
})
test('a late response after a seek cannot start speech from the abandoned road', async () => {
  let resolve
  const { player, events } = harness(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  player.update(0, false)
  player.seek(4000)
  resolve(Response.json(sample(1)))
  await tick()
  assert.deepEqual(events, [])
  player.stop()
})

test('a temporary provider key stays effective for new character lines after launch', () => {
  const env = { ELEVENLABS_API_KEY: 'temporary' }
  for (const name of Object.keys(cast)) env['ELEVENLABS_VOICE_ID_' + name.toUpperCase()] = 'test-' + name
  const ensemble = createEnsemble({ env })
  delete env.ELEVENLABS_API_KEY
  assert.equal(ensemble.live, true)
  const line = ensemble.authorize({ speaker: 'harold', text: 'One bridge. Two tolls. Three receipts.' })
  assert.match(line.voice, /^[a-f0-9]{64}$/)
  assert.ok(!JSON.stringify(line).includes('test-harold'))
})
