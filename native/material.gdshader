shader_type spatial;
#include "res://ice.gdshaderinc"
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;
uniform sampler2D base : source_color, filter_linear_mipmap_anisotropic,repeat_enable;
uniform sampler2D packed : filter_linear_mipmap_anisotropic,repeat_enable;
uniform sampler2D relief : hint_normal,filter_linear_mipmap_anisotropic,repeat_enable;
uniform sampler2D emission_map : source_color,filter_linear_mipmap_anisotropic,repeat_enable;
uniform bool texture_on=false;
uniform bool packed_on=false;
uniform bool relief_on=false;
uniform bool emit_on=false;
uniform bool flip_y=false;
uniform bool clamped=false;
uniform bool glazing=false;
uniform bool survey_wall=false;
uniform bool tower=false;
uniform float night=0.;
uniform float panel_power=0.;
uniform sampler2D stone_facade : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D glass_facade : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform bool painted=false;
uniform bool sheeting=false;
uniform bool transit_screen=false;
uniform bool scatter=false;
uniform vec2 tiling=vec2(1.);
uniform vec2 shift=vec2(0.);
uniform vec3 tint=vec3(1.);
uniform vec3 emit=vec3(0.);
uniform float gloss=0.8;
uniform float metal=0.0;
uniform float cutout=0.;
varying vec3 world_point;
void vertex(){
 world_point=(MODEL_MATRIX*vec4(VERTEX,1.)).xyz;
}
void fragment(){
 vec2 q=UV*tiling+shift;
 if(flip_y){q.y=1.-q.y;}
 if(clamped){q=clamp(q,vec2(.0004),vec2(.9996));}
 vec4 photo=texture_on?texture(base,q):vec4(1.);
 if(photo.a<cutout) discard;
 ALBEDO=photo.rgb*tint*COLOR.rgb;
 vec3 data=packed_on?texture(packed,q).rgb:vec3(1.);
 ROUGHNESS=clamp(gloss*data.g,.07,1.);
 METALLIC=metal*(packed_on?data.b:1.);
 if(survey_wall){
  // Window backs share the photo texture; blue carries the roughness mask.
  ALBEDO=photo.rgb*tint*COLOR.r;
  ROUGHNESS=mix(.18,ROUGHNESS,COLOR.b);
 }
 AO=mix(1.,data.r,.73);
 EMISSION=emit*(emit_on?texture(emission_map,q).rgb:vec3(1.));
 if(panel_power>0.) EMISSION+=panel_power*smoothstep(0.,.85,night)*max(vec3(0.),ALBEDO-vec3(.018));
 if(transit_screen){
   // Sky fill on the curved aluminum in the deep street canyon. Only
   // the patterned panels use the second repeat of the shared texture.
   float day=1.-smoothstep(.0,.82,night);
   if(UV.x>1.5){
     vec3 world_n=normalize(mat3(INV_VIEW_MATRIX)*NORMAL);
     float sky=clamp(.5+1.46*world_n.y+.91*(world_n.x-world_n.z),.06,.98);
     vec3 bounce=vec3(.87,.94,1.)*(.25+.48*sky);
     EMISSION+=ALBEDO*bounce*(.055+.945*day);
     ALBEDO*=.79;
     ROUGHNESS=.43;
     METALLIC=.28;
   }else{
     EMISSION+=ALBEDO*vec3(.89,.95,1.)*(.026+.066*day);
   }
 }
 if(relief_on) {
  // Construct the tangent frame from the actual projected texture footprint.
  vec3 dx=dFdx(VERTEX),dy=dFdy(VERTEX);
  vec2 s=dFdx(q),t=dFdy(q);
  vec3 n=normalize(NORMAL);
  vec3 d0=cross(dy,n),d1=cross(n,dx);
  vec3 tangent=d0*s.x+d1*t.x;
  vec3 bitangent=d0*s.y+d1*t.y;
  float len=inversesqrt(max(1e-13,max(dot(tangent,tangent),dot(bitangent,bitangent))));
  vec3 fine=texture(relief,q).xyz*2.-1.;
  fine.y=-fine.y;
  NORMAL=normalize(n*max(.4,fine.z)+.72*len*(fine.x*tangent+fine.y*bitangent));
 }
 if(tower) {
  // The browser uses onBeforeCompile to dress broad vertical tower
  // faces. Keep its measured UV scales and exclude roofs and spires.
  float vertical=1.-smoothstep(.015,.18,abs((mat3(INV_VIEW_MATRIX)*NORMAL).y));
  float glass=1.-smoothstep(.04,.14,COLOR.r);
  vec2 uv=vec2(UV.x,1.-UV.y);
  vec3 detail=mix(texture(stone_facade,uv).rgb,texture(glass_facade,uv).rgb,glass);
  ALBEDO=mix(ALBEDO,max(vec3(.4),ALBEDO*1.38)*detail,vertical);
  ROUGHNESS=mix(ROUGHNESS,.20,glass*vertical);
  float lit=step(.68,fract(sin(dot(floor(UV*5.),vec2(34.7,13.2)))*47366.42));
  EMISSION+=lit*night*vertical*detail*vec3(1.4,1.1,.7);
 }
 if(glazing) {
  float window=1.-smoothstep(.25,.52,data.g);
  ROUGHNESS=mix(ROUGHNESS,.14,window);
  METALLIC=mix(METALLIC,.58,window);
  ALBEDO*=1.-.42*window;
 }
 if(sheeting) {
  // Headlight return peaks when viewed near the illumination axis.
  float cone = pow(max(0.,dot(normalize(NORMAL), normalize(VIEW))), 7.);
  float falloff = 1. - smoothstep(62., 192., length(VERTEX));
  EMISSION *= .38 + 1.36 * cone * falloff;
  if (!FRONT_FACING) {
   ALBEDO=vec3(.24,.26,.25);
   EMISSION=vec3(0.);
  }
 }
 if(painted){
  SPECULAR=.27;
  ROUGHNESS=max(ROUGHNESS,.43);
 }
 if(scatter) {
  vec3 ground=COLOR.rgb;
  float green=smoothstep(.04,.25,ground.g-ground.r);
  ALBEDO=mix(ALBEDO,ALBEDO*vec3(.61,1.04,.47),green);
 }

 if(byway_ice>.001 && !sheeting && !glazing && !transit_screen){
   vec3 nn=normalize(mat3(INV_VIEW_MATRIX)*NORMAL);
   float deposit=ice_frost(world_point);
   float shelf=smoothstep(.20,.82,nn.y+.35*(deposit-.44));
   float side=max(nn.x,0.)*.11;
   float ice=byway_ice*clamp(shelf*(.58+.38*deposit)+side,0.,1.);
   ALBEDO=mix(ALBEDO,vec3(.56,.69,.8)*(.78+.36*deposit),ice);
   ROUGHNESS=mix(ROUGHNESS,.22+.29*deposit,ice);
   SPECULAR=mix(.5,.59,ice);
 }

}
