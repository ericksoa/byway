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
// Québec I-120 and I-130 are different networks. OSM often supplies just
// a number on the carriageway. Do not borrow its class for a destination.
const french = {
  N: 'NORD',
  NORD: 'NORD',
  NORTH: 'NORD',
  S: 'SUD',
  SUD: 'SUD',
  SOUTH: 'SUD',
  E: 'EST',
  EST: 'EST',
  EAST: 'EST',
  O: 'OUEST',
  OUEST: 'OUEST',
  W: 'OUEST',
  WEST: 'OUEST',
}
function quebecMarker(text, site) {
  const ref =
    /^(?:(A|AUTOROUTE|R|ROUTE|QC)[- ]?)?(\d{1,3})(?: (NORD|SUD|EST|OUEST|NORTH|EAST|SOUTH|WEST|[NESWO]))?$/i.exec(
      text,
    )
  if (!ref) return
  const [, prefix, number, dir] = ref
  const current = ['road', 'reassurance'].includes(site.type)
  let autoroute
  if (prefix && /^A/i.test(prefix)) autoroute = true
  else if (prefix && /^R/i.test(prefix)) autoroute = false
  else if (['ca-provincial-arterial', 'CA:QC:A'].includes(site.network)) autoroute = true
  else if (['ca-provincial', 'CA:QC:R'].includes(site.network)) autoroute = false
  else if (current && site.highway === 'motorway' && /^Autoroute\b/i.test(site.name)) autoroute = true
  else if (current && /^Route\s+(\d+)\b/i.exec(site.name)?.[1] === number) autoroute = false
  else if (prefix?.toUpperCase() === 'QC' && /^[123]\d{2}$/.test(number)) autoroute = false
  else return
  return {
    kind: autoroute ? 'QC-A' : 'QC-R',
    number,
    direction: french[dir?.toUpperCase()],
    ratio: autoroute && number.length < 3 ? 1 : 4 / 3,
    text: (autoroute ? 'A-' : 'R-') + number,
  }
}

// Britain uses a blue motorway patch (including A1(M)), green primary
// routes and white non-primary routes. An A prefix alone does not specify status.
function britishMarker(text, site) {
  const number = text
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/^([ABM])-(?=\d)/, '$1')
  const motorway = /^(?:M\d{1,4}|A\d{1,4}\(M\))$/.test(number)
  const current = ['road', 'reassurance'].includes(site.type)
  const aRoad = /^A\d{1,4}$/.test(number)
  const primary = aRoad && (site.network === 'gb-trunk' || (current && site.highway === 'trunk'))
  const nonPrimary =
    /^B\d{1,4}$/.test(number) ||
    (aRoad && (site.network === 'gb-primary' || (current && site.highway === 'primary')))
  if (!motorway && !primary && !nonPrimary) return
  return {
    kind: 'GB',
    number,
    text: number,
    ratio: Math.max(1.28, number.length * 0.38 + 0.38),
    bg: motorway ? '#064697' : primary ? '#00613d' : white,
    fg: motorway ? white : primary ? '#ffe229' : ink,
  }
}

function japanMarker(text, site) {
  const national = /^(?:国道\s*(\d{1,3})\s*号|National Route (\d{1,3}))$/i.exec(text)
  const named =
    ['road', 'reassurance'].includes(site.type) && site.name?.split(';').includes('国道' + text + '号')
  const number =
    national?.[1] ||
    national?.[2] ||
    ((site.network === 'jp-national' || named) && /^\d{1,3}$/.test(text) && text)
  if (number) return { kind: 'JP', ratio: 1, number, text: number }
  // MLIT sign 118-3. CA is the Tokyo Bay crossing, unrelated to California.
  const expressway = text
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/^([EC])-(?=\d)/, '$1')
  if (/^(?:E\d{1,2}A?|C[234]|CA)$/.test(expressway))
    return {
      kind: 'JP-express',
      number: expressway,
      text: expressway,
      ratio: expressway.length === 2 ? 1.13 : 1.51,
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
    if (region === 'CA-QC') return quebecMarker(text, site) ?? fallback
    if (standard.country === 'gb') return britishMarker(text, site) ?? fallback
    if (standard.country === 'jp') return japanMarker(text, site) ?? fallback
    return localMarker(text, standard) ?? fallback
  }
  if (!parsed) return fallback
  const { code, number, direction } = parsed
  const kind = code === 'SR' ? region?.slice(3) || (site.washington ? 'WA' : '') : code
  // A number with no network must stay a number. An unidentified state
  // should never inherit the outline of a different jurisdiction.
  // Oregon's signed routes have an OR prefix. Accept a bare state
  // network identifier on atlas tiles but leave ambiguous SR text alone.
  if (kind === 'OR' && code === 'SR' && network !== 'us-state') return fallback
  if (!['I', 'US', 'CA', 'WA', 'NY', 'OR'].includes(kind)) return fallback
  if (prefix && (prefix === 'SR' ? code === 'I' || code === 'US' : prefix !== code)) return fallback
  // ODOT TM212 uses the narrow shield for three digits with two 1s.
  const wide = number.length >= 3 && !(kind === 'OR' && number.length === 3 && /1.*1/.test(number))
  const ratio = kind === 'WA' ? 1 : kind === 'CA' ? (wide ? 28 / 25 : 24 / 25) : wide ? 1.25 : 1
  return { kind, number, direction, ratio, text: kind + '-' + number }
}
export function routeMarkers(sign) {
  const out = []
  const add = (value, to) => {
    for (const text of tokens(value)) {
      const prefix = sign.region === 'CA-QC' ? /^(?:VERS|TO)\s+/i : /^TO\s+/i
      const connecting = to || prefix.test(text)
      // A connecting road cannot inherit the current road's network or name.
      const site = connecting ? { ...sign, type: 'exit', network: undefined } : sign
      const marker = routeMarker(text.replace(prefix, ''), site)
      marker.to = connecting
      if (marker.kind === 'GB' && marker.to) {
        marker.inlineTo = true
        marker.ratio += 0.52
      }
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
  JP: 'M0 -73 Q71 -73 73 -42 C75 -13 29 73 0 73 C-29 73 -75 -13 -73 -42 Q-71 -73 0 -73Z',
  OR: 'M0 -76 C-58 -76 -76 -59 -76 -18 C-76 24 -42 68 0 76 C42 68 76 24 76 -18 C76 -59 58 -76 0 -76Z',
  'QC-R': 'M-76 -76 H76 V51 Q76 63 62 63 H18 Q4 63 4 76 H-4 Q-4 63 -18 63 H-62 Q-76 63 -76 51Z',
  'QC-A': 'M-76 -76 H76 V18 Q76 54 0 76 Q-76 54 -76 18Z',
  fleur:
    'M0 -10 C-6 -4 -1 -2 0 2 C-2 -6 -11 -3 -7 3 Q-5 -1 -3 2 H-4 V4 H-2 L-4 6 H-2 L0 10 L2 6 H4 L2 4 H4 V2 H3 Q5 -1 7 3 C11 -3 2 -6 0 2 C1 -2 6 -4 0 -10Z',
  bridge:
    'M-69 -65 L69 -71 V-66 L-69 -60Z M-67 -58 L67 -64 V-62 L60 -59 V-44 H51 Q42 -59 8 -58 L65 -40 H37 L4 -57 L20 -40 H12 L0 -57 L-12 -40 H-20 L-4 -57 L-37 -40 H-65 L-8 -57 Q-42 -55 -51 -41 H-60 V-55 L-67 -56Z',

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
  // Center visible glyphs across Overpass, Japanese system fonts and
  // the atlas's small Arial letters, which have different baselines.
  ctx.textBaseline = 'alphabetic'
  const t = ctx.measureText(str)
  ctx.fillText(str, x, y + (t.actualBoundingBoxAscent - t.actualBoundingBoxDescent) / 2, width)
}

// In Québec the standalone and guide-board shapes have different proportions.
// The fleur and bridge are built from paths, so they survive a missing glyph.
function fleur(ctx, x, y, size, ratio) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 20 / ratio, size / 20)
  ctx.fillStyle = white
  ctx.fill(outline('fleur'))
  ctx.restore()
}
function quebecShield(ctx, marker, small, independent) {
  const autoroute = marker.kind === 'QC-A'
  const shape = outline(marker.kind)
  ctx.fillStyle = autoroute ? '#225ca7' : '#008967'
  ctx.fill(shape)
  const split = -34
  if (autoroute) {
    ctx.fillStyle = '#db3648'
    ctx.fillRect(-76, -76, 152, split + 76)
    if (!small) {
      // White overpass with two separated carriageways (I-130).
      ctx.fillStyle = white
      ctx.fill(outline('bridge'))
      fleur(ctx, 0, 52, 27, independent ? 0.75 : marker.ratio)
    }
  } else if (!small) {
    for (const x of [-46, 0, 46]) fleur(ctx, x, -55, 26, independent ? 0.75 : marker.ratio)
  }
  ctx.fillStyle = white
  ctx.fillRect(-76, split, 152, small ? 6 : 3)
  ctx.lineWidth = small ? 7 : 3
  ctx.strokeStyle = white
  ctx.stroke(shape)
  label(ctx, marker.number, 0, small ? 5 : autoroute ? 4 : 12, small ? 86 : 69, white, 125, small)
}

function outline(name) {
  if (!shapes.has(name)) shapes.set(name, new Path2D(paths[name]))
  return shapes.get(name)
}

export function drawMarker(ctx, marker, x, y, height, mode = 'guide') {
  const { kind, number, ratio } = marker
  const small = mode === 'map',
    independent = mode === 'road'
  ctx.save()
  ctx.translate(x, y)
  const quebec = kind === 'QC-A' || kind === 'QC-R'
  const width = independent && quebec ? 0.75 : ratio
  ctx.scale((height * width) / 160, height / 160)
  ctx.lineJoin = 'round'
  if (quebec) {
    quebecShield(ctx, marker, small, independent)
    ctx.restore()
    return
  }
  if (kind === 'GB' || kind === 'JP-express') {
    const japanese = kind === 'JP-express'
    const legend = marker.inlineTo ? '(' + number + ')' : number
    const h = japanese ? 63 : 54
    ctx.beginPath()
    ctx.roundRect(-76, -h, 152, h * 2, japanese ? 6 : 4)
    ctx.fillStyle = japanese ? '#008462' : marker.bg
    ctx.fill()
    ctx.strokeStyle = marker.bg === white ? ink : white
    ctx.lineWidth = small ? 6 : 3
    ctx.stroke()
    ctx.scale(1 / ratio, 1)
    label(ctx, legend, 0, 0, japanese ? 103 : 84, marker.fg || white, 132 * ratio, small)
    ctx.restore()
    return
  }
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
  if (independent && ['US', 'NY', 'WA', 'OR'].includes(kind)) {
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.roundRect(-80, -80, 160, 160, 9)
    ctx.fill()
  }
  const shape = outline(kind)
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
    if (!small) {
      label(ctx, '国 道', 0, -51, 18, white, 72)
      label(ctx, 'ROUTE', 0, 28, 14, white, 54)
    }
    label(ctx, number, 0, -10, small ? 73 : 61, white, 101, small)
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
  } else if (kind === 'OR') {
    label(ctx, number, 0, -10, small ? 98 : 109, ink, 112, small)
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

// MUTCD 2D.12, 2D.15, 2D.21. A connecting TO sits above the
// direction, never above its neighbor. Québec uses green cardinal plates.
const plaqueStep = 0.54
function plaques(marker, standard) {
  const { kind, direction, to, inlineTo } = marker
  const labels = []
  const connection = standard.to || (['I', 'US', 'OR', 'WA', 'NY', 'CA'].includes(kind) ? 'TO' : '')
  if (to && !inlineTo && connection) labels.push(connection)
  if (direction) labels.push(direction)
  return labels
}
export function assembly(sign) {
  const standard = signStandard(sign)
  const markers = routeMarkers(sign)
  const width = (m) =>
    m.kind === 'text'
      ? 1.45
      : Math.max(m.kind === 'QC-A' || m.kind === 'QC-R' ? 0.75 : m.ratio, m.direction || m.to ? 1 : 0)
  const cells = []
  for (let i = 0; i < markers.length; i += 3) {
    const line = markers.slice(i, i + 3)
    const plates = line.map((m) => plaques(m, standard))
    cells.push({
      line,
      plates,
      span: line.reduce((w, m) => w + width(m), 0) + (line.length - 1) * 0.06,
      top: Math.max(...plates.map((l) => l.length)) * plaqueStep,
    })
  }
  const w = Math.max(0.75, ...cells.map((c) => c.span))
  const h = Math.max(1, cells.reduce((v, c) => v + 1 + c.top + 0.07, 0) - 0.07)
  return { w, h, cells, width }
}
function plaque(ctx, kind, legend, x, y, scale) {
  const bg =
    kind === 'I' ? '#103c83' : kind === 'CA' ? '#006242' : kind.startsWith('QC-') ? '#008967' : white
  const fg = bg === white ? ink : white
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale / 160, scale / 160)
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.roundRect(-80, -40, 160, 80, 9)
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = fg
  ctx.beginPath()
  ctx.roundRect(-76, -36, 152, 72, 6)
  ctx.stroke()
  if (/^(NORTH|EAST|SOUTH|WEST)$/.test(legend)) {
    // Align the enlarged initial on the same baseline as the other capitals.
    ctx.fillStyle = fg
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = '700 55px Overpass, Arial, sans-serif'
    const first = ctx.measureText(legend[0]).width
    ctx.font = '700 50px Overpass, Arial, sans-serif'
    const rest = legend.slice(1)
    const total = first + ctx.measureText(rest).width
    ctx.scale(Math.min(1, 135 / total), 1)
    ctx.fillText(rest, first - total / 2, 18)
    ctx.font = '700 55px Overpass, Arial, sans-serif'
    ctx.fillText(legend[0], -total / 2, 18)
  } else label(ctx, legend, 0, 0, legend.length <= 2 ? 61 : 52, fg, 132)
  ctx.restore()
}

export function drawAssembly(ctx, sign) {
  const { w, h, cells, width } = assembly(sign)
  const scale = Math.min(ctx.canvas.width / w, ctx.canvas.height / h)
  let y = 0
  for (const { line, plates, span, top } of cells) {
    let left = (w - span) / 2
    line.forEach((m, i) => {
      const x = (left + width(m) / 2) * scale
      let plateY = y + top - plates[i].length * plaqueStep
      for (const legend of plates[i]) {
        plaque(ctx, m.kind, legend, x, (plateY + 0.25) * scale, scale)
        plateY += plaqueStep
      }
      drawMarker(ctx, m, x, (y + top + 0.5) * scale, scale, 'road')
      left += width(m) + 0.06
    })
    y += 1 + top + 0.07
  }
}
