import * as T from 'three'
import { cladding } from './cladding.js'

// Kept in sync with the Metal shader by the retail optics contract test.
// WebGL's texture origin is opposite the exported image's top-left origin.
const retailShader = `// Retail optics. Both renderers use the same ray in units of window height.
// Only the display goods are cropped from the artwork, never a door or fascia.
// The same suite always selects the same room. Different rows hold
// dwellings, studios, lobbies, merchandise and dining rooms.
float roomIndex(float kind, float suite) {
 float slot=fract((suite+1.)*.61803399);
 if(kind<.5) return floor(slot*6.);
 if(kind<1.5) return 6.+floor(slot*3.);
 if(kind<2.5) return 9.+floor(slot*3.);
 if(kind==6.)return 14.;
 if(kind==4.||(kind>=7.&&kind<=9.))return 15.+floor(slot*3.);
 return 12.+floor(slot*2.);
}
vec3 roomView(vec2 angle, float tileIndex) {
 vec2 cell=vec2(mod(tileIndex,3.),floor(tileIndex/3.));
 vec2 uv=(cell+.5+vec2(fract(angle.x)-.5,clamp(angle.y,.0,1.)-.5)*(.95238095))/vec2(3.,6.);
 // Correct the panorama seam before choosing the mip level.
 vec2 dx=dFdx(angle),dy=dFdy(angle);
 dx.x-=round(dx.x);
 dy.x-=round(dy.x);
 vec2 sizeUV=vec2(.95238095)/vec2(3.,6.);
 return roomTap(uv,dx*sizeUV,dy*sizeUV);
}
vec4 displayCrop(float kind, bool alternate) {
 if(kind<.5) return alternate?vec4(824.,43.,1210.,275.):vec4(49.,43.,436.,275.);
 if(kind<1.5) return alternate?vec4(831.,404.,1177.,560.):vec4(86.,404.,461.,560.);
 if(kind<2.5) return alternate?vec4(883.,786.,1198.,913.):vec4(48.,786.,376.,913.);
 if(kind<3.5) return alternate?vec4(886.,982.,1171.,1214.):vec4(81.,982.,380.,1214.);
 if(kind<4.5) return alternate?vec4(784.,90.,1151.,219.):vec4(100.,90.,464.,219.);
 if(kind<5.5) return alternate?vec4(786.,346.,1185.,589.):vec4(73.,346.,472.,589.);
 if(kind<6.5) return alternate?vec4(809.,703.,1175.,841.):vec4(83.,703.,447.,841.);
 return alternate?vec4(822.,1002.,1160.,1168.):vec4(91.,1002.,445.,1168.);
}

vec3 retailInterior(vec2 q, vec3 toEye, float suiteID, float kind, float aspect, float nightMix) {
 vec3 key=fract((suiteID+1.)*vec3(.1031,.11369,.13787));
 key+=dot(key,key.yzx+31.32);
 key=fract((key.xxy+key.yzz)*key.zyx);
 vec2 sizeM=vec2(aspect,1.);
 vec2 ray=clamp(toEye.xy/max(toEye.z,.06),vec2(-18.),vec2(18.));
 vec2 limit=mix(1.-q,q,step(vec2(0.),ray))*sizeM/max(abs(ray),vec2(.0001));
 float depth=min(min(limit.x,limit.y),1.15+.43*key.x);
 vec2 back=(q-.5)*sizeM-ray*depth;
 vec3 dir=normalize(vec3(back,depth-.39));
 vec2 sphere=vec2(atan(dir.x,dir.z)*.15915494+key.y,.5+asin(clamp(dir.y,-1.,1.))*.31830989);
 vec3 room=roomView(sphere,roomIndex(3.+kind,suiteID));

 // The near display sits between the glazing and the back of the room.
 // Compute derivatives before wrapping coordinates to keep the mip level
 // stable across adjacent bays as they pass through the camera frustum.
 float offset=.115+.12*key.y;
 vec2 front=q-ray*offset/sizeM;
 float bays=clamp(floor(.48+aspect/(1.45+.52*key.z)),1.,4.);
 vec2 page=vec2(front.x*bays,1.-front.y);
 vec4 crop=displayCrop(kind,mod(floor(page.x)+floor(2.*key.x),2.)>.5);
 vec2 span=(crop.zw-crop.xy)/1254.;
 vec2 uv=crop.xy/1254.+span*vec2(fract(page.x),clamp(page.y,0.,1.));
 vec3 stock=shopDisplay(uv,dFdx(page)*span,dFdy(page)*span,kind);
 vec2 aa=min(fwidth(page),vec2(.16));
 float displayEdge=smoothstep(.0,.018+aa.x,min(fract(page.x),1.-fract(page.x)));
 float displayHeight=mix(.68,.95,key.z);
 float show=smoothstep(offset,offset+.045,depth)*displayEdge;
 show*=smoothstep(.025,.10+aa.y,front.y)*(1.-smoothstep(displayHeight-.17,displayHeight+aa.y,front.y));

 // Distinct, stable fixture positions in a deeper plane behind the display.
 vec2 ceiling=(q-ray*.41/sizeM)*vec2(max(1.,floor(aspect*1.34+.5)),1.);
 float w=min(.2,max(fwidth(ceiling.x),fwidth(ceiling.y)));
 vec2 bulb=vec2(fract(ceiling.x)-.5,(ceiling.y-.86)*1.3);
 float lamp=(1.-smoothstep(.018,.044+w,length(bulb)))*(1.-smoothstep(.05,.18,w));
 lamp*=smoothstep(.41,.46,depth);
 vec3 warm=mix(vec3(1.,.61,.31),vec3(1.,.89,.74),key.x);
 float openAtNight=mix(.11,1.,step(.12,key.y));
 float aisle=1.-step(.5,abs(floor(page.x)-floor(key.z*bays)));
 float stocking=mix(.86,.26,aisle*step(1.5,bays));
 vec3 light=mix(room*.64,stock*1.16,stocking*show)+warm*lamp*1.6;
 light*=mix(vec3(.81,.85,.89),warm*1.8*openAtNight,nightMix);
 float clearance=min(min(q.x,1.-q.x)*aspect,min(q.y,1.-q.y));
 float contact=smoothstep(.0,.08,clearance)*mix(.38,1.,smoothstep(.01,.22,depth));
 float transmit=1.-.85*pow(clamp(1.-normalize(toEye).z,0.,1.),3.);
 return light*contact*transmit;
}
// End retail optics.`

// The glass reflects the sky and reveals a recessed room as the view moves.
// Room coordinates, projected shades and fixtures are anchored to each bay.
function glazing(darkness, reflection, rooms, retail) {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.19,
    metalness: 0.36,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.dusk = darkness
    shader.uniforms.neighbors = { value: reflection }
    shader.uniforms.roomAtlas = { value: rooms }
    shader.uniforms.storeAtlas = { value: retail[0] }
    shader.uniforms.shopAtlas = { value: retail[1] }
    shader.vertexShader =
      `
      varying vec2 roomUV;
      flat out float suite;
      flat out float frameType;
      varying vec3 localView;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      suite=floor(uv.x*.5);
      frameType=floor(uv.y*.5);
      roomUV=uv-vec2(suite*2.,frameType*2.);
      vec3 delta=cameraPosition-position;
      localView=vec3(dot(delta,vec3(normal.z,0.,-normal.x)),delta.y,abs(dot(delta,normal)));
    `,
      )
    shader.fragmentShader =
      `
      varying vec2 roomUV;
      flat in float suite;
      flat in float frameType;
      varying vec3 localView;
      uniform float dusk;
      uniform sampler2D neighbors, roomAtlas, storeAtlas, shopAtlas;
      vec3 roomTap(vec2 coord,vec2 dx,vec2 dy) {
        return textureGrad(roomAtlas,coord,dx,dy).rgb;
      }
      vec3 shopDisplay(vec2 p, vec2 sx, vec2 sy, float kind) {
        p.y=1.-p.y;
        sx.y=-sx.y;
        sy.y=-sy.y;
        if(kind<3.5)return textureGrad(storeAtlas,p,sx,sy).rgb;
        return textureGrad(shopAtlas,p,sx,sy).rgb;
      }
      ${retailShader}
    ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        // reflectionProbe uses frame to blend the captured street reflection.
        float frame;
        if(frameType>=3.) {
          float aspect=clamp(diffuseColor.b*10.,.25,9.9);
          frame=.62*clamp(normalize(localView).z,0.,1.);
          diffuseColor.rgb=vec3(.022,.029,.035)+diffuseColor.rgg*.081;
          totalEmissiveRadiance+=retailInterior(roomUV,localView,suite,frameType-3.,aspect,dusk);
        } else {
        vec2 q=roomUV;
        float roll=fract(sin(suite*27.17+19.17)*19837.71);
        float warm=fract(sin(suite*15.37+8.44)*14813.21);
        // Ray against an open box with the front face on the glass.
        // Ground floor doors stay unshaded and use a larger interior.
        float shop=step(1.5,frameType);
        vec2 ray=clamp(localView.xy/max(.2,localView.z),-8.,8.);
        vec2 travel=ray*mix(.75,1.32,shop);
        vec2 limits=mix(1.-q,q,step(vec2(0.),travel))/max(abs(travel),vec2(.0001));
        float depth=min(1.,min(limits.x,limits.y));
        vec2 hit=q-depth*travel;
        // Reproject the hit around the centre of a photographed interior.
        // Reusing a room changes neither the displayed tenant nor its sign.
        vec3 dir=normalize(vec3(hit-.5,depth-.39));
        float yaw=atan(dir.x,dir.z)*.15915494+roll;
        float pitch=.5+asin(clamp(dir.y,-1.,1.))*.31830989;
        float row=roomIndex(frameType,suite);
        vec3 room=roomView(vec2(yaw,pitch),row);
        room*=.52+.48*smoothstep(.005,.21,depth);
        float border=min(min(q.x,1.-q.x),min(q.y,1.-q.y));
        vec2 aa=min(fwidth(q),vec2(.21));
        float casing=1.-smoothstep(.014,.023+aa.x,border);
        float mullion=(1.-smoothstep(.005,.010+aa.x,abs(q.x-.50)))*step(frameType,.5);
        float transom=(1.-smoothstep(.006,.012+aa.y,abs(q.y-.745)))*(1.-shop);
        frame=max(casing,max(mullion,transom));
        vec2 shadeCoord=q-ray*.038;
        float blinds=smoothstep(1.02-.84*roll,1.04-.84*roll,shadeCoord.y)*step(.46,warm)*(1.-shop);
        float slat=.58+.22*cos(168.*shadeCoord.y)*clamp(1.-aa.y*36.,0.,1.);
        float curtain=(1.-smoothstep(.14,.17,min(shadeCoord.x,1.-shadeCoord.x)))*step(warm,.28)*(1.-shop);
        float fold=.68+.22*sin(92.*shadeCoord.x)*clamp(1.-aa.x*20.,0.,1.);
        vec2 reflected=vec2(atan(ray.x),atan(ray.y))*.23+vec2(suite*.049,.32);
        vec3 skyline=texture2D(neighbors,reflected).rgb;
        skyline*=mix(vec3(.47,.63,.78),vec3(.86,.92,.94),roll);
        float bounce=.102+.36*pow(1.-normalize(localView).z,2.8);
        diffuseColor.rgb=mix(diffuseColor.rgb*.14,skyline*.57,bounce);
        diffuseColor.rgb+=vec3(.258,.242,.216)*(blinds*slat+curtain*fold);
        diffuseColor.rgb*=.50+.50*smoothstep(.01,.075,border);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.041,.043,.046),frame);
        vec3 lampColor=mix(vec3(.43,.62,.81),vec3(1.,.57,.24),warm);
        float lit=max(shop,step(.61,roll));
        float daylight=mix(.025,.126,roll)+.095*shop;
        // Lower the contrast of the reflected room at grazing incidence
        // and vary the reflected light with each pane's elevation.
        float grazing=1.-abs(normalize(localView).z);
        daylight*=1.-.51*grazing;
        float interior=mix(daylight,.013+lit*(.45+.59*warm),dusk);
        float contact=0.44+0.56*smoothstep(.006,.056,border);
        float visible=contact*(1.-frame)*max(0.,1.-blinds*.91-curtain*.89)*(1.-bounce);
        totalEmissiveRadiance += mix(vec3(1.),lampColor,dusk*.65)*room*interior*visible;
        }
      `,
      )
  }
  return material
}

export function finishes(map, walls, stage, retail) {
  const darkness = { value: 0 }
  const textures = []
  function tile([name, metres]) {
    function channel(label) {
      const texture = map(name + '-' + label, 'architecture')
      texture.repeat.setScalar(3 / metres)
      texture.colorSpace = label === 'albedo' ? T.SRGBColorSpace : T.NoColorSpace
      textures.push(texture)
      return texture
    }
    const props = { map: channel('albedo'), roughness: 0.94 }
    // Divide out the mean linear albedo of this scan so the roof colour
    // sampled from imagery survives multiplication on both renderers.
    if (name === 'roof_slates_03') props.color = new T.Color(1 / 0.17, 1 / 0.164, 1 / 0.144)
    if (stage >= 2) {
      const arm = channel('arm')
      Object.assign(props, {
        roughnessMap: arm,
        aoMap: arm,
        aoMapIntensity: 0.76,
        normalMap: channel('normal'),
        normalScale: new T.Vector2(0.78, 0.78),
      })
      if (name === 'painted_metal_shutter') Object.assign(props, { metalness: 0.75, metalnessMap: arm })
    }
    return new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, ...props })
  }
  const make = (roughness, metalness) =>
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness, metalness })
  const rooms = map('rooms', 'architecture')
  textures.push(rooms)
  if (!retail) {
    retail = [map('stores', 'surface'), map('shops', 'surface')]
    textures.push(...retail)
  }
  const materials = {
    ...Object.fromEntries(Object.entries(cladding).map(([key, spec]) => [key, tile(spec)])),
    structure: make(0.71, 0.09),
    lightbox: make(0.41, 0.03),
    tube: make(0.31, 0.04),
    forecourtLamp: make(0.3, 0),
    aluminum: make(0.36, 0.67),
    shadow: make(0.89, 0.05),
    glazing: glazing(darkness, walls[0].map, rooms, retail),
  }
  // Use the painted color as the luminous mask. A dark letter or
  // a steel support must stay dark even when its cabinet is backlit.
  for (const [name, gain] of [
    ['lightbox', 1.09],
    ['tube', 1.56],
    ['forecourtLamp', 3.0],
  ]) {
    const m = materials[name]
    m.customProgramCacheKey = () => 'backlit-panel-' + name
    m.onBeforeCompile = (shader) => {
      shader.uniforms.panelDarkness = darkness
      shader.fragmentShader =
        'uniform float panelDarkness;\n' +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           totalEmissiveRadiance += ${gain.toFixed(2)} * smoothstep(.0,.85,panelDarkness) * max(vec3(0.),diffuseColor.rgb-vec3(.018));`,
        )
    }
  }
  // Reuse the plaster scan's texture and relief for painted homes. Correct
  // its natural ochre bias with the measured mean linear colour of the scan.
  materials.paintedPlaster = materials.stucco.clone()
  materials.paintedPlaster.color.setRGB(1 / 0.325, 1 / 0.25, 1 / 0.165)
  return {
    materials,
    clad: (mesh) => {
      if (mesh.userData.paving) {
        // Project the scan in metres. Keep the edge joints aligned across
        // triangles, even where the local elevation changes.
        const { position, normal, uv } = mesh.geometry.attributes
        for (let i = 0; i < position.count; i++) {
          const x = position.getX(i),
            y = position.getY(i),
            z = position.getZ(i)
          const up = Math.abs(normal.getY(i)) > 0.65
          uv.setXY(
            i,
            (up ? x * 0.987 + z * 0.16 : x * normal.getZ(i) - z * normal.getX(i)) / 3,
            (up ? z * 0.987 - x * 0.16 : y) / 3,
          )
        }
        mesh.material.copy(materials.granite)
        mesh.material.name = 'Paving stone'
      } else cladTower(mesh, darkness, walls)
    },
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
  mesh.material.userData.tower = true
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
