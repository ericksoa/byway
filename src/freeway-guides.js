import { redwoodFace } from './redwood-guides.js'
import { breezewoodFace } from './breezewood-guides.js'
// Shared sign drawings for the inspector, road and native textures.
// Diagram references, survey boundaries and assumptions are in docs/freeway-signs.md.
import { routeMarkers, drawMarker } from './route-shields.js'
import { signStandard } from './sign-standards.js'

const paper = '#fffef7',
  ink = '#101519',
  amber = '#ffcd27'
const path = (g, d, color) => {
  g.fillStyle = color
  g.fill(new Path2D(d))
}
const widthOf = (text) =>
  Array.from(text).reduce(
    (w, c) =>
      w + (/[ ilI.']/u.test(c) ? 27 : /[mwWM]/.test(c) ? 80 : /[^\u0000-\u024f]/.test(c) ? 94 : 56),
    0,
  )

function labels(s, abbr) {
  const names = new Set(
    (s.dest || s.name || '')
      .split(';')
      .map((t) => t.trim())
      .filter(Boolean),
  )
  const lines = []
  for (const name of names) {
    let line = ''
    for (const word of abbr(name).split(/\s+/)) {
      const next = line ? line + ' ' + word : word
      if (line && widthOf(next) > 1290) {
        lines.push(line)
        line = word
      } else line = next
    }
    if (line) lines.push(line)
  }
  return lines
}

// Physical size and face layout come from the same proportions. In particular
// do not stretch an Interstate shield to cover a shallow or very long board.
function panel(w, h, color, top = 0, ratio = 1.65) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(ratio, 2560 / Math.max(w, h))
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const g = canvas.getContext('2d')
  g.scale(canvas.width / w, canvas.height / h)
  function box(x, y, a, b, r, fill, stroke = paper, edge = 8) {
    g.beginPath()
    g.roundRect(x + edge / 2, y + edge / 2, a - edge, b - edge, r)
    g.fillStyle = fill
    g.fill()
    if (edge) {
      g.lineWidth = edge
      g.strokeStyle = stroke
      g.stroke()
    }
  }
  function text(label, x, y, size, max, shade = paper, align = 'center', stretch = 1.08) {
    if (!label) return
    g.save()
    g.direction = /^[\u0590-\u08ff]/.test(label) ? 'rtl' : 'ltr'
    g.font = '700 ' + size + 'px Overpass, Arial, sans-serif'
    g.textAlign = align
    g.textBaseline = 'alphabetic'
    g.fillStyle = shade
    const m = g.measureText(label)
    g.translate(x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
    g.scale(Math.min(stretch, max / Math.max(1, m.width)), 1)
    g.fillText(label, 0, 0)
    g.restore()
  }
  box(1, top + 1, w - 2, h - top - 2, 28, color)
  function finish() {
    // A faint sheet join and a restrained range of retroreflective tones.
    g.save()
    g.globalCompositeOperation = 'source-atop'
    const sheen = g.createLinearGradient(0, 0, w, h)
    for (const [x, c] of [
      [0, '#ecffff0c'],
      [0.33, '#28767a05'],
      [0.63, '#0b222206'],
      [1, '#001b270f'],
    ])
      sheen.addColorStop(x, c)
    g.fillStyle = sheen
    g.fillRect(0, 0, w, h)
    if (w >= 760)
      for (let i = 1; i < Math.round(w / 255); i++) {
        const x = (w * i) / Math.round(w / 255)
        g.fillStyle = '#0718211d'
        g.fillRect(x, top + 7, 1, h - top - 14)
        g.fillStyle = '#ffffff14'
        g.fillRect(x + 1, top + 7, 1, h - top - 14)
      }
    g.restore()
    canvas.bywayTop = top / h
    canvas.bywaySize = [w / 158, h / 158]
    return canvas
  }
  return { g, box, text, finish, w, h }
}
function arrow(g, x, y, size, way, shade = paper) {
  g.save()
  g.translate(x, y)
  g.scale(((way === 'left' ? -1 : 1) * size) / 100, size / 100)
  if (way === 'down')
    path(g, 'M-12 -38H12V-8L48 -19Q53 -20 50 -14L3 36Q0 39 -3 36L-50 -14Q-53 -20 -48 -19L-12 -8Z', shade)
  else {
    g.rotate(Math.PI * 0.25)
    path(g, 'M-13 56V-5L-33 5Q-39 8 -36 0L-4 -57Q0 -64 4 -57L36 0Q39 8 33 5L13 -5V56Z', shade)
  }
  g.restore()
}
function plane(g, x, y, size) {
  g.save()
  g.translate(x, y)
  g.scale(size / 120, size / 120)
  path(
    g,
    'M0 -61C11 -61 7 -39 7 -19L55 13V25L7 9L5 40L20 54V61L0 55L-20 61V54L-5 40L-7 9L-55 25V13L-7 -19C-7 -39 -11 -61 0 -61Z',
    paper,
  )
  g.restore()
}
function referenceRow(p, refs, standard, center, y, room) {
  const unit = room / refs.length
  for (const [i, m] of refs.entries()) {
    const x = center + (i - (refs.length - 1) / 2) * unit
    const to = m.to && !m.inlineTo && standard.to
    if (m.kind === 'text') {
      p.text((to ? to + ' ' : '') + m.text, x, y, 85, unit - 18)
      continue
    }
    const dir = m.direction
    const stack = dir && unit < 430
    const span = m.ratio + (to ? 0.76 : 0) + (dir && !stack ? 1.58 : 0)
    const h = Math.min(stack ? 119 : 156, (unit - 16) / span)
    let left = x - (h * span) / 2
    if (to) {
      p.text(to, left + 0.3 * h, y, 0.395 * h, 0.65 * h)
      left += 0.76 * h
    }
    const mid = left + (m.ratio * h) / 2
    drawMarker(p.g, m, mid, y + (stack ? 24 : 0), h)
    if (dir) {
      if (stack) p.text(dir, mid, y - 65, 46, unit - 23)
      else {
        const pos = left + m.ratio * h + 0.13 * h
        p.text(dir.slice(0, 1), pos, y, 0.52 * h, 0.48 * h, paper, 'left')
        p.g.font = '700 ' + 0.52 * h + 'px Overpass, Arial, sans-serif'
        const initial = Math.min(0.48 * h, p.g.measureText(dir[0]).width * 1.08)
        p.text(
          dir.slice(1),
          pos + initial + 0.017 * h,
          y + 0.045 * h,
          0.396 * h,
          1.04 * h,
          paper,
          'left',
        )
      }
    }
  }
}
function americanNumber(value) {
  const parts = String(value || '')
    .split(';')
    .map((v) => v.trim())
    .filter(Boolean)
  const split = parts.map((s) => /^(\d+)([a-z])$/i.exec(s))
  const paired = split.length === 2 && split[0] && split[1] && split[0][1] === split[1][1]
  const raw = paired ? parts[0] + '–' + split[1][2] : parts.join(' / ')
  return {
    number: raw.replace(/(\d)([A-Za-z])/g, '$1 $2'),
    word: parts.length > 1 ? 'EXITS' : 'EXIT',
    digits: raw.match(/^\d+/)?.[0].length || 2,
    suffix: paired ? 2 : split[0] ? 1 : 0,
  }
}
export function goreSize(s) {
  const { digits, suffix } = americanNumber(s.exit)
  const widths = [
    [78, 78, 96],
    [90, 108, 126],
    [120, 138, 156],
  ]
  return [widths[suffix][Math.min(2, digits - 1)] * 0.0254, 1.524]
}
function gore(s, bg) {
  const [x, y] = goreSize(s)
  const w = (400 * x) / y,
    p = panel(w, 400, bg)
  const left = (s.side || s.drop) === 'left'
  p.text('EXIT', w / 2, 98, 118, w - 80, paper, 'center', 1.38)
  p.text(americanNumber(s.exit).number, (left ? w + 153 : w - 153) / 2, 270, 176, w - 218)
  arrow(p.g, left ? 107 : w - 107, 263, 151, s.side)
  return p.finish()
}
function fraction(p, x, y, n, scale = 1) {
  const [a, b] = n.split('/')
  p.g.save()
  p.g.translate(x, y)
  p.g.scale(scale, scale)
  p.text(a, -24, -17, 63, 50)
  path(p.g, 'M-43 39L31 -39H43L-31 39Z', paper)
  p.text(b, 24, 18, 63, 50)
  p.g.restore()
}
function distance(p, advance, y, us, unnumbered) {
  const parsed = /^(\d+(?:\/\d+)?) (MILES?)$/i.exec(advance)
  if (!us || !parsed) return p.text(advance, p.w / 2, y, 88, p.w - 80)
  const [, n, word] = parsed
  const digit = n.includes('/') ? 104 : n.length * 70
  const offset = unnumbered ? 192 : 0
  const x = (p.w - offset - digit - (word === 'MILE' ? 205 : 249)) / 2
  if (unnumbered) p.text('EXIT', x + 74, y, 68, 167)
  if (n.includes('/')) fraction(p, x + offset + digit / 2, y, n)
  else p.text(n, x + offset + digit / 2, y, 98, digit)
  p.text(word, x + offset + digit + 26, y, 68, 231, paper, 'left', 1.14)
}
function plaque(p, s, n, left, tab, bg) {
  const width = Math.min(p.w, Math.round((n.digits >= 3 ? 470 : 404) + [0, 86, 188][n.suffix]))
  if (!s.exit) {
    p.box(1, 1, 264, tab - 3, 15, amber, ink, 6)
    p.text('LEFT', 133, tab / 2, 75, 220, ink)
    return
  }
  const x = left ? 0 : p.w - width
  p.box(x, 1, width, tab - 1, 18, bg, paper, 7)
  if (left) {
    p.box(x + 28, 19, 205, 72, 8, amber, null, 0)
    p.text('LEFT', x + 130, 54, 66, 173, ink)
  }
  const y = tab - 55
  p.text(n.word, x + 111, y, 66, 162)
  p.text(n.number, x + 194 + (width - 220) / 2, y, 92, width - 234)
}
function standardGuide(s, standard, lines, refs) {
  const us = standard.country === 'us'
  const left = (s.side || s.drop) === 'left'
  const board = us ? '#006747' : standard.board
  if (us && s.gore) return gore(s, board)
  const airport = s.symbol === 'airport'
  const hasBody = !!(lines.length || refs.length || airport || s.advance)
  const drop = us && (s.exclusive || s.drop) && (s.side || s.drop) && !s.gore
  const caltrans = s.kind === 'US:CA:G85-11' && s.side && !s.advance && !drop
  const outside = s.side && !s.advance && !drop && !caltrans
  const n = americanNumber(s.exit)
  const number = [standard.exit, s.exit].filter(Boolean).join(' ')
  const tab = hasBody ? (us && left ? (s.exit ? 201 : 110) : s.exit ? 112 : 0) : 0
  if (!hasBody) lines.push(number)
  const columns = refs.length + (airport ? 1 : 0)
  const symbols = columns > 0 ? 184 : 0
  const margin = outside ? 194 : 0
  const content = Math.max(...lines.map(widthOf), columns * 280, !hasBody ? 415 : drop ? 720 : 546)
  const w = Math.round(Math.min(1470, Math.max(640, content + margin + 114)))
  const textH = lines.length * 120,
    advance = s.advance ? 110 : 0
  const band = drop ? 145 : 0
  const body = Math.max(206, symbols + textH + advance + 78 + (caltrans ? 140 : 0))
  const h = tab + body + band
  const p = panel(w, h, board, tab)
  if (tab) {
    if (us) plaque(p, s, n, left, tab, board)
    else {
      const tw = Math.min(w, Math.max(322, widthOf(number) * 0.71 + 94))
      const x = left ? 0 : w - tw
      p.box(x, 1, tw, tab - 2, 13, board, paper, 6)
      if (!standard.exit) exitSymbol(p.g, x + 67, tab / 2, 63, paper, left)
      p.text(number, x + tw / 2 + (standard.exit ? 0 : 40), tab / 2, 74, tw - (standard.exit ? 46 : 135))
    }
  }
  const center = w / 2 + ((left ? 1 : -1) * margin) / 2
  const room = w - 82 - margin
  let y = tab + 39
  if (columns) {
    if (airport) plane(p.g, center - (refs.length ? room / 2 - 79 : 0), y + 89, 135)
    if (refs.length)
      referenceRow(p, refs, standard, center + (airport ? 84 : 0), y + 86, room - (airport ? 168 : 0))
    y += symbols
  }
  for (const line of lines) {
    if (line) p.text(line, center, y + 57, 104, room, paper, 'center', 1.14)
    else exitSymbol(p.g, center, y + 55, 92, paper, left)
    y += 120
  }
  if (s.advance) distance(p, s.advance, y + 55, us, !s.exit)
  if (caltrans) arrow(p.g, w / 2, h - 105, 142, s.side)
  if (outside)
    arrow(p.g, left ? 116 : w - 116, tab + body * (lines.length > 1 ? 0.65 : 0.5), 169, s.side)
  if (band) {
    p.box(3, h - band, w - 6, band - 3, [0, 0, 24, 24], amber, ink, 7)
    p.text('EXIT', w * 0.204, h - 74, 83, w * 0.31, ink)
    p.text('ONLY', w * 0.786, h - 74, 83, w * 0.32, ink)
    arrow(p.g, w / 2, h - 74, s.advance ? 122 : 108, s.advance ? 'down' : s.side, ink)
  }
  return p.finish()
}

function exitSymbol(g, x, y, h, color, left = false) {
  g.save()
  g.translate(x, y)
  g.scale(((left ? -1 : 1) * h) / 100, h / 100)
  path(g, 'M-39 -50h13v100h-13z M-18 -50h13v36L22 -40H10v-10h33v33H33v-13L-5 8v42h-13z', color)
  g.restore()
}

function mexicoGuide(s, standard, lines, refs) {
  if (s.gore) {
    const p = panel(400, 400, paper)
    p.box(5, 5, 390, 390, 17, paper, ink, 14)
    exitSymbol(p.g, 200, 110, 169, ink, s.side === 'left')
    p.text(s.exit, 200, 287, 162, 343, ink)
    return p.finish()
  }
  // SICT SII-19b and SID-15 keep the shield on the left. A signed
  // destination must remain legible even without a numbered interchange.
  const arrowSide = s.side
  const lower = s.exit ? 146 : 0
  const sideShield = refs.length === 1 && !refs[0].direction && refs[0].kind !== 'text'
  const top = refs.length && !sideShield ? 176 : 0
  const side = sideShield ? 175 : 0
  const airport = s.symbol === 'airport'
  const icon = airport ? 130 : 0
  const extra = arrowSide ? 126 : 0
  const w = Math.max(855, Math.min(1600, side + icon + Math.max(536, ...lines.map(widthOf)) + 124))
  const green = Math.max(
    210,
    76 + top + Math.max(1, lines.length) * 120 + extra + (!lower && s.advance ? 105 : 0),
  )
  const p = panel(w, green + lower, '#006c51')
  const center = (w + side + icon) / 2
  if (sideShield) drawMarker(p.g, refs[0], 111, green / 2, 187)
  else if (refs.length) referenceRow(p, refs, standard, w / 2, 113, w - 110)
  if (airport) plane(p.g, side + 85, top + 95, 105)
  if (!lines.length && !top && !side && !airport) lines.push(standard.exit)
  let y = top + 95
  for (const l of lines) {
    p.text(l, center, y, 109, w - side - icon - 96)
    y += 120
  }
  if (arrowSide)
    arrow(p.g, center, green - 90 - (s.advance && !lower ? 105 : 0), 125, s.advance ? 'down' : arrowSide)
  if (lower) {
    p.box(2, green + 1, w - 4, lower - 3, 19, paper, ink, 9)
    const text = s.exit + (s.advance ? ' a ' + s.advance : '')
    const tw = Math.min(w - 202, widthOf(text))
    const start = (w - tw - 116) / 2
    exitSymbol(p.g, start + 40, green + 72, 78, ink, s.side === 'left')
    p.text(text, start + 113 + tw / 2, green + 71, 98, tw, ink)
  } else if (s.advance) p.text('a ' + s.advance, w / 2, green - 83, 89, w - 92)
  return p.finish()
}

function ukGuide(s, lines, refs) {
  const w = Math.max(730, Math.min(1490, 345 + Math.max(0, ...lines.map(widthOf))))
  const rows = lines.length + Number(!!refs.length)
  const h = Math.max(410, rows * 107 + 184)
  const p = panel(w, h, '#006bb1')
  const right = s.side === 'right'
  const x = right ? 271 : 50
  const end = w - 328
  const left = !right
  if (s.exit) {
    const tw = Math.max(135, Math.min(260, 53 + String(s.exit).length * 49))
    p.box(x, h - 130, tw, 94, 12, ink, paper, 5)
    p.text(s.exit, x + tw / 2, h - 83, 80, tw - 22)
  }
  let y = 87
  for (const name of lines) {
    p.text(name, x, y, 93, end, paper, 'left', 1)
    y += 107
  }
  const routes = refs.map((r) => (r.to ? '(' + r.text + ')' : r.text)).join('   ')
  if (routes) p.text(routes, x, y, 104, end, paper, 'left', 0.92)
  if (s.side) {
    if (s.advance) {
      p.g.save()
      p.g.translate(left ? w - 102 : 102, h - 38)
      p.g.scale(left ? 1 : -1, 1)
      path(
        p.g,
        'M-23 0V-69Q-23 -80 -35 -88L-176 -177L-200 -167L-221 -222L-160 -224L-167 -209L-37 -131Q-23 -122 -23 -143V-203L0 -230L23 -203V0Z',
        paper,
      )
      p.g.restore()
    } else arrow(p.g, left ? w - 140 : 140, h / 2, 182, s.side)
  }
  if (s.advance) {
    const value = s.advance.split(' ')[0]
    const last = right ? w - 70 : w - 195
    if (/^\d\/\d$/.test(value)) fraction(p, last - 121, h - 87, value, 0.91)
    else p.text(value, last - 100, h - 87, 84, 100)
    p.text('m', last - 32, h - 84, 79, 70)
  }
  return p.finish()
}
export function guideFace(s, abbreviate) {
  if (s.redwood) return redwoodFace(s.redwood, panel, arrow)
  if (s.breezewood) return breezewoodFace(s.breezewood, panel, arrow)
  const standard = signStandard(s)
  const refs = routeMarkers(s)
  const lines = labels(s, standard.country === 'us' ? abbreviate : (x) => x)
  if (standard.country === 'mx') return mexicoGuide(s, standard, lines, refs)
  if (standard.country === 'gb' && !s.gore && (refs.length || lines.length))
    return ukGuide(s, lines, refs)
  return standardGuide(s, standard, lines, refs)
}
export function countdownFace(n) {
  const p = panel(242, 418, '#006bb1')
  for (let i = 0; i < n; i++) {
    p.g.save()
    p.g.translate(122, 308 - 103 * i)
    p.g.rotate(0.45)
    p.g.fillStyle = paper
    p.g.fillRect(-95, -16, 190, 32)
    p.g.restore()
  }
  return p.finish()
}
