// Rebuild from the project root with node native/vehicles/bake.mjs.
// Uses the existing Byway car, wheel and coachwork generators. No outside
// models, servers, desktop importer or GPU are required. Chrome handles
// the original 2D canvases for the fictional plate and delivery liveries.
// Car Concept by Eric Chadwick / Darmstadt Graphics Group, CC BY 4.0.
// Source and attribution in public/vehicle/credits.html.
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { wrapGeometry } from '../../src/livery.js'
import { rearTrim } from '../../src/coachwork.js'
import { vehicleBody, wheel, profiles } from '../../src/car.js'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
globalThis.FileReader = class FileReader {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((data) => {
      this.result = data
      this.onloadend()
    })
  }
}
const out = new URL('./', import.meta.url)
const savePath = (name) => new URL(name, out)
async function save(scene, name) {
  const data = await new GLTFExporter().parseAsync(scene, { binary: true })
  fs.writeFileSync(savePath(name + '.glb'), Buffer.from(data))
  console.log(name, data.byteLength)
}
const batch = new T.Group()
for (const id of [...Object.keys(profiles), 'wheel']) {
  const g = id === 'wheel' ? wheel() : vehicleBody(id)
  const uv = new Float32Array(g.attributes.position.count * 2)
  for (let i = 0; i < uv.length / 2; i++) uv[i * 2] = g.attributes.finish?.getX(i) ?? 2
  g.deleteAttribute('finish')
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }))
  m.name = id
  batch.add(m)
}
await save(batch, 'traffic')
if (process.argv.includes('--traffic-only')) process.exit(0)
const data = fs.readFileSync(new URL('../../public/vehicle/strada.glb', out))
const n = data.readUInt32LE(12)
const j = JSON.parse(data.toString('utf8', 20, n + 20))
const bin = data.subarray(n + 28)
j.buffers[0].uri = 'data:application/octet-stream;base64,' + bin.toString('base64')
delete j.textures
delete j.images
delete j.samplers
delete j.extensions
delete j.extensionsUsed
j.materials = j.materials.map((m) => ({ name: m.name || 'unknown' }))
for (const m of j.meshes) for (const p of m.primitives) delete p.extensions
globalThis.ProgressEvent = class {}
const asset = await new GLTFLoader().parseAsync(JSON.stringify(j), '')
const model = asset.scene.getObjectByName('BodyUnderside')
model.rotation.set(-Math.PI / 2, 0, Math.PI, 'XYZ')
model.position.y = -0.019
model.updateMatrixWorld(true)
const shell = new T.Group()
model.traverse((m) => {
  if (m.isMesh && m.material.name === 'Paint 1 Carmine') {
    const mesh = new T.Mesh(m.geometry.clone().applyMatrix4(m.matrixWorld), m.material)
    mesh.name = m.material.name
    shell.add(mesh)
  }
})
const operations = []
const ctx = new Proxy(
  {},
  {
    get(t, k) {
      return (...args) => operations.push(['run', k, args])
    },
    set(t, k, v) {
      operations.push(['set', k, v])
      return true
    },
  },
)
globalThis.document = {
  createElement() {
    return {
      getContext() {
        return ctx
      },
    }
  },
}
const trim = new T.Group()
rearTrim(trim, shell)
for (const [i, m] of trim.children.entries()) {
  const mat = m.material
  m.name = mat.map
    ? 'plate'
    : mat.emissiveIntensity === 1 && mat.emissive.r > 0.4
      ? 'strip'
      : 'piece' + i
  mat.name = m.name
  if (mat.map) {
    mat.map = null
    mat.emissiveMap = null
  }
  console.log(i, m.name, mat.color.getHexString())
}
await save(trim, 'trim')
const b = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] })
const p = await b.newPage()
const url = await p.evaluate((ops) => {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 384
  const g = c.getContext('2d')
  for (const [op, k, v] of ops) {
    if (op === 'set') g[k] = v
    else g[k](...v)
  }
  return c.toDataURL()
}, operations)
fs.writeFileSync(savePath('plate.png'), Buffer.from(url.split(',')[1], 'base64'))
// Export the exact fitted panels used in the web renderer, with the
// texture origin converted to glTF's top-left convention.
const panel = wrapGeometry()
const uv = panel.attributes.uv
for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
const wrap = new T.Mesh(panel, new T.MeshStandardMaterial({ side: T.DoubleSide }))
wrap.name = 'wrap'
await save(wrap, 'wrap')

// The browser's livery renderer owns logo selection, photo masks and credit
// records. Give it only local sources in memory. No live ad or map requests.
await p.route('**/*', async (route) => {
  const { origin, pathname } = new URL(route.request().url())
  if (origin !== 'http://fleet.local') return route.abort()
  if (pathname === '/')
    return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>',
    })
  let path
  if (/^\/(?:campaigns|brands)\/[\w.-]+\.(?:webp|png|svg)$/.test(pathname)) path = 'public' + pathname
  else if (
    /^\/(?:src\/(?:car|campaigns|livery)|node_modules\/three\/build\/three\.(?:module|core))\.js$/.test(
      pathname,
    )
  )
    path = pathname.slice(1)
  else return route.abort()
  return route.fulfill({ path: fileURLToPath(new URL('../../' + path, out)) })
})
await p.goto('http://fleet.local/')
const atlas = await p.evaluate(async () => {
  const T = await import('three')
  const { vanLivery } = await import('/src/livery.js')
  const { campaignFor } = await import('/src/campaigns.js')
  const livery = vanLivery(new T.Scene())
  const vans = Array.from({ length: 6 }, (_, id) => ({
    id,
    kind: 'van',
    opacity: 1,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
  }))
  livery.update(vans, 0)
  const sheet = document.createElement('canvas')
  const width = 1024,
    height = 672,
    margin = 16
  sheet.width = (width + 2 * margin) * 3
  sheet.height = (height + 2 * margin) * 2
  const ctx = sheet.getContext('2d')
  const deadline = performance.now() + 15000
  const slots = new Set()
  for (const mesh of livery.group.children) {
    const texture = mesh.material.map
    // CanvasTexture starts at version 1. Logo and photography each add one.
    while (texture.version < 3) {
      if (performance.now() > deadline) throw Error('Incomplete campaign ' + mesh.userData.campaign.id)
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    const slot = vans.findIndex(({ id }) => campaignFor({ id }).id === mesh.userData.campaign.id)
    if (slot < 0) throw Error('Unknown campaign')
    slots.add(slot)
    const x = (slot % 3) * (width + margin * 2) + margin,
      y = Math.floor(slot / 3) * (height + margin * 2) + margin
    // Bleed the outer texels so the mipmaps on one van cannot sample a
    // neighboring photograph on narrow panels or at a grazing angle.
    for (const [sx, sw, dx, dw] of [
      [0, 1, -margin, margin],
      [0, width, 0, width],
      [width - 1, 1, width, margin],
    ])
      for (const [sy, sh, dy, dh] of [
        [0, 1, -margin, margin],
        [0, height, 0, height],
        [height - 1, 1, height, margin],
      ])
        ctx.drawImage(texture.image, sx, sy, sw, sh, x + dx, y + dy, dw, dh)
  }
  if (slots.size !== 6) throw Error('Missing delivery graphics')
  livery.dispose()
  return sheet.toDataURL('image/webp', 0.965)
})
fs.writeFileSync(savePath('van-atlas.webp'), Buffer.from(atlas.split(',')[1], 'base64'))
await b.close()
