import { oregonBlade, drawOregonBlade } from './oregon-blades.js'
import { reflectiveSheet } from './sign-material.js'
import { liveMotion } from './drive-motion.js'
import { guideFace, countdownFace } from './freeway-guides.js'
import { warningFace } from './road-warnings.js'
import { signStandard } from './sign-standards.js'
import { assembly, drawAssembly } from './route-shields.js'
import { highwayPlan, tileExits } from './guides.js'
import { roadsideLayer } from './roadside.js'
import '@fontsource/overpass/latin-700.css'
import '@fontsource/overpass/latin-500.css'
import * as T from 'three'
import { matchSigns } from './sign-match'
import { cityControls, citySigns, cityBorders } from './city-signs.js'
import { locateSign, sfBlade } from './placards.js'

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

// A common canvas provides both the roadside texture and the legibility
// overlay. Labels come from the inventory or route. Scuffs, rivets and the
// support assembly are rendering details and never enter the location data.
function panel(w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')
  function round(x, y, width, height, bg, stroke, radius = 12, border = 5) {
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
  function write(txt, x, y, size, color = white, max = w - 40, font = 'Overpass, Arial, sans-serif') {
    g.fillStyle = color
    // A regular browser font fallback can cover Arabic, CJK and Indic
    // lettering even when the Latin-only sign font lacks those glyphs.
    g.font = '700 ' + size + 'px ' + (/[^\u0000-\u024f]/.test(txt) ? 'system-ui, sans-serif' : font)
    g.direction = /^[\u0590-\u08ff]/.test(txt) ? 'rtl' : 'ltr'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(txt, x, y + size * 0.055, max)
  }
  function bolt(x, y, r = 4) {
    g.fillStyle = '#0005'
    g.beginPath()
    g.arc(x, y + 1, r + 1, 0, 2 * Math.PI)
    g.fill()
    const metal = g.createLinearGradient(x, y - r, x, y + r)
    metal.addColorStop(0, '#f6f8f3')
    metal.addColorStop(0.58, '#909991')
    metal.addColorStop(1, '#404342')
    g.fillStyle = metal
    g.beginPath()
    g.arc(x, y, r, 0, 2 * Math.PI)
    g.fill()
  }
  function finish() {
    // Restrict the highlight to the printed metal or reflective sheeting.
    g.globalCompositeOperation = 'source-atop'
    const film = g.createLinearGradient(0, 0, w, h)
    for (const [x, c] of [
      [0, '#fff2'],
      [0.17, '#fff0'],
      [0.52, '#0001'],
      [0.77, '#fff1'],
      [1, '#0001'],
    ])
      film.addColorStop(x, c)
    g.fillStyle = film
    g.fillRect(0, 0, w, h)
    g.globalCompositeOperation = 'source-over'
    return canvas
  }
  return { g, w, h, round, write, bolt, finish }
}

function streetFace(s) {
  const oregon = s.bladeSpec || oregonBlade(s)
  if (oregon) return drawOregonBlade(oregon, panel)
  const title = s.legend || (s.evidence === 'inventory' ? s.name : abbreviate(s.name))
  if (sfBlade(s)) {
    // San Francisco's white post-mounted blades commonly omit the suffix.
    // The small upper tab is a separate Public Works address-range match.
    const label = abbreviate(title)
      .toUpperCase()
      .replace(/ (ST|AVE|DR|BLVD|RD|PL|LN)$/, '')
    const tab = s.block ? 90 : 0
    const { g, w, round, write, bolt, finish } = panel(900, 200 + tab)
    const ink = '#18202a',
      paper = '#f2f2e8'
    if (tab) {
      round(304, 2, 292, 95, paper, ink, 11, 4)
      const right = s.blockRight
      write(s.block, w / 2 + (right ? -35 : 35), 45, 83, ink, 185, 'Arial, sans-serif')
      g.save()
      g.translate(w / 2 + (right ? 94 : -94), 46)
      if (!right) g.scale(-1, 1)
      g.fillStyle = ink
      g.fillRect(-35, -7, 41, 14)
      g.beginPath()
      g.moveTo(6, -20)
      g.lineTo(39, 0)
      g.lineTo(6, 20)
      g.fill()
      g.restore()
    }
    round(1, tab + 1, w - 2, 198, '#b9bfb7', '#5d635f', 12, 2)
    round(8, tab + 8, w - 16, 184, paper, ink, 9, 6)
    g.letterSpacing = label.length <= 6 ? '16px' : '5px'
    write(label, w / 2, tab + 94, 145, ink, w - 87, 'Arial, sans-serif')
    for (const x of [21, w - 21]) for (const y of [tab + 28, tab + 172]) bolt(x, y)
    return finish()
  }
  const standard = signStandard(s)
  if (standard.country !== 'us') {
    // Preserve the original script and any additional name supplied by the
    // map. Never synthesize translations or house numbers.
    const secondary =
      typeof s.alternative === 'string' && s.alternative !== s.name ? s.alternative : null
    const w = Math.min(1210, Math.max(504, s.name.length * 77 + 80))
    const h = secondary ? 233 : 177
    const { round, write, bolt, finish } = panel(w, h)
    const pale = ['gb', 'it', 'au', 'nz', 'mx', 'de', 'nl', 'ie'].includes(standard.country)
    const ink = pale ? '#14232b' : white,
      bg = pale ? '#f3efea' : standard.board
    round(4, 4, w - 8, h - 8, bg, ink, 12, 7)
    write(s.name, w / 2, secondary ? 75 : h / 2, 109, ink, w - 76)
    if (secondary) write(secondary, w / 2, 177, 63, ink, w - 76)
    for (const x of [22, w - 22]) bolt(x, h / 2)
    return finish()
  }
  const block = title.match(/\s(\d{2,5})$/)?.[1]
  const name = block ? title.slice(0, -block.length - 1) : title
  const w = Math.round(Math.min(1420, Math.max(585, 92 + name.length * 65 + (block ? 130 : 0))))
  const { round, write, bolt, finish } = panel(w, 180)
  const bg = s.color?.includes('BRWN') ? '#6e4528' : green
  round(0, 0, w, 180, bg)
  round(7, 7, w - 14, 166, bg, white, 11, 5)
  const mainWidth = block ? w - 142 : w
  write(name, mainWidth / 2 + (block ? 10 : 0), 90, 118, white, mainWidth - 68)
  if (block) write(block, w - 85, 89, 59, white, 108)
  for (const x of [21, w - 21]) bolt(x, 90)
  return finish()
}

function stopFace(p, standard) {
  const { g, write } = p
  const { stopShape, stop, stopInk = white } = standard
  if (stopShape === 'triangle') {
    g.lineJoin = 'round'
    g.fillStyle = red
    g.strokeStyle = white
    g.lineWidth = 12
    g.fill(new Path2D('M0 16H400L200 382Z'))
    g.stroke(new Path2D('M19 28H381L200 364Z'))
  } else {
    for (const [radius, color] of [
      [215, stopInk],
      [209, red],
      [198, stopInk],
      [191, red],
    ]) {
      g.beginPath()
      if (['circle', 'roundYield', 'roundHand'].includes(stopShape))
        g.arc(200, 200, radius * 0.916, 0, Math.PI * 2)
      else
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) * Math.PI) / 4
          g.lineTo(200 + radius * Math.cos(a), 200 + radius * Math.sin(a))
        }
      g.closePath()
      g.fillStyle = color
      g.fill()
    }
  }
  if (stopShape === 'hand' || stopShape === 'roundHand') {
    if (stopShape === 'roundHand') {
      g.fillStyle = white
      g.beginPath()
      g.arc(200, 200, 143, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = stopShape === 'hand' ? white : '#121313'
    g.fill(
      new Path2D(
        'M144 315 Q147 291 121 251 L91 193 Q84 174 102 171 L135 205 L126 102 Q126 78 149 83 L166 181 L161 74 Q162 53 184 59 L194 173 L200 64 Q205 42 227 58 L225 172 L242 83 Q247 65 266 78 L261 178 L281 128 Q296 117 307 135 L286 229 Q278 263 252 285 L249 315Z',
      ),
    )
    return
  }
  if (stopShape === 'roundYield') {
    g.fillStyle = white
    g.beginPath()
    g.arc(200, 200, 159, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = red
    g.lineWidth = 16
    g.stroke(new Path2D('M91 127H309L200 303Z'))
    write(stop, 200, 175, 49, '#111', 135)
    return
  }
  const [first, second] = stop.split('\n')
  if (stopShape === 'triangle') {
    write(first, 200, 106, 72, white, 212)
    write(second, 200, 180, 45, white, 135)
  } else if (second) {
    write(first, 200, 141, 102, stopInk, 253)
    write(second, 200, 253, 88, stopInk, 247)
  } else if (first) write(first, 200, 197, first.length <= 2 ? 174 : 142, stopInk, 328)
}
export function face(sign) {
  const { type } = sign
  const standard = signStandard(sign)
  if (type === 'countdown') return countdownFace(sign.bars)
  if (type === 'street') return streetFace(sign)
  if (type === 'exit') return guideFace(sign, abbreviate)
  if (type === 'reassurance') {
    const { w, h } = assembly(sign)
    const scale = Math.min(384, 2048 / w, 2048 / h)
    const p = panel(Math.ceil(w * scale), Math.ceil(h * scale))
    drawAssembly(p.g, sign)
    return p.finish()
  }
  const rectangular = ['us', 'pr', 'maximum', 'quebec'].includes(standard.speed)
  const p = panel(400, type === 'speed' && rectangular ? 500 : 400)
  const { g, round, write, w, h } = p
  if (type === 'stop') stopFace(p, standard)
  else if (type === 'warning') warningFace(p, sign, standard)
  else if (type === 'yield') {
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
    const title = standard.yieldText
    if (title.includes(' ')) {
      const n = title.lastIndexOf(' '),
        ink = standard.country === 'mx' ? '#121212' : red
      write(title.slice(0, n), 200, 116, 55, ink, 193)
      write(title.slice(n + 1), 200, 178, 51, ink, 126)
    } else if (title) write(title, 200, 135, 66, red, 175)
  } else if (type === 'speed') {
    const ink = '#121313'
    if (rectangular) {
      round(0, 0, w, h, white)
      round(14, 14, w - 28, h - 28, white, ink, 21, 10)
      if (standard.speed === 'maximum' || standard.speed === 'quebec') {
        write('MAXIMUM', 200, 80, 66, ink, 338)
        write(sign.limit, 200, 233, 231, ink, 311)
        write('km/h', 200, 407, 83, ink, 260)
      } else {
        const pr = standard.speed === 'pr'
        write(pr ? 'VELOCIDAD' : 'SPEED', 200, 93, 91, ink, 335)
        write(pr ? 'MÁXIMA' : 'LIMIT', 200, 176, 90, ink, 330)
        write(sign.limit, 200, 346, 228, ink, 318)
      }
    } else {
      const mx = standard.speed === 'mx',
        metric = mx || standard.speed === 'metricRing'
      if (mx) round(5, 5, 390, 390, white, ink, 23, 8)
      g.beginPath()
      g.arc(200, 200, mx ? 156 : 175, 0, Math.PI * 2)
      g.fillStyle = white
      g.fill()
      g.lineWidth = mx ? 33 : 39
      g.strokeStyle = red
      g.stroke()
      write(sign.limit, 200, metric ? 173 : 196, metric ? 159 : 177, ink, mx ? 220 : 258)
      if (metric) write('km/h', 200, 281, 40, ink, 132)
    }
  }
  return p.finish()
}

// Keep hardware instanced across all signs in the active road segment.
function fixtures(group) {
  const prism = new T.BoxGeometry()
  const shaft = new T.CylinderGeometry(0.5, 0.5, 1, 12)
  const lens = new T.SphereGeometry(0.5, 18, 8)
  const hood = new T.CylinderGeometry(0.5, 0.5, 1, 16, 1, true, -Math.PI * 0.57, Math.PI * 1.14).rotateX(
    -Math.PI / 2,
  )
  const brass = new T.MeshStandardMaterial({ metalness: 0.55, roughness: 0.47, side: T.DoubleSide })
  const signal = [0xff2014, 0xffad0b, 0x3cffbd].map(
    (emissive) =>
      new T.MeshStandardMaterial({ color: emissive, emissive, emissiveIntensity: 1.2, roughness: 0.33 }),
  )
  const lamps = []
  const batches = [prism, shaft, lens, hood].map((geometry) => ({ geometry, transforms: [] }))
  const up = new T.Vector3(0, 1, 0)
  const transform = new T.Matrix4()
  const local = new T.Matrix4()
  const color = new T.Color()
  function add(type, tint, position, size, rotation = new T.Quaternion()) {
    local.compose(position, rotation, size)
    batches[type].transforms.push([new T.Matrix4().multiplyMatrices(transform, local), tint])
  }
  const box = (x, y, z, w, h, d, c) => add(0, c, new T.Vector3(x, y, z), new T.Vector3(w, h, d))
  function bar(a, b, diameter, tint = 0x9d9c95) {
    const axis = new T.Vector3().subVectors(b, a),
      length = axis.length()
    const center = new T.Vector3().addVectors(a, b).multiplyScalar(0.5)
    add(
      1,
      tint,
      center,
      new T.Vector3(diameter, length, diameter),
      new T.Quaternion().setFromUnitVectors(up, axis.normalize()),
    )
  }
  const rod = (x1, y1, x2, y2, d, z = 0, c) =>
    bar(new T.Vector3(x1, y1, z), new T.Vector3(x2, y2, z), d, c)
  return {
    reset() {
      lamps.length = 0
    },
    lights(motion) {
      for (const { mesh, id } of lamps) {
        const phase = motion.light(id)
        mesh.material = signal[phase]
        mesh.position.y = (2 - phase) * 0.4
      }
    },
    mount(s, p, wide, attached, previous) {
      const exit = s.type === 'exit',
        traffic = s.type === 'signal',
        street = s.type === 'street'
      const blade = street && sfBlade(s)
      const spec = s.bladeSpec
      const overhead =
        spec?.kind === 'mast' || (blade && s.code?.startsWith('D3-2') && s.support?.includes('MAST ARM'))
      const texture = traffic ? null : (previous ?? face(s))
      const mass = traffic || exit
      const number = exit && !s.dest && !s.ref && !s.refTo && !s.name
      const posted = s.type === 'warning' || s.type === 'speed'
      const h = traffic
        ? 1.28
        : s.height ||
          (street
            ? blade
              ? 0.204
              : 0.305
            : exit
              ? number
                ? 1.15
                : 2.45
              : p.freeway && posted
                ? s.type === 'warning'
                  ? 1.68
                  : 1.52
                : s.type === 'speed'
                  ? 0.96
                  : 0.8)
      const w = traffic
        ? 0.55
        : s.width ||
          Math.min(
            exit ? 7.5 : 2.65,
            (h * texture.width) / (street ? (blade ? 200 : 180) : texture.height),
          )
      const tab = spec ? spec.extra * h : blade && s.block ? h * 0.45 : 0
      const frameY = exit
        ? 5.28 + h / 2
        : traffic
          ? 5.65
          : street
            ? overhead
              ? 5.32
              : attached
                ? 4.55
                : spec
                  ? 2.43 + (s.pairHeight || 0)
                  : 2.77
            : 2.16 + h / 2
      const side =
        (exit || posted) && s.side ? (s.side === 'left' ? -1 : 1) : (p.left ?? s.left) ? -1 : 1
      const width = p.half ?? wide
      const offset = side * (width + (exit ? 0.52 : traffic || attached ? 0.95 : 1.15))
      // Surveyed posts keep their recorded point. Reconstructed street
      // blades sit beyond the current carriageway, even on wide boulevards.
      const inventory = s.evidence === 'inventory'
      const x = inventory ? s.x : (s.pole?.[0] ?? p.x + offset * p.dx),
        z = inventory ? s.z : (s.pole?.[1] ?? p.z + offset * p.dz)
      const bearing = !attached && s.bearing != null ? Math.PI - (s.bearing * Math.PI) / 180 : -p.dir
      const baseY = s.pole?.[2] ?? p.y ?? 0
      const facing = bearing + (s.cross ? Math.PI / 2 : 0)
      transform.makeRotationY(facing).setPosition(x, baseY, z)
      const reach = exit ? -side * (w / 2 + 1.07) : traffic ? -side * (width - 0.62) : 0
      const tall = frameY + (s.extension || 0) + (traffic ? 0.63 : exit ? 0.4 : street ? 0.13 : 0)
      const metal = s.support?.includes('POLE') || mass ? 0x757a78 : 0xa0a19d
      const tube = exit
        ? 0.29
        : traffic || attached
          ? 0.195
          : street && s.support?.includes('POLE')
            ? 0.138
            : 0.082
      if (spec?.timber && !attached && !s.cross) {
        box(0, (tall - 0.28) / 2, 0, 0.099, tall + 0.28, 0.099, 0x8a7454)
        box(0, tall, 0.0, 0.101, 0.017, 0.101, 0x645039)
        box(0, 0.04, 0, 0.12, 0.08, 0.12, 0x6b6960)
      } else if (!attached && !s.cross) {
        rod(0, -0.2, 0, tall, tube, 0, metal)
        rod(0, 0, 0, 0.19, tube * 1.53, 0, 0x696f6d)
        rod(0, tall - 0.05, 0, tall + 0.04, tube * 1.15)
        for (const y of [0.07, 0.19, tall - 0.14]) rod(0, y, 0, y + 0.028, tube * 1.68, 0, 0xb7b8b6)
      }
      const fg = spec?.timber ? 0.09 : tube / 2 + 0.063
      if (traffic) {
        // Each mapped signal has a pair of heads sharing a staged aspect.
        // The illuminated lens starts on green. Its vertical displacement
        // is replayed from the same timeline as the driver in both players.
        const id = Math.round(s.at * 10)
        const mesh = new T.InstancedMesh(lens, signal[2], 2)
        mesh.name = 'traffic-light-' + id
        lamps.push({ id, mesh })
        group.add(mesh)
        rod(0, frameY + 0.19, reach, frameY + 0.58, 0.13)
        rod(0, frameY - 0.32, reach * 0.36, frameY + 0.33, 0.06)
        const head = (cx, cy, n) => {
          box(cx, cy, 0.09, 0.58, 1.33, 0.065, 0x202222)
          box(cx, cy, 0.165, 0.448, 1.245, 0.28, 0x222526)
          for (let i = 0; i < 3; i++) {
            const y = cy + (1 - i) * 0.4
            const pos = new T.Vector3(cx, y, 0.316)
            add(2, [0x541a1c, 0x493816, 0x103e30][i], pos, new T.Vector3(0.31, 0.31, 0.065))
            if (i === 2) {
              local.makeScale(0.296, 0.296, 0.064).setPosition(cx, y, 0.327)
              mesh.setMatrixAt(n, new T.Matrix4().multiplyMatrices(transform, local))
            }
            add(3, 0x171a1a, new T.Vector3(cx, y, 0.447), new T.Vector3(0.349, 0.349, 0.28))
          }
        }
        head(reach, frameY, 0)
        head(0, 3.41, 1)
        return null
      }
      if (exit) {
        const span = reach - side * (w / 2 - 0.16),
          n = Math.ceil(Math.abs(span) / 1.02)
        for (const y of [frameY - 0.33, frameY + 0.33]) rod(0, y, span, y, 0.106)
        for (let i = 0; i < n; i++) {
          const y = (i % 2 ? 1 : -1) * 0.33
          rod((i * span) / n, frameY + y, ((i + 1) * span) / n, frameY - y, 0.071)
        }
        for (const dx of [-w * 0.41, 0, w * 0.41])
          box(reach + dx, frameY, 0.105, 0.068, h * 0.89, 0.105, 0x6c706f)
      }
      const mount = overhead ? -side * (w / 2 + 0.38) : blade ? -side * (w / 2 + tube / 2 + 0.03) : reach
      if (overhead) rod(0, frameY, mount - (side * w) / 2, frameY, 0.098, -0.04)
      if (
        street ||
        exit ||
        (s.type === 'speed' && ['us', 'pr', 'maximum', 'quebec', 'mx'].includes(signStandard(s).speed))
      ) {
        const pane = exit && s.exit && !number ? (h * (texture.height - 94)) / texture.height : h
        box(
          mount,
          frameY - (h - pane) / 2,
          fg - 0.026,
          w * 0.998,
          pane * 0.99,
          0.043,
          spec?.timber ? 0x8c694b : 0x777d7b,
        )
        if (blade && tab) box(mount, frameY + (h + tab) / 2, fg - 0.026, w * 0.326, tab, 0.042, 0x797e7c)
        if (pane !== h)
          box(
            mount + side * w * 0.302,
            frameY + pane / 2,
            fg - 0.026,
            w * 0.37,
            h - pane,
            0.042,
            0x797e7c,
          )
        if (spec && !attached && !overhead) {
          box(mount, frameY, -fg + 0.026, w * 0.998, h * 0.99, 0.042, spec.timber ? 0x8c694b : 0x777d7b)
          box(mount, frameY, 0, 0.082, h * 0.86, 2 * fg - 0.012, spec.timber ? 0x896847 : 0x8d918c)
        }
        if (!exit && !spec)
          for (const dy of [-h * 0.32, h * 0.32]) {
            rod(0, frameY + dy - 0.018, 0, frameY + dy + 0.018, tube + 0.023, 0, 0xcbd0cb)
            box(mount / 2, frameY + dy, fg - 0.082, Math.abs(mount) + 0.085, 0.033, 0.099, 0x8d918c)
          }
      }
      return {
        texture,
        w,
        h: h + tab,
        position: new T.Vector3(mount, frameY + tab / 2, fg).applyMatrix4(transform),
        bearing: facing,
        reverse:
          spec && !attached && !overhead
            ? new T.Vector3(mount, frameY + tab / 2, -fg).applyMatrix4(transform)
            : null,
      }
    },
    flush() {
      batches.forEach(({ geometry, transforms }, i) => {
        if (!transforms.length) return
        const mesh = new T.InstancedMesh(geometry, brass, transforms.length)
        transforms.forEach(([matrix, tint], index) => {
          mesh.setMatrixAt(index, matrix)
          mesh.setColorAt(index, color.setHex(tint))
        })
        mesh.castShadow = i <= 1
        mesh.receiveShadow = i < 4
        group.add(mesh)
        transforms.length = 0
      })
    },
    dispose() {
      for (const r of [prism, shaft, lens, hood, brass, ...signal]) r.dispose()
    },
  }
}

// Keep road attributes (e.g. a way's maxspeed) distinct from observations
// of actual roadside signs. Never infer a physical speed-limit plate from them.
export function signLayer(scene, route, track, sample, changed, profile) {
  const motion = liveMotion(track, profile)
  const layer = new T.Group()
  scene.add(layer)
  const hardware = fixtures(layer)
  const roadsides = roadsideLayer(scene, sample, track, face, changed)
  let supplements = [],
    plan = null
  // Retain only faces in the current window. A moving sign keeps its
  // texture and material when the road is rebuilt at another station.
  const plates = new Map()
  let generation = 0,
    fontReady = false
  let borders
  let night = 0
  let events = [],
    controls = [],
    crossings = [],
    localCity,
    active = [],
    live = true
  const pending = Promise.all([
    document.fonts.load('700 50px Overpass'),
    document.fonts.load('500 50px Overpass'),
  ])
  pending.then(() => {
    fontReady = true
    if (live) changed()
  })
  function reset() {
    hardware.reset()
    for (const mesh of layer.children) if (mesh.isInstancedMesh) mesh.dispose()
    layer.clear()
    generation++
  }
  function purge() {
    for (const [key, plate] of plates) {
      if (plate.generation === generation) continue
      plate.material.map.dispose()
      plate.material.dispose()
      plate.geometry.dispose()
      plates.delete(key)
    }
  }
  function place(s, wide) {
    const exit = s.type === 'exit',
      signal = s.type === 'signal'
    const start = s.at - (exit ? 55 : signal || (s.type === 'street' && s.evidence === 'name') ? 7 : 0)
    // One mast can carry both a signal and a blade. Match only nearby,
    // inferred curb positions. Never move a surveyed city asset.
    const attached =
      s.type === 'street' && s.evidence !== 'inventory' && (!s.support || s.support.includes('POLE'))
        ? active.find((row) => row.type === 'signal' && Math.abs(row.at - 7 - start) < 1.5)
        : null
    const at = attached ? attached.at - 7 : start
    const p = sample(at)
    if (
      p.row?.tunnel ||
      (exit && events.some((e) => e.type === 'road' && e.tunnel && e.at <= at && e.until > at))
    )
      return
    let mate
    if (s.type === 'street' && !s.bladeSpec) {
      const spec = oregonBlade({ ...s, signalMount: !!attached })
      if (spec) {
        const name = p.row?.name
        if (
          !attached &&
          !['mast', 'span'].includes(spec.kind) &&
          name &&
          name !== s.name &&
          !/^(Local road|Ramp)$/.test(name)
        ) {
          const cross = { ...s, name, legend: undefined, cross: true }
          const other = oregonBlade(cross)
          if (other && other.kind === spec.kind && other.label !== spec.label) {
            mate = { ...cross, bladeSpec: other, width: other.width, height: other.height }
          }
        }
        const separation = mate
          ? (mate.height + spec.height) / 2 + (spec.kind === 'gresham' ? 0.009 : 0.028)
          : 0
        const upperMate =
          mate &&
          !spec.extra &&
          (mate.bladeSpec.extra ||
            mate.bladeSpec.body === 'Powell' ||
            (mate.bladeSpec.body === 'Sweetbriar' && mate.bladeSpec.end === 'Rd'))
        if (upperMate) mate.pairHeight = separation
        // A county support can be across the approach from the inferred
        // curb. Use the surveyed side only if it clears the rendered lane.
        if (spec.position && localCity && !attached && s.evidence !== 'inventory') {
          const [x, z] = localCity.project(spec.position[1], spec.position[0])
          let gap = Infinity
          for (let d = at - 22; d < at + 32; d++) {
            const q = sample(d)
            gap = Math.min(gap, Math.hypot(x - q.x, z - q.z) - (q.half ?? wide))
          }
          const ground = localCity.ground(x, z)
          if (gap > 0.9 && Math.abs(ground - p.y) < 1.7) {
            s = { ...s, pole: [x, z, ground] }
            if (mate) mate.pole = s.pole
          }
        }
        s = {
          ...s,
          bladeSpec: spec,
          extension: upperMate ? separation : 0,
          width: spec.width,
          height: spec.height,
          pairHeight: upperMate ? 0 : separation,
        }
      }
    }
    const key = JSON.stringify([fontReady, s])
    let plate = plates.get(key)
    const mount = hardware.mount(s, p, wide, attached, plate?.material.map.image)
    if (!mount) return
    if (!plate) {
      const texture = new T.CanvasTexture(mount.texture)
      texture.colorSpace = T.SRGBColorSpace
      texture.anisotropy = 8
      const mat = new T.MeshStandardMaterial({
        map: texture,
        alphaTest: 0.42,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
        roughness: 0.4,
        emissiveMap: texture,
        emissive: 0xffffff,
        emissiveIntensity: 0.17 + night * 0.47,
      })
      reflectiveSheet(mat)
      plate = new T.Mesh(new T.PlaneGeometry(mount.w, mount.h), mat)
      plates.set(key, plate)
    }
    plate.generation = generation
    plate.rotation.y = mount.bearing
    plate.position.copy(mount.position)
    plate.castShadow = true
    layer.add(plate)
    if (mount.reverse) {
      const back = plate.clone()
      back.rotation.y = mount.bearing + Math.PI
      back.position.copy(mount.reverse)
      layer.add(back)
    }
    if (mate) place(mate, wide)
  }
  return {
    motion,
    update(value = 0) {
      hardware.lights(motion)
      roadsides.update(value)
      if (value === night) return
      night = value
      for (const plate of plates.values()) plate.material.emissiveIntensity = 0.17 + night * 0.47
    },
    events(rows) {
      motion.events(rows)
      plan = null
      events = rows
      changed()
    },
    roadside(rows) {
      supplements = rows
      plan = null
      changed()
    },
    roadsideDetails(at) {
      return roadsides.details(at)
    },
    city(city) {
      plan = null
      localCity = city
      controls = []
      crossings = []
      return Promise.all([
        cityControls(city).catch(() => []),
        citySigns(city).catch(() => []),
        cityBorders(),
      ])
        .then(([faces, intersections, index]) => {
          if (localCity !== city || !live) return
          plan = null
          borders = index
          controls = faces
          crossings = intersections
          changed()
        })
        .catch(() => {})
    },
    draw(d, wide) {
      reset()
      const local = matchSigns({ city: localCity, controls, crossings, route, track, d })
      const mapped = localCity && !localCity.tiled
      const us = mapped && localCity.id.startsWith('us/')
      const country = mapped ? localCity.id.split('/')[0] : us ? 'us' : ''
      const location = {
        country,
        international: !us,
        washington: localCity?.region === 'Washington',
        left: signStandard(country).left,
      }
      const localize = (s) => locateSign(s, localCity, track, borders, location)
      active = local.map(localize)
      for (const evt of events) {
        if (
          evt.type === 'exit' ||
          evt.at < d - 210 ||
          evt.at > d + 800 ||
          evt.evidence === 'maxspeed' ||
          evt.type === 'crossing' ||
          evt.type === 'road' ||
          evt.type === 'route'
        )
          continue
        if (
          evt.type === 'street' &&
          local.some((a) => a.type === 'street' && Math.abs(a.at - evt.at) < 25)
        )
          continue
        if (evt.type === 'stop' && local.some((a) => a.type === 'stop' && Math.abs(a.at - evt.at) < 22))
          continue
        const located = localize(evt)
        if (!['street', 'signal', 'speed', 'stop', 'yield', 'warning'].includes(evt.type)) continue
        active.push(located)
      }
      // A signed face mapped beside the lane can be absent from the
      // centerline inventory. Match by direction upstream and deduplicate
      // the on-way copy, without dropping different signs on a shared post.
      for (const s of supplements) {
        if (
          s.evidence !== 'traffic_sign' ||
          !['speed', 'warning'].includes(s.type) ||
          s.at < d - 210 ||
          s.at > d + 800
        )
          continue
        if (
          active.some(
            (a) =>
              a.type === s.type &&
              Math.abs(a.at - s.at) < 5 &&
              (a.kind === s.kind || (a.type === 'speed' && a.limit === s.limit)),
          )
        )
          continue
        active.push(localize(s))
      }
      plan ??= highwayPlan(
        events,
        supplements,
        localize,
        route,
        tileExits(localCity?.exitNodes, route, track),
        track,
      )
      const ahead = plan.boards.filter((s) => s.at >= d - 210 && s.at <= d + 880)
      roadsides.draw(d, localCity, ahead, supplements, plan, localize)
      for (const b of ahead) if (b.type === 'exit' && !b.gore) active.push(b)
      active.sort(
        (a, b) =>
          a.at - b.at || Number(!!b.taken) - Number(!!a.taken) || Number(!!b.exit) - Number(!!a.exit),
      )
      for (const s of active) if (s.type !== 'exit' && s.at >= d - 165 && s.at < d + 450) place(s, wide)
      hardware.flush()
      purge()
    },
    junctions(from, to) {
      return events.filter(
        (e) =>
          (e.type === 'signal' || e.type === 'street' || e.type === 'stop') &&
          e.at >= from &&
          e.at <= to,
      )
    },
    crossingPaint(from, to) {
      return events.filter((e) => e.type === 'crossing' && e.at >= from && e.at <= to)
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
      purge()
      roadsides.dispose()
      hardware.dispose()
      scene.remove(layer)
    },
  }
}
