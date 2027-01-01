import assert from 'node:assert/strict'
import { test } from 'node:test'
import { interpretStreet } from './street-intent.mjs'

const sample = (kind, side, detail = 'unspecified') => ({ kind, side, detail })
const answer = (features, unsupported = false) =>
  Response.json({ message: { content: JSON.stringify({ features, unsupported }) } })

test('local inference keeps compound scenery edits, absolute directions and tree species', async () => {
  const input =
    'Wooden backyard fences with a walking path in front of them on the east side, and Douglas firs on both sides.'
  const calls = []
  const result = await interpretStreet(input, {
    request: async (url, init) => {
      calls.push({ url, init })
      return answer([
        sample('fence', 'east', 'wood'),
        sample('path', 'east'),
        sample('trees', 'both', 'fir'),
      ])
    },
  })
  assert.equal(calls.length, 1)
  const [{ url, init }] = calls
  assert.equal(url, 'http://127.0.0.1:11434/api/chat')
  assert.equal(init.redirect, 'error')
  assert.ok(init.signal)
  const body = JSON.parse(init.body)
  assert.equal(body.messages.at(-1).content, input)
  assert.equal(body.format.properties.features.items.additionalProperties, false)
  assert.deepEqual(result, {
    model: 'qwen3:4b',
    features: [
      { kind: 'fence', side: 'east', material: 'wood' },
      { kind: 'path', side: 'east' },
      { kind: 'trees', side: 'both', species: 'fir' },
    ],
  })
})
test('explicit corrections trump model defaults and private addresses stay out of model prompts', async () => {
  let message
  const result = await interpretStreet('By 125 Example Lane, put a line of Douglas firs.', {
    request: async (_, opts) => {
      message = JSON.parse(opts.body).messages[1].content
      return answer([sample('trees', 'both', 'broadleaf')])
    },
  })
  assert.ok(message.includes('[ADDRESS_1]') && !message.includes('Example'))
  assert.deepEqual(result.features, [{ kind: 'trees', side: 'right', species: 'fir' }])
})
test('unsupported geometry, omissions, wrong sides and injected values cannot become map features', async () => {
  const tree = sample('trees', 'left')
  for (const response of [
    answer([]),
    answer([tree], true),
    answer([tree]),
    answer([tree, sample('fence', 'west')]),
    answer([tree, sample('fence', 'right', 'concrete')]),
    answer([tree, { ...sample('fence', 'right'), coordinates: [0, 0] }]),
    answer([tree, sample('garage', 'right')]),
    Response.json({}),
  ]) {
    await assert.rejects(
      interpretStreet('Trees to the left with a fence on the right', { request: async () => response }),
      { statusCode: 400 },
    )
  }
  for (const text of [
    '',
    null,
    'Add a path and a stop sign',
    'remove fences',
    'x'.repeat(501),
    'Add trees from http://example.org',
  ]) {
    await assert.rejects(interpretStreet(text, { request: () => assert.fail() }), { statusCode: 400 })
  }
  await assert.rejects(
    interpretStreet('add trees', { model: 'cloud:latest', request: () => assert.fail() }),
    { statusCode: 400 },
  )
})
test('model outage and cancellation are separate from an unsupported edit', async () => {
  await assert.rejects(
    interpretStreet('add trees', { request: async () => new Response('', { status: 500 }) }),
    { statusCode: 503 },
  )
  await assert.rejects(
    interpretStreet('add trees', { request: () => assert.fail(), signal: AbortSignal.abort() }),
    { name: 'AbortError' },
  )
})
