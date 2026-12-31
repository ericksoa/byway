// Licensed imagery describes the physical wall on the recording date.
// Only request street-facing edges with a matched public business. Do not
// replace a verified sign/photograph or draw a new tenant over an older one.
export function streetWalls(city, records, track, at) {
  const road = []
  for (let d = Math.max(0, at - 8); d <= Math.min(at + 325, track.distance); d += 7) {
    const [lng, lat] = track.point(d)
    road.push(city.project(lat, lng))
  }
  const matches = []
  for (const [building, tenants] of records) {
    const { outline, height, base } = building
    if (base || height < 3 || height > 32 || building.tapers || tenants.some((t) => t.photo || t.logo))
      continue
    const w = Math.sign(
      outline.reduce((s, [x, z], i) => {
        const [u, v] = outline[(i + 1) % outline.length]
        return s + x * v - u * z
      }, 0),
    )
    for (const edge of new Set(
      tenants
        .filter((t) => t.name && t.id && t.address && t.addressSource === 'business')
        .map((t) => t.edge),
    )) {
      const start = outline[edge],
        end = outline[(edge + 1) % outline.length]
      const [x, z] = start,
        [u, v] = end
      const width = Math.hypot(x - u, z - v)
      if (!w || width < 4 || width > 42 || Math.abs(city.ground(x, z) - city.ground(u, v)) > 0.65)
        continue
      const left = w > 0 ? end : start,
        right = w > 0 ? start : end
      const dx = (right[0] - left[0]) / width,
        dz = (right[1] - left[1]) / width
      const step = road.findIndex(([a, b]) => {
        const east = a - (x + u) / 2,
          south = b - (z + v) / 2
        const facing = dx * south - dz * east
        return facing >= 3 && facing <= 36 && Math.abs(east * dx + south * dz) < 5
      })
      if (step < 0) continue
      const coord = (p) => city.unproject(...p).reverse()
      matches.push({
        step,
        building,
        edge,
        wall: { left: coord(left), right: coord(right), heightM: Math.round(height * 10) / 10 },
      })
    }
  }
  return matches.sort((a, b) => a.step - b.step)
}
export function facadeSession(signal) {
  const photos = new Map()
  // At most two parallel licensed pulls and a finite texture budget.
  async function load({ wall }) {
    if (signal.aborted) return
    const key = JSON.stringify(wall)
    if (photos.has(key)) return photos.get(key)
    if (photos.size >= 24) return
    const task = (async () => {
      let image
      try {
        const r = await fetch('/api/scenery/facade', {
          method: 'POST',
          mode: 'same-origin',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: key,
          signal: AbortSignal.any([signal, AbortSignal.timeout(12500)]),
        })
        if (r.status !== 200 || r.headers.get('content-type') !== 'image/jpeg') return
        image = URL.createObjectURL(await r.blob())
        const check = new Image()
        check.src = image
        await check.decode()
        signal.throwIfAborted()
        const url = image
        signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true })
        return {
          image,
          date: r.headers.get('X-Byway-Captured'),
          recordingId: r.headers.get('X-Byway-Recording'),
        }
      } catch {
        if (image) URL.revokeObjectURL(image)
      }
    })()
    photos.set(key, task)
    return task
  }
  return async function add(city, records, track, at, current = () => true) {
    const queue = streetWalls(city, records, track, at).slice(0, 6)
    let count = 0
    async function run() {
      while (queue.length && !signal.aborted && current()) {
        const item = queue.shift(),
          photo = await load(item)
        if (!photo || signal.aborted) continue
        const { building, edge } = item,
          meta = records.materials.get(building)
        records.materials.set(building, { ...meta, photos: { ...meta?.photos, [edge]: photo } })
        count++
      }
    }
    await Promise.all([run(), run()])
    return count
  }
}
