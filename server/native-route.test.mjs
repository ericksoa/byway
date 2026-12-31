import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setImmediate as tick } from 'node:timers/promises'
import { exportHorizon } from '../scripts/native-horizon.mjs'
import { nativeScenery } from './native.mjs'
import { routeInventory, routeWorker } from './native-route.mjs'

const route = { distance: 2747.7 }
const full = { start: 0, end: route.distance, rows: [{ at: 20 }] }

test('all ten sections of one short drive share the same signs, roadside and shop lookups', async () => {
  const calls = []
  const inventory = routeInventory(route, {
    signs: async (r, at) => {
      assert.equal(r, route)
      calls.push(['signs', at])
      return full
    },
    roadside: async (r, at) => {
      calls.push(['roadside', at])
      return { ...full, restaurants: ['diner'] }
    },
  })
  for (let i = 0; i < route.distance; i += 300) {
    const { signs, supplemental } = await inventory(i, Math.min(route.distance, i + 300))
    assert.equal(signs, full.rows)
    assert.deepEqual(supplemental.restaurants, ['diner'])
  }
  assert.deepEqual(calls, [
    ['signs', 0],
    ['roadside', 0],
  ])
})

test('one background request refreshes a partial window without replacing valid data early', async () => {
  const next = Promise.withResolvers()
  const starts = []
  const inventory = routeInventory(
    { distance: 12000 },
    {
      signs: async (_, at) => {
        starts.push(at)
        return at ? next.promise : { ...full, end: 4000 }
      },
      roadside: async () => ({ ...full, end: 12000 }),
    },
  )
  await inventory(0, 300)
  assert.equal((await inventory(2400, 2700)).signs, full.rows)
  assert.equal((await inventory(2700, 3000)).signs, full.rows)
  const need = inventory(3600, 3900)
  assert.deepEqual(starts, [0, 3050])
  const rows = [{ at: 4020 }]
  next.resolve({ start: 1800, end: 12000, rows })
  assert.equal((await need).signs, rows)
  assert.equal((await inventory(4000, 4300)).signs, rows)
  assert.equal(starts.length, 2)
})

test('slow or unavailable sources degrade independently, with a retry cooldown and no duplicate work', async () => {
  let now = 0,
    attempts = 0,
    pending = 0
  const deferred = Promise.withResolvers()
  const inventory = routeInventory(route, {
    now: () => now,
    timeout: 5,
    signs: async () => {
      pending++
      return deferred.promise
    },
    roadside: async () => {
      if (!attempts++) throw Error('offline')
      return full
    },
  })
  assert.deepEqual((await inventory(0, 300)).signs, [])
  assert.deepEqual((await inventory(300, 600)).supplemental.rows, [])
  assert.equal(attempts, 1)
  assert.equal(pending, 1)
  deferred.resolve(full)
  await tick()
  now = 61000
  const result = await inventory(600, 900)
  assert.equal(result.signs, full.rows)
  assert.equal(result.supplemental.rows, full.rows)
  assert.equal(attempts, 2)
})

function worker(timeout = 2000) {
  const controller = new AbortController()
  const child = new EventEmitter(),
    messages = []
  const done = Promise.withResolvers()
  child.connected = true
  child.disconnect = () => {
    child.connected = false
    child.emit('disconnect')
    done.resolve()
  }
  child.send = (msg) => messages.push(msg)
  let launches = 0
  const session = routeWorker({
    signal: controller.signal,
    timeout,
    launch(signal, connect) {
      launches++
      signal.addEventListener('abort', child.disconnect, { once: true })
      connect(child)
      return done.promise
    },
  })
  return {
    session,
    child,
    messages,
    controller,
    get launches() {
      return launches
    },
  }
}

test('a single worker exports consecutive sections and ignores stale acknowledgments', async () => {
  const w = worker()
  const pending = w.session.prepare(0)
  assert.equal(w.messages.length, 0)
  w.child.emit('message', { ready: true })
  assert.deepEqual(w.messages, [{ index: 0 }])
  await assert.rejects(w.session.prepare(1), /Another native section/)
  w.child.emit('message', { index: 0, ok: true })
  assert.equal(await pending, true)
  const second = w.session.prepare(1)
  w.child.emit('message', { index: 0, ok: false })
  w.child.emit('message', { index: 1, ok: true })
  assert.equal(await second, true)
  assert.equal(w.launches, 1)
  assert.deepEqual(w.messages, [{ index: 0 }, { index: 1 }])
  await w.session.close()
  assert.equal(w.child.connected, false)
})

test('a broken worker falls back once and a cancelled drive cannot start another export', async () => {
  for (const how of ['crash', 'timeout', 'abort']) {
    const w = worker(10)
    const result = w.session.prepare(0)
    w.child.emit('message', { ready: true })
    if (how === 'abort') {
      w.controller.abort()
      await assert.rejects(result, { name: 'AbortError' })
      await assert.rejects(w.session.prepare(1), { name: 'AbortError' })
    } else {
      if (how === 'crash') w.child.disconnect()
      assert.equal(await result, false)
      assert.equal(await w.session.prepare(1), false)
    }
    assert.equal(w.launches, 1)
    assert.equal(w.child.connected, false)
  }
})

test('neighboring native sections reuse unmodified horizon heights and recompute the local origin', async (t) => {
  const sharp = (await import('sharp')).default
  const tile = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#808000' } })
    .png()
    .toBuffer()
  const folder = await mkdtemp(join(tmpdir(), 'byway-horizon-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(tile))
  const first = await exportHorizon(37.78, -122.41, folder)
  const bytes = await readFile(join(folder, 'horizon.png'))
  const second = await exportHorizon(37.78, -122.41, folder, [100, 0, 0])
  assert.deepEqual(second.origin, [100, 0])
  assert.notDeepEqual(first.tile, second.tile)
  assert.equal(request.mock.callCount(), 9)
  assert.deepEqual(await readFile(join(folder, 'horizon.png')), bytes)
})

test('native HUD receives counts and a dated release, never arbitrary source fields or addresses', () => {
  const pub = {
    buildings: 12,
    details: 135,
    shops: 14,
    trees: 500,
    release: '2026-12-16.0',
    partial: true,
    facades: 0,
  }
  assert.deepEqual(nativeScenery({ ...pub, address: 'Private', url: 'bad' }), pub)
  assert.equal(nativeScenery(), undefined)
  assert.equal(nativeScenery({ ...pub, trees: -1 }), undefined)
  assert.equal(nativeScenery({ ...pub, shops: '14' }), undefined)
  assert.equal(nativeScenery({ ...pub, release: 'https://example.com' }).release, undefined)
})
