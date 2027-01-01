import * as T from 'three'
import { profiles } from './car.js'
import { regionAt, regionIndex } from './regions.js'
import victoria from './victoria-boundaries.json' with { type: 'json' }
import boundaries from './region-boundaries.json' with { type: 'json' }
import { mexicanPlate, drawMexicanPlate } from './mexican-plates.js'

// Passenger-car references are listed in public/vehicle/plates.html.
// The ID, illustration, and simulated state of issue are local to Byway.
const known = new Set(boundaries.map((row) => row[0]))
const blue = '#102a58'
const inVictoria = regionIndex(victoria, { strict: true })
export function plateRegion(lon, lat) {
  const area = regionAt(lon, lat)
  return area === 'AU' ? inVictoria(lon, lat) || area : area
}
const styles = {
  'US-CA': ['California', '#c32a35', blue, 'dmv.ca.gov', '1AAA111'],
  'US-WA': ['WASHINGTON', '#ba2132', '#133466', 'EVERGREEN STATE', 'AAA1111'],
  'US-OR': ['Oregon', '#0c3764', '#072851', '', '111 AAA'],
  'US-NY': ['NEW YORK', '#0b325f', '#102854', 'EXCELSIOR', 'AAA-1111'],
  'US-NJ': ['New Jersey', '#17191b', '#141613', 'Garden State', 'A11 AAA'],
  'US-TX': ['TEXAS', '#12171a', '#111213', 'The Lone Star State', 'AAA-1111'],
  'US-FL': ['MYFLORIDA.COM', '#07614a', '#075a47', 'SUNSHINE STATE', 'AAA A11', true],
  'US-PA': ['PENNSYLVANIA', '#10284d', '#122e57', '', 'AAA-1111', true],
  'US-VA': ['VIRGINIA', '#173159', '#1b3152', 'VIRGINIA IS FOR LOVERS', 'AAA-1111'],
  'CA-BC': ['Beautiful British Columbia', '#104984', '#073581', '', 'AA1 11A'],
  'CA-ON': ['ONTARIO', '#14356a', '#132e57', 'YOURS TO DISCOVER', 'AAAA 111'],
  GB: ['', '', '#111414', '', 'AA11 AAA'],
  FR: ['', '', '#131616', '', 'AA-111-AA'],
  DE: ['', '', '#121416', '', 'B  AA 1111'],
  ES: ['', '', '#141519', '', '1111 AAA'],
  IT: ['', '', '#16181b', '', 'AA 111 AA'],
  IE: ['', '', '#17171a', '', '242-D-11111'],
  NL: ['', '', '#191914', '', 'AAA-11-A'],
  JP: ['', '', '#0a483d', '', '11-11'],
  neutral: ['BYWAY', '#344959', '#293f4c', 'SCENIC DRIVE', 'BW 1111'],
}
const eu = { FR: 'F', DE: 'D', ES: 'E', IT: 'I', IE: 'IRL', NL: 'NL' }
const european = (id) => id === 'GB' || Object.hasOwn(eu, id)
const yellowRear = new Set(['GB', 'GG', 'HK', 'IM', 'JE', 'KE', 'SG', 'UG'])
const darkField = new Set(['BN', 'LI', 'MO', 'MY'])
const short = new Set(
  'AS AW BB BM BQ BS BZ CA CL CR CU CW DO EC GD GT GU HN HT JM KY MX NI PA PE PH PR SV SX TH TT US VI'.split(
    ' ',
  ),
)
const medium = new Set('AR AU BD BO BR CN CO ID IN LK NP NZ PK PY UY VN ZA'.split(' '))
const northAmericaPairs = new Set(
  'CA-BC CA-MB CA-ON US-CA US-CO US-CT US-DC US-HI US-IA US-ID US-IL US-MA US-MD US-ME US-MN US-MO US-MT US-ND US-NE US-NH US-NJ US-NV US-NY US-OR US-RI US-SD US-TX US-VA US-VT US-WA US-WI US-WY'.split(
    ' ',
  ),
)
// For countries outside the illustrated series only use approximate
// proportions, contrast and a fictional BW identifier. Never invent a
// state name, national badge, diplomatic mark or issuing authority.
function genericPlate(region, seed, hero) {
  const area = country(region)
  const northAmerica = area === 'US' || area === 'CA'
  const [width, height] = short.has(area)
    ? [0.305, 0.152]
    : medium.has(area)
      ? [0.39, 0.132]
      : [0.51, 0.115]
  return {
    id: region,
    plain: true,
    width,
    height,
    letters: darkField.has(area) ? '#f7f8f3' : '#16191c',
    front: northAmerica ? northAmericaPairs.has(region) : !['PR', 'GU', 'VI'].includes(area),
    serial: hero ? 'BYWAY' : 'BW ' + String(mix(seed) % 100000).padStart(5, '0'),
  }
}
const lettersByRegion = {
  ES: 'BCDFGHJKLMNPRSTVWXYZ',
  NL: 'GHJKLNPRSTXZ',
  IT: 'ABCDEFGHJKLMNPRSTVWXYZ',
  FR: 'ABCDEFGHJKLMNPRSTVWXYZ',
}

const country = (region) => (region.startsWith('GB-') ? 'GB' : region.slice(0, 2))
function mix(n) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return (n ^ (n >>> 16)) >>> 0
}
export function plateDesign(region = '', seed = 0, hero = false) {
  if (typeof region !== 'string') region = ''
  if (region === 'AU-VIC') {
    const letter = 'ABCDEFGHJKLMNPRSTUVWXYZ'
    const pick = (n, alphabet) => alphabet[mix(seed + n) % alphabet.length]
    const serial =
      '2' +
      pick(1, letter) +
      pick(2, letter) +
      '-' +
      pick(3, '123456789') +
      pick(4, letter) +
      pick(5, letter)
    return {
      id: region,
      serial,
      width: 0.372,
      height: 0.134,
      front: true,
      letters: '#122d63',
      footer: 'VICTORIA - THE EDUCATION STATE',
    }
  }
  if (known.has(region) && (region === 'MX' || region.startsWith('MX-')))
    return mexicanPlate(region, mix(seed + 1))
  const id = Object.hasOwn(styles, region)
    ? region
    : Object.hasOwn(styles, country(region))
      ? country(region)
      : 'neutral'
  if (id === 'neutral' && known.has(region)) return genericPlate(region, seed, hero)
  const [title, ink, letters, footer, format, rearOnly] = styles[id]
  let random = mix(seed + 1)
  const serial =
    hero && id !== 'JP' && !european(id)
      ? 'BYWAY'
      : format.replace(/[A1]/g, (c, index) => {
          random = mix(random + 11)
          const alphabet =
            c === 'A'
              ? id === 'NL' && index === 0
                ? 'GHJKNPRSXZ'
                : lettersByRegion[id] || 'ABCDEFGHJKLMNPRSTUVWXYZ'
              : '1234567890'
          return alphabet[random % alphabet.length]
        })
  const [width, height] = european(id) ? [0.52, 0.11] : id === 'JP' ? [0.33, 0.165] : [0.305, 0.152]
  return { id, title, ink, letters, footer, serial, width, height, front: id !== 'neutral' && !rearOnly }
}

// Fronts face -Z. Use the fitted bumper extents, not the car's bounding
// box, which also contains mirrors, diffusers and wheel-arch geometry.
export function plateMounts(kind, design, hero = false) {
  const shape = profiles[kind]
  const trim = kind === 'crossover' ? 0.16 : kind === 'sedan' ? 0.026 : 0
  const mount = (z, axle) => z + (shape.length - 1) * axle - trim * (z - 1.84)
  const back = hero ? 1.973 * 0.935 : mount(2.206, 1.38)
  const nose = hero ? 2.425 * 0.935 : mount(2.284, 1.36)
  const list = [[hero ? 0.478 * 0.935 - 0.012 : 0.614, back]]
  if (design.front) list.push([hero ? 0.4 * 0.935 - 0.012 : 0.461, -nose])
  return list
}

const cellW = 256,
  cellH = 128,
  columns = 8
function draw(g, x, y, design, front) {
  const { id: region, title, ink, letters, footer, serial } = design
  g.save()
  g.translate(x, y)
  g.fillStyle = '#182129'
  g.fillRect(0, 0, cellW, cellH)
  g.scale(0.5, 0.5)
  const field = g.createLinearGradient(0, 0, 0, 256)
  field.addColorStop(0, region === 'US-NJ' ? '#fae184' : region === 'US-OR' ? '#b4daf2' : '#fffef7')
  field.addColorStop(1, region === 'US-NJ' ? '#fffbec' : '#e9ebea')
  g.fillStyle =
    region === 'NL' || region === 'CO' || region === 'IL' || (yellowRear.has(region) && !front)
      ? '#ffd52b'
      : darkField.has(region)
        ? '#121617'
        : field
  g.beginPath()
  g.roundRect(7, 8, 498, 240, 17)
  g.fill()
  const text = (str, px, py, size, width, color, style = 'bold', font = 'Arial') => {
    g.font = style + ' ' + size + 'px ' + font
    g.fillStyle = color
    g.textAlign = 'center'
    g.fillText(str, px, py, width)
  }
  if (region === 'AU-VIC') {
    g.strokeStyle = letters
    g.lineWidth = 7
    g.stroke()
    // Tall dies, separated by the triangular state device.
    g.beginPath()
    g.moveTo(215, 10)
    g.lineTo(297, 10)
    g.lineTo(256, 131)
    g.closePath()
    g.fillStyle = letters
    g.fill()
    text('VIC', 256, 77, 39, 54, '#fff')
    for (let i = 0; i < 6; i++)
      text(serial[i + (i >= 3 ? 1 : 0)], 53 + 64 * i + (i >= 3 ? 86 : 0), 189, 194, 47, letters)
    text(footer, 256, 234, 36, 446, letters)
    for (const u of [112, 400]) {
      g.fillStyle = '#afb1ac'
      g.beginPath()
      g.ellipse(u, 28, 11, 15, 0, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = blue
      g.fillRect(u - 5, 26, 10, 4)
    }
    g.restore()
    return
  }
  if (design.mexico) drawMexicanPlate(g, text, design, front)
  else if (design.plain) {
    text(serial, 256, 201, design.width > 0.43 ? 202 : 154, 425, letters, 'bold', 'monospace')
  } else if (european(region)) {
    if (region !== 'GB') {
      g.fillStyle = '#093b89'
      g.fillRect(7, 8, 48, 240)
      if (region === 'FR' || region === 'IT') g.fillRect(457, 8, 48, 240)
      g.fillStyle = '#f5dd62'
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6
        g.fillRect(29 + 15 * Math.cos(a), 65 + 34 * Math.sin(a), 4, 8)
      }
      text(eu[region], 31, 205, 75, 31, '#fff')
      if (region === 'FR') text('75', 481, 212, 79, 34, '#fff')
      if (region === 'IT') {
        g.beginPath()
        g.ellipse(481, 62, 14, 29, 0, 0, 2 * Math.PI)
        g.fillStyle = '#edd748'
        g.fill()
      }
      if (region === 'IE') text('BAILE ÁTHA CLIATH', 279, 48, 40, 198, letters)
    }
    const single = region !== 'GB' && region !== 'FR' && region !== 'IT'
    text(
      serial,
      single ? 279 : 256,
      region === 'IE' ? 218 : 208,
      region === 'IE' ? 178 : 210,
      region === 'GB' ? 457 : single ? 417 : 378,
      letters,
    )
  } else if (region === 'JP') {
    text('品川  ３３０', 256, 72, 58, 270, letters, 'bold', 'sans-serif')
    text('さ', 65, 180, 55, 54, letters, 'bold', 'sans-serif')
    text(serial, 295, 211, 149, 364, letters)
  } else {
    if (['US-OR', 'US-WA', 'US-NY', 'CA-BC'].includes(region)) {
      g.fillStyle = region === 'US-OR' ? '#a3b3b4' : '#bfd0de'
      g.beginPath()
      g.moveTo(18, 167)
      for (const [a, b] of [
        [70, 142],
        [172, 75],
        [216, 102],
        [278, 59],
        [307, 80],
        [325, 75],
        [439, 149],
        [490, 168],
      ])
        g.lineTo(a, b)
      g.lineTo(490, 204)
      g.lineTo(18, 204)
      g.fill()
      if (region === 'US-OR') {
        g.fillStyle = '#1b542d'
        for (let i = 0; i < 5; i++) {
          g.beginPath()
          g.moveTo(256, 62 + i * 21)
          g.lineTo(245 - i * 5, 109 + i * 21)
          g.lineTo(267 + i * 5, 109 + i * 21)
          g.fill()
        }
        g.fillRect(252, 157, 8, 48)
      }
    } else if (region === 'US-FL') {
      g.fillStyle = '#ef972b'
      for (const [a, b] of [
        [240, 134],
        [269, 146],
      ]) {
        g.beginPath()
        g.arc(a, b, 24, 0, 2 * Math.PI)
        g.fill()
      }
      g.fillStyle = '#166842'
      g.fillRect(250, 93, 9, 27)
    } else if (region === 'US-PA') {
      g.fillStyle = '#12376f'
      g.fillRect(10, 8, 492, 50)
      g.fillStyle = '#f2b742'
      g.fillRect(12, 213, 488, 34)
    }
    const script = region === 'US-CA'
    text(
      title,
      256,
      script ? 63 : 53,
      script ? 66 : 42,
      325,
      region === 'US-PA' ? '#fff' : ink,
      script ? 'italic bold' : 'bold',
      script ? 'Georgia' : 'Arial',
    )
    if (script && !front) {
      g.fillStyle = '#296799'
      g.fillRect(28, 23, 49, 25)
      g.fillStyle = '#df9a27'
      g.fillRect(438, 23, 46, 25)
    }
    text(serial, 256, 193, 146, 444, letters, 'bold', 'monospace')
    if (footer) text(footer, 256, 233, 25, 310, letters)
  }
  for (const dx of [94, 418])
    for (const dy of [28, 229]) {
      g.beginPath()
      g.arc(dx, dy, 6, 0, Math.PI * 2)
      g.fillStyle = '#545758'
      g.fill()
    }
  g.restore()
}

function sheet(capacity) {
  const rows = Math.ceil(capacity / columns)
  const canvas = document.createElement('canvas')
  canvas.width = columns * cellW
  canvas.height = rows * cellH
  const ctx = canvas.getContext('2d')
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const used = new Map()
  function slot(design, front) {
    const side = front && (design.mexico || design.id === 'US-CA' || yellowRear.has(design.id))
    const key = design.id + '/' + design.serial + '/' + side
    let index = used.get(key)
    if (index !== undefined) {
      used.delete(key)
      used.set(key, index)
      return index
    }
    if (used.size === rows * columns) {
      const oldest = used.keys().next().value
      index = used.get(oldest)
      used.delete(oldest)
    } else index = used.size
    used.set(key, index)
    draw(ctx, (index % columns) * cellW, Math.floor(index / columns) * cellH, design, side)
    map.needsUpdate = true
    return index
  }
  return { map, slot, rows }
}

export function createPlates(track) {
  const [lon, lat] = track.point(0)
  const salt = mix(Math.round(lon * 10000) + Math.imul(Math.round(lat * 10000), 101))
  const regions = new Map()
  function area(station) {
    // Never round a curb or vehicle origin onto the far side of a border.
    const d = Math.max(0, Math.min(track.distance, station))
    if (regions.size >= 1024 && !regions.has(d)) regions.delete(regions.keys().next().value)
    if (!regions.has(d)) regions.set(d, plateRegion(...track.point(d)))
    return regions.get(d)
  }
  function vehicle(car, parked, hero) {
    const key = parked ? Math.round(car.d * 2 + car.side) : car.id
    const at = parked ? car.d : (car.originStation ?? (car.id < 5 ? 0 : car.station))
    return plateDesign(area(at), mix(key ^ salt ^ (parked ? 811 : 0)), hero)
  }
  function batch(limit, parked = false) {
    if (typeof document === 'undefined') return
    const atlas = sheet(limit * 2)
    const material = new T.MeshStandardMaterial({
      name: 'Regional plates',
      map: atlas.map,
      emissiveMap: atlas.map,
      emissive: 0xfff1d4,
      emissiveIntensity: 0.085,
      roughness: 0.39,
      metalness: 0.07,
    })
    if (!parked)
      material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'attribute float coverage;varying float amount;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\namount=coverage;',
          )
        shader.fragmentShader =
          'varying float amount;\n' +
          shader.fragmentShader.replace(
            '#include <alphatest_fragment>',
            '#include <alphatest_fragment>\nif(amount<.999&&amount<fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;',
          )
      }
    const geom = new T.BufferGeometry()
    const attr = (name, n) => {
      const a = new T.BufferAttribute(new Float32Array(limit * 12 * n), n).setUsage(T.DynamicDrawUsage)
      geom.setAttribute(name, a)
      return a
    }
    const positions = attr('position', 3),
      normal = attr('normal', 3),
      uv = attr('uv', 2),
      alpha = attr('coverage', 1)
    const mesh = new T.Mesh(geom, material)
    mesh.name = 'Regional plates'
    mesh.frustumCulled = false
    mesh.visible = false
    const up = new T.Vector3(),
      p = new T.Vector3()
    const order = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ]
    let i = 0
    function add(car, pose, hero = false) {
      const design = vehicle(car, parked, hero)
      for (const [y, z] of plateMounts(car.kind, design, hero)) {
        const s = Math.sign(z),
          slot = atlas.slot(design, s < 0)
        up.set(0, 0, s).transformDirection(pose)
        for (const [a, b] of order) {
          p.set((a - 0.5) * s * design.width, y + (b - 0.5) * design.height, z).applyMatrix4(pose)
          positions.setXYZ(i, p.x, p.y, p.z)
          normal.setXYZ(i, up.x, up.y, up.z)
          uv.setXY(
            i,
            ((slot % columns) + 0.01 + a * 0.98) / columns,
            1 - (Math.floor(slot / columns) + 0.01 + (1 - b) * 0.98) / atlas.rows,
          )
          alpha.setX(i++, car.opacity ?? 1)
        }
      }
    }
    function flush(night = 0) {
      if (i > limit * 12) throw Error('Plate buffer capacity exceeded')
      material.emissiveIntensity = 0.085 + (parked ? 0.015 : 0.28) * night
      geom.setDrawRange(0, i)
      mesh.visible = i > 0
      for (const attr of Object.values(geom.attributes)) {
        if (parked) attr.count = i // Prevent stale plates in the next scene export.
        attr.needsUpdate = true
      }
      if (parked) geom.boundingBox = null
      i = 0
    }
    return {
      mesh,
      add,
      flush,
      dispose() {
        geom.dispose()
        material.dispose()
        atlas.map.dispose()
        mesh.removeFromParent()
      },
    }
  }
  async function output(texture, frames) {
    const cars = new Map()
    for (const frame of frames)
      for (const car of frame.cars) if (!cars.has(car.id)) cars.set(car.id, car)
    if (!cars.size) return {}
    const atlas = sheet(cars.size * 2)
    const slots = {}
    for (const [id, car] of cars) {
      const hero = id === 0
      const design = vehicle(car, false, hero)
      slots[id] = plateMounts(car.kind, design, hero).map(([y, z]) => [
        y,
        z,
        design.width,
        design.height,
        atlas.slot(design, z < 0),
      ])
    }
    try {
      const torino = frames.some((f) => f.cars.some((c) => c.torino))
      return { map: await texture(atlas.map), rows: atlas.rows, slots, ...(torino ? { torino } : {}) }
    } finally {
      atlas.map.dispose()
    }
  }
  return { batch, export: output }
}
