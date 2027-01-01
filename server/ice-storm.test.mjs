import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import * as T from 'three'
import { createServer } from 'vite'
import { roadSurfaces } from '../src/road-surface.js'

test('freezing rain follows the drive clock and compass, and clearing it releases the glass and finishes', async (t) => {
  // Load the real shared Godot sources through the same adapter as the player.
  const server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    configFile: false,
    envDir: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null },
  })
  t.after(() => server.close())
  const { iceStorm } = await server.ssrLoadModule('/src/ice-storm.js')
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera()
  let target, glass
  const renderer = {
    getDrawingBufferSize: (v) => v.set(1600, 900),
    setRenderTarget: (next) => {
      target = next
    },
    render: (mesh) => {
      glass = mesh.material
    },
  }
  const asphalt = new T.MeshStandardMaterial()
  const paint = new T.MeshStandardMaterial()
  roadSurfaces({ asphalt, paint, stage: 5, damp: { value: 0.4 } })
  const original = asphalt.onBeforeCompile
  const storm = iceStorm(scene, renderer, { asphalt: [asphalt], paint: [paint] }, true)
  const drops = storm.drops
  assert.equal(drops.geometry.instanceCount, 30500)
  assert.equal(drops.material.depthWrite, false)
  const u = drops.material.uniforms
  const pose = { dir: 0 }
  storm.update(camera, pose, 7.75, 11, 0.2)
  assert.equal(u.seconds.value, 7.75)
  assert.equal(u.wind.value.x, -20 * 0.44704)
  assert.equal(u.incline.value, (-20 * 0.44704) / 11)
  assert.deepEqual(u.eye_velocity.value.toArray(), [0, 0, -11])
  camera.rotation.y = -Math.PI / 2
  pose.dir = Math.PI / 2
  storm.update(camera, pose, 7.75, 11, 0.2)
  assert.equal(u.seconds.value, 7.75)
  assert.ok(Math.abs(u.incline.value) < 1e-10)
  storm.update(camera, { ...pose, row: { tunnel: true } }, 4, 9, 0)
  assert.equal(drops.visible, false)
  const shader = { ...T.ShaderLib.standard, uniforms: {} }
  asphalt.onBeforeCompile(shader)
  assert.match(shader.fragmentShader, /float ice_frost\(/)
  assert.match(shader.fragmentShader, /film=1\.-crust/)
  storm.beginGlass()
  assert.equal(target.width, 1600)
  assert.equal(target.height, 900)
  assert.equal(target.texture.generateMipmaps, true)
  let disposed = false
  target.addEventListener('dispose', () => {
    disposed = true
  })
  storm.drawGlass()
  assert.equal(target, null)
  assert.equal(glass.uniforms.seconds.value, 4)
  assert.match(glass.fragmentShader, /readRoad\(clamp\(st/)
  assert.doesNotMatch(glass.fragmentShader, /\bpatch\b/)
  storm.dispose()
  assert.ok(disposed)
  assert.equal(scene.children.length, 0)
  assert.equal(asphalt.onBeforeCompile, original)
})
