// The structured clone keeps object references within each message. City
// footprints retain their order, while extra footprints travel with their rows.
export function recordChanges(buildings, before, after) {
  const rows = [],
    materials = []
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i]
    if (before.get(b) !== after.get(b)) rows.push([i, after.get(b)])
    if (before.materials?.get(b) !== after.materials?.get(b))
      materials.push([i, after.materials?.get(b)])
  }
  const extra = (after.additionalBuildings || []).map((b) => [b, after.get(b), after.materials?.get(b)])
  return { rows, materials, extra }
}
export function applyChanges(city, records, patch) {
  if (patch.trees) city.trees = patch.trees
  const materials = (records.materials ??= new Map())
  for (const b of records.additionalBuildings || []) {
    records.delete(b)
    materials.delete(b)
  }
  const update = (target, b, row) => (row === undefined ? target.delete(b) : target.set(b, row))
  for (const [i, row] of patch.rows) update(records, city.buildings[i], row)
  for (const [i, row] of patch.materials) update(materials, city.buildings[i], row)
  records.additionalBuildings = patch.extra.map(([b, row, info]) => {
    update(records, b, row)
    update(materials, b, info)
    return b
  })
}
