// A user-opened street photograph is separate from the recorded drive.
// Fetch a public, geotagged 360° image only after this view is requested.
import * as T from 'three'
import { createElement, Plus, Minus, RotateCcw } from 'lucide'
import './street-photos.css'

const rad = Math.PI / 180
const clamp = (x, l, h) => Math.max(l, Math.min(h, x))
const base = 'https://api.panoramax.xyz/'
function node(tag, text) {
  const n = document.createElement(tag)
  if (text) n.textContent = text
  return n
}
function link(text, href) {
  const a = node('a', text)
  a.href = href
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  return a
}
function secure(href) {
  try {
    const url = new URL(href)
    return url.protocol === 'https:' && !url.password && !url.username ? url.href : null
  } catch {
    return null
  }
}
async function get(url, signal) {
  const r = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10500)]),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  if (!r.ok) throw Error('Street photography unavailable')
  return r
}
async function search(lat, lon, radius, signal) {
  const dy = radius / 111320,
    dx = dy / Math.max(0.1, Math.cos(rad * lat))
  const bbox = [lon - dx, lat - dy, lon + dx, lat + dy].map((v) => v.toFixed(6)).join(',')
  const response = await get(base + 'api/search?bbox=' + bbox + '&limit=50', signal)
  const { features } = await response.json()
  const photos = []
  for (const f of features || []) {
    const p = f.properties || {}
    if (
      p['pers:interior_orientation']?.field_of_view !== 360 ||
      p['geovisio:visibility'] !== 'anyone' ||
      p['geovisio:status'] !== 'ready'
    )
      continue
    const src = secure(f.assets?.sd?.href)
    const license = secure(f.links?.find((l) => l.rel === 'license')?.href)
    const producer = [
      ...new Set(
        (f.providers || []).filter((a) => a.roles?.includes('producer') && a.name).map((a) => a.name),
      ),
    ].join(' · ')
    if (!src || !license || !producer || !p.license || !p.datetime || f.geometry?.type !== 'Point')
      continue
    const [x, y] = f.geometry.coordinates
    const distance = Math.hypot((x - lon) * Math.cos(lat * rad), y - lat) * 111320
    if (!Number.isFinite(distance) || distance > radius) continue
    photos.push({
      src,
      hd: secure(f.assets?.hd?.href),
      producer,
      distance,
      x,
      y,
      id: f.id,
      date: p.datetimetz || p.datetime,
      azimuth: p['view:azimuth'],
      license,
      label: p.license,
    })
  }
  return photos.sort((a, b) => a.distance - b.distance || b.date.localeCompare(a.date))
}

// Perspective rays inside an equirectangular photograph. Pixel (0.5,0.5)
// is aligned with the source azimuth whenever the photographer supplied it.
function camera(root, bitmap, photo, heading, signal) {
  const renderer = new T.WebGLRenderer({ alpha: false, powerPreference: 'low-power' })
  const canvas = renderer.domElement
  canvas.tabIndex = 0
  canvas.setAttribute(
    'aria-label',
    '360-degree panorama. Drag or use arrow keys to look around. Plus and minus zoom, Home resets.',
  )
  let texture = new T.Texture(bitmap)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = T.RepeatWrapping
  texture.needsUpdate = true
  const scene = new T.Scene(),
    lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const angle = new T.Vector2(),
    view = new T.Vector2()
  const film = new T.ShaderMaterial({
    uniforms: { panorama: { value: texture }, angle: { value: angle }, view: { value: view } },
    vertexShader: `
      varying vec2 screen;
      void main(){screen=position.xy;gl_Position=vec4(screen,0.,1.);}`,
    fragmentShader: `
      uniform sampler2D panorama;
      uniform vec2 angle,view;
      varying vec2 screen;
      void main(){
        vec2 q=screen*view;
        vec3 ray=normalize(vec3(q.x,q.y*cos(angle.y)+sin(angle.y),cos(angle.y)-q.y*sin(angle.y)));
        vec2 st=vec2(.5+(atan(ray.x,ray.z)+angle.x)*.15915494,.5-asin(clamp(ray.y,-1.,1.))*.31830989);
        gl_FragColor=texture2D(panorama,st);
        #include <colorspace_fragment>
      }`,
  })
  const plane = new T.PlaneGeometry(2, 2)
  scene.add(new T.Mesh(plane, film))
  const controls = node('div'),
    compass = node('span')
  root.replaceChildren(canvas, controls, compass)
  const north = Number.isFinite(photo.azimuth) ? photo.azimuth : null
  const start = north !== null && Number.isFinite(heading) ? heading - north : 0
  let yaw = start,
    pitch = 0,
    fov = 68,
    frame = 0,
    drag
  const target = { yaw, pitch, fov }
  const easing = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0.27
  function draw() {
    frame = 0
    yaw += (target.yaw - yaw) * easing
    pitch += (target.pitch - pitch) * easing
    fov += (target.fov - fov) * easing
    const scale = Math.tan(fov * rad * 0.5)
    view.set((scale * canvas.clientWidth) / Math.max(1, canvas.clientHeight), scale)
    angle.set(yaw * rad, pitch * rad)
    renderer.render(scene, lens)
    const direction = ((Math.round(yaw + (north ?? 0)) % 360) + 360) % 360
    compass.textContent =
      north === null
        ? '360°'
        : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(direction / 45) % 8] +
          ' · ' +
          direction +
          '°'
    if (
      Math.max(Math.abs(yaw - target.yaw), Math.abs(pitch - target.pitch), Math.abs(fov - target.fov)) >
      0.01
    )
      queue()
  }
  function queue() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(draw)
  }
  function change(x, y, z = 0) {
    target.yaw += x
    target.pitch = clamp(target.pitch + y, -86, 86)
    target.fov = clamp(target.fov + z, 30, 96)
    queue()
  }
  function reset() {
    Object.assign(target, { yaw: start, pitch: 0, fov: 68 })
    queue()
  }
  function button(icon, title, action) {
    const b = node('button')
    b.type = 'button'
    b.title = title
    b.setAttribute('aria-label', title)
    b.append(createElement(icon, { 'aria-hidden': 'true' }))
    b.addEventListener('click', action, { signal })
    controls.append(b)
  }
  if (photo.hd && photo.hd !== photo.src && renderer.capabilities.maxTextureSize >= 4096) {
    const button = node('button', 'HD')
    button.title = 'Load higher resolution'
    button.setAttribute('aria-label', button.title)
    button.addEventListener(
      'click',
      async () => {
        button.disabled = true
        button.textContent = '…'
        try {
          const r = await get(photo.hd, signal)
          if (
            +r.headers.get('content-length') > 24000000 ||
            !r.headers.get('content-type')?.startsWith('image/')
          )
            throw Error()
          const next = await createImageBitmap(await r.blob(), {
            resizeWidth: 4096,
            resizeQuality: 'high',
          })
          if (signal.aborted) {
            next.close()
            return
          }
          texture.dispose()
          bitmap.close()
          bitmap = next
          texture = new T.Texture(bitmap)
          texture.colorSpace = T.SRGBColorSpace
          texture.wrapS = T.RepeatWrapping
          texture.needsUpdate = true
          film.uniforms.panorama.value = texture
          button.textContent = '4K'
          button.title = '4K panorama loaded'
          button.setAttribute('aria-label', button.title)
          queue()
        } catch {
          button.textContent = 'SD'
          button.title = 'Higher resolution unavailable'
          button.setAttribute('aria-label', button.title)
        }
      },
      { signal },
    )
    controls.append(button)
  }
  button(Plus, 'Zoom in', () => change(0, 0, -10))
  button(Minus, 'Zoom out', () => change(0, 0, 10))
  button(RotateCcw, 'Reset view', reset)
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      canvas.setPointerCapture(e.pointerId)
      drag = [e.clientX, e.clientY]
    },
    { signal },
  )
  canvas.addEventListener(
    'lostpointercapture',
    () => {
      drag = null
    },
    { signal },
  )
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!drag) return
      const k = fov / Math.max(1, canvas.clientHeight)
      change((drag[0] - e.clientX) * k, (e.clientY - drag[1]) * k)
      drag = [e.clientX, e.clientY]
    },
    { signal },
  )
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      change(0, 0, Math.sign(e.deltaY) * 5)
    },
    { passive: false, signal },
  )
  canvas.addEventListener(
    'keydown',
    (e) => {
      const move = {
        ArrowUp: [0, 9],
        ArrowDown: [0, -9],
        ArrowLeft: [-11, 0],
        ArrowRight: [11, 0],
        '+': [0, 0, -9],
        '=': [0, 0, -9],
        '-': [0, 0, 9],
      }[e.key]
      if (move || e.key === 'Home') {
        e.preventDefault()
        if (move) change(...move)
        else reset()
      }
    },
    { signal },
  )
  const observer = new ResizeObserver(() => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7))
    renderer.setSize(root.clientWidth, root.clientHeight, false)
    queue()
  })
  observer.observe(root)
  signal.addEventListener(
    'abort',
    () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      plane.dispose()
      film.dispose()
      texture.dispose()
      bitmap.close()
      renderer.dispose()
      renderer.forceContextLoss()
    },
    { once: true },
  )
}

export async function openStreetPhoto(container, { lat, lon, title, heading, faceSite }) {
  const controller = new AbortController(),
    { signal } = controller
  const root = node('div', 'Looking for nearby 360° photography…')
  root.className = 'street-photo'
  root.setAttribute('role', 'status')
  const detail = node('div')
  detail.className = 'street-photo-details'
  container.replaceChildren(root, detail)
  const cleanup = () => controller.abort()
  const observer = new MutationObserver(() => {
    if (!root.isConnected) cleanup()
  })
  observer.observe(container.closest('dialog') || container, { childList: true, subtree: true })
  container.closest('dialog')?.addEventListener('close', cleanup, { once: true, signal })
  signal.addEventListener('abort', () => observer.disconnect(), { once: true })
  try {
    let results = await search(lat, lon, 39, signal)
    if (!results.length) results = await search(lat, lon, 170, signal)
    if (!results.length) {
      root.textContent = 'No public 360° photographs found within 170 m. Try another point on the drive.'
      return cleanup
    }
    for (const photo of results.slice(0, 3)) {
      let bitmap
      try {
        const r = await get(photo.src, signal)
        if (!r.headers.get('content-type')?.startsWith('image/')) continue
        bitmap = await createImageBitmap(await r.blob())
        if (signal.aborted) {
          bitmap.close()
          return cleanup
        }
        // A place selection looks from the photographer toward the mapped
        // storefront. Driving mode keeps the vehicle's heading instead.
        const toward =
          faceSite && photo.distance > 1
            ? Math.atan2((lon - photo.x) * Math.cos(lat * rad), lat - photo.y) / rad
            : heading
        camera(root, bitmap, photo, toward, signal)
      } catch {
        bitmap?.close()
        if (signal.aborted) return cleanup
        continue
      }
      root.removeAttribute('role')
      const name = title || 'the selected point'
      const info = node(
        'strong',
        (photo.distance < 1 ? '<1' : Math.round(photo.distance)) + ' m from ' + name,
      )
      const help = node('span', 'Drag to look around · Scroll to zoom')
      const place = link(
        'Capture location ↗',
        'https://www.openstreetmap.org/?mlat=' +
          photo.y +
          '&mlon=' +
          photo.x +
          '#map=19/' +
          photo.y +
          '/' +
          photo.x,
      )
      const source = link('Panoramax ↗', base + '#focus=pic&pic=' + encodeURIComponent(photo.id))
      const credit = node('div')
      credit.append(
        source,
        ' · ' + photo.producer + ' · ' + photo.date.slice(0, 10) + ' · ',
        link(photo.label, photo.license),
        ' · ',
        place,
      )
      detail.append(info, help, credit)
      return cleanup
    }
    throw Error()
  } catch {
    if (!signal.aborted)
      root.textContent = 'Street photos are unavailable right now. Close this view to resume the drive.'
    return cleanup
  }
}
