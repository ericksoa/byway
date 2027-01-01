import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDemographics } from './area-demographics.mjs'

const point = { lat: 45.54061, lon: -122.38762 }
const profile = {
  GEOID: '41051010305',
  NAME: 'Census Tract 103.05',
  County: 'Multnomah County',
  State: 'Oregon',
  B01001_001E: 3494,
  B01001_001M: 526,
  B01001_calc_numLT18E: 727,
  B01001_calc_numLT18M: 185,
  B01001_calc_numGE65E: 706,
  B01001_calc_numGE65M: 151,
  B01002_001E: 42,
  B01002_001M: 1.8,
  B19049_001E: 85995,
  B19049_001M: 16137,
  B25002_002E: 1437,
  B25002_002M: 198,
  B25003_002E: 1202,
  B25003_002M: 194,
  B25003_003E: 235,
  B25003_003M: 86,
  B25058_001E: 1730,
  B25058_001M: 142,
  B25077_001E: 442900,
  B25077_001M: 19604,
  ignored: 'test',
}
const record = (attributes = profile) => ({ features: [{ attributes }] })
const survey = { accessInformation: 'American Community Survey 2020-2024 5-year estimates' }
function service(result, meta = survey, now) {
  const calls = []
  const lookup = createDemographics({
    request: async (url, init) => {
      calls.push([new URL(url), init])
      return Response.json(url.includes('/query') ? result : meta)
    },
    now,
  })
  return { calls, lookup }
}
test('tract data uses current ACS source vintage, rounded points, aggregate variables and margins', async () => {
  const { calls, lookup } = service(record())
  const area = await lookup(point)
  assert.equal(calls.length, 2)
  const [url, init] = calls.find(([url]) => url.pathname.endsWith('/query'))
  assert.equal(url.hostname, 'services.arcgis.com')
  assert.equal(init.redirect, 'error')
  assert.equal(url.searchParams.get('geometry'), '-122.388,45.541')
  assert.equal(url.searchParams.get('returnGeometry'), 'false')
  assert.doesNotMatch(url.searchParams.get('outFields'), /\*|B03002/)
  const fields = url.searchParams.get('outFields').split(',')
  assert.deepEqual(
    fields.filter((key) => key.startsWith('B')).sort(),
    Object.keys(profile)
      .filter((key) => key.startsWith('B'))
      .sort(),
  )
  assert.equal(area.period, '2020–2024')
  assert.equal(area.year, 2024)
  assert.equal(area.name, 'Census Tract 103.05, Multnomah County, Oregon')
  assert.equal(area.population, 3494)
  assert.equal(area.medianIncome, 85995)
  assert.equal(area.medianAge, 42)
  assert.equal(area.households, 1437)
  assert.equal(area.marginOfError.population, 526)
  assert.equal(area.marginOfError.medianAge, 1.8)
  for (const [key, value, margin] of [
    ['under18', 727, 185],
    ['age65plus', 706, 151],
    ['ownerOccupied', 1202, 194],
    ['renterOccupied', 235, 86],
    ['medianRent', 1730, 142],
    ['medianHomeValue', 442900, 19604],
  ]) {
    assert.equal(area[key], value)
    assert.equal(area.marginOfError[key], margin)
  }
  assert.equal(area.ignored, undefined)
  assert.ok(area.url.startsWith('https://www.arcgis.com/home/item.html?id='))
  assert.equal(await lookup({ ...point, lat: 45.54062 }), area)
  assert.equal(calls.length, 2)
})
test('unknown, ambiguous or suppressed data cannot be presented as a local estimate', async () => {
  const { calls, lookup } = service(record())
  for (const pos of [
    { lat: 51.5, lon: -0.12 },
    { lat: NaN, lon: 0 },
    { lat: 95, lon: 180 },
    { lat: 45, lon: -184 },
  ]) {
    assert.equal(await lookup(pos), null)
  }
  assert.equal(calls.length, 0)
  for (const data of [
    { features: [] },
    { features: [...record().features, ...record().features] },
    record({ ...profile, B01001_001E: -666666666 }),
    record({ ...profile, GEOID: 'bad' }),
    { error: { code: 400 } },
  ]) {
    assert.equal(await service(data).lookup(point), null)
  }
  assert.equal(await service(record(), { accessInformation: 'No dates' }).lookup(point), null)
  const area = await service(
    record({
      ...profile,
      B19049_001E: -888888888,
      B01002_001M: -555555555,
      B25058_001E: null,
      B25077_001M: -222222222,
      B01001_calc_numLT18E: 0,
    }),
  ).lookup(point)
  assert.equal(area.medianIncome, undefined)
  assert.equal(area.marginOfError.medianIncome, undefined)
  assert.equal(area.marginOfError.medianAge, undefined)
  assert.equal(area.medianRent, undefined)
  assert.equal(area.marginOfError.medianRent, undefined)
  assert.equal(area.marginOfError.medianHomeValue, undefined)
  assert.equal(area.under18, 0)
})
test('in-flight lookups coalesce and cancel independently; outages are temporary', async () => {
  let time = 0,
    count = 0
  const lookup = createDemographics({
    now: () => time,
    request: async (url) => {
      count++
      if (url.includes('/query') && !time) throw Error('unavailable')
      return Response.json(url.includes('/query') ? record() : survey)
    },
  })
  const controller = new AbortController()
  const cancelled = lookup({ ...point, signal: controller.signal })
  const sibling = lookup(point)
  controller.abort()
  await assert.rejects(cancelled, { name: 'AbortError' })
  assert.equal(await sibling, null)
  assert.equal(await lookup(point), null)
  assert.equal(count, 2)
  time = 31_000
  assert.equal((await lookup(point)).geoid, profile.GEOID)
  assert.equal(count, 3)
})
