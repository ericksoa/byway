import test from 'node:test'
import assert from 'node:assert/strict'
import { comparePass, districtJobs, prepareDistrict } from '../scripts/district-queue.mjs'

const point = (x, y) => [x / 111320, y / 111320]
const ring = (x, y) => [point(x, y), point(x + 8, y), point(x + 8, y + 16), point(x, y + 16)]
const building = ['w1', ring(10, 8), { use: 'retail' }]
const tile = {
  bbox: [-0.01, -0.01, 0.01, 0.01],
  key: '16/32768/32767',
  sources: { osm: { buildings: '2026-01-01', places: '2026-01-02' } },
  roads: [['w42', [point(0, -50), point(0, 50)], 'Market Street']],
  buildings: [building],
  places: [],
}
const view = { point: point(0, 0), way: 42, drive: 0, file: 'shots/0000-001.jpg', at: 62 }
function review(changes = {}, views = [view], known = new Map(), closures = []) {
  const model = prepareDistrict([{ ...tile, ...changes }], known, closures)
  return districtJobs('district', model, views).queue
}
test('one forward-facing view per import tile and way, with an actual saved station', () => {
  const views = [view, { ...view, point: point(0, -20), at: 42, file: 'shots/0000-000.jpg' }]
  const queue = review({}, views)
  assert.equal(queue.length, 1)
  const [{ id, properties: p }] = queue
  assert.equal(id, 'w1')
  assert.equal(p.rank, 1)
  assert.equal(p.viewCount, 2)
  assert.equal(p.tile, tile.key)
  assert.equal(p.stationM, view.at)
  assert.equal(p.view, view.file)
  assert.equal(p.road, 'Market Street')
  assert.deepEqual(queue, review({}, views.toReversed()))
  assert.equal(review({}, [{ ...view, reverse: true }]).length, 0)
  assert.equal(review({}, [{ ...view, way: 99 }]).length, 0)
  assert.equal(review({}, [{ ...view, point: point(45, 0) }]).length, 0)
})
test('homes obscure walls and cannot be nominated by single points or directory matches', () => {
  const interior = {
    name: 'Unverified Company',
    id: 'n8',
    point: point(14, 13),
    category: 'cafe',
    address: 'Private test text',
  }
  const blank = ['w1', building[1], {}]
  const withPoint = { buildings: [blank], places: [interior] }
  const lead = review(withPoint)
  assert.equal(lead[0].properties.category, 'public-use-lead')
  assert.equal(lead[0].properties.evidenceId, 'n8')
  assert.doesNotMatch(JSON.stringify(lead), /Unverified Company|Private test text/)
  assert.deepEqual(review({ ...withPoint, places: [{ ...interior, id: 'overture:listing' }] }), [])
  assert.deepEqual(review({ ...withPoint, buildings: [['w1', building[1], { use: 'house' }]] }), [])
  assert.deepEqual(review({ buildings: [building, ['w2', ring(1, 0), { use: 'house' }]] }), [])
  assert.deepEqual(
    review({ places: [interior, { ...interior, id: 'n9', name: 'Different listing' }] }),
    [],
  )
})
test('existing wall work and known closures are not reopened by a later snapshot', () => {
  assert.deepEqual(review({}, [view], new Map([[1, { need: 'covered' }]])), [])
  assert.deepEqual(review({}, [view], new Map([[1, { need: 'verify-reference' }]])), [])
  assert.deepEqual(review({}, [view], new Map(), [{ id: 'w1' }]), [])
})
test('a missing repeat observation is separate from a newly photographed wall', () => {
  assert.deepEqual(
    comparePass(
      { jobs: [{ ways: [1, 2, 3] }] },
      [{ ways: [2, 4] }],
      new Map([[1, { need: 'covered' }]]),
    ),
    { covered: [1], remaining: 1, otherRemovals: [3], added: [4] },
  )
})
