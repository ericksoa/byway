import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { createCanopyProvider } from './canopy.mjs'
import { vegetation } from '../src/vegetation.js'

// A synthetic v6 tile with a canopy near each edge. Most compressed
// scanlines are identical. Build just the requested ranges, not a 4 GiB tile.
const size = 65536,
  world = 2 ** 25
const x = 30,
  y = 30000
const latitude = (j) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * (198 * size + j + 0.5)) / world))) * 180) / Math.PI
const lon = (i) => ((i + 0.5) / world) * 360 - 180
const point = [lon(x), latitude(y)]
function tile() {
  const start = 2 * size * 8 + 4096
  const header = Buffer.alloc(start)
  header.write('II')
  header.writeUInt16LE(43, 2)
  header.writeUInt16LE(8, 4)
  header.writeUInt32LE(16, 8)
  const tags = {
    256: size,
    257: size,
    258: 8,
    259: 8,
    262: 1,
    277: 1,
    278: 1,
    317: 2,
    339: 1,
    273: 512,
    279: 512 + size * 8,
  }
  header.writeUInt32LE(Object.keys(tags).length, 16)
  for (const [n, [key, val]] of Object.entries(tags).entries()) {
    const pos = 24 + n * 20,
      table = +key === 273 || +key === 279
    header.writeUInt16LE(+key, pos)
    header.writeUInt16LE(table ? 16 : 4, pos + 2)
    header.writeUInt32LE(table ? size : 1, pos + 4)
    header.writeUInt32LE(val, pos + 12)
  }
  const blank = deflateSync(Buffer.alloc(size))
  const strips = new Array(size).fill(blank)
  for (let j = -3; j <= 3; j++) {
    const row = Buffer.alloc(size)
    for (const center of [x, size - x]) {
      const h = 14 - Math.abs(j)
      for (let i = -3; i <= 3; i++) row[center + i] = h - Math.abs(i)
      for (let i = 4; i >= -3; i--) row[center + i] -= row[center + i - 1]
    }
    strips[y + j] = deflateSync(row)
  }
  let end = start
  const positions = new Map()
  for (let i = 0; i < size; i++) {
    positions.set(end, i)
    header.writeUInt32LE(end, tags[273] + 8 * i)
    header.writeUInt32LE(strips[i].length, tags[279] + 8 * i)
    end += strips[i].length
  }
  positions.set(end, size)
  return (url, { headers }) => {
    const [, from, to] = headers.Range.match(/^bytes=(\d+)-(\d+)$/).map(Number)
    const part =
      from === 0 ? header : Buffer.concat(strips.slice(positions.get(from), positions.get(to + 1)))
    return new Response(part, {
      status: 206,
      headers: {
        'Content-Length': part.length,
        'Content-Range': 'bytes ' + from + '-' + to + '/' + end,
        ETag: '"test"',
      },
    })
  }
}
const respond = tile()

test('canopy peaks span the date line and overlap without changing location or repeating row reads', async () => {
  const calls = []
  const load = createCanopyProvider({
    request: async (...args) => {
      calls.push(args)
      return respond(...args)
    },
  })
  const first = await load({ point })
  assert.equal(first.partial, false)
  assert.equal(first.sources[0].license, 'CC BY 4.0')
  assert.equal(first.trees.length, 2)
  const ordered = first.trees.sort((a, b) => a[0] - b[0])
  for (const [i, lng] of [lon(x), lon(world - x)].entries()) {
    const [a, b, h] = ordered[i]
    assert.ok(Math.abs(a - lng) < 1e-8 && Math.abs(b - point[1]) < 1e-8)
    assert.equal(h, 14)
  }
  assert.equal(calls.length, 4)
  assert.equal(new Set(calls.map(([url]) => url)).size, 2)
  const next = await load({ point: [lon(120), point[1]] })
  assert.deepEqual(
    next.trees.sort((a, b) => a[0] - b[0]),
    ordered,
  )
  assert.equal(calls.length, 4)
  const north = await load({ point: [lon(120), latitude(y - 100)] })
  assert.deepEqual(
    north.trees.sort((a, b) => a[0] - b[0]),
    ordered,
  )
  assert.equal(calls.length, 6)
  for (const [, req] of calls.slice(4)) assert.equal(req.headers['If-Match'], '"test"')
})

test('missing or corrupt tiles never create trees and leave a successful neighbor usable', async () => {
  let n = 0
  const load = createCanopyProvider({
    request: async (...args) => {
      n++
      return n === 1 ? new Response('unavailable', { status: 403 }) : respond(...args)
    },
  })
  const partial = await load({ point })
  assert.equal(partial.partial, true)
  assert.equal(partial.trees.length, 1)
  const bad = createCanopyProvider({
    request: async (...args) => {
      const r = respond(...args)
      r.headers.set('content-range', 'bytes 0-5/6')
      return r
    },
  })
  assert.deepEqual(await bad({ point }), { trees: [], sources: [], partial: true })
  assert.deepEqual(await load({ point, signal: AbortSignal.abort() }), {
    trees: [],
    sources: [],
    partial: true,
  })
  assert.equal((await load({ point: [0, 91] })).partial, true)
  assert.equal(n, 3)
})

test('only inferred trunks move off the curb and respect the side-road mask', () => {
  const trunks = []
  const check = (x, inferred) => {
    const clearance = {
      point(u) {
        trunks.push(u)
        return true
      },
    }
    const surface = {
      ground: () => 0,
      type: () => 1,
      closest: () => ({ x: 0, z: 0, half: 4 }),
      blocked: (u, v, r, mapped) => !mapped && u > 8,
    }
    vegetation({}, { trees: [{ x, z: 0, height: 12, inferred }] }, 0, 0, clearance, surface)
  }
  check(4.7, true)
  check(4.7, false)
  check(9, true)
  check(9, false)
  assert.deepEqual(trunks, [5.68, 4.7, 9])
})
