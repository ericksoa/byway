import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { videoClock } from '../src/camera-playback.js'
import { matchCamera } from './camera-library.mjs'

test('the drive clock uses the matching part of a film and respects traffic stops and seeks', () => {
  const clock = videoClock(
    {
      startM: 20,
      endM: 80,
      frames: [
        [0, 0],
        [5, 50],
        [8, 50],
        [13, 100],
      ],
    },
    60,
  )
  assert.equal(clock.start, 2)
  assert.equal(clock.end, 11)
  assert.equal(clock.meters(0), 0)
  assert.equal(clock.meters(6), 30)
  assert.equal(clock.speed(6), 0)
  assert.equal(clock.time(30), 5)
  assert.equal(clock.time(40), 9)
  assert.equal(clock.meters(12), 60)
  assert.throws(() =>
    videoClock(
      {
        startM: 5,
        endM: 200,
        frames: [
          [0, 0],
          [1, 20],
        ],
      },
      195,
    ),
  )
})
test('each bundled camera drive matches itself and rejects the return direction', async () => {
  for (const id of ['sf-daly-city', 'blue-gray-trail', 'peljesac']) {
    const { route, frames, sourceUrl } = JSON.parse(
      await readFile('data/camera/' + id + '/drive.json', 'utf8'),
    )
    const road = { ...route, distance: route.distanceM }
    const result = await matchCamera(road)
    assert.equal(result?.id, id)
    assert.equal(result.sourceUrl, sourceUrl)
    const clock = videoClock(result, road.distance)
    assert.ok(Math.abs(clock.end - frames.at(-1).timeS) < 0.01)
    for (const frame of frames) assert.ok(Math.abs(clock.meters(frame.timeS) - frame.distanceM) < 0.1)
    assert.equal(await matchCamera({ ...road, coordinates: road.coordinates.toReversed() }), null)
  }
})
