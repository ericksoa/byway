import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, MeshStandardMaterial } from 'three'
import { Batch } from '../src/batch.js'
import { extractSigns, signsFor } from './signs.mjs'
import { trackFor } from '../src/trip.js'
import { roadProfile } from '../src/profile.js'
import { projection } from '../src/geography.js'
import { roadRibbon } from '../src/roadway.js'

function extract(tag, wayTag, shared = true) {
  const coordinates = [
    [0, 0],
    [0, 0.001],
    [0, 0.002],
  ]
  const route = { coordinates, distance: 222.39 }
  const street = {
    type: 'way',
    id: 10,
    nodes: [1, 2, 3],
    tags: { highway: 'secondary' },
    geometry: coordinates.map(([lon, lat]) => ({ lon, lat })),
  }
  const point = {
    type: 'node',
    id: 2,
    lat: 0.001,
    lon: 0,
    tags: { highway: 'crossing', 'crossing:markings': tag },
  }
  const walk = {
    type: 'way',
    id: 11,
    nodes: [101, shared ? 2 : 202, 103],
    tags: { highway: 'footway', footway: 'crossing', 'crossing:markings': wayTag, width: '3.1' },
    geometry: [{ lat: 0.001, lon: -0.0001 }, point, { lat: 0.001, lon: 0.0001 }],
  }
  const osm = {
    osm3s: { timestamp_osm_base: '2026', copyright: 'openstreetmap.org ODbL' },
    elements: [street, point, walk],
  }
  return extractSigns(route, osm).filter((x) => x.type === 'crossing')
}

test('marked crossings require directed road geometry and unambiguous paint evidence', () => {
  const [mark] = extract(undefined, 'ladder')
  assert.equal(mark.pattern, 'ladder')
  assert.equal(mark.at, 111.2)
  assert.equal(mark.width, 3.1)
  assert.equal(mark.bearing, 90)
  assert.deepEqual(mark.sources, [
    'https://www.openstreetmap.org/node/2',
    'https://www.openstreetmap.org/way/11',
  ])
  assert.equal(extract('lines', undefined)[0].pattern, 'lines')
  assert.deepEqual(extract(undefined, 'zebra', false), [])
  for (const tag of ['no', 'yes', 'unknown', undefined]) assert.deepEqual(extract(tag, undefined), [])
  assert.deepEqual(extract('lines', 'ladder'), [])
  assert.deepEqual(extract('no', 'zebra'), [])
})

test('real crossing sources are retained for both directions', async () => {
  for (const reverse of [true, false]) {
    for (const id of ['sf-oakland', 'sf-monterey', 'seattle-snoqualmie', 'seattle-rainier']) {
      const signs = await signsFor(id, reverse)
      const marks = signs.filter((s) => s.type === 'crossing')
      assert.ok(marks.length)
      for (const mark of marks) {
        assert.match(mark.sources[0], /^https:\/\/www\.openstreetmap\.org\/node\/\d+$/)
        assert.ok(['zebra', 'zebra:paired', 'ladder', 'lines'].includes(mark.pattern))
        assert.equal(mark.evidence, 'crossing:markings')
      }
    }
  }
})

test('paint and asphalt stay registered across tapered, sloping streets in either driving convention', () => {
  const { project, unproject } = projection(32, 127)
  const coords = [
    [0, 0],
    [0, -36],
    [0, -45],
    [0, -53],
    [0.5, -60],
    [8, -88],
  ]
  const city = {
    id: 'example',
    roads: [
      {
        line: [
          [-20, -45],
          [0, -45],
          [20, -45],
        ],
        width: 6,
      },
    ],
    ground: (x, z) => -z * 0.05,
  }
  for (const side of ['left', 'right']) {
    const route = {
      from: { name: 'Origin' },
      distance: 89,
      coordinates: coords.map((p) => unproject(...p).reverse()),
      roads: [{ at: 0, name: 'Unnamed' }],
      drivingSides: [{ at: 0, side }],
    }
    const track = trackFor(route),
      profile = roadProfile(route, track)
    profile.events([
      { type: 'road', at: 0, until: 45, lanes: 2 },
      { type: 'road', at: 45, until: 89, lanes: 3 },
    ])
    profile.setMap(city, project)
    profile.build(0)
    const signs = {
      draw() {},
      junctions: () => [{ at: 45, type: 'signal' }],
      crossingPaint: () => [
        { at: 36, pattern: 'ladder', bearing: 95 },
        { at: 53, pattern: 'zebra', bearing: 85 },
      ],
    }
    const group = new Group()
    const materials = Object.fromEntries(
      ['asphalt', 'paint', 'solid', 'trim', 'concrete'].map((k) => [k, new MeshStandardMaterial()]),
    )
    const { lights } = roadRibbon({
      Batch,
      group,
      track,
      sample: profile.sample,
      signs,
      d: 0,
      materials,
      city,
      route,
    })
    for (const name of ['asphalt', 'paint']) {
      const attrs = group.children.find((m) => m.material === materials[name]).geometry.attributes
      assert.equal(attrs.position.count, attrs.roadSection.count)
      assert.ok(attrs.roadSection.array.every(Number.isFinite))
      assert.ok(attrs.position.array.every(Number.isFinite))
      for (let i = 0; i < attrs.position.count; i++) {
        if (!attrs.roadSection.getX(i)) continue // off-route junction arm
        const distance = attrs.uv.getY(i) * 6
        const p = profile.sample(distance)
        assert.ok(Math.abs(attrs.position.getY(i) - p.y) < 0.08)
        assert.ok(Math.abs(attrs.uv.getX(i) * 6) <= p.half + 0.04)
      }
    }
    lights()
  }
})
