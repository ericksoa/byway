import assert from 'node:assert/strict'
import test from 'node:test'
import { foodNear, resolveTarget } from './scene-records.mjs'

// Outside the bundled area. The former Palo Alto edge fixture now has
// local results from the Redwood City map, checked below.
const point = [-122.06148, 37.44605]
const row = {
  id: '10bf56b8-91c8-4b83-9d22-8db73469b592',
  name: 'Corner café',
  address: '123 Main St',
  point,
  category: 'cafe',
  operatingStatus: 'open',
  confidence: 0.98,
  url: 'https://explore.overturemaps.org/?feature=places.place.10bf56b8-91c8-4b83-9d22-8db73469b592#18/37.44605/-122.06148',
}
const key = 'overture:' + row.id
const hint = {
  key,
  kind: 'business',
  point: [point[0] + 0.0001, point[1]],
  name: 'Untrusted name',
  address: 'Untrusted address',
  url: 'https://untrusted.test',
}
function enable(t, value = 'true') {
  const previous = process.env.BYWAY_OVERTURE
  t.after(() => {
    if (previous == null) delete process.env.BYWAY_OVERTURE
    else process.env.BYWAY_OVERTURE = previous
  })
  process.env.BYWAY_OVERTURE = value
}

test('Ask RoadLore revalidates a projected storefront by exact ID, frontage and camera distances', async (t) => {
  enable(t)
  const calls = []
  const map = async (options) => {
    calls.push(options)
    return { places: [row] }
  }
  const answer = await resolveTarget(hint, point, undefined, map)
  assert.deepEqual(answer, {
    key,
    kind: 'business',
    title: row.name,
    confidence: row.confidence,
    address: row.address,
    point,
    category: 'cafe',
    sources: [row.url],
  })
  assert.deepEqual(calls[0].point, hint.point)
  assert.equal(calls[0].radiusM, 80)
  assert.equal(calls[0].signal.aborted, false)
  assert.doesNotMatch(JSON.stringify(calls), /untrusted/i)
  for (const change of [{ key: 'overture:invalid' }, { kind: 'landmark' }, { point: [0, 0] }]) {
    assert.equal(await resolveTarget({ ...hint, ...change }, point, undefined, map), undefined)
  }
  assert.equal(calls.length, 1)
  for (const change of [
    { id: row.id.replace('10bf', '1234') },
    { point: [point[0], point[1] + 0.001] },
    { operatingStatus: 'permanently_closed' },
    { confidence: 0.7 },
  ]) {
    assert.equal(
      await resolveTarget(hint, point, undefined, async () => ({ places: [{ ...row, ...change }] })),
      undefined,
    )
  }
  const camera = [point[0], point[1] - 0.0011]
  const relocated = { ...row, point: [point[0], point[1] + 0.0006] }
  assert.equal(
    await resolveTarget(hint, camera, undefined, async () => ({ places: [relocated] })),
    undefined,
  )
})

test('only fall back to mapped food outside local coverage, sorting nearby eateries by distance', async (t) => {
  enable(t)
  let count = 0
  const map = async ({ radiusM }) => {
    count++
    assert.equal(radiusM, 750)
    return {
      places: [
        { ...row, category: 'hotel' },
        { ...row, confidence: 0.92, category: 'restaurant' },
        { ...row, point: [point[0] + 0.001, point[1]], category: 'bakery' },
        { ...row, point: [0, 0] },
        row,
      ],
    }
  }
  const local = await foodNear([-122.40742, 37.78748], undefined, map)
  assert(local.length)
  assert.ok((await foodNear([-122.16148, 37.44605], undefined, map)).length)
  assert.equal(count, 0)
  const result = await foodNear(point, undefined, map)
  assert.equal(count, 1)
  assert.deepEqual(
    result.map((r) => r.category),
    ['cafe', 'bakery'],
  )
  assert(result[0].distance === 0 && result[1].distance > 75)
  assert.equal(result[0].key, key)
})

test('honor cancellation, provider outages and the Overture opt-out', async (t) => {
  enable(t)
  let calls = 0
  const offline = async () => {
    calls++
    throw Error('no connection')
  }
  assert.equal(await resolveTarget(hint, point, undefined, offline), undefined)
  assert.deepEqual(await foodNear(point, undefined, offline), [])
  await assert.rejects(resolveTarget(hint, point, AbortSignal.abort(), offline), { name: 'AbortError' })
  process.env.BYWAY_OVERTURE = 'false'
  assert.equal(await resolveTarget(hint, point, undefined, offline), undefined)
  assert.deepEqual(await foodNear(point, undefined, offline), [])
  assert.equal(calls, 2)
})
