// Field views are matched to OSM ways and travel direction. No kilometer
// offsets are stored: the same site moves on a different origin or detour.
import { routeMarker, drawMarker } from './route-shields.js'

const commons = 'https://commons.wikimedia.org/wiki/File:'
const references = {
  marin: commons + 'Ca-1_N_and_US_101_N_just_before_the_Ca-1_exits_the_US_101.JPG',
  leggett: commons + 'Exit_to_Fort_Bragg_Leggett_Drive_Thru_Tree_Rd_-_November_2022_-_Sarah_Stierch.jpg',
  alton: commons + 'US_101_Alton.jpg',
}
const osm = (kind, id) => 'https://www.openstreetmap.org/' + kind + '/' + id

function endAt(row, track, x, y) {
  const [u, v] = track.point(row.until)
  return Math.hypot((u - x) * 86000, (v - y) * 111320) < 1.5
}
export function redwoodBoards(boards, roads, track, localize) {
  if (!track?.point) return
  for (const row of roads) {
    if (row.id === 129230851 && row.dir === 'forward' && endAt(row, track, -122.5111488, 37.8764078)) {
      const guide = boards.find(
        (b) =>
          b.evidence === 'exit-direction' &&
          b.exit === '445B' &&
          Math.abs(b.junctionAt - row.until) < 1 &&
          b.sources?.includes(osm('way', 28971053)),
      )
      if (!guide || guide.gantryId) continue
      guide.redwood = 'mill-valley'
      guide.evidence = 'redwood-photo'
      guide.sources = [references.marin, ...guide.sources]
    }
    // CA 1 leaves the west side of the road at Leggett. The photographed
    // right arrow faces southbound traffic. From the northbound approach
    // the same road is on the left. Preserve the roadside mount on the right.
    if (row.id === 557162814 && row.dir === 'backward' && endAt(row, track, -123.713596, 39.8681404)) {
      if (
        row.until - row.at < 52 ||
        boards.some((b) => b.type === 'exit' && Math.abs(b.at - row.until) < 95)
      )
        continue
      const at = row.until - 51
      boards.push(
        localize({
          type: 'exit',
          redwood: 'leggett',
          evidence: 'redwood-photo',
          at,
          junctionAt: row.until,
          side: 'left',
          sideSource: 'mapped-branch',
          ref: 'CA-1',
          dest: 'Fort Bragg;Leggett;Drive Thru Tree Rd',
          point: track.point(at),
          sources: [references.leggett, osm('node', 86990744), osm('way', 10308204)],
        }),
      )
    }
    // Adbar's photo identifies the northbound confirmation board past SR 36.
    // Only the 3-mile Fortuna line can be checked with confidence. A newer
    // mapped inventory takes priority. Never fill the other two numbers.
    if (row.id === 750927060 && row.dir === 'forward' && endAt(row, track, -124.1460438, 40.5531302)) {
      const at = row.until - 68
      if (
        at <= row.at ||
        boards.some((b) => Math.abs(b.at - at) < (b.type === 'distanceBoard' ? 500 : 125))
      )
        continue
      boards.push(
        localize({
          at,
          type: 'distanceBoard',
          evidence: 'redwood-photo',
          point: track.point(at),
          lines: [{ name: 'Fortuna', value: 3, unit: 'mi' }],
          sources: [references.alton, osm('way', 750927060)],
        }),
      )
    }
  }
}
export function redwoodAssembly(p, s, portal, panel, pole) {
  if (s.redwood === 'leggett') {
    const x = p.half + 3.52
    for (const post of [-1, 1]) pole(p, x + 1.19 * post, 3.22, 0.108)
    panel(p, s, x, 2.92, 4.31, 2.38)
    return
  }
  const span = Math.max(16, 2 * p.half + 2.6)
  portal(p, 0, span, 7.17)
  const offset = Math.max(0, p.half - 7.2)
  panel(
    p,
    {
      ...s,
      id: 'us101-marin',
      redwood: 'through',
      exit: undefined,
      side: undefined,
      ref: 'US-101',
      dest: 'San Rafael;Eureka',
      taken: undefined,
    },
    offset - 3.68,
    7.35,
    5.95,
    2.45,
  )
  panel(p, s, offset + 3.32, 7.35, 7.44, 2.45)
}

export function redwoodFace(kind, panel, arrow) {
  const white = '#fffdf1',
    green = '#006048'
  const [w, h] = kind === 'through' ? [976, 400] : kind === 'mill-valley' ? [1216, 400] : [954, 528]
  const { g, text, finish } = panel(w, h, green)
  const shield = (ref, x, y, n) => drawMarker(g, routeMarker(ref, { region: 'US-CA' }), x, y, n)
  if (kind === 'through') {
    shield('US-101', 179, 200, 152)
    text('San Rafael', 618, 137, 94, 599)
    text('Eureka', 618, 265, 94, 528)
  } else if (kind === 'mill-valley') {
    text('Mill Valley', 420, 137, 95, 662)
    text('Stinson Beach', 420, 265, 95, 728)
    shield('CA-1', 930, 200, 159)
    g.save()
    g.translate(1096, 200)
    g.rotate(-Math.PI / 12)
    arrow(g, 0, 0, 128, 'right')
    g.restore()
  } else {
    shield('CA-1', 173, 101, 127)
    g.letterSpacing = '8px'
    text('Fort Bragg', 312, 99, 86, 535, white, 'left')
    for (const [i, name] of ['Leggett', 'Drive Thru', 'Tree Rd'].entries())
      text(name, 100, 222 + 100 * i, 82, 529, white, 'left')
    g.fillStyle = white
    g.fill(new Path2D('M 545 220 L 603 180 L 598 207 L 638 207 L 638 233 L 598 233 L 603 260 Z'))
  }
  return finish()
}
