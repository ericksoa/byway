import { signStandard } from './sign-standards.js'
import { drawMarker, routeMarker } from './route-shields.js'

const white = '#fffef8',
  ink = '#121517',
  blue = '#005495'
const symbols = {
  fuel: 'M20 87V81H31V17Q31 12 36 12H57Q62 12 62 17V81H73V87Z M36 20V36Q36 38 38 38H55Q57 38 57 36V20Q57 18 55 18H38Q36 18 36 20Z M61 19L70 26Q74 29 74 33V51C74 63 84 79 71 79C59 79 71 47 60 47V42Q69 42 69 52V71Q69 76 73 74C77 72 70 61 70 51V43H66V30L61 26Z',
  charging:
    'M17 90V85H27V19Q27 14 32 14H55Q60 14 60 19V85H70V90Z M32 21V37H55V21Z M60 42Q69 42 69 51V72Q69 79 74 79Q79 79 79 72V32L75 27V19H77V11H80V19H85V11H88V19H90V27L84 32V72Q84 84 74 84Q64 84 64 72V51Q64 47 60 47Z',
  lodging:
    'M9 32H16V52H84V39H91V68H84V61H16V68H9Z M23 44A6 6 0 1 0 35 44A6 6 0 1 0 23 44 M38 50Q38 40 47 40H72Q81 40 81 50Z',
  picnic:
    'M21 31H79V38H66L72 53H89V59H75L81 75H73L66 59H34L27 75H19L25 59H11V53H28L34 38H21Z M43 38L37 53H63L57 38Z',
  water: 'M50 8C43 25 21 47 21 62A29 29 0 0 0 79 62C79 47 57 25 50 8Z M32 57Q31 71 47 78Q26 78 32 57Z',
  toilets:
    'M20 19A7 7 0 1 0 34 19A7 7 0 1 0 20 19 M19 30Q11 30 11 39V58H17V39H19V88H26V60H28V88H35V39H37V58H43V39Q43 30 35 30Z M49 10H52V90H49Z M66 19A7 7 0 1 0 80 19A7 7 0 1 0 66 19 M67 30Q62 30 60 36L54 57H60L66 39H67L60 67H66V88H72V67H74V88H80V67H86L79 39H80L86 57H92L86 36Q84 30 79 30Z',
  info: 'M41 22A9 9 0 1 0 59 22A9 9 0 1 0 41 22 M35 38H59V77H66V84H35V77H42V45H35Z',
  food: 'M9 50A41 41 0 1 0 91 50A41 41 0 1 0 9 50 M39 86V42Q34 38 35 31L37 15H38V31H40L41 15H42L43 31H45V15H46L48 31Q49 38 44 42V86Z M53 23Q53 14 61 14V86H56V49L53 44Z',
  parking: 'M30 15H55C85 15 85 61 55 61H43V85H30Z M43 27V49H55C68 49 68 27 55 27Z',
}

// One source of dimensions for the plate, support spacing and texture. Layout
// coordinates use centimetres, so fonts remain well above one CSS pixel.
function plate(g, x, y, w, h, r, color, border = 0, edge = white) {
  g.beginPath()
  g.roundRect(x + border / 2, y + border / 2, w - border, h - border, r)
  g.fillStyle = color
  g.fill()
  if (border) {
    g.lineWidth = border
    g.strokeStyle = edge
    g.stroke()
  }
}
function text(g, str, x, y, size, width, color = white) {
  g.font = '700 ' + size + 'px Overpass, Arial, sans-serif'
  g.textAlign = 'center'
  g.direction = /^[\u0590-\u08ff]/.test(str) ? 'rtl' : 'ltr'
  g.textBaseline = 'alphabetic'
  g.fillStyle = color
  const m = g.measureText(str)
  g.fillText(str, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, width)
}

function milepost(s, standard) {
  const shield = routeMarker(s.routeRef || s.ref, s)
  // Keep an explicitly mapped decimal zero on an intermediate marker.
  const value = /^\d+\.0\s*(mi|km)?$/i.test(s.distance) ? s.value.toFixed(1) : String(s.value)
  const [whole, decimal = ''] = value.split('.')
  const miles = s.unit ? s.unit === 'mi' : standard.miles
  if (standard.country === 'us' && miles && whole.length <= 3 && decimal.length <= 1) {
    const cardinal = String(shield.direction || s.direction || '').toUpperCase()
    const enhanced = shield.kind !== 'text' && /^(NORTH|SOUTH|EAST|WEST)$/.test(cardinal)
    const rows = whole.length + (decimal ? 1 : 0)
    const w = enhanced ? 45.72 : 30.48
    const h = enhanced ? (decimal ? 152.4 : 137.16) : 30.48 * (rows + 1)
    return {
      w,
      h,
      draw(g) {
        plate(g, 0, 0, w, h, 3.4, '#006a4e', enhanced ? 1.25 : 1.75)
        const center = w / 2
        const line = h - (decimal ? (enhanced ? 32 : 30.48) : 0)
        if (enhanced) {
          text(g, cardinal, center, 15, 22, w - 8)
          drawMarker(g, shield, center, 47, Math.min(35, 38 / shield.ratio))
          text(g, 'MILE', center, decimal ? 79 : 86, 21, w - 9)
          text(g, whole, center, decimal ? 105 : 115, 29, w - 11)
        } else {
          text(g, 'MILE', center, 16, 16, w - 6)
          for (const [i, digit] of [...whole].entries()) text(g, digit, center, 44 + i * 30.48, 30, 17)
        }
        if (decimal) {
          g.fillRect(1, line - 0.65, w - 2, 1.3)
          text(g, '.' + decimal, center, (line + h) / 2, 28, 21)
        }
      },
    }
  }
  if (standard.country === 'mx' && !miles && !decimal) {
    const withShield = ['MEX', 'MX-state'].includes(shield.kind) && s.value % 5 === 0
    const w = 30,
      h = withShield ? 120 : 76
    return {
      w,
      h,
      draw(g) {
        plate(g, 0, 0, w, h, 4, ink)
        if (withShield) drawMarker(g, shield, 15, 22, 36)
        const top = h - 76
        plate(g, 2, top + 2, 26, 72, 2, white)
        text(g, 'km', 15, top + 10, 16, 22, ink)
        const step = 55 / whole.length
        for (const [i, digit] of [...whole].entries())
          text(g, digit, 15, top + 18 + step * (i + 0.5), Math.min(22, step * 1.12), 18, ink)
      },
    }
  }
  const road = String(s.routeRef || s.ref || '').replaceAll(' ', '')
  if (
    standard.country === 'gb' &&
    !miles &&
    /^(M|A)\d{1,4}(\(M\))?$/.test(road) &&
    /^[A-Z]$/.test(s.carriageway)
  ) {
    return {
      w: 76,
      h: 92,
      draw(g) {
        plate(g, 0, 0, 76, 92, 6, '#0075b7', 3)
        for (const [i, str] of [road, s.carriageway, value].entries())
          text(g, str, 38, 20 + i * 26, 23, 60, '#ffdc20')
      },
    }
  }
  return {
    w: 48,
    h: 64,
    draw(g) {
      plate(g, 0, 0, 48, 64, 3, standard.board, 1.8)
      text(g, miles ? 'mi' : 'km', 24, 16, 19, 37)
      text(g, value, 24, 42, 28, 40)
    },
  }
}

const names = {
  mx: ['DESCANSO', 'SERVICIOS'],
  es: ['Área de descanso', 'Área de servicio'],
  gb: ['Rest area', 'Services'],
  fr: ['Aire de repos', 'Aire de services'],
  de: ['Rastplatz', 'Raststätte'],
  it: ['Area di sosta', 'Area di servizio'],
  jp: ['休憩所', 'サービスエリア'],
  br: ['Área de descanso', 'Área de serviço'],
}
function titleLines(title) {
  if (title.length <= 24) return [title]
  let split = -1
  const middle = title.length / 2
  for (const match of title.matchAll(/\s+/g))
    if (Math.abs(match.index - middle) < Math.abs(split - middle)) split = match.index
  return split < 0 ? [title] : [title.slice(0, split), title.slice(split).trim()]
}
function advanceLabel(raw, us) {
  if (!us) return raw
  const miles = /^(\d+(?:\.\d+)?)\s*mi$/i.exec(raw)
  if (!miles) return raw.toUpperCase()
  const amount = +miles[1]
  const fraction = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[amount]
  return (fraction || miles[1]) + (amount <= 1 ? ' MILE' : ' MILES')
}
function service(s, standard) {
  const { country } = standard
  const us = country === 'us',
    british = country === 'gb'
  const labels = names[s.region === 'CA-QC' ? 'fr' : country] || ['REST AREA', 'SERVICES']
  const icons = [...new Set(s.amenities || [])].filter((key) => Object.hasOwn(symbols, key)).slice(0, 6)
  const specific =
    s.kind === 'picnic_area' ? 'PICNIC AREA' : s.kind === 'parking_area' ? 'PARKING AREA' : ''
  const name = s.name || (s.dest && !s.dest.includes(';') ? s.dest : '')
  const d9 = us && !name && s.kind === 'services' && icons.length
  const title = d9 ? '' : name || specific || labels[s.kind === 'rest_area' ? 0 : 1]
  const lines = titleLines(title.trim())
  const legend = s.advance || (s.exit && standard.exit ? standard.exit + ' ' + s.exit : '')
  const rows = d9 ? Math.ceil(icons.length / 3) : icons.length ? 1 : 0
  const inline = british && !legend
  const left = s.side ? s.side === 'left' : standard.left
  const pad = inline ? 99 : 0
  const w = Math.max(
    335.28,
    Math.min(680, 80 + pad + Math.max(...lines.map((l) => l.length)) * 27),
    (d9 ? Math.min(3, icons.length) : icons.length) * 94 + 45 + pad,
  )
  const h = 37.64 + (title ? lines.length * 65 : 0) + rows * 94 + (inline ? 0 : 65)
  return {
    w,
    h,
    draw(g) {
      const bg = british ? '#0067ad' : blue
      plate(g, 0, 0, w, h, 13, bg, 4.5)
      const center = w / 2 + (left ? pad : -pad) / 2
      let y = 51
      if (title)
        for (const line of lines) {
          text(g, line, center, y, 51, w - pad - 44)
          y += 65
        }
      for (const [i, key] of icons.entries()) {
        const col = d9 ? i % 3 : i,
          row = d9 ? Math.floor(i / 3) : 0
        const count = d9 ? Math.min(3, icons.length - 3 * row) : icons.length
        const x = center + 94 * (col - (count - 1) / 2)
        g.save()
        g.translate(x - 39, y - 25 + row * 94)
        g.scale(0.78, 0.78)
        plate(g, 0, 0, 100, 100, 6, british ? white : bg, 2.8)
        g.fillStyle = british ? ink : white
        g.fill(new Path2D(symbols[key]), 'evenodd')
        if (key === 'charging') {
          text(g, 'E', 43, 51, 19, 19, british ? white : bg)
          text(g, 'V', 43, 71, 19, 19, british ? white : bg)
        }
        g.restore()
      }
      y += rows * 94
      if (legend) {
        text(g, advanceLabel(legend, us), center, y, 48, w - 48)
      } else {
        g.save()
        g.translate(inline ? (left ? 63 : w - 63) : center, inline ? h / 2 : y)
        g.scale(left ? -1 : 1, 1)
        g.rotate(-Math.PI / 4)
        if (inline) g.scale(1.32, 1.32)
        g.fillStyle = white
        g.fill(new Path2D('M-33 -8H-3L-7 -17Q-8 -21 -4 -20L35 0L-4 20Q-8 21 -7 17L-3 8H-33Z'))
        g.restore()
      }
    },
  }
}

function layout(s) {
  const standard = signStandard(s)
  return s.type === 'service' ? service(s, standard) : milepost(s, standard)
}
export function markerSize(s) {
  const { w, h } = layout(s)
  return [w / 100, h / 100]
}
export function marker(s) {
  const { w, h, draw } = layout(s)
  const c = document.createElement('canvas')
  const scale = Math.min(7, 1680 / w)
  c.width = Math.round(w * scale)
  c.height = Math.round(h * scale)
  const g = c.getContext('2d')
  g.scale(c.width / w, c.height / h)
  draw(g)
  return c
}
