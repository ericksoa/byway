import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Quaternion, Vector3 } from 'three'
import { buildDrive, cameraLayer, exportDrive } from '../scripts/export-drive.mjs'
import { projection } from '../src/geography.js'
import { roadProfile } from '../src/profile.js'
import { trackFor } from '../src/trip.js'

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' differs from ' + b)

test('a preset exports the graded, lane-offset approach with exact frame times and camera calibration', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'byway-usd-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  t.mock.method(globalThis, 'fetch', () => assert.fail('offline export used the network'))
  await exportDrive([
    '--preset',
    'sf-oakland',
    '--offline',
    '--start',
    '2070',
    '--length',
    '300',
    '--speed',
    '12',
    '--fps',
    '24',
    '--out',
    dir,
  ])
  const d = JSON.parse(await readFile(join(dir, 'drive.json')))
  const usd = await readFile(join(dir, 'drive.usda'), 'utf8')
  assert.equal(d.schema, 'byway.drive.v1')
  assert.equal(d.frames.length, 601)
  assert.equal(d.frames.at(-1).timestampUs, 25000000)
  assert.equal(d.frames.at(-1).distanceM, 2370)
  assert.ok(d.frames.at(-1).altitudeM - d.frames[0].altitudeM > 8)
  assert.ok(d.frames.some((f) => Math.abs(f.laneOffsetM) > 0.5))
  assert.ok(d.route.ways.some((w) => w.sources[0].startsWith('https://www.openstreetmap.org/way/')))
  assert.ok(d.sources.some((s) => s.name === 'OSRM'))
  assert.ok(d.sources.some((s) => s.name.includes('OpenCities')))
  assert.ok(d.sources.some((s) => s.name.includes('Bay Bridge')))
  assert.equal(d.nurecCameraSpec.opencv_pinhole_param.focal_length_x, d.camera.fx)
  assert.equal(d.nurecCameraSpec.resolution_h, d.camera.height)
  assert.match(usd, /endTimeCode = 600/)
  assert.equal(usd.match(/^\s*\d+: \(/gm).length, 1202)
  assert.equal(usd, cameraLayer(d))
  const { project } = projection(d.origin.latitude, d.origin.longitude)
  for (const [i, f] of d.frames.entries()) {
    const [x, z] = project(f.latitude, f.longitude)
    close(f.position[0], x)
    close(f.position[2], z)
    assert.equal(f.position[1], f.altitudeM)
    const quat = new Quaternion(...f.quaternion)
    close(quat.length(), 1)
    const ray = new Vector3(0, 0, -1).applyQuaternion(quat)
    close(ray.y, Math.sin((f.pitchDeg * Math.PI) / 180))
    close(
      (Math.atan2(ray.x, -ray.z) * 180) / Math.PI + 360,
      f.headingDeg + (f.headingDeg <= 180 ? 360 : 0),
    )
    if (i) assert.ok(quat.dot(new Quaternion(...d.frames[i - 1].quaternion)) >= 0)
  }
})

test('arbitrary left-driving trip uses the simulator profile, flags missing elevation and ends exactly', async () => {
  const route = {
    from: { name: 'A' },
    to: { name: 'B' },
    roads: [{ at: 0, name: 'Road' }],
    coordinates: [
      [10, 42],
      [10, 42.001],
    ],
    drivingSides: [{ at: 0, side: 'left' }],
    distance: 111.32,
  }
  const d = await buildDrive(route, [], { width: 720, height: 1280, speed: 13.1 })
  const profile = roadProfile(route, trackFor(route))
  profile.setMap(null, projection(42, 10).project)
  profile.build(0)
  const p = profile.pose(0)
  const start = d.frames[0]
  assert.ok(start.laneOffsetM < 0)
  close(start.position[0], p.x)
  close(start.altitudeM, p.y + 1.64)
  close(start.pitchDeg, ((p.pitch - 0.024) * 180) / Math.PI)
  assert.equal(d.camera.fovYDeg, 79)
  assert.equal(d.frames.at(-1).distanceM, route.distance)
  assert.equal(start.elevationSource, 'estimated')
  assert.ok(d.warnings.length)
  await assert.rejects(buildDrive(route, [], { start: 150 }), /interval/)
  await assert.rejects(buildDrive(route, [], { speed: 0 }), /speed/)
  await assert.rejects(exportDrive(['--preset', '../secrets']), /Unknown preset/)
})
