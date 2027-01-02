// Paired signs span US 30. Position from the two USGS truss cross-sections,
// panel proportions and directions from the four views in the field study.
import { routeMarker, drawMarker } from './route-shields.js'

const commons = 'https://commons.wikimedia.org/wiki/File:'
const references = {
  turnpike:
    '2015-12-14_11_19_25_View_west_along_the_non-freeway_portion_of_Interstate_70_and_east_along_U.S._Route_30_in_Breezewood,_Pennsylvania.jpg',
  through: 'I-70_EB-US_30_WB_past_PA_TPK.jpeg',
  straight: 'Breezewood_2019.jpg',
  left: '2015-12-14_11_19_59_View_east_along_the_non-freeway_portion_of_Interstate_70_and_west_along_U.S._Route_30_in_Breezewood,_Pennsylvania.jpg',
}
const sites = [
  { way: 45574575, east: -120, forward: 'left', reverse: 'straight', height: 8.42, span: 29 },
  { way: 49582361, east: 96, forward: 'through', reverse: 'turnpike', height: 7.87, span: 28 },
]
const legends = {
  straight: ['US-30 East;I-70 West', undefined],
  turnpike: ['US-30 East;I-70 West;I-76', 'Pittsburgh;Harrisburg'],
  through: ['I-70 East;US-30 West', 'Washington D.C.;Baltimore;Everett'],
  left: ['I-70 East;US-30 West', 'Washington D.C.;Baltimore;Everett'],
}

// Locate each cross-section along the actual travel direction. A clipped
// custom trip ending short of the gantry must not inherit its sign.
export function breezewoodBoards(boards, roads, track, localize) {
  if (!track?.point) return
  for (const row of roads) {
    if (row.id !== 45574575 && row.id !== 49582361) continue
    const site = sites.find((s) => s.way === row.id)
    const [a, lat] = track.point(row.at),
      [b] = track.point(row.until)
    if (Math.abs(lat - 39.9995) > 0.0004 || a === b) continue
    const x = -78.237 + site.east / 85276
    const t = (x - a) / (b - a)
    if (t < 0 || t > 1) continue
    const at = row.at + (row.until - row.at) * t
    const front = b < a ? site.forward : site.reverse
    const [ref, dest] = legends[front]
    const match = boards.find(
      (q) =>
        q.evidence === 'exit-direction' &&
        q.junctionAt >= at &&
        q.junctionAt - at < 155 &&
        q.sources?.some((url) =>
          url.endsWith('/' + (front === 'turnpike' ? 19409080 : front === 'left' ? 643584393 : 0)),
        ),
    )
    if (match) boards.splice(boards.indexOf(match), 1)
    // An estimated reassurance assembly immediately against the truss
    // would repeat the route shields on the photographed guide.
    for (let i = boards.length - 1; i >= 0; i--) {
      const q = boards[i]
      if (q.evidence === 'route-ref' && Math.abs(at - q.at) < 85) boards.splice(i, 1)
    }
    boards.push(
      localize({
        type: 'exit',
        at,
        ref,
        dest,
        point: track.point(at),
        taken: match?.taken,
        junctionAt: match?.junctionAt,
        evidence: 'photo-guide',
        breezewood: front,
        sources: [commons + references[front], 'https://www.openstreetmap.org/way/' + site.way],
      }),
    )
  }
}

// Both faces attach to one truss. Offset the far panels from the front
// planes by the truss depth, then turn them to face approaching traffic.
export function breezewoodPortal(p, sign, portal, panel) {
  const key = sign.breezewood
  const site = sites.find((s) => s.forward === key || s.reverse === key)
  const opposite = site.forward === key ? site.reverse : site.forward
  portal(p, 0, Math.max(site.span, 2 * p.half + 2.5), site.height)
  for (const rear of [false, true]) {
    const shape = rear ? opposite : key
    const support = rear
      ? { ...p, x: p.x + 1.29 * p.dz, z: p.z - 1.29 * p.dx, dir: p.dir + Math.PI, dx: -p.dx, dz: -p.dz }
      : p
    const add = (kind, x, w, h, y) =>
      panel(support, { ...sign, breezewood: kind, id: 'pa30-' + shape + '-' + kind, rear }, x, y, w, h)
    if (shape === 'turnpike') add(shape, 6.52, 8.54, 4.13, 7.73)
    else if (shape === 'straight') add(shape, 4.23, 3.45, 3.28, 7.82)
    else {
      add(shape, 4.32, 6.37, shape === 'left' ? 4.44 : 3.98, site.height)
      add('everett', 9.68, 3.42, 3.18, site.height - (shape === 'left' ? 0.63 : 0.4))
    }
  }
}

export function breezewoodFace(kind, panel, arrow) {
  const tall = kind === 'left',
    evergreen = '#006247',
    white = '#fffef7'
  const [w, h] = {
    turnpike: [1250, 605],
    straight: [550, 523],
    through: [965, 603],
    left: [965, 673],
    everett: [520, 484],
  }[kind]
  const { g, text, finish } = panel(w, h, evergreen)
  const shield = (ref, x, y, size) => drawMarker(g, routeMarker(ref), x, y, size)
  function shape(d, color = white) {
    g.fillStyle = color
    g.fill(new Path2D(d))
  }
  if (kind === 'turnpike') {
    text('EAST', 127, 86, 67, 208)
    shield('US-30', 127, 224, 162)
    shape(
      'M291 516 V172 H251 L317 62 382 172 H341 V235 Q377 163 482 158 V119 L594 184 482 249 V210 Q341 211 341 390 V516 Z',
    )
    text('WEST', 724, 86, 62, 212)
    text('TOLL', 954, 86, 62, 184)
    text('TO', 1142, 86, 62, 135)
    shield('I-70', 724, 213, 164)
    shield('I-76', 1140, 213, 164)
    g.strokeStyle = white
    g.lineWidth = 6
    g.stroke(new Path2D('M873 137H1015V220L995 289H893L873 220Z'))
    for (const [i, label] of ['PENNA', 'TURN', 'PIKE'].entries())
      text(label, 944, 162 + i * 48, i ? 44 : 27, 115)
    text('Pittsburgh', 892, 382, 94, 646)
    text('Harrisburg', 892, 506, 94, 646)
  } else if (kind === 'straight') {
    text('EAST', 144, 70, 60, 205)
    text('WEST', 408, 70, 60, 205)
    shield('US-30', 144, 221, 176)
    shield('I-70', 407, 221, 176)
    arrow(g, 275, 412, 173, 'down')
  } else if (kind === 'everett') {
    shield('US-30', 123, 118, 142)
    text('WEST', 337, 98, 71, 218)
    text('Everett', 260, 254, 105, 450)
    arrow(g, 259, 389, 157, 'down')
  } else {
    shield('I-70', 375, 117, 151)
    text('EAST', 573, 91, 68, 194)
    text('Washington D. C.', w / 2, 265, 97, 873)
    text('Baltimore', w / 2, 388, 97, 720)
    for (const x of [206, 757]) {
      if (!tall) arrow(g, x, 506, 157, 'down')
      else {
        g.save()
        g.translate(x, 494)
        shape('M-80 0 L-7 -43 V-16 H62 V36 H33 V13 H-7 V41 Z')
        g.restore()
      }
    }
    if (tall) {
      g.fillStyle = '#ffbe26'
      g.fillRect(8, h - 118, w - 16, 107)
      text('NEXT  LEFT', w / 2, h - 62, 69, 490, '#171b17')
    }
  }
  return finish()
}
