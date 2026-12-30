import { highwayPlan } from './guides.js'
import { roadsideLayer } from './roadside.js'
import '@fontsource/overpass/latin-700.css'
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
    g.font = '700 ' + size + 'px ' + font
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
  if (s.international) {
    // Preserve the original script and any additional name supplied by the
    // map. Never synthesize translations or house numbers.
    const secondary =
      typeof s.alternative === 'string' && s.alternative !== s.name ? s.alternative : null
    const w = Math.min(1210, Math.max(504, s.name.length * 77 + 80))
    const h = secondary ? 233 : 177
    const { round, write, bolt, finish } = panel(w, h)
    const pale = ['gb', 'it', 'au', 'nz'].includes(s.country)
    const ink = pale ? '#14232b' : white,
      bg = pale ? '#f3efea' : '#173f71'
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

function shield(p, ref, x, y, height) {
  const { g, write } = p
  const match = /^(I|US|CA|SR)-(\d+)(?:\s+(East|West|North|South))?$/i.exec(ref)
  if (!match) {
    write(ref, x, y, height * 0.66, white, 424)
    return
  }
  const [, route, number, dir] = match
  g.save()
  g.translate(x, y)
  g.scale(height / 160, height / 160)
  if (dir) {
    g.translate(-106, 0)
    write(dir.toUpperCase(), 201, 12, 76, white, 206)
  }
  if (number.length > 2) g.scale(1.16, 1)
  function plate(path, bg, stroke = white) {
    const shape = new Path2D(path)
    g.fillStyle = bg
    g.fill(shape)
    g.strokeStyle = stroke
    g.lineWidth = 5
    g.stroke(shape)
    return shape
  }
  if (route === 'I') {
    const shape = plate('M 0 -66 L 57 -75 C 94 -24 64 55 0 76 C -64 55 -94 -24 -57 -75 Z', '#154385')
    g.save()
    g.clip(shape)
    g.fillStyle = red
    g.fillRect(-80, -80, 160, 50)
    g.fillStyle = white
    g.fillRect(-77, -31, 154, 4)
    write('INTERSTATE', 0, -47, 18, white, 109)
    write(number, 0, 11, 74, white, 109)
    g.restore()
  } else if (route === 'US') {
    plate(
      'M0 -78 Q35 -59 61 -69 L77 -52 Q61 -31 71 0 Q79 45 36 60 Q11 66 0 78 Q-11 66 -36 60 Q-79 45 -71 0 Q-61 -31 -77 -52 L-61 -69 Q-35 -59 0 -78Z',
      white,
      '#141515',
    )
    write(number, 0, -2, 78, '#121312', 121)
  } else if (route === 'CA') {
    plate('M-68 -63 Q0 -95 68 -63 C88 -22 41 70 0 76 C-41 70 -88 -22 -68 -63Z', '#086440')
    write('CALIFORNIA', 0, -47, 20, white, 119)
    write(number, 0, -2, 76, white, 107)
  } else {
    // Washington state route profile. Keep it confined to WA references.
    plate(
      'M-50 73 L-24 37 L-27 17 L-57 12 L-61 -3 L-70 -9 L-59 -27 L-64 -39 Q-57 -77 -7 -75 Q49 -76 55 -38 L46 -16 L62 4 L47 18 L35 20 L37 37 L65 73Z',
      white,
    )
    write(number, 0, -16, 62, '#141719', 91)
  }
  g.restore()
}

function toShield(p, ref, x, y, width) {
  p.write('TO', x - width * 0.25, y, 49, white, width * 0.22)
  shield(p, ref, x + width * 0.08, y, Math.min(width * 0.36, 146))
}
function guideFace(s) {
  const refs = s.ref?.split(';').filter(Boolean) || []
  if (s.refTo) refs.push('TO ' + s.refTo)
  const destinations = []
  for (const title of new Set((s.dest || s.name || '').split(';').filter(Boolean).map(abbreviate))) {
    let line = ''
    for (const word of title.split(' ')) {
      if (line.length + word.length > 17 && line.length) {
        destinations.push(line)
        line = ''
      }
      line += (line ? ' ' : '') + word
    }
    if (line) destinations.push(line)
  }
  const number = s.exit ? (s.international ? '' : 'EXIT ') + s.exit : ''
  const board = s.international ? '#11478b' : green
  const onlyNumber = !refs.length && !destinations.length && !s.advance
  const left = s.side === 'left',
    arrow = s.side != null && !s.advance
  const top = number && !onlyNumber ? 94 : 4
  const only = s.exclusive && !s.international && !s.advance && !s.gore
  const extra = s.advance || only ? 112 : 0
  const w = onlyNumber ? 615 : 1024
  const h = Math.min(
    2560,
    extra + top + 72 + (refs.length ? 174 : 0) + Math.max(1, destinations.length) * 112,
  )
  const p = panel(w, h)
  const { round, g, write, bolt } = p
  if (top > 4) {
    const x = left ? 6 : w - 392
    round(x, 6, 386, 127, board, white, 20, 8)
    write(number, x + 193, 55, 66, white, 342)
  }
  round(5, top, w - 10, h - top - 5, board, white, 21, 9)
  const center = w / 2 + (arrow && !only ? (left ? 60 : -60) : 0)
  const safeWidth = w - (arrow && !only ? 202 : 76)
  if (refs.length) {
    const spacing = safeWidth / refs.length
    refs.forEach((ref, i) =>
      ref.startsWith('TO ')
        ? toShield(p, ref.slice(3), center + (i - (refs.length - 1) / 2) * spacing, top + 117, spacing)
        : s.international || (ref.startsWith('SR-') && !s.washington)
          ? write(
              ref,
              center + (i - (refs.length - 1) / 2) * spacing,
              top + 118,
              98,
              white,
              spacing - 12,
            )
          : shield(
              p,
              ref,
              center + (i - (refs.length - 1) / 2) * spacing,
              top + 118,
              Math.min(152, spacing * 0.4),
            ),
    )
  }
  if (onlyNumber) destinations.push(number)
  if (s.advance) write(s.advance, center, h - 65, 83, white, safeWidth)
  destinations.forEach((txt, i) =>
    write(txt, center, top + (refs.length ? 174 : 0) + 92 + 112 * i, 102, white, safeWidth),
  )
  if (s.symbol === 'airport') {
    g.save()
    g.translate(104, top + 98)
    g.fillStyle = white
    g.fill(
      new Path2D(
        'M0,-61 Q8,-60 8,-42 L8,-13 L53,13 L53,26 L8,11 L6,42 L20,53 L20,60 L0,55 L-20,60 L-20,53 L-6,42 L-8,11 L-53,26 L-53,13 L-8,-13 L-8,-42 Q-8,-60 0,-61Z',
      ),
    )
    g.restore()
  }
  if (only) {
    round(10, h - 121, w - 20, 108, '#ffc831', '#142023', 9, 5)
    write('EXIT', w * 0.305, h - 67, 83, '#121b1b', w * 0.37)
    write('ONLY', w * 0.696, h - 67, 83, '#121b1b', w * 0.37)
    g.save()
    g.translate(w / 2, h - 69)
    g.fillStyle = '#121b1b'
    g.fill(new Path2D('M-10 -37 L10 -37 L10 4 L33 -6 L0 40 L-33 -6 L-10 4Z'))
    g.restore()
  }
  if (arrow && !only) {
    g.save()
    g.translate(left ? 91 : w - 91, h - 96)
    g.rotate(((left ? -1 : 1) * Math.PI) / 4)
    g.fillStyle = white
    g.fill(new Path2D('M 0 -82 L 52 -15 L 18 -28 L 18 61 L -18 61 L -18 -28 L -52 -15 Z'))
    g.restore()
  }
  for (const x of [22, w - 22]) for (const y of [top + 30, h - 35]) bolt(x, y, 3)
  return p.finish()
}

export function face(sign) {
  const { type } = sign
  if (type === 'street') return streetFace(sign)
  if (type === 'exit') return guideFace(sign)
  if (type === 'reassurance') {
    const p = panel(352, 364)
    if (
      (!sign.international && /^(I-|CA-|US-)/.test(sign.ref)) ||
      (sign.washington && sign.ref.startsWith('SR-'))
    )
      shield(p, sign.ref, 176, 183, 322)
    else {
      p.round(4, 4, 344, 356, '#174584', white, 19, 7)
      p.write(sign.ref, 176, 180, 110, white, 305)
    }
    return p.finish()
  }
  const { g, round, write, bolt, finish } = panel(400, type === 'speed' ? 500 : 400)
  if (type === 'stop') {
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
  bolt(200, type === 'yield' ? 49 : 34)
  bolt(200, type === 'speed' ? 466 : type === 'yield' ? 332 : 366)
  return finish()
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
  const signal = new T.MeshStandardMaterial({
    color: 0x218d64,
    emissive: 0x3cffbd,
    emissiveIntensity: 1.2,
    roughness: 0.33,
  })
  const batches = [prism, shaft, lens, hood, lens].map((geometry) => ({ geometry, transforms: [] }))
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
    mount(s, p, wide, attached, previous) {
      const exit = s.type === 'exit',
        traffic = s.type === 'signal',
        street = s.type === 'street'
      const blade = street && sfBlade(s)
      const overhead = blade && s.code?.startsWith('D3-2') && s.support?.includes('MAST ARM')
      const texture = traffic ? null : (previous ?? face(s))
      const mass = traffic || exit
      const number = exit && !s.dest && !s.ref && !s.name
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
      const tab = blade && s.block ? h * 0.45 : 0
      const frameY = exit
        ? 5.28 + h / 2
        : traffic
          ? 5.65
          : street
            ? overhead
              ? 5.32
              : attached
                ? 4.55
                : 2.77
            : 2.16 + h / 2
      const side = exit && s.side ? (s.side === 'left' ? -1 : 1) : (p.left ?? s.left) ? -1 : 1
      const width = p.half ?? wide
      const offset = side * (width + (exit ? 0.52 : traffic || attached ? 0.95 : 1.15))
      // Surveyed posts keep their recorded point. Reconstructed street
      // blades sit beyond the current carriageway, even on wide boulevards.
      const inventory = s.evidence === 'inventory'
      const x = inventory ? s.x : p.x + offset * p.dx,
        z = inventory ? s.z : p.z + offset * p.dz
      const bearing = !attached && s.bearing != null ? Math.PI - (s.bearing * Math.PI) / 180 : -p.dir
      const baseY = p.y ?? 0
      transform.makeRotationY(bearing).setPosition(x, baseY, z)
      const reach = exit ? -side * (w / 2 + 1.07) : traffic ? -side * (width - 0.62) : 0
      const tall = frameY + (traffic ? 0.63 : exit ? 0.4 : street ? 0.13 : 0)
      const metal = s.support?.includes('POLE') || mass ? 0x757a78 : 0xa0a19d
      const tube = exit
        ? 0.29
        : traffic || attached
          ? 0.195
          : street && s.support?.includes('POLE')
            ? 0.138
            : 0.082
      if (!attached) {
        rod(0, -0.2, 0, tall, tube, 0, metal)
        rod(0, 0, 0, 0.19, tube * 1.53, 0, 0x696f6d)
        rod(0, tall - 0.05, 0, tall + 0.04, tube * 1.15)
        for (const y of [0.07, 0.19, tall - 0.14]) rod(0, y, 0, y + 0.028, tube * 1.68, 0, 0xb7b8b6)
      }
      const fg = tube / 2 + 0.063
      if (traffic) {
        // Signal heads have an opaque back, metal visor over each lens and
        // an illuminated green aspect. Signal state is simulated.
        rod(0, frameY + 0.19, reach, frameY + 0.58, 0.13)
        rod(0, frameY - 0.32, reach * 0.36, frameY + 0.33, 0.06)
        const head = (cx, cy) => {
          box(cx, cy, 0.09, 0.58, 1.33, 0.065, 0x202222)
          box(cx, cy, 0.165, 0.448, 1.245, 0.28, 0x222526)
          for (let i = 0; i < 3; i++) {
            const y = cy + (1 - i) * 0.4
            const pos = new T.Vector3(cx, y, 0.316)
            add(
              i === 2 ? 4 : 2,
              [0x541a1c, 0x493816, 0xffffff][i],
              pos,
              new T.Vector3(0.31, 0.31, 0.065),
            )
            add(3, 0x171a1a, new T.Vector3(cx, y, 0.447), new T.Vector3(0.349, 0.349, 0.28))
          }
        }
        head(reach, frameY)
        head(0, 3.41)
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
      if (street || exit || s.type === 'speed') {
        const pane = exit && s.exit && !number ? (h * (texture.height - 94)) / texture.height : h
        box(mount, frameY - (h - pane) / 2, fg - 0.026, w * 0.998, pane * 0.99, 0.043, 0x777d7b)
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
        if (!exit)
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
        bearing,
      }
    },
    flush() {
      batches.forEach(({ geometry, transforms }, i) => {
        if (!transforms.length) return
        const mesh = new T.InstancedMesh(geometry, i === 4 ? signal : brass, transforms.length)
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
      for (const r of [prism, shaft, lens, hood, brass, signal]) r.dispose()
    },
  }
}

// Keep road attributes (e.g. a way's maxspeed) distinct from observations
// of actual roadside signs. Never infer a physical speed-limit plate from them.
export function signLayer(scene, route, track, sample, changed) {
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
  const pending = document.fonts.load('700 50px Overpass')
  pending.then(() => {
    fontReady = true
    if (live) changed()
  })
  function reset() {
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
      plate = new T.Mesh(new T.PlaneGeometry(mount.w, mount.h), mat)
      plates.set(key, plate)
    }
    plate.generation = generation
    plate.rotation.y = mount.bearing
    plate.position.copy(mount.position)
    plate.castShadow = true
    layer.add(plate)
  }
  return {
    update(value = 0) {
      roadsides.update(value)
      if (value === night) return
      night = value
      for (const plate of plates.values()) plate.material.emissiveIntensity = 0.17 + night * 0.47
    },
    events(rows) {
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
      const us = mapped
        ? localCity.id.startsWith('us/')
        : route.from.detail?.includes('United States') || route.to.detail?.includes('United States')
      const country = mapped ? localCity.id.split('/')[0] : us ? 'us' : ''
      const location = {
        country,
        international: !us,
        washington: route.from.detail?.includes('Washington') || localCity?.region === 'Washington',
        left: /^(gb|au|nz|jp|sg|ie|th|za|in|my|id|hk)$/.test(country),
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
        if (located.international && !['street', 'exit', 'signal'].includes(evt.type)) continue
        active.push(located)
      }
      plan ??= highwayPlan(events, supplements, localize)
      const ahead = plan.boards.filter((s) => s.at >= d - 210 && s.at <= d + 880)
      roadsides.draw(d, localCity, ahead, supplements, plan)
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
