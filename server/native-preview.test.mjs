import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { materialTextures, sectionUploader, waitForSurvey } from '../src/native-export.js'

test('native pavement and foliage retain their schema without uploading redundant atlases', async () => {
  const fields = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']
  const source = Object.fromEntries(fields.map((field) => [field, { path: field }]))
  for (const name of ['asphalt', 'paint', 'concrete', 'bark', 'broadleaf', 'canopies', 'boughs']) {
    const out = { name }
    await materialTextures(out, source, () => assert.fail('Unexpected upload'))
    for (const key of fields) assert.equal(out[key], null)
  }
  for (const name of ['terrain', 'walls0', 'glazing', 'signs', 'placards']) {
    const out = { name }
    await materialTextures(out, source, async (t) => t)
    assert.deepEqual(out, { name, ...source })
  }
})

test('only identical large textures can copy from the preceding section and missing copies retry with bytes', async () => {
  const input = Buffer.alloc(20000, 0xf1)
  const id = createHash('sha256').update(input).digest('hex')
  const requests = []
  const request = async (url, options) => {
    requests.push([url, options.headers?.['X-Byway-Copy'], options.body?.size])
    return new Response(null, { status: requests.length === 4 ? 409 : 200 })
  }
  const send = sectionUploader('/export/', [id], request)
  await send('textures/7.webp', new Blob([input]))
  await send('scene.bin', new Blob([input]))
  const changed = Buffer.from(input)
  changed[changed.length - 1]++
  await send('textures/8.webp', new Blob([changed]))
  await send('textures/9.webp', new Blob([input]))
  await sectionUploader('/new/', [], request)('textures/7.webp', new Blob([input]))
  assert.deepEqual(requests, [
    ['/export/textures/7.webp', id, undefined],
    ['/export/scene.bin', undefined, input.length],
    ['/export/textures/8.webp', undefined, input.length],
    ['/export/textures/9.webp', id, undefined],
    ['/export/textures/9.webp', undefined, input.length],
    ['/new/textures/7.webp', undefined, input.length],
  ])
})

test('native survey waits for actual completion, including an empty survey, with a hard limit', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { promise, resolve } = Promise.withResolvers()
  let done = false
  const first = waitForSurvey(promise).then(() => {
    done = true
  })
  await Promise.resolve()
  assert.equal(done, false)
  resolve([])
  await first
  assert.equal(done, true)
  const stalled = waitForSurvey(new Promise(() => {}), 15)
  t.mock.timers.tick(15)
  await stalled
  await waitForSurvey(null)
})
