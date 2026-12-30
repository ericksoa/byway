import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { wrapGeometry } from '../src/livery.js'
import { campaignFor } from '../src/campaigns.js'
test('every mounted campaign has local photography, exact source and adaptation credits', () => {
  const manifest = JSON.parse(readFileSync('public/campaigns/credits.json', 'utf8'))
  const files = new Set()
  for (let i = 0; i < 6; i++) {
    const site = { id: 'node/' + i }
    const item = campaignFor(site)
    files.add(item.id)
    assert.deepEqual(item, manifest[item.id])
    assert.equal(campaignFor({ ...site, poster: true }).id, item.id)
    assert.match(item.caption, /Illustrative/)
    assert.match(item.source, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/)
    assert.ok(['CC0', 'CC BY 2.0', 'Public domain'].includes(item.license))
    assert.ok(item.author && item.date && item.licenseUrl && item.logoSource)
    assert.ok(statSync('public' + item.image).size > 50000)
    assert.ok(statSync('public' + item.logo).size > 1000)
  }
  assert.equal(files.size, 6)
})
test('the eight directions reuse artwork at the same mapped sites', () => {
  const seen = new Map()
  for (const route of ['sf-oakland', 'sf-monterey', 'seattle-snoqualmie', 'seattle-rainier'])
    for (const suffix of ['', '-reverse']) {
      const billboards = JSON.parse(
        readFileSync('data/roadside/' + route + suffix + '.json'),
      ).rows.filter((row) => row.kind === 'billboard')
      for (const site of billboards) {
        const campaign = campaignFor(site)
        if (seen.has(site.id)) assert.equal(campaign.id, seen.get(site.id))
        seen.set(site.id, campaign.id)
      }
    }
  assert.ok(new Set(seen.values()).size >= 4)
})

test('van artwork faces the reader on both flanks and clears the rear door split and lamps', () => {
  const geometry = wrapGeometry()
  const { position, uv } = geometry.attributes
  const sides = new Set()
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const u = uv.getX(i),
      v = uv.getY(i)
    assert.ok(Number.isFinite(x + y + z) && y > 0.9)
    assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1)
    if (z > 2.3) {
      assert.ok(Math.abs(x) > 0.012 && Math.abs(x) < 0.72)
      assert.equal(u > 0.5, x > 0)
      sides.add('rear')
    } else if (v > 0.5 && u > 0.05 && u < 0.95 && uv.getY(i - 1) === v) {
      assert.ok((position.getZ(i - 1) - z) * x > 0)
      assert.ok(uv.getX(i - 1) < u)
      sides.add(Math.sign(x))
    }
  }
  assert.deepEqual(sides, new Set([-1, 1, 'rear']))
  geometry.dispose()
})
