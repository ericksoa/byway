// -1 excludes a side even if a nearby meter exists. Zero requires independent
// evidence. One indicates explicit, parallel, on-street parking on this way.
export function parkingFlags(tags) {
  function side(s) {
    const value = (suffix = '') => tags['parking:' + s + suffix] ?? tags['parking:both' + suffix]
    const lane = tags['parking:lane:' + s] ?? tags['parking:lane:both']
    const orientation = value(':orientation') ?? (lane === 'parallel' ? 'parallel' : undefined)
    if (
      Object.entries(tags).some(([key, v]) => {
        const fields = key.split(':')
        if (fields.includes(s === 'left' ? 'right' : 'left')) return false
        if (/^(cycleway|busway|bus:lanes|lanes:bus|shoulder)(:|$)/.test(key))
          return !['no', 'none', '0'].includes(v)
        return (
          key.startsWith('parking:') &&
          (/conditional|restriction|condition/.test(key) ||
            /no_parking|no_stopping|loading|disabled|private|taxi/.test(v))
        )
      })
    )
      return -1
    if (
      (value() && !['lane', 'street_side', 'yes'].includes(value())) ||
      (lane && lane !== 'parallel') ||
      (orientation && orientation !== 'parallel')
    )
      return -1
    return orientation === 'parallel' ? 1 : 0
  }
  const left = side('left'),
    right = side('right')
  if (left || right) return [left, right]
}

if (import.meta.main) {
  const { readFile, writeFile } = await import('node:fs/promises')
  const read = async (name) => JSON.parse(await readFile(process.argv[2] + '/' + name + '.json', 'utf8'))
  const ways = {},
    meters = [],
    access = []
  for (const { id, tags } of (await read('roads')).elements) {
    const flags = parkingFlags(tags)
    if (flags) ways[id] = flags
  }
  const round = (n) => Math.round(n * 1e6) / 1e6
  for (const m of await read('meters-all')) {
    const x = +m.longitude,
      y = +m.latitude
    if (
      x < -122.44 ||
      x > -122.385 ||
      y < 37.769 ||
      y > 37.803 ||
      m.cap_color !== 'Grey' ||
      m.active_meter_flag !== 'M'
    )
      continue
    meters.push([round(x), round(y), m.street_name, m.post_id])
  }
  for (const b of await read('spaces')) {
    const [x, y] = b.location?.coordinates || []
    if (x == null || x < -122.36 || x > -122.31 || y < 47.595 || y > 47.63) continue
    meters.push([
      round(x),
      round(y),
      b.blockfacename.split(' BETWEEN ')[0],
      b.sourceelementkey,
      b.sideofstreet,
    ])
  }
  for (const item of (await read('entrances')).elements) {
    if (item.type === 'node') access.push([round(item.lon), round(item.lat), 8])
    else
      for (const v of [item.geometry[0], item.geometry.at(-1)])
        access.push([round(v.lon), round(v.lat), 2.8])
  }
  await writeFile('data/parking/curbs.json', JSON.stringify({ ways, meters, access }) + '\n')
  console.log(Object.keys(ways).length, meters.length, access.length)
}
