import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Image,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  Scan,
  Sun,
  createElement,
} from 'lucide'
import { photographedWall, photoWindow } from './building-atlas.js'
import { Batch } from './batch.js'
import { applyWallPhoto, configureWallMaterial, validRelief } from './photo-relief.js'

const $ = (selector) => document.querySelector(selector)
const icons = {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Image,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  Scan,
  Sun,
}
for (const i of document.querySelectorAll('[data-icon]'))
  i.replaceWith(createElement(icons[i.dataset.icon], { 'aria-hidden': true }))

const status = $('#status')
const select = $('#walls')
const calendar = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' })
function date(s) {
  return /^\d{4}-\d{2}-\d{2}/.test(s)
    ? calendar.format(new Date(s))
    : s?.replace(/, \d\d?:\d\d:\d\d$/, '') || 'Date unknown'
}

async function read(path) {
  const response = await fetch('/geography/' + path)
  if (!response.ok) throw Error('Unavailable building data')
  return response.json()
}

// An observation is one face. A single photograph can supply several faces,
// and the photograph's ID need not match any of its observations.
async function catalogue() {
  const { chunks } = await read('index.json')
  const areas = await Promise.all(
    chunks.map(async ({ key, area }) => {
      if (!/^16\/\d+\/\d+$/.test(key)) throw Error('Invalid tile')
      const [{ features }, sources] = await Promise.all([
        read(key + '/buildings.geojson'),
        read(key + '/sources.json'),
      ])
      const walls = []
      for (const { properties: building } of features) {
        for (const obs of building.observations) {
          if (obs.use !== 'texture' || !validRelief(obs.relief)) continue
          const source = sources[obs.source]
          if (!/^[a-z0-9-]+\.jpg$/.test(source.file)) continue
          const [[x, y], [a, b]] = obs.wall
          const width = 111320 * Math.hypot((a - x) * Math.cos(((y + b) * Math.PI) / 360), b - y)
          const peers = building.observations.filter((o) => o.use === 'texture' && o.role === obs.role)
          const role =
            {
              front: 'Front façade',
              chamfer: 'Corner entrance',
              south: 'South wall',
              east: 'East wall',
            }[obs.role] || 'Wall'
          const face = role + (peers.length > 1 ? ' ' + (peers.indexOf(obs) + 1) : '')
          walls.push({
            area,
            building,
            source,
            obs,
            face,
            width,
            height: building.height,
            image: '/geography/' + key + '/' + source.file,
          })
        }
      }
      return walls
    }),
  )
  return areas.flat()
}

function describe({ area, building, source, obs, face, width, height, image }) {
  document.title = building.name + ' · Byway'
  $('#credits').href = '/geography/credits.html#wall-' + obs.id
  $('#area').textContent = area
  $('h1').textContent = building.name
  $('#address').textContent = [building.address, face].filter(Boolean).join(' · ')
  $('#entry').textContent = obs.entry || obs.cap
  $('#notes').textContent = obs.notes
  $('details').open = false
  const { openings = [], bands = [], awnings = [], balconies = [], steps = [] } = obs.relief
  const windows = openings.filter((o) => o.kind === 'window').length
  const signs = bands.filter((o) => o.kind === 'sign').length
  const details = {
    Windows: windows,
    Doors: openings.length - windows,
    'Trim pieces': bands.length - signs,
    Signs: signs,
    Awnings: awnings.length,
    Balconies: balconies.length,
    Steps: steps.reduce((sum, s) => sum + s.count, 0),
  }
  $('#counts').replaceChildren()
  for (const [label, count] of Object.entries(details)) {
    if (!count) continue
    const pair = document.createElement('div')
    const term = document.createElement('dt')
    const value = document.createElement('dd')
    term.textContent = label
    value.textContent = count
    pair.append(term, value)
    $('#counts').append(pair)
  }
  $('#dimensions').textContent =
    'Est. ' + width.toFixed(1) + ' m wide × ' + height.toFixed(1) + ' m high'
  $('#original').href = image
  const thumb = $('#original img')
  thumb.src = image
  thumb.alt = 'Open ' + source.title
  const [u, v] = source.size.map((d, i) => (100 * obs.quad.reduce((a, p) => a + p[i], 0)) / (4 * d))
  thumb.style.objectPosition = u + '% ' + v + '%'
  $('#author').href = source.sourceURL
  $('#author').textContent = source.author
  $('#author').title = source.title
  $('#date').textContent = date(source.date)
  $('#license').href = source.licenseURL
  $('#license').textContent = source.license === 'etalab-2.0' ? 'Etalab 2.0' : source.license
  $('#update').textContent = source.updated
    ? 'Panoramax record updated ' + date(source.updated) + '.'
    : ''
  $('#osm').href =
    'https://www.openstreetmap.org/' +
    (building.way ? 'way/' + building.way : 'relation/' + building.relation)
  $('#record').hidden = false
}

// Build both views with Byway's wall projection. Keep the whole face on a
// level baseline so users can inspect even walls split across map edges.
function specimen(record, texture) {
  const { width, height, building, obs, source } = record
  const photo = configureWallMaterial(
    new T.MeshStandardMaterial({
      map: texture,
      side: T.DoubleSide,
      roughness: 0.64,
      emissiveMap: texture,
      emissive: 0xfff4e4,
      emissiveIntensity: 0.025,
    }),
  )
  const trim = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.87 })
  const group = new T.Group()
  const uv = obs.quad.map(([x, y]) => [x / source.size[0], y / source.size[1]])
  applyWallPhoto(texture, texture.image, photoWindow({ ...obs, uv }))
  for (const flat of [false, true]) {
    const edges = new Batch(),
      shell = new Batch(),
      surface = new Batch()
    const face = {
      ...obs,
      uv,
      start: 0,
      end: 1,
      wall: [
        [0, 0],
        [width, 0],
      ],
    }
    if (flat) {
      face.relief = undefined
      face.shape = undefined
    }
    // Offset the district's below-pavement margins for this isolated wall.
    const ground = flat ? 0.06 : 0.36
    photographedWall({
      face,
      width,
      top: height,
      bottom: -0.01,
      y1: ground,
      y2: ground,
      pt: (t, h, o = 0) => [width * (t - 0.5), h, o],
      edges,
      shell,
      realSurface: () => surface,
      trim: building.trimColor,
      tint: new T.Color(building.wallColor).toArray(),
    })
    const layer = new T.Group()
    layer.name = flat ? 'flat' : 'model'
    surface.draw(layer, photo, true)
    if (!flat) {
      edges.draw(layer, trim, true)
      shell.draw(layer, trim, true)
    }
    group.add(layer)
  }
  return {
    group,
    dispose() {
      group.removeFromParent()
      group.traverse((mesh) => mesh.geometry?.dispose())
      photo.dispose()
      trim.dispose()
      texture.dispose()
    },
  }
}

function studio() {
  const canvas = $('canvas')
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(32, 1, 0.05, 500)
  const controls = new OrbitControls(camera, canvas)
  controls.minPolarAngle = Math.PI * 0.29
  controls.maxPolarAngle = Math.PI * 0.55
  controls.minAzimuthAngle = -1.3
  controls.maxAzimuthAngle = 1.3
  controls.rotateSpeed = 0.48
  controls.listenToKeyEvents(canvas)
  controls.zoomToCursor = true
  const sun = new T.DirectionalLight(0xfff4dc, 2.85)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(Math.min(2048, renderer.capabilities.maxTextureSize))
  sun.shadow.bias = -0.00011
  sun.shadow.normalBias = 0.008
  sun.shadow.radius = 1
  scene.add(new T.HemisphereLight(0xf7fcff, 0xd2d5cb, 1.8), sun, sun.target)
  // A faint metre grid fades away with the shadow near the edge of the floor.
  const floor = new T.Mesh(new T.PlaneGeometry(300, 300), new T.ShadowMaterial({ opacity: 0.32 }))
  const radius = { value: 20 }
  floor.material.onBeforeCompile = (shader) => {
    shader.uniforms.radius = radius
    shader.vertexShader =
      'varying vec2 ground;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nground = position.xy;',
      )
    shader.fragmentShader =
      'varying vec2 ground; uniform float radius;\n' +
      shader.fragmentShader.replace(
        '#include <tonemapping_fragment>',
        `
      vec2 px = max(fwidth(ground), vec2(.0001));
      vec2 grid = abs(fract(ground-.5)-.5) / px;
      float ink = (1.-smoothstep(.0,.82,min(grid.x,grid.y))) * (1.-smoothstep(.15,.7,max(px.x,px.y)));
      float fade = 1.-smoothstep(.0,1.,length(ground*vec2(1.,2.))/radius);
      gl_FragColor.a *= fade;
      gl_FragColor = mix(gl_FragColor,vec4(.7,.8,.76,.16*fade),ink*.65);
      #include <tonemapping_fragment>
    `,
      )
  }
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)
  const clay = new T.MeshStandardMaterial({ color: 0xf4f3ef, side: T.DoubleSide, roughness: 1 })
  // Approximate reduced skylight inside the recessed openings of the clay cast.
  clay.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying float recess;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nrecess = smoothstep(.0,.44,-position.z);',
      )
    shader.fragmentShader =
      'varying float recess;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        'diffuseColor.rgb *= 1. - .40 * recess;',
      )
  }
  let object,
    record,
    mode = 'model',
    frame
  function draw() {
    if (!object || frame) return
    frame = requestAnimationFrame(() => {
      frame = null
      renderer.render(scene, camera)
    })
  }
  new T.TextureLoader().load('/surface/sky.webp', (sky) => {
    sky.colorSpace = T.SRGBColorSpace
    sky.mapping = T.EquirectangularReflectionMapping
    scene.environment = sky
    scene.environmentIntensity = 0.38
    draw()
  })
  function relight() {
    const theta = (Number($('#sun').value) * Math.PI) / 180
    sun.position.set(Math.sin(theta) * 50, 44, Math.cos(theta) * 50).add(sun.target.position)
    renderer.shadowMap.needsUpdate = true
    draw()
  }
  function setMode(next) {
    mode = next
    for (const button of document.querySelectorAll('[data-mode]'))
      button.setAttribute('aria-pressed', String(mode === button.dataset.mode))
    if (!object) return
    for (const layer of object.group.children)
      layer.visible = layer.name === (mode === 'flat' ? 'flat' : 'model')
    // Override only the specimen meshes, retaining a transparent shadow catcher.
    object.group.traverse((mesh) => {
      if (!mesh.isMesh) return
      mesh.userData.surface ??= mesh.material
      mesh.material = mode === 'clay' ? clay : mesh.userData.surface
    })
    relight()
  }
  // Fit the projected bounds at the current viewport aspect. A wall can
  // range from a narrow corner entrance to a 46 m cinema frontage.
  function fit(front = false) {
    if (!object) return
    const { width, height } = record
    controls.target.set(0, height / 2, 0)
    const direction = new T.Vector3(front ? 0 : 0.46, front ? 0 : 0.13, 1).normalize()
    camera.position.copy(controls.target).add(direction)
    camera.lookAt(controls.target)
    const inverse = camera.quaternion.clone().invert()
    const slope = Math.tan((camera.fov * Math.PI) / 360) * 0.92
    let distance = 0
    for (const x of [-width / 2, width / 2])
      for (const y of [-height / 2, height / 2])
        for (const z of [-0.65, 1.12]) {
          const p = new T.Vector3(x, y, z).applyQuaternion(inverse)
          distance = Math.max(
            distance,
            p.z + Math.max(Math.abs(p.x) / camera.aspect, Math.abs(p.y)) / slope,
          )
        }
    camera.position.copy(controls.target).addScaledVector(direction, distance)
    controls.maxDistance = distance * 3
    controls.minDistance = 2
    controls.update()
    draw()
  }
  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    fit()
  })
  resize.observe(canvas)
  for (const button of document.querySelectorAll('[data-mode]'))
    button.onclick = () => setMode(button.dataset.mode)
  $('#sun').oninput = relight
  $('#reset').onclick = () => fit()
  $('#front').onclick = () => fit(true)
  $('#in').onclick = () => controls.dollyIn(0.78)
  $('#out').onclick = () => controls.dollyOut(0.78)
  controls.addEventListener('change', draw)
  return (wall, texture) => {
    texture.colorSpace = T.SRGBColorSpace
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    object?.dispose()
    record = wall
    object = specimen(record, texture)
    scene.add(object.group)
    sun.target.position.set(0, record.height / 2, 0)
    const size = Math.hypot(record.width, record.height) * 0.56 + 1
    radius.value = size * 1.65
    Object.assign(sun.shadow.camera, {
      left: -size,
      right: size,
      top: size,
      bottom: -size,
      near: 0.5,
      far: 130,
    })
    sun.shadow.camera.updateProjectionMatrix()
    setMode(mode)
    fit()
  }
}

async function start() {
  const walls = await catalogue()
  if (!walls.length) throw Error('No photographed walls')
  let group
  for (const { area, face, obs, building } of walls) {
    if (group?.label !== area) {
      group = document.createElement('optgroup')
      group.label = area
      select.append(group)
    }
    group.append(new Option(building.name + ' · ' + face, obs.id))
  }
  const show = studio()
  const textures = new T.TextureLoader()
  let request = 0
  async function open(id, push = false) {
    const token = ++request
    const item = walls.find((w) => w.obs.id === id)
    if (!item) {
      status.textContent = 'Unknown wall. Choose another from the list.'
      return
    }
    select.value = id
    $('#position').textContent =
      'Wall ' + String(select.selectedIndex + 1).padStart(2, '0') + ' / ' + walls.length
    if (push) history.pushState(null, '', '?wall=' + encodeURIComponent(id))
    status.textContent = 'Loading ' + item.building.name + '…'
    try {
      const texture = await textures.loadAsync(item.image)
      if (token !== request) {
        texture.dispose()
        return
      }
      show(item, texture)
      describe(item)
      status.textContent = ''
    } catch (error) {
      if (token === request)
        status.textContent = 'This wall could not load. Choose another from the list.'
      console.error(error)
    }
  }
  const navigate = (delta) =>
    open(walls[(select.selectedIndex + delta + walls.length) % walls.length].obs.id, true)
  $('#prev').onclick = () => navigate(-1)
  $('#next').onclick = () => navigate(1)
  select.onchange = () => open(select.value, true)
  const fromUrl = () => open(new URLSearchParams(location.search).get('wall') || walls[0].obs.id)
  window.onpopstate = fromUrl
  await fromUrl()
}
start().catch((error) => {
  status.textContent =
    'The viewer requires WebGL 2 and local building data. Visit Photo credits to browse the originals.'
  console.error(error)
})
