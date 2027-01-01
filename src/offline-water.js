// A z12 packet can be shared by many z16 cells. The sea polygons must be
// the very same arrays in water and seas: the terrain cuts out each ocean
// ring, while the inland-water renderer must skip it.
export function offlineWater(city, surveyLayers) {
  const packets = new Map()
  for (const layer of surveyLayers || []) {
    const data = layer.offlineWater
    if (data?.key) packets.set(data.key, data)
  }
  if (!packets.size || !city?.project) return city

  const [cx, cz] = city.roadCenter || [0, 0]
  const sea = [],
    inland = [],
    islands = []
  function read(rings, into) {
    for (const ring of rings || []) {
      if (ring.length < 3) continue
      let left = Infinity,
        right = -Infinity,
        near = Infinity,
        far = -Infinity
      const outline = ring.map(([lon, lat]) => {
        const [x, z] = city.project(lat, lon)
        left = Math.min(left, x)
        right = Math.max(right, x)
        near = Math.min(near, z)
        far = Math.max(far, z)
        return [x, z]
      })
      // Check the bounds rather than the vertices. A water polygon can
      // contain this whole window with every corner outside it.
      if (left <= cx + 1850 && right >= cx - 1850 && near <= cz + 1850 && far >= cz - 1850)
        into.push(outline)
    }
  }
  for (const packet of packets.values()) {
    read(packet.sea, sea)
    read(packet.inland, inland)
    read(packet.islands, islands)
  }
  // Prefer a single continuous local coastline over the fragment of an
  // online tile that happened to finish. Keep available live layers where
  // there is no local data for that kind of water.
  if (!sea.length && !inland.length) return city
  const present = city.water || []
  if (!sea.length) sea.push(...present.filter((r) => city.seas?.has(r)))
  if (!inland.length) inland.push(...present.filter((r) => !city.seas?.has(r)))
  city.water = [...sea, ...inland]
  city.seas = new Set(sea)
  city.ocean = sea.length > 0 || !!city.ocean
  city.islands = islands.length ? islands : city.islands || []
  return city
}
