shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;
uniform sampler2D rooms : source_color,filter_linear_mipmap_anisotropic,repeat_enable;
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

void fragment(){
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

 // Select from all four room interiors for street entrances, retaining
 // their selection as the sun sets rather than swapping a facade at dusk.
 float row=lobby?floor(furnishing.y*4.):floor(furnishing.y*2.);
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
 vec3 interior=texture(rooms,vec2(yaw,1.-(row+clamp(pitch,.02,.98))*.25)).rgb;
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
