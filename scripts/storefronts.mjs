// Capture the licensed Commons thumbnail and retain its original file page.
// Coordinates in this source use a 640 px reference width. The public file
// contains fractional coordinates in TL, TR, BR, BL order, origin top left.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const dir = 'public/storefronts/'
const photos = [
  {
    id: 'n383507544',
    address: '401 Geary Street',
    file: 'pinecrest',
    page: 74826325,
    author: 'Simon Cobb',
    date: '2018-12-01',
    width: 5.1,
    height: 3.65,
    uv: [
      [129, 285],
      [299, 283],
      [299, 419],
      [131, 411],
    ],
    bladeUv: [
      [53, 224],
      [134, 226],
      [134, 274],
      [52, 272],
    ],
    note: 'Geary Street section and projecting diner sign. The adjoining ACT box office is excluded.',
  },
  {
    id: 'n317081652',
    address: '63 Ellis Street',
    file: 'johns-grill',
    page: 56199112,
    author: 'Mx. Granger',
    date: '2017-02-10',
    width: 7.9,
    height: 3.5,
    uv: [
      [82, 576],
      [533, 575],
      [533, 766],
      [83, 768],
    ],
    note: 'Ellis Street doors and green awning.',
  },
  {
    id: 'n1486061262',
    address: '500 Sutter Street',
    file: 'loris',
    page: 21473523,
    author: 'Michael Rivera',
    date: '2012-09-07',
    width: 5.0,
    height: 4.35,
    uv: [
      [187, 135],
      [347, 146],
      [347, 319],
      [187, 324],
    ],
    bladeUv: [
      [370, 148],
      [423, 145],
      [423, 218],
      [371, 219],
    ],
    note: 'Sutter Street entry at Powell. The date follows the photographer’s correction to EXIF. The curbside bicycle is visible.',
  },
  {
    id: 'n2397461017',
    address: '1912 Pike Place',
    file: 'pike-starbucks',
    page: 53126193,
    author: 'SilentDeath',
    date: '2016-11-11',
    width: 6.3,
    height: 3.12,
    uv: [
      [29, 118],
      [625, 122],
      [625, 425],
      [23, 425],
    ],
    note: 'Pike Place entrance with the original siren emblem. Visitors are visible inside the store.',
  },
  {
    id: 'n2397461019',
    address: '1914 Pike Place',
    file: 'maiz',
    page: 124418942,
    author: 'Another Believer',
    date: '2022-10-19',
    width: 4.85,
    height: 3.22,
    uv: [
      [135, 63],
      [478, 247],
      [478, 478],
      [134, 677],
    ],
    bladeUv: [
      [489, 218],
      [571, 211],
      [571, 260],
      [490, 267],
    ],
    note: 'Pike Place display windows, recessed entrance and projecting Maíz sign.',
  },
  {
    id: 'n2169291733',
    address: '1930 Pike Place',
    file: 'turkish-delight',
    page: 163754159,
    author: 'Another Believer',
    date: '2022-10-19',
    width: 5.85,
    height: 3.1,
    uv: [
      [238, 424],
      [533, 360],
      [535, 672],
      [235, 577],
    ],
    bladeUv: [
      [159, 278],
      [331, 302],
      [329, 381],
      [154, 368],
    ],
    note: 'Pike Place display windows, red window logo and projecting illuminated sign.',
  },
  {
    id: 'n2397497110',
    address: '1526 Pike Place',
    file: 'mee-sum',
    page: 115001575,
    author: 'Thayne Tuason',
    date: '2020-10-07',
    width: 5.45,
    height: 3.2,
    uv: [
      [62, 42],
      [397, 177],
      [397, 377],
      [55, 478],
    ],
    bladeUv: [
      [444, 119],
      [568, 110],
      [568, 167],
      [443, 180],
    ],
    note: 'Open counter on Pike Place and separate sign under the arcade.',
  },
]
await mkdir(dir, { recursive: true })
const cities = JSON.parse(await readFile('public/cities/catalog.json')).places
const records = new Map()
for (const city of ['seattle', 'san-francisco']) {
  const compressed = await readFile('public/businesses/us-' + city + '.json.gz')
  for (const [idx, bid, rows] of JSON.parse(gunzipSync(compressed)).rows) {
    for (const row of rows) records.set(row.id, { ...row, city, bid, idx })
  }
}
const headers = {
  'User-Agent': 'BywayOpenMap/1.0 (https://github.com/ericksoa/byway; licensed street textures)',
}
const cache = process.argv[2]
let pages
if (cache) {
  pages = Object.assign(
    {},
    ...(await Promise.all(
      ['order', 'order3'].map(async (k) =>
        Object.fromEntries(
          JSON.parse(await readFile(cache + '/' + k + '.json')).map((p, i) => [
            p.pageid,
            { ...p, local: cache + '/' + (k === 'order' ? '' : 's') + i + '.jpg' },
          ]),
        ),
      ),
    )),
  )
} else {
  const endpoint =
    'https://commons.wikimedia.org/w/api.php?' +
    new URLSearchParams({
      action: 'query',
      format: 'json',
      pageids: photos.map((p) => p.page).join('|'),
      prop: 'imageinfo',
      iiprop: 'timestamp|user|url|size|extmetadata',
      iiurlwidth: 1280,
    })
  const res = await fetch(endpoint, { headers })
  if (!res.ok) throw Error('Commons metadata unavailable')
  pages = (await res.json()).query.pages
}
const manifest = {}
for (const photo of photos) {
  const { id, address, file, page, author, date, width, height, uv, bladeUv, note } = photo
  const match = records.get(id)
  assert.ok(match?.address === address, 'Recheck OSM address for ' + id)
  const data = pages[page]
  const meta = data.imageinfo[0],
    fields = meta.extmetadata
  const license = fields.LicenseShortName?.value
  assert.ok(/^CC(?:0| BY(?:-SA)? [\d.]+)$/.test(license), 'License needs review')
  assert.ok(fields.Artist?.value?.includes(author), 'Attribution needs review')
  const filename = file + '.jpg'
  const bytes = data.local
    ? await readFile(data.local)
    : await fetch(meta.thumburl, { headers }).then((r) => {
        if (!r.ok) throw Error('Image unavailable for ' + id)
        return r.arrayBuffer().then((b) => Buffer.from(b))
      })
  assert.ok(bytes[0] === 255 && bytes[1] === 216, 'JPEG expected')
  const coords = (points) =>
    points?.map(([x, y]) =>
      [x / 640, (y * meta.thumbwidth) / (640 * meta.thumbheight)].map((n) => +n.toFixed(6)),
    )
  const {
    center: [lat, lon],
    name,
  } = cities.find((city) => city.id === 'us/' + match.city)
  const place = {
    name: match.name,
    detail: [match.name, address, name].join(', '),
    lat: +(lat - match.z / 111320).toFixed(7),
    lon: +(lon + match.x / (111320 * Math.cos((lat * Math.PI) / 180))).toFixed(7),
  }
  manifest[id] = {
    place,
    id,
    image: '/storefronts/' + filename,
    name: match.name,
    address,
    city: match.city,
    uv: coords(uv),
    bladeUv: coords(bladeUv),
    width,
    height,
    url: meta.descriptionurl,
    author,
    license,
    licenseUrl: fields.LicenseUrl.value.replace('http:', 'https:'),
    date,
    title: data.title.slice(5),
    osm: match.url,
    building: match.buildingUrl,
    note,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  }
  await writeFile(dir + filename, bytes)
}
await writeFile(dir + 'index.json', JSON.stringify(manifest, null, 2) + '\n')
