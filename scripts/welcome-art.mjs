// Original small, monochrome paper silhouettes. Both players tint the
// same cutouts. Run with Node from the project root after updating flags.
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import index from '../public/flags/index.json' with { type: 'json' }
const dir = 'public/flags/art'
mkdirSync(dir, { recursive: true })
function save(name, paths) {
  writeFileSync(
    dir + '/' + name + '.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="-50 -50 100 100"><path fill="#fff" fill-rule="evenodd" d="' +
      paths +
      '"/></svg>\n',
  )
}
function radial(n, fn, ox = 0, oy = 0) {
  return Array.from({ length: n }, (_, i) => {
    const angle = (2 * Math.PI * i) / n
    return fn(
      (x, y) =>
        [ox + x * Math.cos(angle) - y * Math.sin(angle), oy + x * Math.sin(angle) + y * Math.cos(angle)]
          .map((v) => +v.toFixed(2))
          .join(' '),
      i,
    )
  }).join('')
}
function flower(n, r, small, ox = 0, oy = 0) {
  return radial(
    n,
    (f) =>
      'M' +
      f(0, -small) +
      'Q' +
      f(r * 0.57, -r * 0.97) +
      ' ' +
      f(0, -r) +
      'Q' +
      f(-r * 0.57, -r * 0.97) +
      ' ' +
      f(0, -small) +
      'Z',
    ox,
    oy,
  )
}
const diamond = (x, y, r) =>
  'M' + x + ' ' + (y - r) + 'l' + r + ' ' + r + ' -' + r + ' ' + r + ' -' + r + ' -' + r + 'Z'
function star(points, outer, inner, x = 0, y = 0) {
  return 'M' + radial(2 * points, (f, i) => f(0, i % 2 ? -inner : -outer) + ' ', x, y) + 'Z'
}
const lace =
  'M-46 -45H46V27Q41 42 31 36Q24 48 15 40Q0 55 -15 40Q-24 48 -31 36Q-41 42 -46 27Z M-44 -41H44V-39H-44Z' +
  Array.from({ length: 9 }, (_, i) => diamond((i - 4) * 9, -33, 2.5)).join('') +
  [-1, 1]
    .map(
      (s) =>
        diamond(s * 36, 0, 6) +
        diamond(s * 36, -17, 5) +
        diamond(s * 36, 17, 5) +
        diamond(s * 25, 28, 5) +
        diamond(s * 13, 34, 4),
    )
    .join('') +
  diamond(0, 39, 3)
save(
  'papel',
  lace +
    flower(8, 29, 6, 0, 2) +
    diamond(0, 2, 4.5) +
    radial(8, (f) => 'M' + f(8, -24) + 'L' + f(11, -22) + ' ' + f(8, -18) + ' ' + f(5, -21) + 'Z', 0, 2),
)
save('sol', lace + star(12, 29, 16, 0, 2) + star(12, 12, 10, 0, 2) + diamond(0, 2, 6))
save('pennant', 'M-45 -45H45L0 47Z M-39 -40H39V-37H-39Z M-16 -24H16L0 11Z M-11 -21H11L0 3Z')
save('star', star(5, 48, 21) + star(5, 31, 14) + star(5, 22, 10))
save('glint', 'M0 -48 Q4 -5 37 0Q4 5 0 48Q-4 5 -37 0Q-4 -5 0 -48')
save(
  'maple',
  'M0 -47L9 -28L17 -33L13 -7L29 -23L31 -16L46 -20L42 -5L48 -3L25 16L28 24L2 21L2 44H-2V21L-28 24L-25 16L-48 -3L-42 -5L-46 -20L-31 -16L-29 -23L-13 -7L-17 -33L-9 -28Z M-1 15L0 -27L1 15Z M-4 11L-27 -6L-4 7Z M4 11L27 -6L4 7Z',
)
save(
  'sakura',
  radial(
    5,
    (f) =>
      'M' +
      f(0, -5) +
      'Q' +
      f(31, -37) +
      ' ' +
      f(6, -47) +
      'L' +
      f(0, -38) +
      ' ' +
      f(-6, -47) +
      'Q' +
      f(-31, -37) +
      ' ' +
      f(0, -5) +
      'ZM' +
      f(0, -10) +
      'L' +
      f(2.5, -23) +
      ' ' +
      f(-2.5, -23) +
      'Z',
  ),
)
save(
  'poppy',
  'M-44 -31Q-18 -24 -13 -34Q7 -23 20 -34Q33 -28 44 -37C41 -6 27 13 3 17L3 38H-2L-3 17C-30 13 -36 -7 -44 -31ZM-23 -20Q-21 -2 -4 10Q-16 -5 -17 -19ZM18 -20Q19 -8 5 12Q21 0 24 -20ZM7 37Q11 19 33 18Q26 33 7 37ZM-6 33Q-8 20 -28 19Q-23 30 -6 33Z',
)
save(
  'tulip',
  'M-31 -42L-12 -27L0 -44L12 -27L31 -42Q36 6 3 10V43H-3V10Q-36 6 -31 -42ZM-20 -26Q-20 -7 -4 2L-14 -22ZM20 -26Q20 -7 4 2L14 -22ZM7 41Q7 16 39 7Q29 36 7 41ZM-7 41Q-7 16 -39 7Q-29 36 -7 41Z',
)
save(
  'fir',
  'M0 -49L23 -16L13 -18L31 6L19 4L40 31L5 27V45H-5V27L-40 31L-19 4L-31 6L-13 -18L-23 -16ZM-2 20L0 -31L2 20ZM-7 11L-21 17L-6 16ZM7 11L21 17L6 16ZM-6 -6L-15 -1L-6 -2ZM6 -6L15 -1L6 -2Z',
)
save(
  'shamrock',
  'M-2 4C-71 30 -51 -11 -38 -10C-41 -27 -21 -27 -7 -7C-37 -49 -4 -52 0 -38C10 -56 37 -40 7 -7C24 -32 45 -23 38 -10C53 -6 60 30 3 4Q3 31 20 35L15 41Q-2 33 -2 4Z',
)
save(
  'tile',
  'M0 -48L14 -33H33V-14L48 0L33 14V33H14L0 48L-14 33H-33V14L-48 0L-33 -14V-33H-14Z' +
    star(8, 37, 19) +
    star(8, 21, 12) +
    diamond(0, 0, 7),
)
save('marigold', star(16, 47, 38) + flower(12, 35, 14) + star(10, 10, 7))
save(
  'kite',
  'M0 -47L38 -13L2 35L1 -10L30 -12L1 -14ZM-2 -47L-40 -13L-4 35L-3 -10L-32 -12L-3 -14ZM0 39L10 34V46L0 41L-10 46V34Z',
)
save(
  'wattle',
  radial(
    8,
    (f) =>
      'M' + f(0, -12) + 'Q' + f(15, -41) + ' ' + f(0, -47) + 'Q' + f(-15, -41) + ' ' + f(0, -12) + 'Z',
  ) + star(10, 10, 8),
)
save(
  'fern',
  'M-2 47Q-5 -5 15 -47Q0 -3 2 47Z' +
    Array.from({ length: 6 }, (_, i) => {
      const x = i * i * 0.48,
        y = 37 - i * 13,
        r = 30 - i * 2
      return (
        'M' +
        (x + 4) +
        ' ' +
        y +
        'q3 -13 ' +
        r +
        ' -18q-4 13 -' +
        r +
        ' 18ZM' +
        (x - 6) +
        ' ' +
        y +
        'q-2 -14 -' +
        r +
        ' -20q5 13 ' +
        r +
        ' 20Z'
      )
    }).join(''),
)
// Derive accents from the actual local artwork, keeping distinct major
// colors and ignoring transparent outlines and isolated details.
const { data, info } = await sharp('public/flags/atlas.webp')
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true })
const palettes = {}
for (const [i, code] of index.codes.entries()) {
  const counts = new Map()
  for (let y = 0; y < index.height; y += 2)
    for (let x = 0; x < index.width; x += 2) {
      const k =
        ((Math.floor(i / index.columns) * index.height + y) * info.width +
          (i % index.columns) * index.width +
          x) *
        4
      if (data[k + 3] < 220) continue
      const rgb = data.readUIntBE(k, 3)
      counts.set(rgb, (counts.get(rgb) || 0) + 1)
    }
  const colors = []
  for (const [v, n] of [...counts].sort((a, b) => b[1] - a[1])) {
    if (n < 45 || colors.length === 4) break
    const rgb = [v >> 16, (v >> 8) & 255, v & 255]
    if (!colors.some((c) => Math.hypot(...rgb.map((x, i) => x - c[i])) < 86)) colors.push(rgb)
  }
  palettes[code.toUpperCase()] = colors.map((c) => '#' + Buffer.from(c).toString('hex'))
}
writeFileSync('src/flag-colors.json', JSON.stringify(palettes, null, 0) + '\n')
