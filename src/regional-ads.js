// Original Byway artwork in the proportions of a 14 x 48 foot billboard.
// Brand names are typeset identifiers. No artwork is evidence for what
// appeared at the corresponding OSM advertising location.
import { regionAt } from './regions.js'
const designs = {
  compute: [
    'NVIDIA',
    'AI starts here.',
    '#070d09',
    '#b2ff27',
    'chip',
    'https://www.nvidia.com/en-us/ai/',
  ],
  ideas: ['ChatGPT', 'What if?', '#0d372d', '#a5f4bc', 'orbit', 'https://chatgpt.com/'],
  build: ['Claude', 'Think it through.', '#f5eedf', '#ce5c3d', 'sun', 'https://claude.ai/'],
  answers: [
    'Perplexity',
    'Ask a better question.',
    '#06292e',
    '#77e4de',
    'orbit',
    'https://www.perplexity.ai/',
  ],
  data: ['Databricks', 'Data meets AI.', '#17133b', '#ff624d', 'chip', 'https://www.databricks.com/'],
  acela: ['Amtrak', 'Acela', '#072443', '#38c5ff', 'rail', 'https://www.amtrak.com/acela-train'],
  jfk: ['jetBlue', 'JFK    →    Anywhere.', '#002366', '#71d5ff', 'flight', 'https://www.jetblue.com/'],
  tickets: [
    'Broadway.com',
    'Tonight on Broadway.',
    '#190c21',
    '#ffba2b',
    'marquee',
    'https://www.broadway.com/',
  ],
  paper: [
    'The New York Times',
    'Read the city.',
    '#f6f4ec',
    '#151515',
    'type',
    'https://www.nytimes.com/',
  ],
  alaska: [
    'Alaska Airlines',
    'Seattle to the sky.',
    '#072946',
    '#68ddb8',
    'flight',
    'https://www.alaskaair.com/',
  ],
  pnw: ['REI Co-op', 'Take the long way.', '#142e20', '#ffc07e', 'hills', 'https://www.rei.com/'],
  rain: ['Columbia', 'Made for the rain.', '#0e2447', '#89daff', 'hills', 'https://www.columbia.com/'],
  redmond: [
    'Microsoft Copilot',
    'Bring your ideas.',
    '#34215f',
    '#ff97ce',
    'orbit',
    'https://copilot.microsoft.com/',
  ],
  flightmx: [
    'Aeroméxico',
    'México te espera.',
    '#0b2349',
    '#fa4054',
    'flight',
    'https://www.aeromexico.com/',
  ],
  network: ['Telcel', 'Conecta tu mundo.', '#064b95', '#59ebfa', 'orbit', 'https://www.telcel.com/'],
  tienda: ['OXXO', 'Un alto en el camino.', '#ab2029', '#ffd648', 'sun', 'https://www.oxxo.com/'],
}
const peninsula = ['build', 'compute', 'ideas', 'answers', 'data']
const markets = {
  'US-CA': peninsula,
  'US-NY': ['acela', 'jfk', 'tickets', 'paper'],
  'US-NJ': ['acela', 'jfk', 'tickets', 'paper'],
  'US-CT': ['jfk', 'acela', 'paper'],
  'US-PA': ['acela', 'paper'],
  'US-MA': ['acela', 'paper'],
  'US-WA': ['pnw', 'alaska', 'redmond', 'rain'],
  'US-OR': ['rain', 'pnw', 'alaska'],
  MX: ['network', 'tienda', 'flightmx'],
}
export function regionalCampaign(site) {
  if (site.kind !== 'billboard' || !site.point || site.poster) return
  const region = site.region || regionAt(...site.point)
  let pool = markets[region] || markets[region.split('-')[0]]
  if (!pool) return
  const [lon, lat] = site.point
  if (region === 'US-CA' && (lat < 36.85 || lat > 38.23 || lon < -123 || lon > -121.4)) return
  if (['US-NY', 'US-NJ'].includes(region) && Math.hypot(lon + 73.98, lat - 40.76) > 1.13)
    pool = ['paper', 'acela']
  let hash = 2166136261
  for (const ch of String(site.id)) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
  hash = (hash ^ (hash >>> 16)) >>> 0
  const id = pool[hash % pool.length]
  const [name, title, , , , source] = designs[id]
  return {
    id,
    name,
    title,
    source,
    license: 'Original Byway layout',
    author: 'Byway',
    illustrative: true,
    caption:
      'Illustrative ' +
      name +
      ' billboard. The map records the sign location. This artwork was designed for the simulation.',
  }
}

export function drawRegionalAd(canvas, id) {
  const [brand, copy, paper, ink, theme] = designs[id]
  const g = canvas.getContext('2d')
  g.save()
  g.scale(canvas.width / 2048, canvas.height / 672)
  const rect = (x, y, w, h, c) => {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  const ring = (x, y, r, c) => {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = c
    g.fill()
  }
  const text = (s, x, y, size, c, w, style = 'bold', face = 'Arial') => {
    g.font = style + ' ' + size + 'px ' + face
    g.fillStyle = c
    g.fillText(s, x, y, w)
  }
  rect(0, 0, 2048, 672, paper)
  const light = ['build', 'paper'].includes(id)
  const white = light ? '#201d1a' : '#fffefa'
  const serif = theme === 'type' || id === 'build'
  if (theme === 'orbit') {
    g.translate(1650, 343)
    for (let i = 0; i < 38; i++) {
      g.beginPath()
      g.ellipse(0, 0, 344 - i * 4, 81 + i * 2, i * 0.106, 0, Math.PI * 2)
      g.strokeStyle = ink
      g.lineWidth = 4
      g.globalAlpha = 0.36 + i * 0.016
      g.stroke()
    }
    g.globalAlpha = 1
    g.translate(-1650, -343)
  } else if (theme === 'sun') {
    for (let i = 0; i < 23; i++) {
      g.save()
      g.translate(1668, 340)
      g.rotate(i * 0.27318)
      rect(60, -12, 239 + ((i * 11) % 75), 30, ink)
      g.restore()
    }
    ring(1668, 340, 92, ink)
  } else if (theme === 'chip') {
    for (let i = 0; i < 25; i++) {
      const r = i * 12
      g.strokeStyle = ink
      g.lineWidth = i % 4 === 0 ? 7 : 2
      g.globalAlpha = 0.24 + 0.03 * i
      g.beginPath()
      g.roundRect(1652 - r, 336 - r, r * 2, r * 2, 18)
      g.stroke()
    }
    g.globalAlpha = 1
    rect(1503, 185, 300, 300, paper)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    text('AI', 1653, 346, 202, ink, 261)
  } else if (theme === 'flight' || theme === 'rail') {
    for (let i = 0; i < 6; i++) {
      g.beginPath()
      g.moveTo(1000 + i * 71, 724)
      g.quadraticCurveTo(1510 + i * 64, 620 - i * 47, 2050, -135 + i * 94)
      g.lineWidth = i ? 18 : 39
      g.strokeStyle = i % 2 ? '#fafcff' : ink
      g.stroke()
    }
    if (theme === 'flight') {
      g.save()
      g.translate(1634, 245)
      g.rotate(-0.61)
      g.beginPath()
      for (const [x, y] of [
        [-181, 0],
        [-207, -58],
        [-184, -62],
        [-117, -16],
        [-40, -22],
        [-107, -167],
        [-71, -168],
        [61, -22],
        [187, -8],
        [210, 0],
        [187, 9],
        [64, 24],
        [-85, 173],
        [-115, 173],
        [-42, 19],
        [-128, 17],
        [-193, 68],
        [-207, 62],
      ])
        g.lineTo(x, y)
      g.fillStyle = white
      g.fill()
      g.restore()
    }
  } else if (theme === 'hills') {
    ring(1670, 269, 183, ink)
    for (let i = 0; i < 3; i++) {
      g.beginPath()
      g.moveTo(1000, 700)
      for (const [x, y] of [
        [1250, 451],
        [1365, 414],
        [1500, 275],
        [1585, 347],
        [1814, 126],
        [1883, 237],
        [2060, 279],
        [2060, 732],
      ])
        g.lineTo(x, y + i * 118)
      g.closePath()
      g.fillStyle = ['#c2dacf', '#508980', '#1b565a'][i]
      g.fill()
    }
  } else if (theme === 'marquee') {
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 46; i++)
        for (const y of [22 + j * 30, 650 - j * 30]) ring(22 + i * 44.5, y, 9, ink)
    for (let i = 0; i < 30; i++)
      for (let j = 0; j < 20; j++) {
        const x = i - 15,
          y = j - 10
        if (
          (Math.abs(y) < 2.5 && Math.abs(x) < 11) ||
          (Math.abs(Math.abs(y) - Math.abs(x - 4)) < 1.5 && x >= 4)
        )
          ring(1330 + i * 23, 105 + j * 23, 9, ink)
      }
  } else if (theme === 'type') {
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 23; j++) rect(1348 + i * 232, 418 + j * 10, 205 - ((j * 61) % 48), 4, ink)
    g.textAlign = 'left'
    g.textBaseline = 'alphabetic'
    text('NY', 1322, 354, 401, ink, 668, 'bold', 'Georgia')
  }
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  const x = 96
  text(
    brand,
    x,
    theme === 'marquee' ? 211 : 154,
    brand.length > 12 ? 107 : 124,
    ink,
    1190,
    'bold',
    serif ? 'Georgia' : 'Arial',
  )
  text(
    copy,
    x,
    theme === 'marquee' ? 420 : 429,
    copy.length < 9 ? 255 : 177,
    white,
    1180,
    'bold',
    serif ? 'Georgia' : 'Arial',
  )
  g.restore()
}
