import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { reviewPair } from '../scripts/review-pair.mjs'

const same = {
  trees: 'sparse',
  fence: 'unclear',
  hedge: 'absent',
  path: 'visible',
  buildings: 'detached',
}
const original = { view: 'street', left: same, right: same }
const generated = {
  ...original,
  left: { ...same, trees: 'none', fence: 'visible' },
  right: { ...same, path: 'absent' },
}
const fields = {
  reference: 'docs/field/neighborhoods/calgary-after.jpg',
  render: 'docs/field/neighborhoods/calgary-before.jpg',
  stationM: 135,
  referenceKind: 'render',
}

function mock(results, calls) {
  return async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) })
    if (url.endsWith('/show')) return Response.json({ capabilities: ['vision', 'completion'] })
    return Response.json({ done_reason: 'stop', message: { content: JSON.stringify(results.shift()) } })
  }
}
test('review a matched pair locally and retain only controlled, non-ambiguous differences', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'byway-review-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const reference = join(dir, 'private-name.jpg')
  await sharp({ create: { width: 1600, height: 900, channels: 3, background: 'red' } })
    .withExif({ IFD0: { Artist: 'private-exif' } })
    .jpeg()
    .toFile(reference)
  const calls = []
  const result = await reviewPair(
    { ...fields, reference },
    { request: mock([original, generated], calls) },
  )
  assert.equal(calls.length, 3)
  assert.equal(result.stationM, 135)
  assert.ok(result.cautions.some((s) => s.includes('photograph')))
  assert.deepEqual(
    result.findings.map((f) => [f.side, f.feature, f.reference, f.render]),
    [
      ['left', 'trees', 'sparse', 'none'],
      ['right', 'path', 'visible', 'absent'],
    ],
  )
  assert.ok(result.findings.every((f) => f.check.length > 20))
  for (const { url, body, init } of calls) {
    assert.equal(new URL(url).origin, 'http://127.0.0.1:11434')
    assert.equal(init.redirect, 'error')
    assert.equal(body.model, 'llava:7b')
    assert.ok(!init.body.includes('private-name'))
    if (!url.endsWith('/chat')) continue
    const payload = Buffer.from(body.messages[0].images[0], 'base64')
    const { exif, width } = await sharp(payload).metadata()
    assert.equal(exif, undefined)
    assert.equal(width, 1024)
  }
  assert.doesNotMatch(JSON.stringify(result), /private-name|private-exif|data:image/)
})

test('an unknown, hosted or text-only model receives no imagery', async () => {
  for (const data of [
    { capabilities: ['completion'] },
    { capabilities: ['vision'], remote_host: 'example.com' },
    { capabilities: ['vision'], remote_model: 'hosted' },
    null,
  ]) {
    const urls = []
    await assert.rejects(
      reviewPair(fields, {
        request: async (url, init) => {
          urls.push(url)
          assert.ok(!init.body.includes('images'))
          return data ? Response.json(data) : new Response('private provider error', { status: 404 })
        },
      }),
      /vision support|Ollama/,
    )
    assert.deepEqual(urls, ['http://127.0.0.1:11434/api/show'])
  }
  for (const model of ['', 'vision:cloud', 'https://host/model', '../escape'])
    await assert.rejects(reviewPair({ ...fields, model }), /local/)
})

test('suppress mismatched views and reject model commands, bad local inputs and cancelled jobs', async () => {
  const report = await reviewPair(fields, {
    request: mock([{ ...original, view: 'aerial' }, generated], []),
  })
  assert.deepEqual(report.findings, [])
  assert.ok(report.cautions.some((s) => s.includes('withheld')))
  for (const row of [
    { ...original, url: 'ignored' },
    { ...original, left: { ...same, fence: 'run command' } },
    null,
  ]) {
    await assert.rejects(reviewPair(fields, { request: mock([row], []) }), /invalid survey/)
  }
  const calls = []
  await assert.rejects(
    reviewPair({ ...fields, render: 'https://example.org/leaf.png' }, { request: mock([], calls) }),
    /local still/,
  )
  assert.equal(calls.length, 1)
  await assert.rejects(reviewPair({ ...fields, stationM: -1 }), /non-negative/)
  await assert.rejects(reviewPair(fields, { signal: AbortSignal.abort() }), { name: 'AbortError' })
})
