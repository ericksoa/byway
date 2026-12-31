import assert from 'node:assert/strict'
import test from 'node:test'
import crew from '../data/crew.json' with { type: 'json' }
import stories from '../data/stories.json' with { type: 'json' }

const cast = ['deez', 'guest_peacock', 'amanda', 'harold']
const topics = ['history', 'food', 'economy']
const opening = 'Union Square and Powell Street'
const words = (text) => text.trim().split(/\s+/).length

test('each named chapter has one conversation backed by the same sources on every drive', () => {
  const shared = new Map()
  for (const route of Object.values(stories)) {
    for (const { title, sources, ...story } of route) {
      assert.ok(crew[title]?.length, title)
      assert.ok(sources.length > 0 && sources.every((url) => new URL(url).protocol === 'https:'), title)
      const evidence = { sources, ...Object.fromEntries(topics.map((t) => [t, story[t]])) }
      for (const { topic } of crew[title]) assert.ok(story[topic]?.trim(), title + ' / ' + topic)
      if (shared.has(title)) assert.deepEqual(shared.get(title), evidence, title)
      shared.set(title, evidence)
    }
  }
  assert.deepEqual(Object.keys(crew).sort(), [...shared.keys()].sort())
})

test('short exchanges alternate speakers, cover each topic and leave later introductions to the host', () => {
  const spoken = new Set()
  for (const [title, turns] of Object.entries(crew)) {
    assert.ok(turns.length >= 4 && turns.length <= 6, title)
    assert.deepEqual(new Set(turns.map((t) => t.speaker)), new Set(cast), title)
    assert.deepEqual(new Set(turns.map((t) => t.topic)), new Set(topics), title)
    for (const [i, { speaker, text }] of turns.entries()) {
      assert.notEqual(speaker, turns[i - 1]?.speaker, title)
      assert.ok(words(text) >= 15 && words(text) <= 35, title + ' / ' + text)
      assert.ok(!spoken.has(text), title)
      spoken.add(text)
      if (title !== opening || i >= 4)
        assert.doesNotMatch(text, /Deez Nuts|Amanda Hugginkiss|Harold Paratestes|Chris Peacock/)
    }
  }
})

test('the Geary to Powell opening gives all four voices a cue in 61 to 67 words', () => {
  const intro = crew[opening].slice(0, 4)
  assert.deepEqual(
    intro.map((t) => t.speaker),
    cast,
  )
  const total = words(intro.map((t) => t.text).join(' '))
  assert.ok(total >= 61 && total <= 67, total + ' words')
  assert.match(intro[0].text, /Deez Nuts.*Geary.*Union Square.*Chris Peacock/)
  assert.match(intro[1].text, /slot.*Powell|Powell.*slot/)
  assert.match(intro[2].text, /Amanda Hugginkiss.*hill/)
  assert.match(intro[3].text, /Harold Paratestes.*cable/i)
})

test('the guest can join any opening, then drop out without taking a topic or a handoff', () => {
  for (const [title, turns] of Object.entries(crew)) {
    assert.deepEqual(
      turns.slice(0, 4).map((t) => t.speaker),
      cast,
      title,
    )
    const core = turns.filter((t) => t.speaker !== 'guest_peacock')
    assert.equal(core.length, turns.length - 1, title)
    assert.ok(core.length >= 4, title)
    assert.deepEqual(new Set(core.map((t) => t.topic)), new Set(topics), title)
    for (const [i, turn] of core.entries()) {
      const text = title === opening && i === 0 ? turn.text.replace(/Chris Peacock\?$/, '') : turn.text
      assert.doesNotMatch(text, /\b(?:Chris|Peacock)\b/i, title)
      assert.notEqual(turn.speaker, core[i - 1]?.speaker, title)
    }
  }
})
