import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { matchCamera } from './camera-library.mjs'
import { scanRoute } from '../src/scan-playback.js'
import { videoClock } from '../src/camera-playback.js'
import { trackFor } from '../src/trip.js'

const json = async (file) => JSON.parse(await readFile(file))
test('neural captures have a depth cell, pose and exposure for every source frame', async () => {
  for (const id of ['sf-daly-city', 'blue-gray-trail', 'peljesac']) {
    const doc = await json('data/camera/' + id + '/drive.json')
    const camera = await matchCamera({ ...doc.route, distance: doc.route.distanceM })
    assert.equal(camera.id, id)
    const d = camera.neural,
      root = 'public' + d.root + '/'
    const car = await json(root + 'trajectory.json')
    const light = await json(root + 'exposure.json')
    assert.equal(car.length, d.frames)
    assert.equal(light.length, d.frames)
    assert.ok(light.every((x) => Number.isFinite(x) && x > 0))
    assert.ok(
      car.every(
        (row) =>
          row.length === 6 && row.every(Number.isFinite) && row[2] > 0 && row[5] >= 0 && row[5] <= 1,
      ),
    )
    assert.equal(Math.round(camera.duration * d.fps), d.frames)
    for (let i = 0; i < d.sheets; i++) {
      const bytes = await readFile(root + String(i).padStart(3, '0') + '.webp')
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
      // Parse the lossless or lossy WebP image dimensions without decoding
      // millions of depth values or initializing a browser.
      const kind = bytes.toString('ascii', 12, 16)
      let w, h
      if (kind === 'VP8 ') {
        w = bytes.readUInt16LE(26) & 16383
        h = bytes.readUInt16LE(28) & 16383
      } else if (kind === 'VP8L') {
        const wh = bytes.readUInt32LE(21)
        w = (wh & 16383) + 1
        h = ((wh >>> 14) & 16383) + 1
      } else {
        assert.equal(kind, 'VP8X')
        w = 1 + bytes.readUIntLE(24, 3)
        h = 1 + bytes.readUIntLE(27, 3)
      }
      assert.deepEqual([w, h], [5 * d.width, (d.fps / 5) * d.height])
    }
  }
})

test('scan cameras retain their original route, timestamps and packed Gaussian count', async () => {
  const { route } = await json('data/camera/sf-daly-city/drive.json')
  const full = { ...route, distance: route.distanceM }
  full.camera = await matchCamera(full)
  assert.equal(full.camera.neural.scans.length, 2)
  for (const scan of full.camera.neural.scans) {
    const path = 'public' + full.camera.neural.root + '/' + scan.slug
    const m = await json(path + '/scene.json')
    assert.equal(m.source, full.camera.id)
    assert.equal(m.indices[0], scan.first)
    assert.equal(m.indices.at(-1), scan.last)
    assert.equal(m.poses.length, m.indices.length)
    assert.equal(m.count, scan.count)
    assert.equal((await stat(path + '/scene.bin')).size, 20 * m.count)
    const sub = scanRoute(full, scan)
    const clock = videoClock(sub.camera, sub.distance)
    assert.ok(Math.abs(clock.start - scan.first / m.fps) < 0.001)
    assert.ok(Math.abs(clock.end - scan.last / m.fps) < 0.001)
    assert.ok(sub.distance > 30 && sub.distance < 70)
    const track = trackFor(full),
      slice = trackFor(sub)
    for (const u of [0, 0.5, 1]) {
      const pt = slice.point(u * sub.distance),
        expected = track.point(sub.camera.startM + u * sub.distance)
      assert.ok(Math.hypot(pt[0] - expected[0], pt[1] - expected[1]) < 1e-6)
    }
  }
})
