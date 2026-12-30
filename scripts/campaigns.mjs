// Build the local image assets for illustrative billboard layouts from the
// original, attributed Commons files. Requires the cwebp command-line tool.
import { readFile, writeFile, mkdir, mkdtemp, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
const requests = [
  [
    'cola',
    'Coca-Cola',
    '15-09-26-RalfR-WLC-0098 - Coca-Cola glass bottle (Germany).jpg',
    'Public domain',
    'cola-logo',
  ],
  ['bigmac', "McDonald's", 'McD-Big-Mac.jpg', 'CC0', 'Q38076'],
  ['coffee', 'Starbucks', 'Starbucks Frappuccino (24564745748).jpg', 'CC BY 2.0', 'Q37158'],
  ['drive', 'In-N-Out Burger', 'In-n-out Burger - 44190431002.jpg', 'CC0', 'Q1205312'],
  ['fries', "McDonald's", "McDonald's French Fries, Canada, 2026-04-04.jpg", 'Public domain', 'Q38076'],
  ['chicken', 'KFC', 'KFC bucket restaurant.jpg', 'Public domain', 'Q524757'],
  ['cola-logo', 'Coca-Cola', 'Coca-Cola logo.svg', 'Public domain', null],
]
const headers = { 'User-Agent': 'Byway illustration build (https://github.com/ericksoa/byway)' }
const url = new URL('https://commons.wikimedia.org/w/api.php')
url.search = new URLSearchParams({
  action: 'query',
  format: 'json',
  titles: requests.map((v) => 'File:' + v[2]).join('|'),
  prop: 'imageinfo',
  iiprop: 'url|extmetadata|size|mime|timestamp|sha1',
})
const source = await (await fetch(url, { headers })).json()
const out = 'public/campaigns/'
await mkdir(out, { recursive: true })
const dir = await mkdtemp(tmpdir() + '/byway-ads-')
const credits = {}
const logos = Object.values(JSON.parse(await readFile('public/brands/index.json', 'utf8')))
async function acquire() {
  while (requests.length) {
    const [id, name, title, license, logoId] = requests.shift()
    const page = Object.values(source.query.pages).find((p) => p.title === 'File:' + title)
    const asset = page.imageinfo[0],
      meta = asset.extmetadata
    if (
      meta.LicenseShortName.value !== license ||
      !asset.url.startsWith('https://upload.wikimedia.org/')
    )
      throw Error('Review changed license: ' + id)
    const bytes = Buffer.from(await (await fetch(asset.url, { headers })).arrayBuffer())
    if (createHash('sha1').update(bytes).digest('hex') !== asset.sha1)
      throw Error('Image changed: ' + id)
    if (!logoId) {
      if (
        !meta.Categories.value.split('|').includes('PD textlogo') ||
        asset.mime !== 'image/svg+xml' ||
        /<(?:script|image|foreignObject)\b|(?:xlink:)?href\s*=\s*["'](?!#)/i.test(bytes.toString())
      )
        throw Error('Review logo')
      await writeFile(out + id + '.svg', bytes)
      continue
    }
    const tmp = dir + '/' + id + '.jpg'
    await writeFile(tmp, bytes)
    const width = Math.min(asset.width, id === 'cola' ? 1080 : 2048)
    const img = spawnSync(
      'cwebp',
      ['-quiet', '-q', '94', '-resize', String(width), '0', tmp, '-o', '-'],
      { maxBuffer: 8000000 },
    )
    await unlink(tmp)
    if (img.status !== 0) throw Error(img.stderr.toString())
    await writeFile(out + id + '.webp', img.stdout)
    const logo = logos.find((a) => a.brandId === logoId)
    const sourceURL = asset.descriptionurl
    credits[id] = {
      id,
      name,
      title,
      source: sourceURL,
      license,
      licenseUrl: meta.LicenseUrl?.value?.replace(/^http:/, 'https:') || sourceURL,
      author: meta.Artist.value.replace(/<[^>]*>/g, '').trim(),
      date: meta.DateTimeOriginal.value.match(/\d{4}-\d\d-\d\d/)[0],
      revision: asset.timestamp,
      sha1: asset.sha1,
      image: '/campaigns/' + id + '.webp',
      logo: logo?.image || '/campaigns/cola-logo.svg',
      logoSource: logo?.url || 'https://commons.wikimedia.org/wiki/File:Coca-Cola_logo.svg',
      caption: 'Illustrative ' + name + ' placement. Byway adapted the photograph for this design.',
    }
    console.log(id, width, img.stdout.length)
  }
}
await Promise.all([acquire(), acquire(), acquire()])
await rmdir(dir)
await writeFile(
  out + 'credits.json',
  JSON.stringify(
    Object.fromEntries(
      Object.keys(credits)
        .sort()
        .map((k) => [k, credits[k]]),
    ),
    null,
    2,
  ) + '\n',
)

// Keep the synchronous, browser-side metadata aligned with the source list.
const path = 'src/campaigns.js'
const sourceText = await readFile(path, 'utf8')
await writeFile(
  path,
  sourceText.replace(
    /\/\* sources \*\/[\s\S]*?\/\* end sources \*\//,
    '/* sources */ ' + (await readFile(out + 'credits.json', 'utf8')).trim() + ' /* end sources */',
  ),
)
