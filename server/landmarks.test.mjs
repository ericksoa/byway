import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { Batch } from '../src/batch.js'
import { loadCity, landmarks } from '../src/cities.js'
import { createClearance } from '../src/clearance.js'
import { roadProfile } from '../src/profile.js'
import { roadPoints } from '../src/roadway.js'
import { trackFor } from '../src/trip.js'
import { loadBusinesses } from '../src/businesses.js'
import { stFrancisWing, hotelShop, hotelFacade } from '../src/st-francis.js'

test('the Geary to Powell turn preserves the historic hotel wing and Union Square monument', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const route = JSON.parse(await readFile('data/routes/sf-oakland.json'))
  const city = await loadCity(route.from.lat, route.from.lon)
  const track = trackFor(route),
    profile = roadProfile(route, track)
  profile.setMap(city, city.project)
  profile.events(JSON.parse(await readFile('data/signs/sf-oakland.json')).signs)
  profile.build(0)
  const clearance = createClearance(roadPoints(track, profile.sample, 0), city)
  const { group, skip } = landmarks(city)
  const monument = group.children.find((m) => m.name.startsWith('Dewey Monument'))
  monument.geometry.computeBoundingBox()
  const box = monument.geometry.boundingBox
  const [x, z] = city.project(37.787935, -122.4075199)
  assert.ok(box.max.y > 28 && box.max.y < 30)
  assert.ok(
    Math.abs((box.min.x + box.max.x) / 2 - x) < 0.05 && Math.abs((box.min.z + box.max.z) / 2 - z) < 0.05,
  )
  monument.position.y = city.ground(x, z)
  assert.equal(clearance.landmark(monument), false)
  const plaza = group.children.find((m) => m.name.startsWith('Union Square'))
  plaza.geometry.computeBoundingBox()
  const { min, max } = plaza.geometry.boundingBox
  plaza.position.y = city.ground((min.x + max.x) / 2, (min.z + max.z) / 2)
  assert.ok(max.y - min.y > 3 && max.y - min.y < 8)
  assert.equal(clearance.landmark(plaza), false)
  const hotels = city.buildings.filter((b) => stFrancisWing(city, b))
  assert.equal(hotels.length, 1)
  const [wing] = hotels
  assert.equal(skip.has(wing.id), false)
  assert.equal(clearance.clip(wing)[0].building.outline, wing.outline)
  const records = await loadBusinesses(city)
  const r = records.get(wing).find((r) => r.id === 'n12850136757')
  const image = new Batch()
  const args = {
    realSurface: () => image,
    pt: (u, h, d = 0) => [u * 17, h, d],
    width: 17,
    span: 0.8,
    center: 0.5,
    ground: 0,
    h: 3.4,
    edges: new Batch(),
  }
  assert.equal(hotelShop({ ...args, r: { ...r, address: 'Another street' } }), false)
  assert.equal(hotelShop({ ...args, r }), true)
  hotelFacade({ ...args, i: 6, lobby: 4, top: 60, shell: new Batch() })
  assert.ok(image.uv.every((v) => v >= 0 && v <= 1))
  assert.ok(image.p.every((v, i) => Number.isFinite(v) && (i % 3 !== 2 || v < 1.2)))
})

test('the two Westin photographs match their Commons credits and checksums', async () => {
  const photos = JSON.parse(await readFile('public/landmarks/index.json'))
  const credits = await readFile('public/landmarks/credits.html', 'utf8')
  for (const photo of [photos.upper, photos.arcades]) {
    const bytes = await readFile('public' + photo.image)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), photo.sha256)
    for (const field of ['author', 'url', 'license', 'licenseUrl'])
      assert.ok(credits.includes(photo[field]))
  }
})
