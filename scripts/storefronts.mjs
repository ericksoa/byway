// Capture the licensed Commons thumbnail and retain its original file page.
// Coordinates in this source use a 640 px reference width. The public file
// contains fractional coordinates in TL, TR, BR, BL order, origin top left.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const dir = 'public/storefronts/'
// Run --online separately to refresh photos matched to streamed maps.
const online = process.argv.includes('--online')
const streamed = [
  {
    id: 'overture:549a813c-c34e-45ac-b8ec-2b136e92af47',
    buildingId: 'w133116352',
    name: 'Apple',
    tileAlias: 'Apple Store',
    address: '340 University Avenue',
    city: 'palo-alto',
    cityName: 'Palo Alto',
    file: 'apple-palo-alto',
    page: 116412484,
    author: 'Fastily',
    date: '2022-02-07',
    width: 9.6,
    height: 7.2,
    tallBay: true,
    uv: [
      [190, 293],
      [472, 320],
      [473, 501],
      [190, 507],
    ],
    note: 'University Avenue glass entrance, with pedestrians and lighting as photographed. The exposure date follows the source metadata. Neighboring traffic lights and the adjoining Thai restaurant are excluded.',
  },
  {
    id: 'w265260913',
    buildingId: 'w265260913',
    name: 'Hotel Stanford',
    address: '43 West 32nd Street',
    city: 'new-york',
    cityName: 'New York',
    file: 'hotel-stanford',
    page: 144097317,
    author: 'Deans Charbal',
    date: '2024-01-11',
    signOnly: true,
    width: 6,
    height: 3.5,
    bladeBase: 4.2,
    bladeHeight: 7.8,
    uv: [
      [201.5, 594],
      [215, 578],
      [230, 697.5],
      [218, 711.5],
    ],
    bladeUv: [
      [218, 713.5],
      [239.5, 684.5],
      [241, 694],
      [219.5, 723.5],
    ],
    note: 'West 32nd Street projecting sign only. The vertical name and lower hotel panel are fitted separately to an estimated two-sided case. The shared storefront at street level is modeled.',
  },
]
const bundled = [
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
const photos = online ? streamed : bundled
await mkdir(dir, { recursive: true })
const cities = online ? [] : JSON.parse(await readFile('public/cities/catalog.json')).places
const records = new Map()
for (const city of online ? [] : ['seattle', 'san-francisco']) {
  const compressed = await readFile('public/businesses/us-' + city + '.json.gz')
  for (const [idx, bid, rows] of JSON.parse(gunzipSync(compressed)).rows) {
    for (const row of rows) records.set(row.id, { ...row, city, bid, idx })
  }
}
const headers = {
  'User-Agent': 'BywayOpenMap/1.0 (https://github.com/ericksoa/byway; licensed street textures)',
}
// Separate online records from the six offline map inventories. Check the
// exact OSM way and address before accepting either a way ID or a GERS ID.
if (online) {
  const body = new URLSearchParams({
    data:
      '[out:json][timeout:15];way(id:' +
      photos.map((photo) => photo.buildingId.slice(1)).join(',') +
      ');out center;',
  })
  const response = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(22000),
  })
  assert.ok(response.ok, 'Building lookup failed')
  const { elements } = await response.json()
  for (const photo of photos) {
    const b = elements.find((r) => r.type === 'way' && 'w' + r.id === photo.buildingId)
    assert.ok(b?.center, 'Missing OSM way ' + photo.buildingId)
    const address = b.tags['addr:housenumber'] + ' ' + b.tags['addr:street']
    assert.equal(address, photo.address)
    assert.equal(b.tags.name, photo.tileAlias || photo.name)
    const url = 'https://www.openstreetmap.org/way/' + b.id
    const place = {
      name: photo.name,
      detail: [photo.name, address, photo.cityName].join(', '),
      ...b.center,
    }
    let recordUrl = url
    if (photo.id.startsWith('overture:')) {
      const { overtureWindow } = await import('../server/overture.mjs')
      const { places } = await overtureWindow({ point: [place.lon, place.lat], radiusM: 60 })
      const row = places.find((r) => 'overture:' + r.id === photo.id)
      assert.ok(row && row.name === photo.name && row.address === address, 'Recheck the Overture record')
      place.lon = row.point[0]
      place.lat = row.point[1]
      recordUrl = row.url
    }
    records.set(photo.id, { ...photo, place, url, buildingUrl: url, recordUrl })
  }
}
const cache = online ? null : process.argv[2]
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
  if (online) {
    assert.equal(license, 'CC BY-SA 4.0')
    assert.equal(fields.DateTimeOriginal.value.slice(0, 10), date)
    assert.equal(meta.thumbwidth, 1280)
    assert.equal(meta.thumbheight, 1707)
  }
  const city = cities.find((c) => c.id === 'us/' + match.city)
  const [lat, lon] = city?.center || []
  const place = match.place || {
    name: match.name,
    detail: [match.name, address, city.name].join(', '),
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
    ...(online && {
      cityName: photo.cityName,
      recordUrl: match.recordUrl,
      tallBay: photo.tallBay,
      tileAlias: photo.tileAlias,
      signOnly: photo.signOnly,
      bladeBase: photo.bladeBase,
      bladeHeight: photo.bladeHeight,
    }),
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
await writeFile(dir + (online ? 'online.json' : 'index.json'), JSON.stringify(manifest, null, 2) + '\n')
