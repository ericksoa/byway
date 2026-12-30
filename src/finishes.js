import * as T from 'three'

// The glass reflects the sky and reveals a recessed room as the view moves.
// Room coordinates, projected shades and fixtures are anchored to each bay.
function glazing(darkness, reflection) {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.19,
    metalness: 0.36,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.dusk = darkness
    shader.uniforms.neighbors = { value: reflection }
    shader.vertexShader =
      `
      varying vec2 roomUV;
      flat out float suite;
      varying vec3 localView;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      suite=floor(uv.x*.5);
      roomUV=uv-vec2(suite*2.,floor(uv.y*.5)*2.);
      vec3 delta=cameraPosition-position;
      localView=vec3(dot(delta,vec3(normal.z,0.,-normal.x)),delta.y,abs(dot(delta,normal)));
    `,
      )
    shader.fragmentShader =
      `
      varying vec2 roomUV;
      flat in float suite;
      varying vec3 localView;
      uniform float dusk;
      uniform sampler2D neighbors;
    ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec2 q=roomUV;
        float roll=fract(sin(suite*27.17+19.17)*19837.71);
        float warm=fract(sin(suite*15.37+8.44)*14813.21);
        vec2 ray=clamp(localView.xy/max(.2,localView.z),-4.,4.);
        vec2 parallax=q-.34*ray;
        float border=min(min(q.x,1.-q.x),min(q.y,1.-q.y));
        vec2 aa=min(fwidth(q),vec2(.21));
        float casing=1.-smoothstep(.018,.027+aa.x,border);
        float mullion=1.-smoothstep(.007,.011+aa.x,abs(q.x-.50));
        float transom=1.-smoothstep(.009,.012+aa.y,abs(q.y-.735));
        float frame=max(casing,max(mullion,transom));
        float wall=step(1.,max(abs(parallax.x-.5),abs(parallax.y-.5))*2.);
        float blinds=smoothstep(1.02-.84*roll,1.04-.84*roll,q.y)*step(.46,warm);
        float slat=.58+.22*cos(168.*q.y)*clamp(1.-aa.y*36.,0.,1.);
        vec2 reflected=vec2(atan(ray.x),atan(ray.y))*.23+vec2(suite*.049,.32);
        vec3 skyline=texture2D(neighbors,reflected).rgb;
        float bounce=.46+.48*pow(1.-normalize(localView).z,1.4);
        diffuseColor.rgb=mix(diffuseColor.rgb*(.25+.19*wall),skyline*1.26,bounce);
        diffuseColor.rgb+=vec3(.32,.31,.28)*blinds*slat;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.049,.051),frame);
      `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
        #include <emissivemap_fragment>
        vec3 lampColor=mix(vec3(.43,.62,.81),vec3(1.,.57,.24),warm);
        float ceiling=step(.82,parallax.y)*step(parallax.y,.87);
        float roomLight=(.17+.5*roll+.39*ceiling)*(.68+.3*wall);
        float interior=.025+.94*dusk;
        totalEmissiveRadiance += lampColor*roomLight*interior*(1.-frame)*step(.61,roll)*(.96-blinds*.56);
      `,
        )
  }
  return material
}

export function finishes(map, walls, stage) {
  const darkness = { value: 0 }
  const textures = []
  function tile(name) {
    const albedo = map(name + '-albedo')
    const props = { map: albedo, roughness: 0.92 }
    textures.push(albedo)
    if (stage >= 2) {
      const arm = map(name + '-arm'),
        normal = map(name + '-normal')
      normal.colorSpace = arm.colorSpace = T.NoColorSpace
      Object.assign(props, {
        roughnessMap: arm,
        aoMap: arm,
        aoMapIntensity: 0.7,
        normalMap: normal,
        normalScale: new T.Vector2(0.61, 0.61),
      })
      textures.push(arm, normal)
    }
    return new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, ...props })
  }
  const make = (roughness, metalness) =>
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness, metalness })
  const materials = {
    stucco: tile('grey_plaster_03'),
    ashlar: tile('concrete_tile_facade'),
    kiln: tile('dark_brick_wall'),
    structure: make(0.71, 0.09),
    aluminum: make(0.36, 0.67),
    shadow: make(0.89, 0.05),
    glazing: glazing(darkness, walls[0].map),
  }
  return {
    materials,
    clad: (mesh) => cladTower(mesh, darkness, walls),
    night: (v) => {
      darkness.value = v
    },
    dispose() {
      for (const m of Object.values(materials)) m.dispose()
      for (const tex of textures) tex.dispose()
    },
  }
}

// Some contributed towers have carefully measured massing but only one
// paint color per face. Add scale to broad vertical wall panels without
// texturing the roofs, spires, civic sculptures or trusses as offices.
export function cladTower(mesh, dark, maps) {
  const geo = mesh.geometry
  const size = geo.boundingBox.getSize(new T.Vector3())
  if (
    size.y < 35 ||
    Math.min(size.x, size.z) < 18 ||
    Math.max(size.x, size.z) > 220 ||
    /bridge|needle|mast|wheel|statue|monument|arch/i.test(mesh.name)
  )
    return
  const uv = []
  const { position, normal } = geo.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i)
    const u = x * normal.getZ(i) - z * normal.getX(i)
    uv.push(u / 14, position.getY(i) / 17.5)
  }
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.stone = { value: maps[2].map }
    shader.uniforms.towerGlass = { value: maps[0].map }
    shader.uniforms.darkness = dark
    shader.vertexShader =
      'varying vec2 wallBay; varying float vertical;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n wallBay=uv;vertical=1.-smoothstep(.015,.18,abs(normal.y));',
      )
    shader.fragmentShader =
      'varying vec2 wallBay; varying float vertical; uniform sampler2D towerGlass,stone; uniform float darkness;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        float darkGlass=1.-smoothstep(.04,.14,diffuseColor.r);
        vec3 grating=mix(texture2D(stone,wallBay).rgb,texture2D(towerGlass,wallBay).rgb,darkGlass);
        vec3 base=max(vec3(.4),diffuseColor.rgb*1.38)*grating;
        diffuseColor.rgb=mix(diffuseColor.rgb,base,vertical);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
        #include <emissivemap_fragment>
        float lit=step(.68,fract(sin(dot(floor(wallBay*5.),vec2(34.7,13.2)))*47366.42));
        totalEmissiveRadiance+=vertical*darkness*lit*grating*vec3(1.78,1.28,.87);`,
        )
  }
}
