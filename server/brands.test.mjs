import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

test('every supplied brand mark is scoped to an actual node and retains its Wikidata and Commons provenance', () => {
  const byId = new Map()
  for (const f of readdirSync('public/businesses').filter((f) => f.endsWith('.gz'))) {
    const data = JSON.parse(gunzipSync(readFileSync('public/businesses/' + f)))
    for (const [, , items] of data.rows) for (const p of items) byId.set(p.id, p)
  }
  const manifest = JSON.parse(readFileSync('public/brands/index.json'))
  assert.ok(Object.keys(manifest).length > 0)
  for (const [node, value] of Object.entries(manifest)) {
    assert.match(node, /^n\d+$/)
    assert.equal(byId.get(node)?.name, value.name)
    assert.equal(value.osm, 'https://www.openstreetmap.org/node/' + node.slice(1))
    assert.match(value.brandId, /^Q\d+$/)
    assert.ok(
      value.statement.startsWith('https://www.wikidata.org/entity/statement/' + value.brandId + '-'),
    )
    assert.match(value.url, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/)
    assert.match(value.image, /^\/brands\/Q\d+\.(?:svg|png|jpg)$/)
    assert.equal(value.image.split('.')[0], '/brands/' + value.brandId)
    assert.equal(value.license, 'Public domain (PD-textlogo)')
    assert.ok(statSync('public' + value.image).size > 0)
  }
})
