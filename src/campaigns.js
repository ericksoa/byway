import { regionalCampaign, drawRegionalAd } from './regional-ads.js'
import * as T from 'three'
// Only the physical ad site is mapped. These compositions are illustrative.
// The original photographs, mark sources and reuse terms are linked per design.
const catalog = /* sources */ {
  bigmac: {
    id: 'bigmac',
    name: "McDonald's",
    title: 'McD-Big-Mac.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:Big_Mac_hamburger.jpg',
    license: 'CC0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.en',
    author: 'Evan-Amos',
    date: '2011-10-28',
    revision: '2014-09-01T05:29:22Z',
    sha1: '821bb162f836e1f5576498d2812f80f71706b384',
    image: '/campaigns/bigmac.webp',
    logo: '/brands/Q38076.svg',
    logoSource: 'https://commons.wikimedia.org/wiki/File:McDonald%27s_with_slogan_2020.svg',
    caption: "Illustrative McDonald's placement. Byway adapted the photograph for this design.",
  },
  chicken: {
    id: 'chicken',
    name: 'KFC',
    title: 'KFC bucket restaurant.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:KFC_bucket_restaurant.jpg',
    license: 'Public domain',
    licenseUrl: 'https://commons.wikimedia.org/wiki/File:KFC_bucket_restaurant.jpg',
    author: 'Carol M Highsmith',
    date: '2005-07-04',
    revision: '2015-11-15T21:15:20Z',
    sha1: '577b7089dcb3292e66a65d18e70af12ecf6e39fe',
    image: '/campaigns/chicken.webp',
    logo: '/brands/Q524757.svg',
    logoSource: 'https://commons.wikimedia.org/wiki/File:KFC_2026_(wordmark).svg',
    caption: 'Illustrative KFC placement. Byway adapted the photograph for this design.',
  },
  coffee: {
    id: 'coffee',
    name: 'Starbucks',
    title: 'Starbucks Frappuccino (24564745748).jpg',
    source: 'https://commons.wikimedia.org/wiki/File:Starbucks_Frappuccino_(24564745748).jpg',
    license: 'CC BY 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0',
    author: 'Push Doctor',
    date: '2017-10-11',
    revision: '2024-07-26T17:16:16Z',
    sha1: '498b051c04408348204dfde5581f8fa519be66d5',
    image: '/campaigns/coffee.webp',
    logo: '/brands/Q37158.png',
    logoSource: 'https://commons.wikimedia.org/wiki/File:Starbucks_coffee_wordmark.png',
    caption: 'Illustrative Starbucks placement. Byway adapted the photograph for this design.',
  },
  cola: {
    id: 'cola',
    name: 'Coca-Cola',
    title: '15-09-26-RalfR-WLC-0098 - Coca-Cola glass bottle (Germany).jpg',
    source:
      'https://commons.wikimedia.org/wiki/File:15-09-26-RalfR-WLC-0098_-_Coca-Cola_glass_bottle_(Germany).jpg',
    license: 'Public domain',
    licenseUrl:
      'https://commons.wikimedia.org/wiki/File:15-09-26-RalfR-WLC-0098_-_Coca-Cola_glass_bottle_(Germany).jpg',
    author: 'Ralf Roletschek',
    date: '2015-09-26',
    revision: '2015-09-26T23:41:17Z',
    sha1: '22bbd99c6f792cd0d36dcaee28966e62ddda39ac',
    image: '/campaigns/cola.webp',
    logo: '/campaigns/cola-logo.svg',
    logoSource: 'https://commons.wikimedia.org/wiki/File:Coca-Cola_logo.svg',
    caption: 'Illustrative Coca-Cola placement. Byway adapted the photograph for this design.',
  },
  drive: {
    id: 'drive',
    name: 'In-N-Out Burger',
    title: 'In-n-out Burger - 44190431002.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:In-n-out_Burger_-_44190431002.jpg',
    license: 'CC0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.en',
    author: 'Daniel Lobo',
    date: '2018-08-20',
    revision: '2019-02-27T22:50:26Z',
    sha1: 'd5404201c70f4dee1dcc906451005a1e166f11fe',
    image: '/campaigns/drive.webp',
    logo: '/brands/Q1205312.svg',
    logoSource: 'https://commons.wikimedia.org/wiki/File:InNOut_2021_logo.svg',
    caption: 'Illustrative In-N-Out Burger placement. Byway adapted the photograph for this design.',
  },
  fries: {
    id: 'fries',
    name: "McDonald's",
    title: "McDonald's French Fries, Canada, 2026-04-04.jpg",
    source: 'https://commons.wikimedia.org/wiki/File:McDonald%27s_French_Fries,_Canada,_2026-04-04.jpg',
    license: 'Public domain',
    licenseUrl:
      'https://commons.wikimedia.org/wiki/File:McDonald%27s_French_Fries,_Canada,_2026-04-04.jpg',
    author: 'Chris Woodrich',
    date: '2026-04-04',
    revision: '2026-04-04T18:24:07Z',
    sha1: 'c87ef97e7515e5fdf9bb27578323e36ef1b91bf4',
    image: '/campaigns/fries.webp',
    logo: '/brands/Q38076.svg',
    logoSource: 'https://commons.wikimedia.org/wiki/File:McDonald%27s_with_slogan_2020.svg',
    caption: "Illustrative McDonald's placement. Byway adapted the photograph for this design.",
  },
} /* end sources */
const campaigns = ['fries', 'cola', 'drive', 'coffee', 'chicken', 'bigmac']
export function campaignFor(site) {
  const mapped = regionalCampaign(site)
  if (mapped) return mapped
  const key = String(site?.id ?? site)
  const number = key.match(/\d+$/)?.[0]
  const id = number
    ? Number(number)
    : Array.from(key).reduce((s, ch) => (Math.imul(s, 31) + ch.charCodeAt(0)) >>> 0, 0)
  return catalog[campaigns[id % campaigns.length]]
}

const loaded = new Map()
function image(src) {
  if (!loaded.has(src)) {
    const im = new Image()
    im.src = src
    loaded.set(
      src,
      im
        .decode()
        .then(() => im)
        .catch((e) => {
          loaded.delete(src)
          throw e
        }),
    )
  }
  return loaded.get(src)
}

function art(c, id, photo, logo, portrait) {
  const g = c.getContext('2d'),
    w = c.width,
    h = c.height
  const paint = (color, x = 0, y = 0, a = w, b = h) => {
    g.fillStyle = color
    g.fillRect(x, y, a, b)
  }
  const photoAt = (x, y, a, b, contain = false) => {
    const scale = (contain ? Math.min : Math.max)(a / photo.width, b / photo.height)
    const sw = photo.width * scale,
      sh = photo.height * scale
    g.save()
    g.beginPath()
    g.rect(x, y, a, b)
    g.clip()
    g.drawImage(photo, x + (a - sw) * 0.5, y + (b - sh) * 0.5, sw, sh)
    g.restore()
  }
  function mark(x, y, maxW, maxH, white = false) {
    const scale = Math.min(maxW / logo.width, maxH / logo.height)
    const width = logo.width * scale,
      height = logo.height * scale
    g.save()
    if (white) g.filter = 'brightness(0) invert(1)'
    g.drawImage(logo, x - width * 0.5, y - height * 0.5, width, height)
    g.restore()
  }
  function type(label, x, y, maxW, size, color, font = 'Arial') {
    g.fillStyle = color
    g.font = '900 ' + size + 'px ' + font
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(label, x, y, maxW)
  }
  // All coordinates are proportional to the physical panel. Lettering is
  // restricted to the name of the depicted product or its brand.
  g.imageSmoothingQuality = 'high'
  if (id === 'cola') {
    paint('#e40118')
    g.fillStyle = '#fff'
    g.beginPath()
    g.moveTo(0, h * 0.81)
    g.bezierCurveTo(w * 0.41, h * 1.12, w * 0.54, h * 0.52, w, h * 0.64)
    g.bezierCurveTo(w * 0.66, h * 0.53, w * 0.42, h * 1.21, 0, h * 0.86)
    g.fill()
    const size = portrait ? h * 0.75 : h * 1.68
    g.save()
    g.translate(portrait ? w * 0.48 : w * 0.777, portrait ? h * 0.268 : -h * 0.019)
    g.rotate(0.16)
    g.scale(size / 887, size / 887)
    g.translate(-250, 0)
    const bottle = new Path2D(
      'M195 70 L199 45 Q250 34 302 45 L307 70 L301 75 Q318 112 296 115 Q300 218 334 285 L349 331 L359 491 Q348 575 341 624 Q338 654 352 704 Q370 787 338 802 Q250 842 162 802 Q130 787 148 704 Q162 654 159 624 Q152 575 141 491 L151 331 L167 285 Q201 218 204 115 Q185 110 199 75Z',
    )
    g.clip(bottle)
    g.drawImage(photo, 0, 0, 500, 887)
    g.restore()
    mark(
      portrait ? w * 0.5 : w * 0.318,
      portrait ? h * 0.165 : h * 0.435,
      w * (portrait ? 0.85 : 0.554),
      h * 0.61,
      true,
    )
  } else if (id === 'fries' || id === 'bigmac') {
    const fries = id === 'fries'
    paint('#fff')
    if (portrait) photoAt(0, h * 0.3, w, h * 0.69)
    else photoAt(w * 0.48, 0, w * 0.52, h)
    g.fillStyle = '#c80f1e'
    g.beginPath()
    if (portrait) {
      g.moveTo(0, 0)
      g.lineTo(w, 0)
      g.lineTo(w, h * 0.28)
      g.lineTo(0, h * 0.36)
    } else {
      g.moveTo(0, 0)
      g.lineTo(w * 0.57, 0)
      g.lineTo(w * 0.47, h)
      g.lineTo(0, h)
    }
    g.closePath()
    g.fill()
    mark(
      portrait ? w * 0.19 : w * 0.092,
      portrait ? h * 0.163 : h * 0.485,
      w * (portrait ? 0.258 : 0.14),
      h * 0.61,
    )
    type(
      fries ? 'Fries' : 'Big Mac',
      portrait ? w * 0.625 : w * 0.338,
      portrait ? h * 0.161 : h * 0.49,
      w * (portrait ? 0.634 : 0.303),
      h * (portrait ? 0.176 : 0.353),
      '#fff',
    )
  } else if (id === 'coffee') {
    paint('#00623e')
    if (portrait) {
      photoAt(0, h * 0.24, w, h * 0.76)
      mark(w * 0.5, h * 0.117, w * 0.86, h * 0.2, true)
    } else {
      photoAt(w * 0.47, 0, w * 0.53, h)
      mark(w * 0.23, h * 0.36, w * 0.394, h * 0.3, true)
      type('Frappuccino', w * 0.23, h * 0.655, w * 0.39, h * 0.215, '#f7e8b3', 'Georgia')
    }
  } else if (id === 'drive') {
    paint('#fffdf6')
    if (portrait) {
      photoAt(0, h * 0.36, w, h * 0.64)
      mark(w * 0.5, h * 0.178, w * 0.85, h * 0.3)
    } else {
      photoAt(w * 0.4, 0, w * 0.6, h)
      mark(w * 0.2, h * 0.49, w * 0.36, h * 0.84)
    }
    paint('#fdd234', 0, h * 0.921, w, h * 0.034)
    paint('#d92427', 0, h * 0.954, w, h * 0.046)
  } else {
    paint('#fffefa')
    if (portrait) {
      photoAt(0, h * 0.28, w, h * 0.72)
      mark(w * 0.5, h * 0.133, w * 0.64, h * 0.19)
    } else {
      photoAt(w * 0.413, 0, w * 0.587, h)
      mark(w * 0.21, h * 0.49, w * 0.345, h * 0.58)
    }
    for (let i = 0; i < 3; i++)
      paint(
        '#d30c21',
        w * ((portrait ? 0.34 : 0.14) + i * 0.052),
        0,
        w * 0.034,
        h * (portrait ? 0.045 : 0.106),
      )
  }
}

export function campaignTexture(site, changed) {
  const item = campaignFor(site)
  const portrait = !!site?.poster
  const canvas = document.createElement('canvas')
  canvas.width = portrait ? 768 : 2048
  canvas.height = portrait ? 1248 : 672
  const g = canvas.getContext('2d')
  g.fillStyle = '#212321'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.fillStyle = '#fffcf5'
  g.textAlign = 'center'
  g.font = 'bold 188px Arial'
  g.fillText(item.name, canvas.width / 2, canvas.height / 2 + 55, canvas.width * 0.9)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  tex.userData.campaign = item
  if (item.illustrative) {
    drawRegionalAd(canvas, item.id)
    return tex
  }
  let disposed = false
  tex.addEventListener('dispose', () => {
    disposed = true
  })
  tex.userData.ready = Promise.all([image(item.image), image(item.logo)])
    .then(([photo, logo]) => {
      if (disposed) return
      art(canvas, item.id, photo, logo, portrait)
      tex.needsUpdate = true
      if (typeof changed === 'function') changed()
    })
    .catch(() => {})
  return tex
}
