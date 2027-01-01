import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sourceSentences, spokenPlace, spokenText } from './spoken-location.mjs'
import { createConversation } from './ask.mjs'
import { cast, createEnsemble } from './ensemble.mjs'
import { createVoiceService } from './voice.mjs'

test('read map abbreviations in context, including saints, numbered roads and route signs', () => {
  for (const [label, speech] of [
    ['NE Halsey St', 'Northeast Halsey Street'],
    ['Take N.E. Halsey St. to NE 82nd Ave.', 'Take Northeast Halsey Street to Northeast 82nd Avenue.'],
    ['SW 3rd Ave and NW Davis St', 'Southwest 3rd Avenue and Northwest Davis Street'],
    ['SE Martin Luther King Jr. Blvd', 'Southeast Martin Luther King Jr Boulevard'],
    ['W Burnside St, then 42nd Ave NE.', 'West Burnside Street, then 42nd Avenue Northeast.'],
    ['St. Johns Bridge and NW St. Helens Rd.', 'Saint Johns Bridge and Northwest Saint Helens Road.'],
    ['The St. Francis on Powell St.', 'The Saint Francis on Powell Street.'],
    ['St. Charles St.', 'Saint Charles Street.'],
    ['Dr. Smith lives on Sunset Dr.', 'Doctor Smith lives on Sunset Drive.'],
    [
      'I-84, US 26, OR 217 and SR-520',
      'Interstate 84, U S Route 26, Oregon Route 217 and State Route 520',
    ],
    ['A shop opened at 501 NE Halsey St. in 1927.', 'A shop opened on Northeast Halsey Street in 1927.'],
    [
      'The US built 15 docks in 1937. I remember that.',
      'The US built 15 docks in 1937. I remember that.',
    ],
  ])
    assert.equal(spokenText(label), speech, label)
})

test('source selection keeps directional prefixes and titles attached to their names', () => {
  const sentences = [
    'N.E. Halsey St. runs east from here. ',
    'St. Johns Bridge is across town. ',
    'The St. Francis is on Powell St. ',
    'It opened in 1904.',
  ]
  assert.deepEqual(sourceSentences(sentences.join('')), sentences)
})

test('business mentions retain the street, even if numbered, and omit mailing details', () => {
  const cafe = { title: 'Corner Café', address: '501 NE 42nd Ave, Suite 4, Portland, OR 97213, USA' }
  assert.equal(spokenText(spokenPlace(cafe)), 'Corner Café on Northeast 42nd Avenue')
  assert.equal(
    spokenText(spokenPlace(cafe, true)),
    'The address for Corner Café is 501 Northeast 42nd Avenue',
  )
  assert.equal(
    spokenText('Corner Café, at ' + cafe.address + '.'),
    'Corner Café on Northeast 42nd Avenue.',
  )
  assert.equal(spokenPlace({ title: 'Corner Café' }), 'Corner Café')
})

test('live and local narration use the same spoken script and keep source text for captions', async (t) => {
  const cache = await mkdtemp(join(tmpdir(), 'byway-spoken-'))
  t.after(() => rm(cache, { recursive: true, force: true }))
  const paid = [],
    local = []
  const request = async (_, options) => {
    paid.push(JSON.parse(options.body).text)
    return new Response('test audio')
  }
  const stock = createVoiceService({
    apiKey: 'test',
    voice: 'guide',
    request,
    cache,
    local: async (phrase) => {
      local.push(phrase)
      return Buffer.from(phrase)
    },
  })
  const text = 'The shop on N.E. Halsey St. opened in 1962.'
  const chapter = stock.authorize({ text })
  const spoken = 'The shop on Northeast Halsey Street opened in 1962.'
  assert.equal(chapter.text, text)
  assert.equal(stock.authorize({ text: spoken }).voice, chapter.voice)
  await stock.render(chapter.voice)
  for (const id of chapter.localVoice) await stock.render(id)
  assert.deepEqual(paid, [spoken])
  assert.deepEqual(local, paid)

  const env = { ELEVENLABS_API_KEY: 'test' }
  for (const key of Object.keys(cast)) env['ELEVENLABS_VOICE_ID_' + key.toUpperCase()] = key
  const ensemble = createEnsemble({ env, request, cache, stock })
  const ask = createConversation({ ensemble })
  const point = [-122.40999, 37.787]
  const views = [{ key: 'n383507544', kind: 'business', point, x: 0.5, y: 0.5 }]
  const result = await ask.answer({ question: 'What shop is that?', point, views, live: true })
  const [line] = result.lines
  assert.match(line.text, /Pinecrest Diner.*401 Geary/)
  await ensemble.render(line.speaker, line.voice)
  for (const id of line.localVoice) await stock.render(id)
  assert.match(paid[1], /^Pinecrest Diner on Geary Street\./)
  assert.equal(local.slice(1).join(' '), paid[1])
  const followup = await ask.answer({
    question: 'What’s the address?',
    point,
    previous: result.token,
    live: true,
  })
  const [address] = followup.lines
  await ensemble.render(address.speaker, address.voice)
  assert.equal(paid[2], 'The address for Pinecrest Diner is 401 Geary Street.')
})
