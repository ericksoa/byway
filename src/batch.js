import * as T from 'three'
// Collect triangles by surface. One draw call for an entire street's windows,
// another for all the lane markings, rather than a scene node per feature.
export class Batch {
  p = []
  uv = []
  c = []
  vertex(v, u, t, color) {
    this.p.push(...v)
    this.uv.push(u, t)
    this.c.push(...color)
  }
  quad(a, b, c, d, w = 1, h = 1, color = [1, 1, 1], offset = 0, v = 0) {
    this.vertex(a, offset, v, color)
    this.vertex(b, offset + w, v, color)
    this.vertex(c, offset + w, v + h, color)
    this.vertex(c, offset + w, v + h, color)
    this.vertex(d, offset, v + h, color)
    this.vertex(a, offset, v, color)
  }
  draw(group, mat, cast = false) {
    if (!this.p.length) return
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    geo.computeVertexNormals()
    if (typeof mat === 'string') {
      group.add({ geometry: geo, material: mat, castShadow: cast })
      return
    }
    const mesh = new T.Mesh(geo, mat)
    mesh.castShadow = cast
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
}
export function polygon(batch, outline, y, tone) {
  if (outline.length < 3) return
  const points = outline.map(([x, z]) => new T.Vector2(x, z))
  for (const face of T.ShapeUtils.triangulateShape(points, [])) {
    for (const i of face) {
      const [x, z] = outline[i]
      batch.vertex([x, y, z], x / 5, z / 5, tone)
    }
  }
}
