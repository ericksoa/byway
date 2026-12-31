import { signStandard } from './sign-standards.js'
// Route markers share one parser and one set of outlines across the dashboard,
// physical signs and atlas. See docs/route-shields.md for state drawings.
const state = new Set(
  'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(
    ' ',
  ),
)
const networks = { 'us-interstate': 'I', 'us-highway': 'US', 'us-state': 'SR' }
const compass = {
  N: 'NORTH',
  S: 'SOUTH',
  E: 'EAST',
  W: 'WEST',
  NORTH: 'NORTH',
  SOUTH: 'SOUTH',
  EAST: 'EAST',
  WEST: 'WEST',
}

// Keep suffixes such as NY 9A and OR 99W attached. Only a separate
// compass word (or abbreviation) is a directional legend.
function decode(text) {
  const normalized = text
    .replace(/^Interstate\s+/i, 'I-')
    .replace(/^U\.?S\.? (?:Route|Highway|Hwy) /i, 'US-')
    .replace(/^State Route /i, 'SR-')
    .replace(/^U\.S\. /i, 'US-')
    .replace(/\s+/g, ' ')
  const m =
    /^(I|US|SR|[A-Z]{2})[- ]?(\d{1,4}[A-Z]?)(?: (NORTH|EAST|SOUTH|WEST|N|S|E|W)(?:BOUND)?)?$/i.exec(
      normalized,
    )
  if (!m) return
  const code = m[1].toUpperCase()
  if (!state.has(code) && !['I', 'US', 'SR'].includes(code)) return
  return { code, number: m[2].toUpperCase(), direction: compass[m[3]?.toUpperCase()] }
}
const tokens = (value) =>
  String(value ?? '')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s && !/^none$/i.test(s))
export function normalizeRefs(value) {
  if (typeof value !== 'string') return
  return (
    tokens(value)
      .map((s) => {
        const ref = decode(s)
        if (!ref) return s
        const { code, number, direction } = ref
        return (
          code + '-' + number + (direction ? ' ' + direction[0] + direction.slice(1).toLowerCase() : '')
        )
      })
      .join(';') || undefined
  )
}
// SICT 2023, Table III.4-9. A bare number never implies a Mexican
// federal route. In particular BC 201 crosses the same map tile as I-805.
const mexicanStates = new Set(
  'AGS BC BCS CAM COAH COL CHIS CHIH DGO CDMX GTO GRO HGO JAL MEX MICH MOR NAY NL OAX PUE QRO QROO SLP SIN SON TAB TAM TLAX VER YUC ZAC'.split(
    ' ',
  ),
)
const mexicoDirection = {
  N: 'NORTE',
  NORTH: 'NORTE',
  S: 'SUR',
  SOUTH: 'SUR',
  E: 'ESTE',
  EAST: 'ESTE',
  W: 'OESTE',
  WEST: 'OESTE',
}
function mexicoMarker(text, network) {
  const raw =
    /^(?:MX:)?([A-Z]{2,4})[ :.-]?(\d{1,4})(D)?(?: (NORTE|SUR|ESTE|OESTE|NORTH|SOUTH|EAST|WEST|N|S|E|W))?$/i.exec(
      text,
    )
  if (!raw) return
  const code = raw[1].toUpperCase(),
    federal = (code === 'MEX' || code === 'MX') && network !== 'mx-state'
  if (!federal && !mexicanStates.has(code)) return
  const header = federal ? 'MÉXICO' : code
  const direction = raw[4]?.toUpperCase(),
    number = raw[2] + (raw[3] ? 'D' : '')
  return {
    kind: federal ? 'MEX' : 'MX-state',
    header,
    number,
    direction: mexicoDirection[direction] || direction,
    ratio: 0.75,
    text: header + '-' + number,
  }
}
function localMarker(text, standard) {
  const { country, board } = standard
  const value = text.replace(/\s/g, '')
  const match = /^([A-Z]{1,3})[- ]?(\d{1,4}[A-Z]?)$/i.exec(value)
  if (!match) return
  const prefix = match[1].toUpperCase()
  // Distinct motorway route cartouches. Preserve other local references
  // verbatim instead of applying a North American shape to a similar code.
  let bg,
    fg = white,
    number = value,
    shape = 'box'
  if (country === 'gb' && prefix === 'M') bg = board
  if (country === 'fr' && (prefix === 'A' || prefix === 'N')) bg = '#bd1524'
  if (country === 'fr' && prefix === 'D') {
    bg = '#f6ce29'
    fg = ink
  }
  if (country === 'nl' && prefix === 'A') bg = '#bc212c'
  if (country === 'it' && prefix === 'A') {
    bg = board
    shape = 'hexagon'
  }
  if (country === 'de' && prefix === 'A') {
    bg = board
    shape = 'hexagon'
    number = match[2]
  }
  if (country === 'es' && ['A', 'AP'].includes(prefix)) bg = board
  if (country === 'in' && prefix === 'NH') {
    bg = '#ffd450'
    fg = ink
  }
  if (country === 'jp' && prefix === 'E') bg = board
  if (country === 'br' && prefix === 'BR')
    return { kind: 'BR', ratio: 1, number: match[2], text: 'BR-' + match[2] }
  if (bg) return { kind: 'local', shape, bg, fg, number, ratio: 1.5, text: value }
}
export function routeMarker(raw, site = {}) {
  const text = String(raw ?? '').trim()
  const { network, region } = site
  const standard = signStandard(site)
  const prefix = Object.hasOwn(networks, network) && networks[network]
  const parsed = decode(prefix && /^\d{1,4}[a-z]?$/i.test(text) ? prefix + '-' + text : text)
  const fallback = { kind: 'text', text, number: text, ratio: 1 }
  if (standard.country === 'mx' || (!standard.country && /^MEX[ -]?[0-9]/i.test(text)))
    return mexicoMarker(text, network) ?? fallback
  if (site.international || (standard.country && standard.country !== 'us')) {
    if (standard.country === 'jp' && network === 'jp-national' && /^\d{1,3}$/.test(text))
      return { kind: 'JP', ratio: 1, number: text, text }
    return localMarker(text, standard) ?? fallback
  }
  if (!parsed) return fallback
  const { code, number, direction } = parsed
  const kind = code === 'SR' ? region?.slice(3) || (site.washington ? 'WA' : '') : code
  // A number with no network must stay a number. An unidentified state
  // should never inherit the outline of a different jurisdiction.
  if (!['I', 'US', 'CA', 'WA', 'NY'].includes(kind)) return fallback
  if (prefix && (prefix === 'SR' ? code === 'I' || code === 'US' : prefix !== code)) return fallback
  const wide = number.length >= 3
  const ratio = kind === 'WA' ? 1 : kind === 'CA' ? (wide ? 28 / 25 : 24 / 25) : wide ? 1.25 : 1
  return { kind, number, direction, ratio, text: kind + '-' + number }
}
export function routeMarkers(sign) {
  const out = []
  const add = (value, to) => {
    for (const text of tokens(value)) {
      const marker = routeMarker(text.replace(/^TO\s+/i, ''), sign)
      marker.to = to || /^TO\s+/i.test(text)
      if (
        !out.some(
          (v) => v.text === marker.text && v.direction === marker.direction && v.to === marker.to,
        )
      )
        out.push(marker)
    }
  }
  add(sign.ref, false)
  add(sign.refTo, true)
  return out
}

const paths = {
  MEX: 'M-73 -67 L-63 -76 Q-33 -64 0 -76 Q32 -64 63 -76 L73 -67 L73 -29 C61 -3 81 7 62 39 Q42 75 0 75 Q-42 75 -62 39 C-81 7 -61 -3 -73 -29Z',
  'MX-state': 'M-72 -75 H72 V7 Q70 54 0 75 Q-70 54 -72 7Z',
  BR: 'M-69 -70 H69 V28 L0 76 L-69 28Z',
  JP: 'M-47 -65 Q-93 -62 -69 -19 L-23 59 Q0 92 23 59 L69 -19 Q93 -62 47 -65Z',

  I: 'M-57 -76 Q-29 -68 0 -76 Q29 -68 57 -76 C98 -13 72 57 0 77 C-72 57 -98 -13 -57 -76Z',
  US: 'M-44 -76 Q-22 -61 0 -76 Q22 -61 44 -76 L76 -46 Q62 -23 73 2 Q87 55 38 63 Q8 64 0 76 Q-8 64 -38 63 Q-87 55 -73 2 Q-62 -23 -76 -46Z',
  CA: 'M0 -76 C42 -69 76 -31 76 31 L76 46 Q76 68 57 71 Q0 81 -57 71 Q-76 68 -76 46 L-76 31 C-76 -31 -42 -69 0 -76Z',
  NY: 'M0 -73 C-34 -73 -34 -50 -72 -50 L-72 38 Q-72 49 -61 52 L0 73 L61 52 Q72 49 72 38 L72 -50 C34 -50 34 -73 0 -73Z',
  WA: 'M-59 75 C-58 68 -32 54 -31 43 C-33 33 -58 35 -61 30 L-60 21 L-61 16 L-60 10 L-60 4 L-69 3 Q-71 2 -67 -6 L-59 -21 L-59 -31 L-53 -41 Q-52 -50 -40 -57 L-39 -64 Q-12 -77 14 -73 C32 -71 51 -48 52 -29 Q53 -20 67 -9 C68 4 58 20 49 21 C41 22 38 32 45 39 L54 34 L56 36 L52 39 L53 45 L50 49 C48 57 67 56 67 75Z',
}
const shapes = new Map()
const ink = '#101214',
  white = '#fffef9'
function label(ctx, str, x, y, size, color, width, small) {
  ctx.fillStyle = color
  ctx.font = '700 ' + size + 'px ' + (small ? 'Arial' : 'Overpass, Arial, sans-serif')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(str, x, y + size * (small ? 0.03 : 0.055), width)
}

export function drawMarker(ctx, marker, x, y, height, mode = 'guide') {
  const { kind, number, ratio } = marker
  const small = mode === 'map',
    independent = mode === 'road'
  ctx.save()
  ctx.translate(x, y)
  ctx.scale((height * ratio) / 160, height / 160)
  ctx.lineJoin = 'round'
  if (kind === 'local') {
    ctx.fillStyle = marker.bg
    ctx.strokeStyle = white
    ctx.lineWidth = small ? 7 : 4
    const shape = new Path2D()
    if (marker.shape === 'hexagon') {
      shape.moveTo(0, -58)
      for (const [u, v] of [
        [74, -38],
        [74, 38],
        [0, 58],
        [-74, 38],
        [-74, -38],
      ])
        shape.lineTo(u, v)
      shape.closePath()
    } else shape.roundRect(-76, -53, 152, 106, 7)
    ctx.fill(shape)
    ctx.stroke(shape)
    label(ctx, number, 0, 1, small ? 80 : 70, marker.fg, 132, small)
    ctx.restore()
    return
  }
  if (kind === 'text') {
    ctx.beginPath()
    ctx.roundRect(-77, -68, 154, 136, 14)
    ctx.fillStyle = small ? white : '#174584'
    ctx.fill()
    ctx.lineWidth = small ? 8 : 5
    ctx.strokeStyle = small ? '#807764' : white
    ctx.stroke()
    label(ctx, number, 0, 0, small ? 91 : 61, small ? ink : white, 138, small)
    ctx.restore()
    return
  }
  if (independent && ['MEX', 'MX-state'].includes(kind)) {
    ctx.fillStyle = white
    ctx.fillRect(-80, -80, 160, 160)
  }
  if (independent && ['US', 'NY', 'WA'].includes(kind)) {
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.roundRect(-80, -80, 160, 160, 9)
    ctx.fill()
  }
  if (!shapes.has(kind)) shapes.set(kind, new Path2D(paths[kind]))
  const shape = shapes.get(kind)
  ctx.fillStyle = kind === 'I' ? '#103c83' : kind === 'CA' ? '#006242' : white
  ctx.fill(shape)
  if (kind === 'MEX' || kind === 'MX-state' || kind === 'BR') {
    ctx.strokeStyle = ink
    ctx.lineWidth = small ? 8 : 5
    ctx.stroke(shape)
    if (!small) {
      ctx.fillStyle = ink
      ctx.fillRect(-71, -32, 142, 5)
      label(ctx, marker.header || 'BR', 0, -50, 28, ink, 124)
      const toll = number.endsWith('D')
      label(ctx, toll ? number.slice(0, -1) : number, 0, toll ? 5 : 12, toll ? 58 : 70, ink, 108)
      if (toll) label(ctx, 'D', 0, 47, 32, ink, 55)
    } else label(ctx, number, 0, -5, 82, ink, 128, true)
    ctx.restore()
    return
  }
  if (kind === 'JP') {
    ctx.fillStyle = '#164c9a'
    ctx.fill(shape)
    ctx.strokeStyle = white
    ctx.lineWidth = 5
    ctx.stroke(shape)
    if (!small) label(ctx, '国道', 0, -43, 24, white, 72)
    label(ctx, number, 0, -5, small ? 72 : 54, white, 100, small)
    ctx.restore()
    return
  }
  if (kind === 'I') {
    ctx.save()
    ctx.clip(shape)
    ctx.fillStyle = '#bc1728'
    ctx.fillRect(-80, -80, 160, 32)
    ctx.fillStyle = white
    ctx.fillRect(-80, -48, 160, small ? 7 : 4)
    if (!small) label(ctx, 'INTERSTATE', 0, -59.7, 19, white, 111)
    label(ctx, number, 0, small ? 9 : 6, small ? 92 : 90, white, number.length > 2 ? 121 : 111, small)
    ctx.restore()
  } else if (kind === 'CA') {
    if (independent) {
      const letters = 'CALIFORNIA'
      for (let i = 0; i < letters.length; i++) {
        ctx.save()
        ctx.translate(0, 151)
        ctx.rotate((i - 4.5) * 0.057)
        label(ctx, letters[i], 0, -186, 18, white, 10.8)
        ctx.restore()
      }
    }
    label(ctx, number, 0, independent ? 20 : 8, small ? 90 : 79, white, 119, small)
  } else {
    const wa = kind === 'WA'
    label(
      ctx,
      number,
      wa ? -1 : 0,
      wa ? -12 : 1,
      wa ? (number.length >= 3 ? 60 : 76) : small ? 92 : 97,
      ink,
      wa ? 91 : kind === 'NY' ? 128 : 124,
      small,
    )
  }
  if (small || kind === 'I' || kind === 'CA') {
    ctx.lineWidth = small ? 8 : 4
    ctx.strokeStyle = kind === 'I' || kind === 'CA' ? white : ink
    ctx.stroke(shape)
  }
  ctx.restore()
}

// Auxiliary plaques for the main carriageway are independent plates.
// A cardinal is only printed if the source gave one for that exact route.
export function assembly(sign) {
  const markers = routeMarkers(sign)
  const width = (m) => (m.kind === 'text' ? 1.45 : m.ratio)
  const columns = Math.min(3, markers.length),
    rows = Math.ceil(markers.length / 3)
  const cells = Array.from({ length: rows }, (_, i) => {
    const line = markers.slice(i * 3, i * 3 + columns)
    return {
      line,
      span: line.reduce((w, m) => w + width(m), 0) + (line.length - 1) * 0.06,
      top: line.some((m) => m.direction) ? 0.42 : 0,
    }
  })
  const w = Math.max(0.75, ...cells.map((c) => c.span))
  const h = Math.max(1, cells.reduce((v, c) => v + 1 + c.top + 0.07, 0) - 0.07)
  return { w, h, cells, width }
}
export function drawAssembly(ctx, sign) {
  const { w, h, cells, width } = assembly(sign)
  const scale = Math.min(ctx.canvas.width / w, ctx.canvas.height / h)
  let y = 0
  for (const { line, span, top } of cells) {
    let left = (w - span) / 2
    for (const m of line) {
      const x = (left + width(m) / 2) * scale
      if (m.direction) {
        const interstate = m.kind === 'I'
        ctx.beginPath()
        ctx.roundRect(x - scale * 0.49, (y + 0.014) * scale, scale * 0.98, scale * 0.365, scale * 0.028)
        ctx.fillStyle = interstate ? '#103c83' : white
        ctx.fill()
        ctx.strokeStyle = interstate ? white : ink
        ctx.lineWidth = scale * 0.022
        ctx.stroke()
        label(
          ctx,
          m.direction,
          x,
          (y + 0.19) * scale,
          scale * 0.29,
          interstate ? white : ink,
          scale * 0.88,
        )
      }
      drawMarker(ctx, m, x, (y + top + 0.5) * scale, scale, 'road')
      left += width(m) + 0.06
    }
    y += 1 + top + 0.07
  }
}
