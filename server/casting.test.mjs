import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCasting } from './casting.mjs'
import { createEnsemble, introductions } from './ensemble.mjs'

const voice = (name, preview_url) => ({ voice_id: 'private-' + name.split(' ')[0], name, preview_url })
const catalog = [voice('Adam'), voice('Talia'), voice('George - Storyteller'), voice('Chris')]
const request = async () => Response.json({ voices: catalog })

test('only an active custom cast replaces the bundled opening lines', async () => {
  const stock = createEnsemble({ env: {} })
  const manager = createCasting({ request })
  const { token, choices } = await manager.connect('test-key')
  manager.apply(token, choices)
  const crew = manager.get(token)
  for (const [speaker, text] of Object.entries(introductions)) {
    const line = { speaker, text }
    const original = stock.authorize(line)
    assert.ok(original.audio)
    assert.deepEqual(crew.authorize(line, { live: false }), original)
    const custom = crew.authorize(line)
    assert.ok(custom.voice && !custom.audio)
  }
  manager.drop(token)
  assert.equal(manager.get(token), undefined)
})

test('casting lists account voices without returning keys, IDs or sample URLs and binds only selected indices', async () => {
  const queries = []
  const manager = createCasting({
    request: async (url, init) => {
      queries.push([url, init.headers['xi-api-key'], init.redirect])
      return Response.json(
        queries.length === 1
          ? { voices: [catalog[0], catalog[1]], has_more: true, next_page_token: 'more' }
          : { voices: [catalog[1], catalog[2], catalog[3]] },
      )
    },
  })
  const connected = await manager.connect(' test-key ')
  assert.deepEqual(queries, [
    ['https://api.elevenlabs.io/v2/voices?page_size=100', 'test-key', 'error'],
    ['https://api.elevenlabs.io/v2/voices?page_size=100&next_page_token=more', 'test-key', 'error'],
  ])
  const { token, choices } = connected
  assert.deepEqual(choices, { deez: 2, amanda: 1, harold: 0, guest_peacock: 3 })
  assert.deepEqual(
    connected.voices,
    catalog.map((v) => ({ name: v.name, preview: false })),
  )
  assert.doesNotMatch(JSON.stringify(connected), /test-key|private-/)
  assert.equal(manager.get(token), undefined)
  for (const pick of [
    {},
    { ...choices, deez: '0' },
    { ...choices, deez: -1 },
    { ...choices, deez: 4 },
    { ...choices, text: 'hello' },
  ])
    assert.throws(() => manager.apply(token, pick), { statusCode: 400 })
  assert.deepEqual(manager.apply(token, choices), { choices })
  const a = manager.get(token)
  assert.equal(a.live, true)
  const line = { speaker: 'deez', text: 'Our travel story starts at the city limits.' }
  const first = a.authorize(line)
  manager.apply(token, { ...choices, deez: 0 })
  const second = manager.get(token).authorize(line)
  assert.ok(first.voice && second.voice)
  assert.notEqual(first.voice, second.voice)
  assert.equal(queries.length, 2)
})

test('sample playback never forwards credentials, follows redirects, or accepts arbitrary destinations and oversized audio', async () => {
  const urls = [
    'https://api.us.elevenlabs.io/v1/sample/voice.mp3',
    'https://storage.googleapis.com/eleven-public-prod/test.mp3',
    'https://elevenlabs.io.elsewhere.test/sample.mp3',
    'http://api.elevenlabs.io/unsafe.mp3',
    'https://storage.googleapis.com/other-user/audio.mp3',
    'https://credentials@elevenlabs.io/x',
  ]
  let sample = new Response('sample', { headers: { 'content-type': 'audio/mpeg' } })
  const calls = []
  const manager = createCasting({
    request: async (url, init) => {
      if (url.includes('/v2/voices'))
        return Response.json({ voices: urls.map((u, i) => voice('Example' + i, u)) })
      calls.push([url, init.redirect, init.headers])
      return sample
    },
  })
  const { token, voices } = await manager.connect('test-key')
  assert.deepEqual(
    voices.map((v) => v.preview),
    [true, true, false, false, false, false],
  )
  assert.doesNotMatch(JSON.stringify(voices), /https|private-/)
  assert.equal((await manager.preview(token, 0)).toString(), 'sample')
  for (const i of [2, 3, 4, 5, 12, '0'])
    await assert.rejects(manager.preview(token, i), { statusCode: 404 })
  assert.deepEqual(calls, [[urls[0], 'error', undefined]])
  for (sample of [
    Response.redirect(urls[2]),
    Response.json({ message: 'private' }),
    new Response(Buffer.alloc(3 * 1024 * 1024 + 1), { headers: { 'content-type': 'audio/mpeg' } }),
  ]) {
    await assert.rejects(manager.preview(token, 1), { statusCode: 502 })
  }
})

test('provider failures suppress upstream details and suggest enabling voice read permissions', async () => {
  for (const status of [401, 403, 429, 500, 200, 0]) {
    const manager = createCasting({
      request: async () => {
        if (!status) throw Error('secret-key')
        return Response.json({ voices: [], message: 'secret-key' }, { status })
      },
    })
    await assert.rejects(manager.connect('secret-key'), (err) => {
      assert.doesNotMatch(err.message, /secret-key/)
      if (status === 401 || status === 403) assert.match(err.message, /Voices read/)
      assert.equal(err.statusCode, { 401: 401, 403: 401, 429: 429, 200: 422 }[status] || 502)
      return true
    })
  }
})

test('pending and active keys expire independently, with bounded tab sessions and immediate disconnect', async () => {
  let time = 0
  const manager = createCasting({ request, now: () => time })
  const a = await manager.connect('test-key'),
    b = await manager.connect('another-key')
  assert.notEqual(a.token, b.token)
  manager.apply(b.token, b.choices)
  time += 10 * 60000
  assert.throws(() => manager.apply(a.token, a.choices), { statusCode: 410 })
  const cast = manager.get(b.token)
  time += 89 * 60000
  assert.equal(manager.get(b.token), cast)
  time += 90 * 60000
  assert.equal(manager.get(b.token), undefined)
  const ids = []
  for (let i = 0; i < 13; i++) ids.push((await manager.connect('test-key')).token)
  assert.equal(manager.drop(ids[0]), false)
  assert.equal(manager.drop(ids[1]), true)
  await assert.rejects(manager.preview(ids[1], 0), { statusCode: 410 })
})
