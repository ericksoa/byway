import test from 'node:test'
import assert from 'node:assert/strict'
import cast from '../data/cast.json' with { type: 'json' }
import interludes from '../data/interludes.json' with { type: 'json' }

test('offline interludes have a distinct title, a voice and a source for each short story', () => {
  const titles = new Set()
  const topics = ['history', 'food', 'economy']
  const hosts = ['deez', 'amanda', 'harold']
  for (const { title, topic, speaker, text, sources } of interludes) {
    const key = title.toLowerCase().trim()
    assert.ok(key && !titles.has(key), title)
    titles.add(key)
    assert.ok(topics.includes(topic) && hosts.includes(speaker) && Object.hasOwn(cast, speaker), title)
    const words = text.trim().split(/\s+/).length
    assert.ok(words >= 60 && words <= 95, title)
    assert.ok(sources.length && sources.every((source) => new URL(source).protocol === 'https:'), title)
  }
  for (const topic of topics) {
    const entries = interludes.filter((row) => row.topic === topic)
    assert.deepEqual(new Set(entries.map((row) => row.speaker)), new Set(hosts), topic)
  }
})
