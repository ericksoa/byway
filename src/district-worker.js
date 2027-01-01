import { districtGround } from './district-survey.js'
import { applyChanges } from './district-changes.js'
import { bakeDistrict } from './district-mesh.js'
import { projection, heightSampler } from './geography.js'
import { terrain } from './cities.js'

let data
self.onmessage = ({ data: job }) => {
  if (job.source) {
    const { city, records, materials, additionalBuildings } = job.source
    // Structured cloning omits methods and custom properties on Map.
    Object.assign(city, projection(...city.center))
    const dem = city.dem && heightSampler(city.dem.tiles, city.dem.n)
    city.ground = districtGround(
      city.districtGrid,
      dem ? (x, z) => dem(...city.unproject(x, z)) : terrain(city.hills),
    )
    if (records) Object.assign(records, { materials, additionalBuildings })
    data = job.source
  }
  if (job.patch) {
    applyChanges(data.city, data.records, job.patch)
    data.skip = job.skip
  }
  if (!job.view) return
  const result = bakeDistrict(data, job.view)
  const buffers = []
  for (const part of result.parts)
    for (const attr of Object.values(part)) {
      if (ArrayBuffer.isView(attr)) buffers.push(attr.buffer)
    }
  if (result.lettering) buffers.push(result.lettering.data.buffer)
  self.postMessage({ generation: job.generation, at: job.view.p.d, ...result }, buffers)
}
