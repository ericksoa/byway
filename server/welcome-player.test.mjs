import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { DriveAudio } from '../src/audio.js'
import { CrewPlayer } from '../src/crew-player.js'

const place = { at: 100, name: 'Oregon', kind: 'state', country: 'US', region: 'US-OR' }
const line = {
  speaker: 'harold',
  name: 'Harold Paratestes',
  short: 'Harold',
  text: 'Oregon!',
  gain: 0.62,
  audio: '/crew/mock.mp3',
}

async function drive(welcome = () => Response.json(line)) {
  const audio = new DriveAudio(() => {}),
    starts = [],
    calls = [],
    hud = []
  audio.ctx = {
    currentTime: 0,
    async decodeAudioData(data) {
      return { kind: new TextDecoder().decode(data), duration: 18 }
    },
    createBufferSource() {
      return {
        connect() {},
        stop() {},
        disconnect() {},
        start(_, offset) {
          starts.push({ kind: this.buffer.kind, offset, node: this })
        },
      }
    },
  }
  audio.voiceGain = { gain: { value: 1 } }
  let n = 0
  const player = new CrewPlayer({
    audio,
    route: { distance: 10000, duration: 1000 },
    track: { point: (d) => [0, d / 10000] },
    topic: 'history',
    notice: () => {},
    onLine: (story, line) => hud.push([story.title, line.speaker]),
    async request(url, options) {
      if (url === '/api/crew') {
        n++
        return Response.json({
          title: 'Story ' + n,
          key: String(n).padStart(20, '0'),
          sources: [],
          lines: [
            { speaker: 'amanda', text: 'Story ' + n, gain: 0.95, audio: '/crew/story' + n + '.mp3' },
          ],
        })
      }
      if (url === '/api/welcome') {
        calls.push({ event: JSON.parse(options.body), signal: options.signal })
        return welcome()
      }
      assert.match(url, /^\/crew\//)
      return new Response(url)
    },
  })
  player.update(0, false)
  await tick()
  audio.ctx.currentTime = 4
  return { audio, player, starts, calls, hud }
}

test('a crossing interrupts the story exactly once and questions can interrupt either voice', async () => {
  const { player, audio, starts, calls, hud } = await drive()
  const original = player.current
  await player.welcome(place)
  assert.deepEqual(
    calls.map((c) => c.event),
    [place],
  )
  assert.equal(starts[0].node.onended, null)
  assert.equal(audio.voiceGain.gain.value, 0.62)
  assert.equal(player.current.line.speaker, 'harold')
  assert.equal(player.current.story.lines.length, 1)
  audio.ctx.currentTime = 6
  audio.interrupt()
  audio.speakAnswer([{ kind: 'answer', duration: 5 }], 0.8, () => {})
  audio.ctx.currentTime = 11
  starts.at(-1).node.onended()
  assert.equal(starts.at(-1).offset, 2)
  audio.ctx.currentTime = 12
  audio.pause(true)
  player.update(125, true)
  assert.equal(starts.at(-1).node.onended, null)
  audio.ctx.currentTime = 22
  audio.pause(false)
  player.update(125, false)
  assert.equal(starts.at(-1).offset, 3)
  audio.ctx.currentTime = 37
  starts.at(-1).node.onended()
  assert.equal(player.current, original)
  assert.equal(audio.voiceGain.gain.value, 0.95)
  assert.deepEqual(hud, [
    ['Story 1', 'amanda'],
    ['Welcome to Oregon', 'harold'],
    ['Story 1', 'amanda'],
  ])
  assert.deepEqual(
    starts.map((s) => [s.kind, s.offset]),
    [
      ['/crew/story1.mp3', 0],
      ['/crew/mock.mp3', 0],
      ['answer', undefined],
      ['/crew/mock.mp3', 2],
      ['/crew/mock.mp3', 3],
      ['/crew/story1.mp3', 4],
    ],
  )
  audio.ctx.currentTime = 51
  starts.at(-1).node.onended()
  assert.equal(player.current.story.title, 'Story 2')
  player.stop()
})
test('a current question defers the request and muting cancels a welcome without reviving it', async () => {
  const { player, audio, starts, calls } = await drive()
  audio.interrupt()
  await player.welcome(place)
  assert.equal(calls.length, 0)
  audio.finishAnswer()
  player.update(105, false)
  await tick()
  assert.equal(calls.length, 1)
  assert.equal(player.current.story.kind, 'welcome')
  player.replay()
  assert.equal(starts.at(-1).offset, 0)
  audio.mute(true)
  assert.equal(player.current.story.title, 'Story 1')
  assert.equal(audio.voiceGain.gain.value, 0)
  await player.welcome(place)
  audio.mute(false)
  player.update(110, false)
  assert.equal(calls.length, 1)
  assert.equal(starts.at(-1).kind, '/crew/story1.mp3')
  player.stop()
})
test('late welcomes never resume after a seek, guide change, arrival or network failure', async () => {
  for (const action of ['seek', 'stop', 'finish', 'failure']) {
    const { promise, resolve } = Promise.withResolvers()
    const { player, starts, calls, hud } = await drive(() => promise)
    const task = player.welcome(place)
    if (action === 'seek') player.seek(8000)
    if (action === 'stop') player.stop()
    if (action === 'finish') player.update(10000, true)
    resolve(action === 'failure' ? new Response(null, { status: 503 }) : Response.json(line))
    await task
    assert.equal(calls[0].signal.aborted, true)
    assert.equal(starts.length, 1)
    assert.equal(hud.length, 1)
    player.stop()
  }
})
test('newer crossings cancel pending requests, and skip returns directly to the parked story', async () => {
  const { promise, resolve } = Promise.withResolvers()
  let n = 0
  const { player, starts, calls, hud } = await drive(() => (n++ === 0 ? promise : Response.json(line)))
  const late = player.welcome(place)
  await player.welcome({ ...place, name: 'Washington', region: 'US-WA' })
  resolve(Response.json(line))
  await late
  assert.ok(calls[0].signal.aborted)
  assert.equal(hud.at(-1)[0], 'Welcome to Washington')
  player.skip()
  assert.equal(starts.at(-1).offset, 4)
  assert.equal(hud.at(-1)[0], 'Story 1')
  player.stop()
})
