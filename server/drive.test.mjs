import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { routeBetween } from './routes.mjs'
import { getStories } from './stories.mjs'
import { signsFor } from './signs.mjs'
import { trackFor } from '../src/trip.js'
import { matchSigns } from '../src/sign-match.js'
import { loadCity, listCities } from '../src/cities.js'
import { cityControls, citySigns } from '../src/city-signs.js'

const trips = [
  ['seattle-snoqualmie', 'Seattle', 'Snoqualmie Falls'],
  ['seattle-rainier', 'Seattle', 'Mount Rainier'],
  ['sf-monterey', 'San Francisco', 'Monterey'],
  ['sf-oakland', 'San Francisco', 'Oakland'],
]
test('route measures and sign references follow the same road in either direction', async () => {
  for (const [id, a, b] of trips)
    for (const reverse of [false, true]) {
      const route = await routeBetween(reverse ? b : a, reverse ? a : b)
      const track = trackFor(route)
      assert.deepEqual(track.point(0), route.coordinates[0])
      assert.deepEqual(track.point(route.distance), route.coordinates.at(-1))
      const signs = await signsFor(id, reverse)
      assert.ok(signs.some((s) => s.type === 'exit'))
      for (const sign of signs) {
        const [x, y] = track.point(sign.at)
        const [lon, lat] = sign.point
        assert.ok(Math.hypot(lon - x, lat - y) < 0.000012)
        assert.ok(
          sign.sources.length &&
            sign.sources.every((url) => url.startsWith('https://www.openstreetmap.org/')),
        )
        if (sign.type === 'speed')
          assert.ok(sign.limit > 0 && ['traffic_sign', 'maxspeed'].includes(sign.evidence))
      }
    }
})

test('offline guide chapters have playable files and sources, including reverse playback', async () => {
  for (const [id] of trips)
    for (const topic of ['history', 'food', 'economy']) {
      const forward = await getStories({ id, topic })
      const back = await getStories({ id, topic, reverse: true })
      assert.equal(forward[0].at, 0)
      assert.equal(back[0].at, 0)
      assert.deepEqual(
        back.map((x) => x.text),
        forward.map((x) => x.text).reverse(),
      )
      for (const [i, c] of forward.entries()) {
        assert.ok(c.sources.length && c.sources.every((s) => new URL(s).protocol === 'https:'))
        assert.ok(i === 0 || c.at > forward[i - 1].at)
        assert.ok((await readFile('public' + c.audio)).length > 20000)
      }
    }
})

test('Seattle inventory and San Francisco crossings preserve different kinds of evidence', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => {
    assert.ok(path.startsWith('/cities/') || path.startsWith('/signs/cities/'))
    return new Response(await readFile('public' + path))
  })
  assert.ok((await listCities()).length >= 348)
  for (const [id, a, b] of [trips[0], trips[2]]) {
    const route = await routeBetween(a, b),
      track = trackFor(route)
    const city = await loadCity(route.from.lat, route.from.lon)
    const controls = await cityControls(city),
      crossings = await citySigns(city)
    const [plate] = matchSigns({ city, track, route, controls, crossings, d: 0 })
    if (id === 'seattle-snoqualmie') {
      assert.equal(plate.id, 'SGN-144581')
      assert.equal(plate.evidence, 'inventory')
      assert.equal(plate.name, '5th Ave')
      assert.ok(plate.sources[0].includes('SGN-144581'))
    } else {
      assert.equal(plate.evidence, 'intersection')
      assert.equal(plate.name, 'Powell Street')
    }
  }
})
