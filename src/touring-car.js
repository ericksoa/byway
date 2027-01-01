import { inTroutdale, sedan } from './troutdale.js'
import { rearTrim } from './coachwork.js'
// Car Concept by Eric Chadwick / Darmstadt Graphics Group, CC BY 4.0.
// Model adaptations and original source in /vehicle/credits.html.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const axle = new T.Vector3(1, 0, 0)
const wheelNames = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']
const tint = new T.Color(0xb31d16)
const bodyScale = 0.935

// Keep only the articulated parts separate. This is the full high resolution
// source mesh. Grouping by material reduces the cost of its 97 source meshes.
function combine(model, root) {
  const groups = new Map()
  model.updateMatrixWorld(true)
  model.traverse((node) => {
    if (!node.isMesh) return
    const mat = node.material
    if (!groups.has(mat)) groups.set(mat, [])
    groups.get(mat).push(node)
  })
  for (const [material, nodes] of groups) {
    const meshes = nodes.map((node) => node.geometry.clone().applyMatrix4(node.matrixWorld))
    for (const mesh of meshes)
      for (const key in mesh.attributes) {
        if (!meshes.every((m) => m.hasAttribute(key))) mesh.deleteAttribute(key)
      }
    const geometry = mergeGeometries(meshes)
    const m = new T.Mesh(geometry, material)
    m.castShadow = material.name !== 'Glass'
    m.receiveShadow = true
    m.name = material.name
    root.add(m)
    for (const geometry of meshes) geometry.dispose()
  }
}

// Static meshes at full scale, with steering and rolling joints kept separate.
// The same GLB names drive the native Metal player.
export function sedanRig(asset, probe) {
  const rims = ['FrontL', 'FrontR', 'RearL', 'RearR'].map((name) => {
    const joint = asset.getObjectByName(name),
      wheel = asset.getObjectByName('Roll' + name)
    if (!joint || !wheel) throw Error('Missing joint ' + name)
    return { joint, wheel }
  })
  const materials = new Map()
  asset.traverse((mesh) => {
    if (!mesh.isMesh) return
    const m = mesh.material
    mesh.castShadow = m.name !== 'SmokedGlass'
    mesh.receiveShadow = true
    if (materials.has(m.name)) return
    materials.set(m.name, m)
    if (m.name === 'SmokedGlass') {
      m.depthWrite = false
      m.side = T.FrontSide
      probe.reflect(m, '.92')
    }
    if (m.name === 'Brightwork' || m.name === 'DoorHandle') probe.reflect(m, '.81')
    if (m.name === 'WimbledonWhite') probe.reflect(m, '.35')
  })
  return (car, night) => {
    materials.get('RubyLens').emissiveIntensity = 0.19 + night * 0.64 + car.brake * 3.6
    materials.get('SealedBeam').emissiveIntensity = 0.095 + night * 5.78
    materials.get('Signal').emissiveIntensity = 0.07 + night * 0.65
    materials.get('OregonGold').emissiveIntensity = 0.025 + night * 0.22
    for (const [i, { joint, wheel }] of rims.entries()) {
      if (i < 2) joint.rotation.y = -car.steer
      wheel.rotation.x = -car.station / sedan.radius
    }
  }
}

export function touringCar(scene, probe, changed, track) {
  const group = new T.Group()
  group.name = 'Touring car'
  scene.add(group)
  const standard = new T.Group()
  group.add(standard)
  const wheels = [],
    materials = new Set(),
    textures = new Set()
  let trim,
    disposed = false,
    ready = false,
    brakes,
    lights,
    signals
  let classic, activate, pending
  function prepareClassic() {
    return (pending ??= new GLTFLoader()
      .loadAsync('/vehicle/torino-74.glb')
      .then(({ scene: asset }) => {
        if (disposed) {
          asset.traverse((m) => {
            m.geometry?.dispose()
            m.material?.dispose()
          })
          return
        }
        activate = sedanRig(asset, probe)
        classic = asset
        classic.visible = false
        classic.traverse((m) => {
          if (m.isMesh) materials.add(m.material)
        })
        group.add(classic)
        changed()
      })
      .catch((error) => {
        if (!disposed) console.warn('Gran Torino sedan model unavailable.', error)
      }))
  }
  const standardLoad = new GLTFLoader()
    .loadAsync('/vehicle/strada.glb')
    .then(({ scene: asset }) => {
      const model = asset.getObjectByName('BodyUnderside')
      if (!model) throw Error('Missing vehicle root')
      const original = new Set()
      model.traverse((node) => {
        if (!node.isMesh) return
        original.add(node.geometry)
        const m = node.material
        if (materials.has(m)) return
        materials.add(m)
        for (const x of Object.values(m)) if (x?.isTexture) textures.add(x)
        m.envMapIntensity = 1.16
        m.side = T.FrontSide
        if (m.name === 'License') m.visible = false
        if (m.name === 'Glass') {
          // The original windshield uses transmission, which would re-render
          // the entire city. Use a tinted, locally reflective laminated shell.
          m.transmission = 0
          m.transparent = true
          m.opacity = 0.83
          m.depthWrite = false
          m.color.setHex(0x142130)
          m.roughness = 0.063
          m.metalness = 0.36
          probe.reflect(m, '.96')
        } else if (m.name.startsWith('Paint')) {
          const paint = m.name.startsWith('Paint 1')
          m.metalness = paint ? 0.48 : 0.67
          m.roughness = paint ? 0.23 : 0.31
          if (paint) m.color.copy(tint)
          m.clearcoat = 1
          m.clearcoatRoughness = 0.12
          m.normalScale?.setScalar(0.116)
          probe.reflect(m, paint ? '.72' : '.48')
        } else if (m.name === 'Brakelight') brakes = m
        else if (m.name === 'Headlight') lights = m
        else if (m.name === 'Signallight') signals = m
      })
      if (!disposed) {
        // The asset is Z-up, with the front wheels posed for a product shot.
        // Separate the calipers from the rolling tire, disc and rim.
        model.rotation.set(-Math.PI / 2, 0, Math.PI, 'XYZ')
        model.updateMatrixWorld(true)
        for (const name of wheelNames) {
          const node = model.getObjectByName(name)
          const joint = new T.Group(),
            roll = new T.Group()
          const rest = new T.Group()
          rest.rotation.copy(model.rotation)
          rest.position.y = -0.019
          rest.add(joint)
          joint.position.copy(node.position)
          joint.add(roll)
          for (const part of [...node.children]) {
            const parent = /BrakePad/.test(part.name) ? joint : roll
            parent.add(part)
            part.traverse((m) => {
              if (m.isMesh) {
                m.castShadow = m.receiveShadow = true
                m.geometry = m.geometry.clone()
              }
            })
          }
          // Wheel transforms are in the root's original Z-up frame.
          standard.add(rest)
          wheels.push({ joint, roll, front: name.startsWith('WheelFront') })
          node.removeFromParent()
        }
        model.position.y = -0.019
        const shell = new T.Group()
        combine(model, shell)
        trim = rearTrim(standard, shell)
        standard.add(shell)
        standard.scale.setScalar(bodyScale)
        ready = true
        changed()
      } else release()
      for (const g of original) g.dispose()
    })
    .catch((e) => {
      if (!disposed) console.warn('Touring car unavailable. Using the standard car.', e)
    })
  const load =
    track && inTroutdale(...track.point(0))
      ? Promise.all([standardLoad, prepareClassic()])
      : standardLoad
  function release() {
    trim?.dispose()
    for (const map of textures) {
      map.dispose()
      map.image?.close?.()
    }
    for (const m of materials) m.dispose()
    group.traverse((o) => o.geometry?.dispose())
    group.removeFromParent()
  }
  return {
    load,
    group,
    get ready() {
      return ready
    },
    update(car, visible, night) {
      if (
        !pending &&
        track &&
        car &&
        (car.torino || inTroutdale(...track.point(Math.min(track.distance, car.station + 105))))
      )
        prepareClassic()
      group.visible = !!(visible && ready && car)
      if (!group.visible) return
      group.position.set(car.x, car.y - 0.012, car.z)
      group.rotation.set(car.pitch, -car.yaw, 0, 'YXZ')
      if (classic) {
        classic.visible = !!car.torino
        standard.visible = !classic.visible
        if (classic.visible) return activate(car, night)
      }
      trim?.set(car.brake, night, car.id === 0)
      if (brakes) brakes.emissiveIntensity = 0.8 + night * 2.4 + car.brake * 6
      if (lights) lights.emissiveIntensity = 0.4 + night * 8
      if (signals) signals.emissiveIntensity = 0.024 + night * 0.09
      for (const { joint, roll, front } of wheels) {
        joint.rotation.z = front ? -car.steer : 0
        roll.quaternion.setFromAxisAngle(axle, car.station / (bodyScale * 0.36))
      }
    },
    dispose() {
      disposed = true
      release()
    },
  }
}
