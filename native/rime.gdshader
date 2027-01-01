shader_type spatial;
render_mode cull_back, depth_draw_never;
#include "res://ice.gdshaderinc"
// A second, translucent film on the existing body. Use car-local space
// so crystals stay attached to the car through banking and steering.
uniform bool glass = false;
varying vec3 local_p;
varying vec3 local_n;
void vertex(){
 local_p=VERTEX;
 local_n=NORMAL;
 VERTEX+=NORMAL*(glass?.0015:.002);
}
void fragment(){
 vec3 p=local_p;
 float noise=ice_frost(p*3.5);
 vec2 uv=vec2(p.x+.723*p.z,p.y);
 float run=ice_noise(uv*vec2(119.,5.));
 float grain=ice_noise(uv*vec2(49.,157.));
 float up=smoothstep(.2,.94,local_n.y+noise*.38);
 float ice=up*(.20+.34*noise)+.034*run;
 float road=1.-smoothstep(.19,.48,p.y);
 if(glass){
   // Leave an open band at eye height, with frozen runnels on the
   // outside of the seal and at both of the cold vertical pillars.
   float cold=smoothstep(.08,.21,abs(p.y-1.045)+.06*noise);
   cold=max(cold,smoothstep(.53,.83,abs(p.x))*smoothstep(.38,.84,abs(local_n.z)));
   ice=.023+.065*noise+(.24+.64*grain)*cold+.12*pow(run,3.);
 }else{
   ice+=road*(.13+.27*noise);
 }
 ALBEDO=vec3(.57,.73,.83)*(.69+.4*noise+.2*grain);
 if(!glass) ALBEDO=mix(ALBEDO,vec3(.15,.18,.18),road);
 ROUGHNESS=.1+.45*grain;
 SPECULAR=.65;
 ALPHA=clamp(ice,0.,.93);
}
