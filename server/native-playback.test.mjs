import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import { nativeExecutable } from './native.mjs'

test(
  'Metal rate clicks move the clock, update while paused and survive a section change',
  { skip: process.env.BYWAY_TEST_METAL !== '1' },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'byway-speed-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    for (const i of [0, 1]) {
      const part = join(dir, String(i))
      await mkdir(part)
      const scene = {
        schema: 'byway.native.v1',
        city: 'fixture',
        byteLength: 0,
        materials: [],
        meshes: [],
        mapRoads: [],
        center: [37, -122],
        fps: 1,
        fov: 60,
        route: {
          from: { name: 'Start' },
          to: { name: 'End' },
          distance: 40,
          coordinates: [
            [-122, 37],
            [-122, 37.00036],
          ],
          roads: [],
        },
        frames: [0, 1, 2].map((timeS) => ({
          timeS,
          distanceM: i * 20 + timeS * 10,
          position: [0, 1.6, -10 * timeS],
          quaternion: [0, 0, 0, 1],
          cars: [],
        })),
      }
      await writeFile(join(part, 'scene.json'), JSON.stringify(scene))
      await writeFile(join(part, 'scene.bin'), '')
      await writeFile(join(part, 'READY'), '')
    }
    const play = async (weather) => {
      const { stdout, stderr } = await promisify(execFile)(
        nativeExecutable(),
        [
          '--position',
          '-6000,-6000',
          '--rendering-driver',
          'metal',
          '--audio-driver',
          'Dummy',
          '--path',
          'native',
          '--script',
          'res://playback_test.gd',
          '--',
          '--width=960',
          '--height=540',
          '--camera=driver',
          ...weather,
          '--scene=' + join(dir, '0'),
          '--stream=' + dir,
        ],
        {
          timeout: 35000,
          killSignal: 'SIGKILL',
          env: { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR },
        },
      )
      assert.doesNotMatch(stderr, /ERROR/)
      return JSON.parse(
        stdout
          .split('\n')
          .find((l) => l.startsWith('PLAYBACK '))
          .slice(9),
      )
    }
    const result = await play([])
    assert.deepEqual(result.weather, {})
    assert.deepEqual(result.rates, [2, 2.25, 3, 0.5, 1, 2, 2, 3])
    assert.equal(result.moved, 0.1)
    assert.equal(result.paused, result.moved)
    assert.equal(result.section, 1)
    assert.equal(result.seeks, 2)
    const { weather } = await play(['--weather=ice'])
    assert.equal(weather.driver, true)
    assert.equal(weather.chase, false)
    assert.ok(Math.abs(weather.elapsed - 2.075) < 1e-5)
    assert.ok(Math.abs(weather.wind[0] + 20 * 0.44704) < 1e-5)
    assert.deepEqual(weather.wind.slice(1), [0, 0])
    assert.ok(Math.abs(result.remainder - 0.075) < 1e-6)
  },
)
