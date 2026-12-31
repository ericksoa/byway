import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import test from 'node:test'
import { promisify } from 'node:util'
import { nativeExecutable, nativeSight } from './native.mjs'

test('native sightings only expose the projected identity and bounded measurements', () => {
  const target = {
    key: 'n1',
    name: 'Example',
    kind: 'business',
    point: [-122.41, 37.77],
    address: '1 Main St',
    category: 'bakery',
    x: 0.5,
    y: 0.2,
    distanceM: 22.6,
    score: 1.4,
  }
  assert.deepEqual(nativeSight({ ...target, samples: [[1, 2, 3]], normal: [0, 1] }), target)
  assert.equal(nativeSight(null), null)
  for (const update of [
    { key: null },
    { name: 'abc\n' },
    { name: 'x'.repeat(181) },
    { kind: 'unknown' },
    { point: [0, 95] },
    { point: [-181, 0] },
    { point: [0, 0, 0] },
    { x: -0.1 },
    { y: 1.01 },
    { distanceM: Infinity },
    { score: NaN },
  ])
    assert.equal(nativeSight({ ...target, ...update }), null)
})

// Opt in to creating a local Metal window. No scene export or network access.
test(
  'Metal checks live depth and rejects sky, off-screen and hidden samples',
  { skip: process.env.BYWAY_TEST_METAL !== '1' },
  async () => {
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
        'res://sights_test.gd',
      ],
      { timeout: 20000, env: { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR } },
    )
    assert.doesNotMatch(stderr, /ERROR/)
    const rows = stdout
      .split('\n')
      .filter((s) => s.startsWith('SIGHTS '))
      .map((s) => JSON.parse(s.slice(7)))
    assert.deepEqual(
      rows.map((list) => list.map((s) => s.key)),
      [['visible'], ['blocked', 'visible']],
    )
    assert.ok(rows[0][0].x > 0.5 && rows[0][0].y < 0.5)
  },
)
