shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;
uniform sampler2D rooms : source_color,filter_linear_mipmap_anisotropic,repeat_enable;
uniform sampler2D shops : source_color,filter_linear_mipmap_anisotropic,repeat_disable;
uniform sampler2D stores : source_color,filter_linear_mipmap_anisotropic,repeat_disable;
uniform float darkness=0.;
varying flat vec2 id;
varying vec2 panel;
varying vec3 eye;

void vertex(){
 id=floor(UV*.5);
 panel=UV-2.*id;
 vec3 p=(MODEL_MATRIX*vec4(VERTEX,1.)).xyz;
 vec3 delta=CAMERA_POSITION_WORLD-p;
 vec3 normal=normalize(MODEL_NORMAL_MATRIX*NORMAL);
 eye=vec3(dot(delta, vec3(normal.z,0.,-normal.x)),delta.y,abs(dot(delta,normal)));
}

float hash(float x){return fract(sin(x)*43758.5453);}

// Stable independent values for occupancy, blind position and colour. The
// encoded suite and glazing tint stay fixed as the camera or district moves.
vec3 apartment(vec3 p) {
 p=fract(p*vec3(.1031,.1030,.0973));
 p+=dot(p,p.yxz+33.33);
 return fract((p.xxy+p.yxx)*p.zyx);
}

vec3 roomTap(vec2 p,vec2 dx,vec2 dy) {
 return textureGrad(rooms,vec2(p.x,1.-p.y),vec2(dx.x,-dx.y),vec2(dy.x,-dy.y)).rgb;
}
vec3 shopDisplay(vec2 p, vec2 sx, vec2 sy, float kind) {
 if(kind<3.5)return textureGrad(stores,p,sx,sy).rgb;
 return textureGrad(shops,p,sx,sy).rgb;
}

// Retail optics. Both renderers use the same ray in units of window height.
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
// End retail optics.

void fragment(){
 if(id.y>=3.) {
  // COLOR.b carries width / height divided by ten on retail panes.
  float aspect=clamp(COLOR.b*10.,.25,9.9);
  ALBEDO=vec3(.022,.029,.035)+vec3(COLOR.rg,COLOR.g)*.081;
  ROUGHNESS=.095+.037*fract(id.x*.127);
  METALLIC=.12;
  SPECULAR=.68;
  EMISSION=retailInterior(panel,eye,id.x,id.y-3.,aspect,darkness);
 } else {
 vec3 choice=apartment(vec3(id,13.29)+COLOR.rgb*23.14);
 vec3 furnishing=apartment(vec3(id.yx,23.83)+COLOR.brg*42.72);
 float seed=hash(id.x*26.173+.759);
 float shade=hash(id.x*112.552+3.88);
 // A curtain-wall bay (1) is distinct from a street-level entrance (2).
 bool open_pane=id.y>=1.;
 bool lobby=id.y>=2.;
 vec2 q=panel;
 float bay_depth=mix(.61,1.37,furnishing.x);
 vec2 ray=clamp(eye.xy/max(.2,eye.z),-12.,12.)*bay_depth;
 vec2 t=mix(1.-q,q,step(vec2(0.),ray))/max(abs(ray),vec2(.0001));
 float depth=clamp(min(min(t.x,t.y),1.),0.,1.);
 vec2 hit=q-depth*ray;
 vec3 dir=normalize(vec3(hit-.5,depth-.37));
 float pitch=.5+asin(clamp(dir.y,-1.,1.))/PI;
 // Vary the view through the same physical opening: mirror selected
 // panoramas, change the angular field and vary the visible ceiling height.
 float orientation=mix(-1.,1.,step(.5,choice.z));
 float angle=atan(dir.x,dir.z)/TAU;
 float yaw=orientation*angle+seed+.032*(2.*choice.x-1.)*dir.x;
 pitch+=(furnishing.z-.5)*.135+(pitch-.5)*(.24*choice.z-.12);

 float row=roomIndex(id.y,id.x);
 vec2 aa=min(fwidth(q),vec2(.16));
 float edge=min(min(q.x,1.-q.x),min(q.y,1.-q.y));
 float frame=1.-smoothstep(.010,.019+aa.x,edge);
 if(!open_pane)frame=max(frame,1.-smoothstep(.005,.010+aa.x,abs(q.x-.5)));
 if(!open_pane)frame=max(frame,1.-smoothstep(.005,.009+aa.y,abs(q.y-.74)));
 vec2 blind_uv=q-ray*.045;
 float drape_length=smoothstep(.17,.68,choice.y)*(.16+.92*furnishing.x);
 float blind=smoothstep(.986-drape_length,1.012-drape_length+aa.y,blind_uv.y);
 float side_window=min(blind_uv.x,1.-blind_uv.x);
 float fabric=step(.53,choice.z)*(1.-smoothstep(.035,.12+.2*seed,side_window));
 float pleat=.70+.18*cos(78.*blind_uv.x)*clamp(1.-aa.x*19.,0.,1.);
 blind*=lobby?.42:1.;
 fabric*=lobby?.34:1.;
 float slat=.66+.34*cos(184.*blind_uv.y)*clamp(1.-35.*aa.y,0.,1.);
 float shade_edge=1.-smoothstep(.08,.34,depth);
 vec3 film=mix(vec3(.062,.099,.125),vec3(.098,.119,.13),seed);
 vec3 fabric_tone=mix(vec3(.26,.22,.165),vec3(.17,.21,.25),furnishing.z);
 float shade_amount=max(blind*slat,fabric*pleat);
 ALBEDO=mix(film*(.74+.41*choice.x)+fabric_tone*shade_amount,vec3(.034,.038,.041),frame);
 ROUGHNESS=mix(.081+.032*shade,.45,frame);
 METALLIC=mix(.68,.33,frame);
 SPECULAR=.89;
 vec3 interior=roomView(vec2(yaw,pitch),row);
 float visible=(1.-frame)*(1.-.91*max(blind,fabric))*(1.-.59*shade_edge);
 float daylight_gain=mix(.042,lobby?.33:.21,smoothstep(.14,.94,choice.x));
 vec3 day=interior*visible*daylight_gain*mix(vec3(.87,.94,1.),vec3(1.,.89,.77),furnishing.y);
 EMISSION=day;
 if(darkness>.0001){

  float lit=lobby?step(.11,choice.x):step(open_pane?.68:.57,choice.x);
  // Capped exposure prevents a bright wall in the scan turning into a
  // rectangular lightbox. The ceiling bounce gives depth to shaded rooms.
  vec3 inside=interior/(1.+1.55*interior);
  float cover=lobby?0.:smoothstep(.32,.66,choice.y)*(.23+.82*furnishing.x);
  float shades=smoothstep(1.-cover-.012,1.-cover+.014+aa.y,blind_uv.y);
  float sides=min(blind_uv.x,1.-blind_uv.x);
  float curtain=(lobby?0.:step(.69,choice.z))*(1.-smoothstep(.035,.23,sides));
  float folds=.73+.18*cos(83.*blind_uv.x)*clamp(1.-17.*aa.x,0.,1.);
  float fill=max(shades,curtain);
  float textile=mix(slat,folds,curtain);
  vec3 tint=mix(vec3(1.,.46,.16),vec3(1.,.78,.52),furnishing.y);
  tint=mix(tint,vec3(.52,.74,1.),step(.84,furnishing.z));
  float glow=.47+1.01*choice.z;
  float bounce=.045+.077*hit.y+.042*depth;
  vec3 room=mix(inside+bounce,vec3(.19*textile)+inside*.17,fill);
  float reveal=smoothstep(.0,.073,edge);
  vec3 lighting=room*tint*lit*glow*(lobby?1.54:1.);
  vec3 dim=inside*vec3(.018,.029,.046)+vec3(.001,.002,.004);
  EMISSION=mix(day,(dim+lighting)*(1.-frame)*(.47+.53*reveal)*(1.-.44*shade_edge),darkness);
 }
 }
}
