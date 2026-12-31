import { distanceSize, distanceFace } from './distance-boards.js'
import { signStandard } from './sign-standards.js'
import { assembly } from './route-shields.js'
import { atTramTrack } from './railways.js'
import { campaignTexture, campaignFor } from './campaigns.js'
import * as T from 'three'

const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
const rad = Math.PI / 180
const steel = 0x887f71,
  zinc = 0xbdbab1,
  back = 0x717470
const point = (p, x, y, z = 0) =>
  new T.Vector3(p.x + p.dx * x + p.dz * z, p.y + y, p.z + p.dz * x - p.dx * z)
function pool(group) {
  const box = new T.BoxGeometry(),
    pipe = new T.CylinderGeometry(0.5, 0.5, 1, 10)
  const metal = new T.MeshStandardMaterial({ metalness: 0.52, roughness: 0.52 })
  const lamp = new T.MeshStandardMaterial({ emissive: 0xffebca })
  const up = new T.Vector3(0, 1, 0),
    temp = new T.Vector3(),
    rot = new T.Quaternion()

  const parts = [[], [], []],
    meshes = []
  function add(i, pos, size, q, color) {
    parts[i].push([new T.Matrix4().compose(pos, q, size), new T.Color(color)])
  }
  return {
    box(p, x, y, z, w, h, t, c = steel, i = 0) {
      rot.setFromAxisAngle(up, -p.dir)
      add(i, point(p, x, y, z), new T.Vector3(w, h, t), rot, c)
    },
    rod(p, x, y, u, v, r, c = steel, z = 0, w = z) {
      const a = point(p, x, y, z),
        b = point(p, u, v, w)
      const l = a.distanceTo(b)
      if (!l) return
      rot.setFromUnitVectors(up, temp.subVectors(b, a).normalize())
      add(1, a.lerp(b, 0.5), new T.Vector3(r, l, r), rot, c)
    },
    night(t) {
      lamp.emissiveIntensity = 0.03 + 2.4 * t
    },
    flush() {
      for (const [i, items] of parts.entries()) {
        let mesh = meshes[i]
        if (!mesh || items.length > mesh.instanceMatrix.count) {
          if (mesh) {
            mesh.removeFromParent()
            mesh.dispose()
          }
          mesh = meshes[i] = new T.InstancedMesh(
            i === 1 ? pipe : box,
            i === 2 ? lamp : metal,
            Math.max(32, items.length * 2),
          )
          mesh.castShadow = mesh.receiveShadow = i !== 2
          group.add(mesh)
        }
        mesh.count = items.length
        mesh.visible = !!items.length
        items.forEach(([m, c], j) => {
          mesh.setMatrixAt(j, m)
          mesh.setColorAt(j, c)
        })
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
        mesh.boundingSphere = null
        items.length = 0
      }
    },
    dispose() {
      meshes.forEach((m) => m.dispose())
      ;[pipe, box, lamp, metal].forEach((o) => o.dispose())
    },
  }
}
function marker(s, us) {
  const c = document.createElement('canvas')
  const large = s.type === 'service'
  c.width = large ? 800 : 224
  c.height = large ? 275 : 385
  const g = c.getContext('2d')
  g.beginPath()
  g.roundRect(6, 6, c.width - 12, c.height - 12, 16)
  const mx = signStandard(s).country === 'mx'
  g.fillStyle = large ? '#154578' : mx ? '#fffef7' : signStandard(s).board
  g.fill()
  g.strokeStyle = mx && !large ? '#141719' : '#f3f7ec'
  g.lineWidth = 8
  g.stroke()
  g.textAlign = 'center'
  g.fillStyle = g.strokeStyle
  if (large) {
    g.font = 'bold 80px Overpass, Arial'
    g.fillText(
      s.name ||
        (mx
          ? s.kind === 'rest_area'
            ? 'DESCANSO'
            : 'SERVICIOS'
          : us
            ? s.kind === 'rest_area'
              ? 'REST AREA'
              : 'SERVICES'
            : 'P'),
      400,
      124,
      739,
    )
    g.font = 'bold 69px Overpass, Arial'
    g.fillText(s.side === 'left' ? '↖' : '↗', 400, 229)
  } else {
    g.font = 'bold 64px Overpass, Arial'
    g.fillText(s.unit === 'mi' || (!s.unit && signStandard(s).miles) ? 'MILE' : 'km', 112, 91, 185)
    g.font = 'bold 137px Overpass, Arial'
    g.fillText(String(s.value ?? s.ref), 112, 286, 180)
  }
  return c
}

export function roadsideLayer(scene, sample, track, face, changed) {
  const group = new T.Group()
  scene.add(group)
  const hardware = pool(group)
  const plateGeo = new T.PlaneGeometry()
  const panels = new Map()
  let visible = [],
    serial = 0
  function panel(p, s, x, y, w, h, art = false) {
    const key = [
      s.lines?.map((r) => r.name + ' ' + r.value + r.unit).join(';'),
      s.direction,
      s.type,
      s.id,
      s.at,
      s.exit,
      s.name,
      s.dest,
      s.advance,
      s.ref,
      s.refTo,
      s.symbol,
      s.region,
      s.exclusive,
      s.gore,
      s.international,
      s.washington,
      s.side,
    ].join('|')
    let m = panels.get(key)
    if (!m) {
      let texture
      if (art) texture = campaignTexture(s, changed)
      else {
        const image =
          s.type === 'distanceBoard'
            ? distanceFace(s)
            : ['service', 'milestone'].includes(s.type)
              ? marker(s, !s.international)
              : face(s)
        texture = new T.CanvasTexture(image)
        texture.colorSpace = T.SRGBColorSpace
      }
      texture.anisotropy = 8
      const mat = new T.MeshStandardMaterial({
        map: texture,
        emissiveMap: texture,
        emissive: 0xfff9e8,
        emissiveIntensity: 0.24,
        roughness: 0.49,
        alphaTest: 0.4,
        metalness: 0.045,
      })
      m = new T.Mesh(plateGeo, mat)
      m.userData = { art, sign: s }
      group.add(m)
      panels.set(key, m)
    }
    m.userData.serial = serial
    m.position.copy(point(p, x, y, -0.119))
    m.scale.set(w, h, 1)
    m.rotation.y = -p.dir
    // Independent markers are cut to shape. A full rectangular aluminum
    // backing would show through the transparent corners and between routes.
    if (s.type === 'reassurance') {
      hardware.box(p, x, y, 0.004, w * 0.81, 0.085, 0.065, zinc)
      return
    }
    // Back frame, ribbed aluminum sheeting, join bars and short light arms.
    const tab =
      signStandard(s).country !== 'mx' &&
      s.type === 'exit' &&
      s.exit &&
      !s.gore &&
      (s.ref || s.refTo || s.dest || s.advance)
    const body = tab ? h * 0.78 : h
    const cy = y - (h - body) / 2
    const half = w / 2
    hardware.box(p, x, cy, 0.005, w * 0.99, body * 0.99, 0.104, back)
    const n = Math.max(2, Math.round(w / 1.3))
    for (let i = 0; i < n; i++)
      hardware.box(p, x - half + (w * (i + 0.5)) / n, cy, 0.097, 0.066, body, 0.064, zinc)
    for (const dy of [-0.29, 0.29])
      hardware.box(p, x, cy + body * dy, 0.116, w - 0.08, 0.064, 0.068, steel)
    if (w > 3.2 && h > 1.2) {
      const bottom = y - h / 2
      if (art) {
        // Galvanised frame, service deck and a shallow raised aluminum rim.
        for (const edge of [-1, 1]) {
          hardware.box(p, x + edge * (half + 0.043), cy, -0.05, 0.092, body + 0.16, 0.21, back)
          hardware.box(p, x, cy + edge * (body / 2 + 0.035), -0.05, w, 0.078, 0.21, back)
          hardware.rod(
            p,
            x + edge * half * 0.5,
            bottom - 0.3,
            x + edge * half * 0.5,
            bottom + 0.52,
            0.04,
            zinc,
            0.83,
          )
        }
        hardware.box(p, x, bottom - 0.16, 0.7, w + 0.08, 0.12, 0.91, back)
        for (const level of [0.36, 0.76])
          hardware.rod(p, x - half, bottom + level, x + half, bottom + level, 0.036, steel, 0.96)
      }
      hardware.box(p, x, bottom - 0.125, -0.42, w + 0.07, 0.084, 0.5, steel)
      for (let i = 0; i < Math.ceil(w / 2.6); i++) {
        const u = x - half + ((i + 0.5) * w) / Math.ceil(w / 2.6)
        hardware.rod(p, u, bottom + 0.14, u, bottom - 0.12, 0.051, steel, -0.02, -0.72)
        hardware.box(p, u, bottom - 0.1, -0.74, 0.65, 0.136, 0.225, back)
        hardware.box(p, u, bottom - 0.022, -0.74, 0.52, 0.044, 0.16, 0xfbf5e3, 2)
      }
    }
    visible.push(art ? { ...s, campaign: campaignFor(s) } : s)
  }
  function pole(p, x, top, r = 0.15) {
    // Keep the front edge of a wide billboard mast behind the panel.
    const depth = Math.max(0.18, r * 0.5 + 0.11)
    hardware.rod(p, x, -0.84, x, top, r, zinc, depth)
    hardware.rod(p, x, -0.32, x, 0.21, r * 1.58, back, depth)
    hardware.rod(p, x, 0.23, x, 0.33, r * 1.38, steel, depth)
    hardware.box(p, x, -0.26, depth, r * 2.8, 0.68, r * 2.8, 0x968f80)
  }
  function portal(p, center, width, y, columns = true) {
    const l = center - width / 2,
      r = center + width / 2,
      a = y - 0.45,
      b = y + 0.41
    if (columns) {
      pole(p, l, b, 0.344)
      pole(p, r, b, 0.344)
    }
    const count = Math.ceil(width / 1.56)
    for (const z of [0.33, 0.96]) {
      for (const h of [a, b]) hardware.rod(p, l, h, r, h, 0.14, zinc, z)
      for (let i = 0; i < count; i++) {
        const x = l + (i * width) / count
        hardware.rod(p, x, i % 2 ? a : b, x + width / count, i % 2 ? b : a, 0.078, zinc, z)
        if (z < 0.5) hardware.rod(p, x, a, x, b, 0.082, steel, z, 0.96)
      }
    }
  }
  function boards(rows) {
    const s = rows[0]
    const p = sample(s.at)
    if (p.row?.tunnel) {
      if (s.type !== 'exit' || s.gore) return
      // The road shell is 6.2 m high. Suspend a shallow bank of signs
      // above 4.65 m of travel clearance, without poles in the tunnel.
      const width = Math.min(5.6, (2 * p.half - 0.6) / rows.length)
      for (const [i, board] of rows.entries()) {
        const x = (i - (rows.length - 1) / 2) * width
        for (const end of [-1, 1])
          hardware.rod(p, x + end * width * 0.34, 5.78, x + end * width * 0.34, 6.21, 0.06, steel)
        panel(p, board, x, 5.42, width - 0.13, 1.32)
      }
      return
    }
    const standard = signStandard(s)
    const side = s.side ? (s.side === 'left' ? -1 : 1) : s.left || standard.left ? -1 : 1
    if (s.type === 'distanceBoard') {
      const [w, h] = distanceSize(s.lines)
      const x = side * Math.max(p.half + 1.12 + w / 2, Math.abs(s.offset || 0)),
        y = 1.74 + h / 2
      for (const end of [-1, 1]) pole(p, x + w * 0.295 * end, y + 0.09, 0.1)
      panel(p, s, x, y, w, h)
      return
    }
    if (s.type === 'reassurance' || s.gore) {
      const size = s.gore ? null : assembly(s)
      const w = s.gore ? (standard.country === 'mx' ? 1.6 : 2.44) : size.w * 0.9144,
        h = s.gore ? (standard.country === 'mx' ? 1.6 : 1.28) : size.h * 0.9144,
        x = side * (p.half + Math.max(1.62, w / 2 + 0.62))
      if (s.gore && !s.side) return
      const y = Math.max(2.36, 1.65 + h / 2)
      if (w > 1.65 && !s.gore) for (const end of [-1, 1]) pole(p, x + w * 0.26 * end, y + 0.12, 0.091)
      else pole(p, x, y + 0.16, 0.102)
      panel(p, s, x, y, w, h)
      return
    }
    const targetHeights = rows.map((s) =>
      clamp(
        1.62 +
          Math.max(s.dest?.split(';').length || 0, Math.ceil((s.dest || '').length / 18)) * 0.5 +
          (s.advance ? 0.37 : 0) +
          (s.ref || s.refTo ? 0.49 : 0),
        1.8,
        4.35,
      ),
    )
    const ceiling = p.bay ? 7.72 : 10.5
    const base = p.bay ? 5.32 : 5.81
    const height = Math.min(ceiling - base, Math.max(...targetHeights))
    const widths = rows.map((b, i) => {
      const text = [b.dest, b.name, b.ref, b.refTo].filter(Boolean).join(';').split(';')
      const size = Math.max(0, ...text.map((x) => x.length))
      return clamp(3.12 + size * 0.195 + Number(!!(b.ref || b.refTo)) * 0.55, 4.85, 8.9)
    })
    const total = widths.reduce((x, y) => x + y, 0) + 0.34 * (rows.length - 1)
    const armY = base + height * 0.39
    if (rows.length === 1) {
      const edge = side * (p.half + 0.93)
      const x = side * Math.max(0, p.half - 0.55 - total * 0.5)
      if (p.bay || p.half > 6.7) portal(p, 0, 2 * p.half + 1.94, armY)
      else {
        pole(p, edge, armY + 0.6, 0.34)
        portal(p, (edge + x - side * total * 0.52) / 2, Math.abs(edge - x) + total * 0.52, armY, false)
      }
      panel(p, s, x, base + height * 0.5, total, height)
    } else {
      const mid = (rows[0].offset + rows.at(-1).offset) / 2
      const span = Math.max(2 * p.half + 2.55, total + 2, 2 * Math.abs(mid) + 2 * p.half + 2)
      portal(p, mid, span, armY)
      let x = mid - total / 2
      rows.forEach((b, i) => {
        const h = Math.min(height, targetHeights[i])
        panel(p, b, x + widths[i] / 2, base + h / 2, widths[i], h)
        x += widths[i] + 0.34
      })
    }
  }
  function extra(s, city, usedGantry) {
    const p = sample(s.at)
    if (p.row?.tunnel) return
    const right = s.offset > 0 ? 1 : -1
    if (s.type === 'gantry') {
      if (usedGantry.has(s.id) || p.bay || !p.freeway || s.width < 2 * p.half - 1) return
      portal(p, 0, Math.max(s.width, 2 * p.half + 2), 6.85)
      return
    }
    if (s.type === 'milestone' && (s.value != null || s.ref)) {
      const x = right * Math.max(Math.abs(s.offset), p.half + 0.6)
      pole(p, x, 1.53, 0.057)
      panel(p, s, x, 1.34, 0.39, 0.72)
      return
    }
    if (s.type === 'service') {
      const x = right * Math.max(p.half + 2.6, Math.abs(s.offset))
      pole(p, x, 3)
      panel(p, s, x, 2.64, 3.8, 1.32)
      return
    }
    if (s.type === 'warning' && s.kind === 'level_crossing' && !p.freeway) {
      if (atTramTrack(city, s.point)) return
      const x = right * (p.half + 1.15)
      pole(p, x, 3.28, 0.082)
      for (const n of [-1, 1])
        hardware.rod(p, x - 0.64, 2.8 - 0.34 * n, x + 0.64, 2.8 + 0.34 * n, 0.148, 0xf7f5e7, -0.15)
      visible.push(s)
      return
    }
    if (s.type !== 'advertising') return
    const big = s.kind === 'billboard' || s.width >= 4
    const w = clamp(s.width || (big ? 14.63 : 1.28), 1, 18),
      h = clamp(s.height || (big ? 4.27 : 2), 1, 7)
    const where = city?.project(s.point[1], s.point[0])
    const site = { ...p }
    if (where) [site.x, site.z] = where
    else {
      const v = point(p, s.offset, 0)
      site.x = v.x
      site.z = v.z
    }
    if (!big && Math.abs(s.offset) < p.half + 0.9) return
    if (Math.abs(s.offset) < p.half + 1.65 && big && s.location !== 'roof') return
    site.y = city?.ground(site.x, site.z) ?? p.y
    const a = Number.isFinite(s.bearing)
      ? s.bearing * rad + Math.PI
      : p.dir + right * (big ? 0.47 : 0.64)
    site.dir = a
    site.dx = Math.cos(a)
    site.dz = Math.sin(a)
    if (Math.cos(a - p.dir) < -0.25 && Number(s.sides) !== 2) return
    if (Math.cos(a - p.dir) < 0) {
      site.dir += Math.PI
      site.dx *= -1
      site.dz *= -1
    }
    let foot = big ? Math.max(6.8, p.y - site.y + 4.7) : 0.38
    let onRoof = s.location === 'roof'
    if (onRoof || big) {
      let top = 0
      for (const b of city?.buildings || []) {
        const [x, z] = b.outline[0] || [Infinity, Infinity]
        if (Math.hypot(x - site.x, z - site.z) > 155) continue
        for (const edge of [0, -0.5, 0.5, -0.25, 0.25]) {
          const px = site.x + site.dx * w * edge,
            pz = site.z + site.dz * w * edge
          let inside = false
          for (let i = 0, j = b.outline.length - 1; i < b.outline.length; j = i++) {
            const [x, z] = b.outline[i],
              [a, bz] = b.outline[j]
            if (z > pz !== bz > pz && px < ((a - x) * (pz - z)) / (bz - z) + x) inside = !inside
          }
          if (!inside) continue
          if (edge === 0) onRoof = true
          top = Math.max(top, b.height + b.base)
        }
      }
      if ((onRoof && !top) || top > 65) return
      if (onRoof) {
        site.y += top
        foot = 1.7
      } else if (top) {
        if (top > 16) return
        foot = Math.max(foot, top + 0.8)
      }
    }
    if (big && !onRoof) pole(site, 0, foot + h * 0.55, 0.68)
    else for (const dx of [-0.34, 0.34]) pole(site, w * dx, foot + h * 0.7, big ? 0.18 : 0.06)
    if (big)
      for (const x of [-0.42, 0.42])
        hardware.rod(site, 0, foot * 0.83, w * x, foot + h * 0.42, 0.2, zinc, 0.21)
    if (big) panel(site, s, 0, foot + h * 0.5, w, h, true)
    else panel(site, { ...s, poster: true }, 0, foot + h * 0.5, w, h, true)
  }
  return {
    draw(d, city, boardsHere, supplements, plan, localize = (s) => s) {
      serial++
      visible = []
      const grouped = new Map()
      for (const s of boardsHere) {
        if (s.at < d - 160 || s.at > d + 700) continue
        const key = s.gantryId || s
        if (!grouped.has(key)) grouped.set(key, [])
        grouped.get(key).push(s)
      }
      for (const rows of grouped.values()) boards(rows.sort((a, b) => a.offset - b.offset))
      for (const s of supplements)
        if (s.at >= d - 155 && s.at < d + 700) extra(localize(s), city, grouped)
      hardware.flush()
      for (const [key, m] of panels) {
        if (m.userData.serial === serial) continue
        m.removeFromParent()
        m.material.map.dispose()
        m.material.dispose()
        panels.delete(key)
      }
    },
    details(at) {
      return visible.filter((s) => s.at >= at - 70 && s.at < at + 425).sort((a, b) => a.at - b.at)
    },
    update(t) {
      hardware.night(t)
      for (const m of panels.values()) {
        const { art, sign } = m.userData
        m.material.emissiveIntensity = art ? 0.47 + t * (sign.lit === false ? 0 : 1.02) : 0.21 + t * 0.61
      }
    },
    dispose() {
      for (const m of panels.values()) {
        m.material.map.dispose()
        m.material.dispose()
      }
      plateGeo.dispose()
      hardware.dispose()
      group.removeFromParent()
    },
  }
}
