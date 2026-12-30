import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, rm, writeFile, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { matchCamera, serveCamera } from './camera-library.mjs'

const xy = (x, y = 0) => [-122 + x / 88500, 37 + y / 111195]
const full = [xy(0), xy(100), xy(100, 100)]
const capture = {
  schema: 'byway.capture.v1',
  title: 'A recorded turn',
  date: '2026-06-20',
  sources: [{ name: 'Capture owner', url: 'https://example.org/capture' }],
  route: {
    from: 'First',
    to: 'Last',
    distanceM: 200,
    coordinates: full,
    roads: [
      { at: 0, name: 'First' },
      { at: 100, name: 'Last' },
    ],
  },
  frames: [
    [0, 0],
    [2, 50],
    [5, 50],
    [7, 100],
    [11, 200],
  ].map(([timeS, distanceM]) => {
    const [longitude, latitude] = xy(Math.min(distanceM, 100), Math.max(0, distanceM - 100))
    return { timeS, distanceM, longitude, latitude }
  }),
}
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'byway-test-'))
  const old = process.env.BYWAY_CAMERA_DIR
  process.env.BYWAY_CAMERA_DIR = root
  t.after(async () => {
    if (old === undefined) delete process.env.BYWAY_CAMERA_DIR
    else process.env.BYWAY_CAMERA_DIR = old
    await rm(root, { recursive: true, force: true })
  })
  async function add(id, meta) {
    const dir = join(root, id)
    await mkdir(dir)
    await writeFile(join(dir, 'drive.json'), JSON.stringify(meta))
    await writeFile(join(dir, 'drive.mp4'), '0123456789')
    return dir
  }
  const server = createServer(async (req, res) => {
    if (!(await serveCamera(req, res))) res.writeHead(404).end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const get = (path = '', init) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/camera' + path, init)
  return { add, get, root }
}
test('ordered matching requires the whole subroute and preserves elapsed time at a stop', async (t) => {
  const { add } = await fixture(t)
  await add('byway-test-turn', capture)
  const route = { distance: 130, coordinates: [xy(30), xy(100), xy(100, 60)] }
  const camera = await matchCamera(route)
  assert.equal(camera.id, 'byway-test-turn')
  assert.ok(Math.abs(camera.startM - 30) < 0.3 && Math.abs(camera.endM - 160) < 0.3)
  assert.deepEqual(camera.frames, [
    [0, 0],
    [2, 50],
    [5, 50],
    [7, 100],
    [11, 200],
  ])
  assert.equal(await matchCamera({ ...route, coordinates: route.coordinates.toReversed() }), null)
  assert.equal(await matchCamera({ ...route, coordinates: [xy(30), xy(30, 60), xy(100, 60)] }), null)
  assert.equal(
    await matchCamera({ ...route, coordinates: [xy(30, 50), xy(100, 50), xy(100, 110)] }),
    null,
  )
  assert.equal(await matchCamera({ ...route, coordinates: [xy(30), xy(100), xy(100, 130)] }), null)
})
test('library exposes only complete local clips and trims a render to its recorded interval', async (t) => {
  const { add, get, root } = await fixture(t)
  const dir = await add('byway-test-render', {
    ...capture,
    schema: 'byway.drive.v1',
    frames: capture.frames.slice(1, 4).map((f) => ({ ...f, timeS: f.timeS - 2 })),
  })
  await add('byway-test-invalid', { ...capture, frames: capture.frames.toReversed() })
  await add('byway-test-displaced', {
    ...capture,
    frames: capture.frames.map((f) => ({ ...f, latitude: 42 })),
  })
  await symlink(dir, join(root, 'byway-test-escape'))
  await symlink(join(dir, 'drive.json'), join(dir, 'poster.jpg'))
  const list = (await (await get()).json()).filter((item) => item.id.startsWith('byway-test-'))
  assert.equal(list.length, 1)
  assert.equal(list[0].kind, 'rendered')
  assert.equal(list[0].frames, undefined)
  assert.equal(list[0].poster, null)
  const route = await (await get('/byway-test-render/route')).json()
  assert.equal(route.distance, 50)
  assert.equal(route.duration, 5)
  assert.deepEqual(route.roads, [{ at: 0, name: 'First' }])
  assert.deepEqual(route.camera.frames, [
    [0, 0],
    [3, 0],
    [5, 50],
  ])
  assert.deepEqual(route.attribution, capture.sources)
  for (const path of [
    '/byway-test-escape/video',
    '/byway-test-render/poster',
    '/byway-test-render/drive.json',
    '/..%2Fhidden/video',
  ])
    assert.equal((await get(path)).status, 404)
})
test('camera media supports byte seeks, suffix requests, HEAD and invalid ranges', async (t) => {
  const { get, add } = await fixture(t)
  const dir = await add('byway-test-media', capture)
  await writeFile(join(dir, 'poster.jpg'), 'poster')
  const path = '/byway-test-media/video'
  const head = await get(path, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('content-length'), '10')
  assert.equal(head.headers.get('content-type'), 'video/mp4')
  assert.equal(await head.text(), '')
  assert.equal(await (await get('/byway-test-media/poster')).text(), 'poster')
  for (const [range, expected] of [
    ['bytes=3-6', '3456'],
    ['bytes=-3', '789'],
    ['bytes=7-', '789'],
    ['bytes=8-99', '89'],
  ]) {
    const res = await get(path, { headers: { range } })
    assert.equal(res.status, 206)
    assert.equal(await res.text(), expected)
  }
  for (const range of ['bytes=12-', 'bytes=5-1', 'bytes=-0', 'bytes=', 'bytes=0-3,7-8']) {
    const res = await get(path, { headers: { range } })
    assert.equal(res.status, 416)
    assert.equal(res.headers.get('content-range'), 'bytes */10')
  }
})
