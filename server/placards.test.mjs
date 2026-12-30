import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { locateSign, municipalIndex, sfBlade } from '../src/placards.js'
const data = (file) => JSON.parse(gunzipSync(readFileSync('public/signs/cities/' + file + '.json.gz')))
const borders = municipalIndex(data('boundaries').rows)
const track = {
  point() {
    throw Error('Signs with coordinates must use the intersection itself.')
  },
}
test('SFMTA blades, overhead records, generic map crossings and route tags use one SF convention', () => {
  const point = [-122.40825, 37.78737]
  const sign = { type: 'street', point, name: 'Powell Street' }
  for (const source of [
    { code: 'D3-1.1234', sfmta: true },
    { code: 'D3-2.1234', sfmta: true },
    { evidence: 'name' },
    { evidence: 'intersection', style: 'generic' },
  ]) {
    for (const city of [{ id: 'us/san-francisco' }, { id: 'us/daly-city' }, { tiled: true }, null]) {
      const result = locateSign({ ...sign, ...source }, city, track, borders, {})
      assert.equal(sfBlade(result), true)
      assert.equal(result.style, 'san-francisco')
      assert.equal(result.block, undefined)
    }
  }
})
test('the style changes across real boundaries, not with the loaded tile or camera position', () => {
  const sf = { id: 'us/san-francisco' }
  const targets = [
    [[-122.469, 37.688], 'daly-city'],
    [[-122.271, 37.805], 'oakland'],
    [[-122.333, 47.608], 'seattle'],
  ]
  for (const [point, city] of targets) {
    const result = locateSign({ type: 'street', style: 'san-francisco', point }, sf, track, borders, {})
    assert.equal(result.style, city)
    assert.equal(sfBlade(result), false)
  }
  const brown = locateSign(
    { type: 'street', evidence: 'inventory', at: 6, color: 'WHITE/BRWN' },
    { id: 'us/seattle' },
    { point: () => [-122.333, 47.608] },
    borders,
    {},
  )
  assert.equal(brown.color, 'WHITE/BRWN')
})
test('all mapped SF street names inside the boundary get the city style regardless of which extract supplied them', () => {
  let total = 0,
    fromNeighbor = 0
  for (const id of ['us-san-francisco', 'us-daly-city']) {
    const { corners } = data(id)
    for (const [lat, lon] of corners) {
      const point = [lon, lat]
      if (borders.locate(point)?.id !== 'us/san-francisco') continue
      const result = locateSign(
        { type: 'street', point },
        { id: id.replace('-', '/') },
        track,
        borders,
        {},
      )
      assert.equal(sfBlade(result), true)
      total++
      if (id === 'us-daly-city') fromNeighbor++
    }
  }
  assert.ok(total > 3900 && fromNeighbor > 0)
})
