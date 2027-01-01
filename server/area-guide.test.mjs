import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAreaGuide } from './area-guide.mjs'
import { createConversation } from './ask.mjs'
import { createEnsemble } from './ensemble.mjs'
import { filmSights } from '../src/camera-playback.js'

const here = [-122.40742, 37.78748]
const paris = [2.352, 48.857]
const tract = {
  name: 'Example tract',
  geoid: '001',
  period: '2020–2024',
  population: 2300,
  medianAge: 34,
  households: 950,
  medianIncome: 52000,
  marginOfError: { population: 130, medianIncome: 3000 },
  url: 'https://example.org/census',
}
const city = async () => ({
  name: 'Paris',
  period: '2020',
  population: 2200000,
  url: 'https://example.org/city',
})
const food = async () => ({
  places: [
    { name: 'Bean House', category: 'cafe', url: 'https://example.org/cafe' },
    {
      name: 'Red Kettle',
      category: 'restaurant',
      sources: [{ url: 'https://example.org/osm' }, { url: 'https://example.org/places' }],
    },
  ],
})
const guide = createAreaGuide({ census: async () => tract, city, food })
function session(area = guide.answer) {
  const chat = createConversation({
    ensemble: createEnsemble({ env: {} }),
    area,
    nearby: async () => [],
    choose: async () => -1,
  })
  return (question, details = {}) => chat.answer({ question, point: here, ...details })
}

test('local area metrics keep their survey dates, precision and geography, even after another question', async () => {
  const ask = session()
  const prior = await ask('What’s that?', { views: filmSights('union-square', 0) })
  const age = await ask('Amanda, what is the median age right here?', { previous: prior.token })
  assert.equal(age.lines[0].speaker, 'amanda')
  assert.match(age.lines[0].text, /census tract.*2020–2024.*median age.*34/)
  assert.deepEqual(age.sources, [tract.url])
  const income = await ask('What is the median household income?')
  assert.match(income.lines[0].text, /\$52,000, plus or minus \$3,000/)
  const people = await ask('How many people live here?')
  assert.match(people.lines[0].text, /2,300 people, plus or minus 130/)
  const all = await ask('Tell me about the demographics of this area')
  assert.match(all.lines[0].text, /2,300 people.*34.*950.*52,000/)
  assert.match(
    (await ask('How many people live here?', { point: paris })).lines[0].text,
    /nearby city of Paris.*2020.*2,200,000/,
  )
  assert.match(
    (await ask('What is the population of this city?')).lines[0].text,
    /can’t give a citywide/,
  )
})

test('foreign requests and suppressed estimates never silently receive unrelated population counts', async () => {
  const ask = session()
  for (const phrase of [
    'What is the median age here?',
    'What’s the median household income?',
    'How many households are there?',
  ]) {
    const result = await ask(phrase, { point: paris })
    assert.match(result.lines[0].text, /don’t have/)
    assert.doesNotMatch(result.lines[0].text, /2,200,000/)
  }
  const areas = createAreaGuide({ census: async () => ({ ...tract, medianAge: undefined }) })
  assert.match((await areas.answer('median age', here)).text, /don’t have a median age/)
  const calls = []
  const lookup = async (...args) => calls.push(args)
  const check = session(createAreaGuide({ census: lookup, city: lookup, food: lookup }).answer)
  for (const question of [
    'What is the population of France?',
    'What is the population of 東京?',
    'What is the average income here?',
    'How many restaurants in London?',
    'What was the population in 1990?',
    'How many restaurants are nearby?',
  ]) {
    assert.deepEqual((await check(question)).sources, [])
  }
  assert.equal(calls.length, 0)
})

test('nearby dining accepts natural questions, keeps both sources and makes no promise of opening', async () => {
  const ask = session()
  for (const question of [
    'What’s good to eat?',
    'Where can we eat right now?',
    'Find a nearby restaurant',
    'Which restaurants are open now?',
  ]) {
    const r = await ask(question)
    assert.deepEqual(r.sources, ['https://example.org/osm', 'https://example.org/places'])
    assert.equal(r.lines[0].speaker, 'deez')
    assert.match(r.lines[0].text, /Red Kettle.*can’t confirm/)
  }
  for (const q of ['Where can I get coffee?', 'Is there a café nearby?']) {
    assert.deepEqual((await ask(q)).sources, ['https://example.org/cafe'])
  }
})

test('historical drives skip current area and storefront searches even without a configured area guide', async () => {
  const calls = []
  for (const area of [null, async () => calls.push('live lookup')]) {
    const ask = session(area)
    for (const q of [
      'How many people live here?',
      'What’s the median rent?',
      'Any restaurants nearby?',
      'Where can I get coffee?',
      'I am hungry',
      'Who has pancakes?',
    ]) {
      const r = await ask(q, { historical: true })
      assert.match(r.lines[0].text, /historical simulation/)
      assert.deepEqual(r.sources, [])
    }
  }
  assert.equal(calls.length, 0)
})

test('area panels preserve either layer on partial failures and honor cancellation', async () => {
  const service = createAreaGuide({
    census: async () => {
      throw Error('offline')
    },
    food,
  })
  const result = await service.lookup(here)
  assert.equal(result.people, null)
  assert.equal(result.dining.places.length, 2)
  await assert.rejects(service.answer('restaurants nearby', here, AbortSignal.abort()), {
    name: 'AbortError',
  })
})

test('cast uses one local fact for each projected subject without interrupting tours or repeating it', async () => {
  const { createDirector } = await import('./director.mjs')
  const request = { point: [-122.388, 45.54], seq: 1, at: 0.15, topic: 'food' }
  const urls = ['https://example.org/food', 'https://example.org/place']
  let calls = 0
  const guide = createAreaGuide({
    census: async () => tract,
    food: async () => {
      calls++
      return {
        places: [
          {
            name: 'Bean House',
            category: 'cafe',
            address: '10 NE Halsey St',
            distanceM: 219,
            sources: urls.map((url) => ({ url })),
          },
        ],
      }
    },
  })
  const director = createDirector({
    ensemble: createEnsemble({ env: {} }),
    areaStory: guide.story,
    nearby: async () => [],
  })
  const foodStory = await director.next(request)
  assert.equal(foodStory.title, 'Bean House')
  assert.deepEqual(foodStory.sources, urls)
  assert.match(foodStory.lines[0].text, /Bean House on NE Halsey St/)
  assert.doesNotMatch(foodStory.lines[0].text, /10|is open/)
  assert.notEqual((await director.next({ ...request, seen: [foodStory.key] })).title, foodStory.title)
  assert.equal(calls, 2)
  const count = await director.next({ ...request, topic: 'economy' })
  assert.match(count.lines[0].text, /2020–2024.*2,300.*950/)
  assert.deepEqual(count.sources, [tract.url])
  await director.next({ ...request, seq: 2 })
  await director.next(request, undefined, { route: { border: { mode: 'historical' } } })
  assert.equal(calls, 2)
})

test('housing answers distinguish contract rent from home values and withhold unavailable data', async () => {
  const guide = createAreaGuide({
    census: async () => ({ ...tract, medianRent: 1090, medianHomeValue: 324000 }),
    city,
  })
  const ask = session(guide.answer)
  assert.match((await ask('What is the median rent here?')).lines[0].text, /contract rent.*1,090/)
  assert.match(
    (await ask('What is the median home value?')).lines[0].text,
    /owner-occupied homes.*324,000/,
  )
  assert.match((await ask('What is the median rent?', { point: paris })).lines[0].text, /don’t have/)
})
