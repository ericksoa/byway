// City limits and the words on a sign are different observations. See
// docs/field/oregon-signs.md for dates and confidence at individual corners.
import boundaries from '../data/east-county.json' with { type: 'json' }
import { inTroutdale } from './troutdale.js'

function inside([x, y], { bbox: [w, s, e, n], rings }) {
  if (x < w || x > e || y < s || y > n) return false
  let hit = false
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[i],
        [c, d] = ring[j]
      if (b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b)) hit = !hit
    }
  return hit
}
export function oregonCity(point) {
  if (!point) return
  if (inTroutdale(...point)) return 'troutdale'
  for (const [name, polygon] of Object.entries(boundaries.places))
    if (inside(point, polygon)) return name
}

const dir = {
  northeast: 'NE',
  northwest: 'NW',
  southeast: 'SE',
  southwest: 'SW',
  south: 'S',
  north: 'N',
  east: 'E',
  west: 'W',
}
const suffix = {
  street: 'St',
  st: 'St',
  avenue: 'Av',
  av: 'Av',
  ave: 'Av',
  boulevard: 'Blvd',
  blvd: 'Blvd',
  drive: 'Dr',
  dr: 'Dr',
  road: 'Rd',
  rd: 'Rd',
  court: 'Ct',
  ct: 'Ct',
  circle: 'Cir',
  cir: 'Cir',
  lane: 'Ln',
  ln: 'Ln',
  parkway: 'Pkwy',
  pkwy: 'Pkwy',
  highway: 'Hwy',
  hwy: 'Hwy',
  place: 'Pl',
  pl: 'Pl',
  terrace: 'Ter',
  ter: 'Ter',
  way: 'Way',
}
function parse(text) {
  const parts = text.replaceAll('.', '').trim().split(/\s+/)
  const pre = Object.hasOwn(dir, parts[0].toLowerCase())
    ? dir[parts[0].toLowerCase()]
    : /^(?:[NS][EW]?|[WE])$/i.test(parts[0])
      ? parts[0].toUpperCase()
      : ''
  if (pre && parts.length > 1) parts.shift()
  const key = parts.at(-1).toLowerCase()
  const end = parts.length > 1 && Object.hasOwn(suffix, key) ? suffix[key] : ''
  if (end) parts.pop()
  return { pre, body: parts.join(' '), end: end || '' }
}
const near = (point, x, y, r = 19) =>
  point && Math.hypot((point[0] - x) * 78000, (point[1] - y) * 111320) < r
// Selected Multnomah County D3-1 observations. These are dimensional
// references, not text transcriptions. Names still come from OSM.
const timbers = [
  ['P711', -122.386944, 45.513093, 10, '40th', 32, 'Troutdale', 46],
  ['P778', -122.385407, 45.51037, 10, 'Jennifer', 40, 'Sweetbriar', 48],
  ['P780', -122.383564, 45.510396, 10, 'Stott', 35, 'Sweetbriar', 48],
  ['P782', -122.382032, 45.510219, 10, 'Jones', 38, 'Sweetbriar', 48],
  ['P784', -122.38106, 45.510453, 10, 'Sweetbriar', 48, 'Sweetbriar', 48],
  ['P789', -122.378148, 45.509465, 12, 'Viewpoint', 48, 'Sweetbriar', 48],
]
export function oregonBlade(s) {
  if (s.type !== 'street' || s.region !== 'US-OR') return
  const { point } = s
  let { pre, body, end } = parse(s.legend || s.name)
  const post = timbers.find(([, x, y, , a, , b]) => near(point, x, y, 22) && [a, b].includes(body))
  const city = post ? 'troutdale' : s.style
  if (!['troutdale', 'portland', 'gresham'].includes(city)) return
  let kind = city,
    top = '',
    block = ''
  if (city === 'portland') {
    if (body === 'Hawthorne' && near(point, -122.626844, 45.512053)) block = '1500'
    if (body === 'Flanders' && near(point, -122.674503, 45.525952)) block = '400'
    if (body === '24th' && near(point, -122.64122, 45.53367, 23)) top = 'SULLIVAN’S GULCH'
  } else if (city === 'troutdale') {
    if (body === 'Graham' && end === 'Rd' && s.signalMount) {
      pre = ''
      body = 'GRAHAM'
      end = 'RD'
      kind = 'mast'
    }
    if (body === 'Troutdale' && post?.[0] === 'P711') pre = 'SE'
    if (/^(Historic )?Columbia River$/.test(body) && near(point, -122.388351, 45.54075)) {
      body = 'Columbia River'
      top = 'HISTORIC'
    }
  } else if (near(point, -122.43099, 45.500321) && ['4th', 'Fourth', 'Main'].includes(body)) {
    kind = 'oldtown'
    if (body !== 'Main') {
      body = 'Fourth'
      top = 'HISTORIC DOWNTOWN'
    }
  } else if (near(point, -122.39965, 45.486702, 24) && body === 'Palmquist') {
    kind = 'mast'
    pre = ''
  }
  if (near(point, -122.421076, 45.49802) && body === 'Cleveland' && city === 'gresham') {
    kind = 'span'
    pre = ''
  }
  if (end === 'Av' && city === 'troutdale') end = 'Ave'
  const tall = ['portland', 'oldtown', 'gresham'].includes(kind)
  const label = [pre, body, end].filter(Boolean).join(' ')
  const height = post
    ? post[3] * 0.0254
    : kind === 'mast'
      ? 0.51
      : kind === 'portland'
        ? 0.213
        : kind === 'gresham'
          ? 0.203
          : 0.254
  const width = post
    ? (body === post[4] ? post[5] : post[7]) * 0.0254
    : kind === 'mast'
      ? 2.75
      : Math.min(2.46, Math.max(0.76, 0.16 + label.length * (tall ? 0.078 : 0.084)))
  const extra = block ? 0.51 : top ? (top === 'HISTORIC' ? 0.61 : 0.84) : 0
  return {
    pre,
    body,
    end,
    kind,
    top,
    block,
    height,
    width,
    extra,
    label: tall ? label.toUpperCase() : label,
    tall,
    post: post?.[0],
    position: post?.slice(1, 3),
    timber: kind === 'troutdale',
  }
}

// The decorated tabs are separate from the rectangular street-name blade.
// The unit canvas below is 200 pixels high before accounting for a topper.
export function drawOregonBlade(spec, panel) {
  const { pre, body, end, kind, top, block, tall, width, height, extra } = spec
  const w = Math.round((200 * width) / height),
    tab = Math.round(200 * extra)
  const { g, round, write, bolt, finish } = panel(w, 200 + tab)
  const ink = '#fffef1',
    bg =
      kind === 'oldtown'
        ? '#112e29'
        : kind === 'mast'
          ? '#005547'
          : kind === 'troutdale'
            ? '#006349'
            : '#007860'
  if (tall) {
    if (kind === 'gresham') {
      round(1, tab + 1, w - 2, 198, '#075936', null, 17, 0)
      round(10, tab + 10, w - 20, 180, '#005933', ink, 12, 7)
    } else {
      round(0, tab, w, 200, '#b3b3a4', null, 2, 0)
      round(5, tab + 5, w - 10, 190, bg, ink, 1, 5)
      for (let y of [tab + 9, tab + 187]) {
        g.fillStyle = '#0004'
        g.fillRect(9, y, w - 18, 4)
      }
    }
    const ordinal = /^(\d+)(st|nd|rd|th)$/i.exec(body)
    const runs = []
    if (pre) runs.push([pre, 148, 103, 29])
    runs.push([(ordinal?.[1] || body).toUpperCase(), 151, 103, ordinal ? 6 : 31])
    if (ordinal) runs.push([ordinal[2].toUpperCase(), 92, 71, 24])
    if (end)
      runs.push([end.toUpperCase(), kind === 'gresham' ? 82 : 98, kind === 'gresham' ? 70 : 90, 0])
    g.letterSpacing = kind === 'portland' ? '5px' : '3px'
    const runSize = ([word, size, , gap]) => {
      g.font = '500 ' + size + 'px Overpass, Arial, sans-serif'
      return g.measureText(word).width + gap
    }
    const length = runs.reduce((s, r) => s + runSize(r), 0),
      ratio = Math.min(0.88, (w - 65) / length)
    g.save()
    g.translate((w - length * ratio) * 0.5, tab)
    g.scale(ratio, 1)
    let x = 0
    for (const r of runs) {
      let length = runSize(r)
      g.fillStyle = ink
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(r[0], x + (length - r[3]) / 2, r[2] + r[1] * 0.055, length - r[3])
      x += length
    }
    g.restore()
  } else {
    round(0, tab, w, 200, ink, null, kind === 'mast' ? 22 : 4, 0)
    round(9, tab + 9, w - 18, 182, bg, null, kind === 'mast' ? 17 : 8, 0)
    g.letterSpacing = kind === 'mast' ? '3px' : '5px'
    write(spec.label, w / 2, tab + 98, 149, ink, w - 76)
    if (kind !== 'mast') for (const y of [24, 176]) bolt(w * 0.5, y + tab, 4)
  }
  if (block) {
    const tw = Math.min(265, w * 0.37)
    round(18, 1, tw, tab + 16, bg, '#bfc7bb', 2, 4)
    write(block, 18 + tw * 0.5, tab * 0.54, 89, ink, tw - 35)
    for (const x of [35, tw]) bolt(x, tab - 2, 4)
  } else if (top === 'HISTORIC') {
    const tw = Math.min(w * 0.6, 490)
    round((w - tw) / 2, 3, tw, tab - 9, bg, ink, 7, 8)
    write(top, w / 2, tab / 2, 87, ink, tw - 40)
  } else if (top) {
    const old = kind === 'oldtown',
      sign = old ? '#5a2824' : '#36241e'
    const h = tab * 0.44
    g.beginPath()
    g.moveTo(8, tab)
    g.lineTo(8, h)
    g.lineTo(w / 2 - 90, h)
    g.arc(w / 2, h, 67, Math.PI, 0)
    g.lineTo(w - 8, h)
    g.lineTo(w - 8, tab)
    g.closePath()
    g.fillStyle = sign
    g.fill()
    g.strokeStyle = ink
    g.lineWidth = 5
    g.stroke()
    g.fillStyle = ink
    if (!old) {
      for (const [dx, dy, r] of [
        [-13, -3, 13],
        [14, -3, 13],
        [0, -16, 15],
        [0, -3, 15],
      ]) {
        g.beginPath()
        g.arc(w / 2 + dx, h - 20 + dy, r, 0, Math.PI * 2)
        g.fill()
      }
      g.fillRect(w / 2 - 3, h - 11, 6, 12)
    }
    write(
      old ? 'GRESHAM' : 'HISTORIC',
      w / 2,
      h + (old ? -24 : 14),
      old ? 24 : 25,
      ink,
      121,
      'Georgia,serif',
    )
    write(top.replace('’', String.fromCharCode(39)), w / 2, tab - 37, 66, ink, w - 45, 'Georgia,serif')
  }
  return finish()
}
