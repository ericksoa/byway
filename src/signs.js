import '@fontsource/overpass/latin-700.css'
import * as T from 'three'
import { matchSigns } from './sign-match'
import { cityControls, citySigns } from './city-signs'

const white = '#fffef6',
  red = '#ba2028',
  green = '#006b4e'
const abbreviate = (name) =>
  name.replace(
    /\b(Street|Avenue|Boulevard|Drive|Road|Parkway|Lane|Place|Court|Highway)\b/g,
    (word) =>
      ({
        Street: 'St',
        Avenue: 'Ave',
        Boulevard: 'Blvd',
        Drive: 'Dr',
        Road: 'Rd',
        Parkway: 'Pkwy',
        Lane: 'Ln',
        Place: 'Pl',
        Court: 'Ct',
        Highway: 'Hwy',
      })[word],
  )

// The physical mesh and the optional expanded view use the same sign face.
// Shape and color conventions follow MUTCD 11th edition, Part 2.
export function face(sign) {
  const { type } = sign
  const street = type === 'street',
    exit = type === 'exit'
  const canvas = document.createElement('canvas')
  const name = street ? (sign.evidence === 'inventory' ? sign.name : abbreviate(sign.name)) : ''
  const w = (canvas.width = street
    ? Math.min(1180, Math.max(520, 105 + name.length * 62))
    : exit
      ? 840
      : type === 'signal'
        ? 192
        : 400)
  const h = (canvas.height = street
    ? 174
    : exit
      ? 480
      : type === 'signal'
        ? 490
        : type === 'speed'
          ? 500
          : 400)
  const g = canvas.getContext('2d')
  function round(x, y, width, height, bg, stroke, radius = 14, border = 6) {
    g.beginPath()
    g.roundRect(x, y, width, height, radius)
    g.fillStyle = bg
    g.fill()
    if (stroke) {
      g.lineWidth = border
      g.strokeStyle = stroke
      g.stroke()
    }
  }
  function write(txt, x, y, size, color = white, max = w - 40) {
    g.fillStyle = color
    g.font = '700 ' + size + 'px Overpass, Arial, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(txt, x, y + size * 0.06, max)
  }
  if (street) {
    const bg = sign.color?.includes('BRWN') ? '#73462d' : green
    round(0, 0, w, h, bg)
    round(7, 7, w - 14, h - 14, bg, white, 10, 5)
    write(name, w / 2, h / 2, 118)
  } else if (exit) {
    const ref = sign.ref?.split(';').join('    '),
      dest = sign.dest?.split(';') || []
    const number = sign.exit ? 'EXIT ' + sign.exit : ''
    const top = number ? 94 : 4
    if (number) {
      round(w - 375, 4, 371, 112, green, white)
      write(number, w - 190, 55, 65, white, 327)
    }
    round(4, top, w - 8, h - top - 4, green, white, 20, 8)
    const lines = [ref, ...dest].filter(Boolean)
    if (!lines.length && sign.name) lines.push(sign.name)
    if (!lines.length) lines.push(number)
    const step = (h - top - 44) / lines.length
    for (let i = 0; i < lines.length; i++) {
      const y = top + 22 + step * (i + 0.5)
      const interstate = /^I-(\d+)\s*(East|West|North|South)?$/i.exec(lines[i])
      if (interstate) {
        const x = interstate[2] ? w / 2 - 112 : w / 2,
          s = Math.min(140, step) / 160
        g.save()
        g.translate(x, y)
        g.scale(s, s)
        g.beginPath()
        g.moveTo(0, -64)
        g.lineTo(51, -74)
        g.bezierCurveTo(100, -23, 59, 55, 0, 76)
        g.bezierCurveTo(-59, 55, -100, -23, -51, -74)
        g.closePath()
        g.fillStyle = '#173e81'
        g.fill()
        g.strokeStyle = white
        g.lineWidth = 4
        g.stroke()
        g.clip()
        g.fillStyle = red
        g.fillRect(-80, -80, 160, 51)
        g.fillStyle = white
        g.fillRect(-68, -30, 136, 3)
        write('INTERSTATE', 0, -46, 19, white, 112)
        write(interstate[1], 0, 14, 70, white, 97)
        g.restore()
        if (interstate[2])
          write(interstate[2].toUpperCase(), w / 2 + 64, y, Math.min(78, step * 0.75), white, 193)
      } else write(lines[i], w / 2, y, Math.min(110, step * 0.91), white, w - 62)
    }
  } else if (type === 'signal') {
    round(1, 1, w - 2, h - 2, '#1a1e1e', '#aea580', 27, 7)
    for (let i = 0; i < 3; i++) {
      const y = 99 + i * 144
      g.beginPath()
      g.arc(96, y, 62, 0, 2 * Math.PI)
      g.fillStyle = '#060708'
      g.fill()
      g.beginPath()
      g.arc(96, y, 54, 0, 2 * Math.PI)
      g.fillStyle = ['#4b2521', '#4c391d', '#33ffd4'][i]
      g.fill()
    }
  } else if (type === 'stop') {
    for (const [radius, color] of [
      [215, red],
      [208, white],
      [194, red],
    ]) {
      g.beginPath()
      for (let i = 0; i < 8; i++)
        g.lineTo(
          200 + radius * Math.cos(((i + 0.5) * Math.PI) / 4),
          200 + radius * Math.sin(((i + 0.5) * Math.PI) / 4),
        )
      g.closePath()
      g.fillStyle = color
      g.fill()
    }
    write('STOP', 200, 200, 143, white, 332)
  } else if (type === 'yield') {
    g.lineJoin = 'round'
    g.lineWidth = 43
    g.strokeStyle = red
    g.fillStyle = white
    g.beginPath()
    g.moveTo(24, 49)
    g.lineTo(376, 49)
    g.lineTo(200, 354)
    g.closePath()
    g.fill()
    g.stroke()
    write('YIELD', 200, 135, 66, red, 175)
  } else if (type === 'speed') {
    round(0, 0, w, h, white)
    round(14, 14, w - 28, h - 28, white, '#1a1a1a', 21, 10)
    write('SPEED', 200, 93, 93, '#171918')
    write('LIMIT', 200, 176, 93, '#171918')
    write(sign.limit, 200, 346, 228, '#171918', 318)
  }
  return canvas
}

// Keep road attributes (e.g. a way's maxspeed) distinct from observations
// of actual roadside signs. Never infer a physical speed-limit plate from them.
export function signLayer(scene, route, track, sample, changed) {
  const layer = new T.Group()
  scene.add(layer)
  let events = [],
    controls = [],
    crossings = [],
    localCity,
    active = [],
    live = true
  const pending = document.fonts.load('700 50px Overpass')
  pending.then(() => {
    if (live) changed()
  })
  function reset() {
    layer.traverse((mesh) => {
      if (!mesh.isMesh) return
      mesh.material.map?.dispose()
      mesh.material.dispose()
      mesh.geometry.dispose()
    })
    layer.clear()
  }
  function pole(x, z, h, r = 0.055) {
    const post = new T.Mesh(
      new T.CylinderGeometry(r * 0.86, r, h, 10),
      new T.MeshStandardMaterial({ color: 0x9e9b90, metalness: 0.55, roughness: 0.54 }),
    )
    post.position.set(x, h / 2, z)
    layer.add(post)
    return post
  }
  function place(s, wide) {
    const exit = s.type === 'exit',
      street = s.type === 'street',
      signal = s.type === 'signal'
    const p = sample(s.at - (exit ? 45 : signal ? -5 : 0))
    const canvas = face(s)
    const texture = new T.CanvasTexture(canvas)
    texture.colorSpace = T.SRGBColorSpace
    texture.anisotropy = 8
    const mat = new T.MeshStandardMaterial({
      map: texture,
      alphaTest: 0.42,
      roughness: 0.59,
      emissiveMap: texture,
      emissive: 0xffffff,
      emissiveIntensity: signal ? 0.93 : 0.28,
    })
    const h = s.height || (exit ? 3.1 : street ? 0.38 : signal ? 1.12 : 0.87)
    const w = s.width || (h * canvas.width) / canvas.height
    const y = (exit ? 5.55 : street ? 2.62 : signal ? 4.84 : 2.14) + h / 2
    const offset = exit ? wide - w / 2 : signal ? 1.83 : wide + 1.22
    const x = s.x ?? p.x + offset * p.dx,
      z = s.z ?? p.z + offset * p.dz
    const plate = new T.Mesh(new T.PlaneGeometry(w, h), mat)
    const a = s.bearing != null ? Math.PI - (s.bearing * Math.PI) / 180 : -p.dir
    plate.rotation.y = a
    plate.position.set(x + 0.16 * Math.sin(a), y, z + 0.16 * Math.cos(a))
    plate.castShadow = true
    layer.add(plate)
    if (exit || signal) {
      const reach = wide + 1.4 - offset
      pole(x + reach * p.dx, z + reach * p.dz, y + 0.14, 0.138)
      const arm = pole(0, 0, reach + w / 2, 0.098)
      arm.position.set(x + ((reach - w / 2) * p.dx) / 2, y, z + ((reach - w / 2) * p.dz) / 2)
      arm.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(p.dx, 0, p.dz))
    } else pole(x, z, y)
  }
  return {
    events(rows) {
      events = rows
      changed()
    },
    city(city) {
      localCity = city
      controls = []
      crossings = []
      if (!city) return
      Promise.all([cityControls(city), citySigns(city)])
        .then(([faces, intersections]) => {
          if (localCity !== city || !live) return
          controls = faces
          crossings = intersections
          changed()
        })
        .catch(() => {})
    },
    draw(d, wide) {
      reset()
      const local = matchSigns({ city: localCity, controls, crossings, route, track, d })
      const us = localCity
        ? localCity.id.startsWith('us/')
        : route.from.detail?.includes('United States')
      active = local.slice()
      for (const evt of events) {
        if (evt.at < d - 210 || evt.at > d + 800 || evt.evidence === 'maxspeed' || evt.type === 'route')
          continue
        if (
          evt.type === 'street' &&
          local.some((a) => a.type === 'street' && Math.abs(a.at - evt.at) < 25)
        )
          continue
        if (evt.type === 'stop' && local.some((a) => a.type === 'stop' && Math.abs(a.at - evt.at) < 22))
          continue
        if (!us && evt.type !== 'street') continue
        active.push(evt)
      }
      active.sort((a, b) => a.at - b.at)
      for (const s of active) if (s.at >= d - 165 && s.at < d + 450) place(s, wide)
    },
    junction(at) {
      return events.some((s) => s.type === 'signal' && Math.abs(s.at - at) < 7)
    },
    next(d) {
      return active.find(
        (s) => s.type !== 'signal' && s.at >= d - 3 && s.at - d < (s.type === 'exit' ? 350 : 98),
      )
    },
    limit(d) {
      return events.find(
        (s) => s.type === 'speed' && s.evidence === 'maxspeed' && s.at <= d && s.until > d,
      )
    },
    dispose() {
      live = false
      reset()
      scene.remove(layer)
    },
  }
}
