import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inferDrive } from './drive-inference.mjs'
import { planChat } from './drive-requests.mjs'

const local = {
  kind: 'neighborhood',
  start: '[ADDRESS_1]',
  cityState: 'Riverton ID',
  explore: 'Westwood',
  destination: '',
  via: [],
  firstManeuver: 'cul-de-sac',
  minutes: 20,
  topic: 'history',
  focus: 'when the district was built',
  preference: 'standard',
  stopCount: 0,
}
const respond = (object) => Response.json({ message: { content: JSON.stringify(object) } })
const original =
  'Start at my old place at 812 Example Ct in Riverton ID. Turn around the cul-de-sac then explore Westwood for 20 min while talking about when the district was built.'
test('the chat model gets masked directions and produces a timed, grounded street loop', async () => {
  let called = 0
  const { intent } = await inferDrive(original, {
    request: async (url, init) => {
      called++
      assert.equal(url, 'http://127.0.0.1:11434/api/chat')
      const data = JSON.parse(init.body)
      assert.equal(data.format.additionalProperties, false)
      assert.ok(!init.body.includes('812 Example'))
      assert.match(data.messages.at(-1).content, /\[ADDRESS_1\] in Riverton/)
      return respond({ ...local, minutes: 15 })
    },
  })
  assert.equal(called, 1)
  assert.equal(intent.kind, 'local')
  assert.equal(intent.from, '812 Example Ct')
  assert.equal(intent.locale, 'Riverton ID')
  assert.equal(intent.area, 'Westwood')
  assert.ok(intent.turnaround)
  assert.equal(intent.seconds, 1200)
})

test('chat uses the inferred endpoints and order for a free-form journey', async () => {
  let calls = 0
  const data = {
    ...local,
    kind: 'point_to_point',
    start: 'Elm',
    destination: 'Oak',
    via: ['Birch'],
    explore: '',
    cityState: '',
    minutes: 0,
    firstManeuver: 'normal',
  }
  const result = await planChat('Oak is where we finish. Let’s leave Elm with a detour past Birch.', {
    request: async () => {
      calls++
      return respond(data)
    },
    search: async (name) => [{ name, lat: 32, lon: { Elm: 0, Birch: 1, Oak: 2 }[name] }],
    route: async (a, b, via) => {
      assert.deepEqual([a.name, ...via.map((p) => p.name), b.name], ['Elm', 'Birch', 'Oak'])
      return { distance: 2000, snaps: [{ at: 0 }, { at: 1000 }, { at: 2000 }] }
    },
  })
  assert.equal(calls, 1)
  assert.match(result.planner, /Local AI/)
  assert.deepEqual(
    result.stops.map((s) => s.name),
    ['Elm', 'Birch', 'Oak'],
  )
})

test('invented places, lost starts, missing models and unsupported durations never reach a geocoder', async () => {
  const sent = []
  for (const response of [
    { ...local, explore: 'Imaginary City' },
    { ...local, start: '' },
    { ...local, via: ['[ADDRESS_2]'] },
    null,
  ]) {
    await assert.rejects(
      planChat(original, {
        request: async () => (response ? respond(response) : new Response('', { status: 404 })),
        search: async (name) => sent.push(name),
      }),
    )
  }
  await assert.rejects(
    planChat(original.replace('20 min', '90 minutes'), {
      request: async () => respond(local),
      search: async (name) => sent.push(name),
    }),
    /60 minutes/,
  )
  assert.deepEqual(sent, [])
})

test('city and neighborhood can be separated by prose and a city can precede a start', async () => {
  let count = 0
  const { intent } = await inferDrive(
    'Westwood in Riverton ID for twenty minutes, starting at 812 Example Ct, turn at the dead end.',
    {
      request: async () =>
        respond(++count === 1 ? { ...local, cityState: '' } : { cityState: 'Riverton ID' }),
    },
  )
  assert.equal(intent.locale, 'Riverton ID')
  assert.equal(intent.seconds, 1200)
  assert.equal(count, 2)
})

test('a model can choose verified sights but cannot invent a stop or add one twice', async () => {
  const candidates = ['City Hall', 'Gallery', 'Harbor Museum', 'Park'].map((name, i) => ({
    name,
    score: 5 - i,
    lon: i * 0.01,
    lat: 42,
  }))
  const plan = await planChat('I would like a maritime tour through Bayview with 3 stops.', {
    request: async (u, { body }) => {
      const b = JSON.parse(body)
      return b.format.properties.places
        ? respond({ places: [3, 3, 27, -1, 'url'] })
        : respond({
            ...local,
            kind: 'sightseeing',
            start: '',
            cityState: '',
            explore: 'Bayview',
            minutes: 0,
            firstManeuver: 'normal',
            focus: 'maritime',
            stopCount: 3,
          })
    },
    search: async (name) => [{ name, lon: 0, lat: 42 }],
    discover: async () => candidates,
    describe: async (p) => p,
    route: async (a, b, via) => ({
      roads: [],
      distance: 1500,
      snaps: [a, ...via, b].map((p, i) => ({ at: i * 500, point: [p.lon, p.lat] })),
    }),
  })
  assert.equal(plan.stops[0].name, 'Harbor Museum')
  assert.equal(new Set(plan.stops.map((s) => s.name)).size, 3)
  assert.ok(plan.stops.every((s) => candidates.some((c) => c.name === s.name)))
})
