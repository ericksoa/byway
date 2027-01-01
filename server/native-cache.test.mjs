import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
  lstat,
  readdir,
  rm,
  unlink,
  utimes,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { sectionCache } from './native-cache.mjs'
import { prewarmNative } from './native.mjs'

const route = {
  preset: 'sf-oakland',
  reverse: false,
  from: 'San Francisco',
  to: 'Oakland',
  distance: 2400,
  coordinates: [
    [1, 2],
    [3, 4],
  ],
}
const settings = { offset: 0, length: 300, speed: 12, fps: 30, hour: 16.45 }
async function fixture(t, limit = 480 * 1024 * 1024) {
  const root = await mkdtemp(join(tmpdir(), 'byway-section-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const base = join(root, 'cache')
  for (const path of [
    'src/roadway.js',
    'public/surface/test.webp',
    'package-lock.json',
    'scripts/native-scene.mjs',
    'scripts/native-horizon.mjs',
    'server/signs.mjs',
    'server/roadside.mjs',
    'server/routes.mjs',
    'data/routes/sf-oakland.json',
    'data/routes/sf-oakland-reverse.json',
  ]) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(
      join(root, path),
      path.endsWith('.json')
        ? JSON.stringify({ ...route, reverse: path.endsWith('-reverse.json') })
        : 'asset',
    )
  }
  let id = 0
  const build = async (out) => {
    await mkdir(join(out, 'textures'), { recursive: true })
    await writeFile(join(out, 'scene.bin'), Buffer.alloc(512, 123))
    await writeFile(
      join(out, 'scene.json'),
      JSON.stringify({
        schema: 'byway.native.v1',
        byteLength: 512,
        materials: [{ map: { path: 'textures/0.png' } }],
      }),
    )
    await writeFile(join(out, 'textures/0.png'), 'image')
  }
  const go = async (
    options = {},
    trip = route,
    controller = new AbortController(),
    generate = build,
  ) => {
    const out = join(root, 'job-' + ++id)
    const run = sectionCache(root, trip, { base, limit })
    const status = await run({ ...settings, ...options }, out, controller.signal, () => generate(out))
    return { out, status }
  }
  return { root, base, go, build }
}

test('a repeated canonical section is linked with textures and can be released independently', async (t) => {
  const { go, base } = await fixture(t)
  const first = await go()
  assert.equal(first.status, 'stored')
  const second = await go()
  assert.equal(second.status, 'hit')
  for (const file of ['scene.bin', 'scene.json', 'textures/0.png']) {
    assert.equal((await lstat(join(first.out, file))).ino, (await lstat(join(second.out, file))).ino)
  }
  await rm(first.out, { recursive: true })
  assert.equal(await readFile(join(second.out, 'textures/0.png'), 'utf8'), 'image')
  const entry = join(base, (await readdir(base))[0])
  await unlink(join(entry, 'textures/0.png'))
  assert.equal((await go()).status, 'stored')
  assert.equal((await go()).status, 'hit')
  assert.equal((await readdir(base)).length, 1)
})

test('custom addresses, noncanonical presets, seeks and later sections leave no persistent data', async (t) => {
  const { go, base } = await fixture(t)
  for (const trip of [
    { ...route, preset: undefined },
    { ...route, from: 'private address' },
  ]) {
    assert.equal((await go({}, trip)).status, 'uncached')
  }
  for (const offset of [45, 3600, 3900]) assert.equal((await go({ offset })).status, 'uncached')
  await assert.rejects(lstat(base), { code: 'ENOENT' })
  await assert.rejects(prewarmNative({ preset: '../user-home' }), /Choose a preset/)
  await assert.rejects(prewarmNative({ sections: 13 }), /one to twelve/)
})

test('settings, geometry, route direction and texture bytes participate in cache identity', async (t) => {
  const { root, go } = await fixture(t)
  for (const setting of [
    {},
    { offset: 300 },
    { offset: 600 },
    { length: 280 },
    { speed: 11.5 },
    { fps: 24 },
    { hour: 11 },
  ]) {
    assert.equal((await go(setting)).status, 'stored')
    assert.equal((await go(setting)).status, 'hit')
  }
  assert.equal((await go({}, { ...route, reverse: true })).status, 'stored')
  for (const name of ['src/roadway.js', 'public/surface/test.webp', 'scripts/native-scene.mjs']) {
    await writeFile(join(root, name), 'other')
    assert.equal((await go()).status, 'stored')
  }
})

test('least recently used sections leave active jobs intact and oversized sections are skipped', async (t) => {
  const { go, base } = await fixture(t, 1700)
  const one = await go()
  await go({ offset: 300 })
  for (const entry of await readdir(base)) await utimes(join(base, entry), 1, 1)
  assert.equal((await go()).status, 'hit')
  await go({ offset: 600 })
  assert.equal((await readdir(base)).length, 2)
  assert.equal((await go()).status, 'hit')
  assert.equal((await go({ offset: 300 })).status, 'stored')
  assert.equal((await readFile(join(one.out, 'scene.bin'))).length, 512)
  const tiny = await fixture(t, 10)
  assert.equal((await tiny.go()).status, 'uncached')
})

test('cancellation before or after generation never publishes a section', async (t) => {
  const { go, base, build } = await fixture(t)
  const controller = new AbortController()
  await assert.rejects(
    go({}, route, controller, async (out) => {
      await build(out)
      controller.abort()
    }),
    { name: 'AbortError' },
  )
  await assert.rejects(go({}, route, controller), { name: 'AbortError' })
  await assert.rejects(lstat(base), { code: 'ENOENT' })
  const stopped = new AbortController()
  stopped.abort()
  await assert.rejects(prewarmNative({ signal: stopped.signal }), { name: 'AbortError' })
})

test('only reproducible preset city and mileage data may enter the persistent cache', async (t) => {
  const { go } = await fixture(t)
  const enriched = { ...route, cities: [], distanceBoards: [] }
  assert.equal((await go({}, enriched)).status, 'stored')
  assert.equal((await go({}, enriched)).status, 'hit')
  assert.equal((await go({}, { ...enriched, cities: [{ name: 'private' }] })).status, 'uncached')
})

test('3x has twelve sections of lead and caches the last eligible preset section', async (t) => {
  const { sectionLead } = await import('./native.mjs')
  const { sectionCount, sectionLength } = await import('./native-cache.mjs')
  assert.deepEqual([0.5, 1, 2, 3].map(sectionLead), [4, 4, 8, 12])
  assert.equal(sectionCount, 12)
  const { go, root } = await fixture(t)
  const long = { ...route, distance: 12000 }
  await writeFile(join(root, 'data/routes/sf-oakland.json'), JSON.stringify(long))
  const offset = (sectionCount - 1) * sectionLength
  assert.equal((await go({ offset }, long)).status, 'stored')
  assert.equal((await go({ offset }, long)).status, 'hit')
  assert.equal((await go({ offset: offset + sectionLength }, long)).status, 'uncached')
  assert.equal((await go({ offset }, { ...long, from: 'private address' })).status, 'uncached')
})

test('a correction applied while exporting cannot enter the public preset cache', async (t) => {
  const { go, build } = await fixture(t)
  const item = await go({}, route, undefined, async (out) => {
    await build(out)
    const path = join(out, 'scene.json')
    const scene = JSON.parse(await readFile(path))
    await writeFile(path, JSON.stringify({ ...scene, privateScenery: true }))
  })
  assert.equal(item.status, 'uncached')
  assert.equal((await go()).status, 'stored')
})
