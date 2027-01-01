import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tourStore, tourChapters } from './tour-session.mjs'
import { createDirector } from './director.mjs'
const plan = {
  title: 'Tour',
  topic: 'history',
  route: { distance: 2500 },
  stops: [
    {
      name: 'Museum',
      at: 0,
      source: 'https://en.wikipedia.org/wiki/Museum',
      summary: 'The museum opened in 1930.',
    },
    {
      name: 'Market',
      at: 1000,
      source: 'https://en.wikipedia.org/wiki/Market',
      summary: 'The market opened in 1910.',
    },
    { name: 'OSM', at: 1200, source: 'https://www.openstreetmap.org/node/1' },
  ],
}
test('the player resolves the previously planned geometry, expires old tours and rejects stale handles', () => {
  const tours = tourStore(2),
    a = tours.remember(plan),
    b = tours.remember(plan)
  assert.notEqual(a.tourId, b.tourId)
  assert.equal(tours.lookup(a.tourId).route, plan.route)
  tours.remember(plan)
  assert.throws(() => tours.lookup(b.tourId), /expired/)
  assert.equal(tours.lookup(undefined), undefined)
})
test('both narrators cue sourced summaries near the route stop and ignore client-supplied copy', async () => {
  const chapters = tourChapters(plan, 'history')
  assert.equal(chapters.length, 2)
  assert.ok(chapters[1].at > 0.3 && chapters[1].at <= 0.4)
  const unsourcedStart = [{ name: 'Station', at: 0 }, plan.stops[1]]
  const [firstStory] = tourChapters({ ...plan, stops: unsourcedStart }, 'history')
  assert.equal(firstStory.at, chapters[1].at)
  assert.deepEqual(tourChapters(plan, 'food'), [])
  const director = createDirector({
    ensemble: { authorize: (x) => x },
    nearby: () => {
      throw Error('Unexpected lookup')
    },
  })
  const body = { seq: 0, topic: 'history', point: [-120, 45], at: 0, text: 'Untrusted' }
  const first = await director.next(body, null, plan)
  const second = await director.next({ ...body, seq: 1, seen: [first.key], at: 0.39 }, null, plan)
  assert.equal(first.lines.at(-1).text, plan.stops[0].summary)
  assert.equal(second.lines[0].text, plan.stops[1].summary)
  assert.deepEqual(second.sources, [plan.stops[1].source])
})
