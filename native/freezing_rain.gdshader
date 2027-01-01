shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, skip_vertex_transform, fog_disabled;

// Per-instance centers are random in a periodic volume. Rebase at the
// camera only after advection so neither a pan nor a cut carries the rain.
uniform float seconds;
uniform float darkness;
uniform vec3 wind;
uniform vec3 eye_velocity;
varying float coverage;
varying float opacity;

void vertex() {
 vec3 seed = INSTANCE_CUSTOM.xyz;
 float small = step(.35,INSTANCE_CUSTOM.w);
 float size = mix(19.,45.,small);
 float shimmer = fract(seed.x*72.1+seed.z*16.3);
 float speed = 4.1+shimmer*3.6;
 float phase = seed.y*6.283;
 float eddy = seconds*.86+phase;
 vec3 displacement = vec3(wind.x*seconds+1.4*sin(eddy),-speed*seconds,.53*cos(eddy+phase));
 vec3 d = mod(seed*size+displacement-CAMERA_POSITION_WORLD+size*.5,vec3(size))-size*.5;
 vec3 q = mat3(VIEW_MATRIX)*d;
 vec3 velocity=mat3(VIEW_MATRIX)*(vec3(wind.x+1.2*cos(eddy),-speed,-.46*sin(eddy+phase))-eye_velocity);
 float depth=max(.1,-q.z);
 vec2 motion=velocity.xy+q.xy/depth*velocity.z;
 vec2 axis=normalize(motion+vec2(.0001,.0001));
 float width=clamp(.0032+depth*.00089,.004,.031);
 float length_m=clamp(length(motion)*(.007+.008*shimmer),width*2.,.35);
 vec2 point=vec2(-axis.y,axis.x)*VERTEX.x*width+axis*VERTEX.y*length_m;
 VERTEX=q+vec3(point,0.);
 coverage=(1.-smoothstep(.39,.5,max(max(abs(d.x),abs(d.y)),abs(d.z))/size))*smoothstep(.9,2.,depth);
 opacity=(.18+.48*shimmer)*mix(.87,.65,small)*mix(1.,.72,darkness);
}

void fragment(){
 float alpha=(1.-smoothstep(.05,.52,abs(UV.x-.5)))*(1.-smoothstep(.28,.50,abs(UV.y-.5)));
 ALBEDO=vec3(.74,.87,1.)*mix(1.36,.65,darkness);
 ALPHA=alpha*opacity*coverage;
}
