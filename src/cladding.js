// Poly Haven scan widths in metres. Wall UVs represent 3 m per unit.
// Keeping the period in the material preserves mortar, plank and panel scale
// on wide city blocks, clipped walls and short return walls alike.
export const cladding = {
  granite: ['granite_tile_04', 2],
  stucco: ['grey_plaster_03', 1],
  ashlar: ['concrete_tile_facade', 2.09],
  kiln: ['dark_brick_wall', 1.05],
  kilnRed: ['brick_wall_001', 3],
  concreteWall: ['concrete_wall_007', 2.16],
  timber: ['wood_planks_grey', 1.5],
  shutter: ['painted_metal_shutter', 2],
  roofSlates: ['roof_slates_03', 3],
  sandstone: ['sandstone_blocks_04', 3],
}

// Prefer survey tags. When none exist keep the estimate tied to the building,
// never to a particular route, camera position or clipped edge.
export function wallFinish(design, meta) {
  const surface = (meta?.material || '').toLowerCase()
  const { style, seed, material } = design
  if (/wood|timber|board|clapboard/.test(surface)) return 'timber'
  if (/brick/.test(surface) || (!surface && material === 'kiln'))
    return /red/.test(surface) || (seed >>> 8) % 3 !== 0 ? 'kilnRed' : 'kiln'
  if (/sandstone|stone|limestone/.test(surface)) return 'sandstone'
  if (/concrete|cement/.test(surface)) return 'concreteWall'
  if (/plaster|stucco/.test(surface)) return 'stucco'
  if (style === 'curtain' || style === 'ribbon') return (seed >>> 11) % 3 ? 'ashlar' : 'concreteWall'
  if (style === 'stone' && (seed >>> 5) % 3) return 'sandstone'
  if (style === 'house' && (seed >>> 5) % 2) return 'timber'
  if (style === 'industrial') return 'concreteWall'
  return material
}
