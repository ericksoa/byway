shader_type spatial;
#include "res://ice.gdshaderinc"
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;

// 0 canopy depth slices, 1 branch sprays, 2 ferns and grasses,
// 3 bark, 4 legacy silhouettes, 5 blades, 6 broadleaf, 7 verge tufts.
uniform int plant_kind = 0;
uniform sampler2D foliage_map : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D bark_normal : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform float cutoff = 0.34;
uniform float sway_metres = 0.068;
uniform float wind_time = 0.0;
varying vec2 patch_uv;
varying vec3 frozen_world;
varying float light_variation;

void vertex() {
	vec3 p = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	frozen_world = p;
	float tiles = plant_kind == 0 ? 4.0 : 2.0;
	patch_uv = fract(UV * tiles);
	if (plant_kind == 6) {
		patch_uv = fract(UV * vec2(4.0,8.0));
	}
	if (plant_kind == 7) {
		patch_uv = vec2(fract(UV.x * 4.0), UV.y);
	}
	if (plant_kind == 4) {
		patch_uv = UV;
	}
	light_variation = sin(dot(p.xz, vec2(0.52, 0.37)) + p.y * 0.27);
	if (plant_kind != 3) {
		float flex = smoothstep(0.08, 1.0, patch_uv.y);
		// Slow gusts are coherent across the crown. A second, smaller wave
		// bends only the soft tips. Time is supplied by playback, not TIME.
		float gust = sin(dot(p.xz, vec2(0.23, 0.108)) + wind_time * 0.81);
		float ripple = sin(dot(p, vec3(0.72, 0.87, -0.53)) + wind_time * 2.32);
		float sway = (0.76 * gust + 0.24 * ripple) * flex * sway_metres;
		// Gust fronts travel east to west. Loaded branches droop and
  // return with a slower motion than unladen leaves.
  float front=sin(.19*p.x+wind_time*1.7+.08*p.z);
  vec2 lean=vec2(-1.,.075)*(1.95+front*.95+ripple*.35)*flex*sway_metres;
  VERTEX.xz += mix(vec2(.88,.47)*sway,lean,byway_ice);
  VERTEX.y-=byway_ice*flex*sway_metres*1.26;
		VERTEX.y -= abs(sway) * 0.12;
	}
}

vec3 trunk_normal(vec3 n, vec3 p, vec2 uv, vec3 tangent_normal) {
	vec3 gx = dFdx(p);
	vec3 gy = dFdy(p);
	vec2 a = dFdx(uv);
	vec2 b = dFdy(uv);
	float winding = sign(a.x * b.y - a.y * b.x);
	vec3 t = gx * b.y - gy * a.y;
	vec3 v = gy * a.x - gx * b.x;
	t *= winding * inversesqrt(max(dot(t, t), 1e-18));
	v *= winding * inversesqrt(max(dot(v, v), 1e-18));
	return normalize(n * max(0.39, tangent_normal.z)
		+ 0.78 * (t * tangent_normal.x + v * tangent_normal.y));
}

void fragment() {
	// UVs originate in Three.js using bottom-left image coordinates.
	vec2 st = vec2(UV.x, 1.0 - UV.y);
	vec3 normal = normalize(NORMAL);
	if (dot(normal, VIEW) < 0.0) {
		normal = -normal;
	}
	vec4 texel = vec4(1.0);
	if (plant_kind != 5) {
		texel = texture(foliage_map, st);
	}
	if (plant_kind == 3) {
		vec3 grain = texture(bark_normal, st).rgb * 2.0 - 1.0;
		NORMAL = trunk_normal(normal, VERTEX, UV, grain);
		ALBEDO = texel.rgb * COLOR.rgb;
		ROUGHNESS = clamp(0.95 - 0.09 * texel.g, 0.76, 0.98);
		SPECULAR = 0.24;
		AO = 0.83 + 0.15 * grain.z;
		BACKLIGHT = vec3(0.0);
	} else {
		// Preserve the photographed opacity in both colour and shadow
		// passes. Relax the cutoff slightly as the mip footprint expands.
		float distant = smoothstep(24.0, 134.0, length(VERTEX));
		float threshold = cutoff * (1.0 - 0.23 * distant);
		if (texel.a < threshold) {
			discard;
		}
		float tip = patch_uv.y;
		float spread = 2.0 * patch_uv.x - 1.0;
		float thin = smoothstep(0.02, 0.19, texel.g - 0.51 * texel.r);
		float transmission = 0.21 + thin * 0.59;
		float open_sky = 0.53 + 0.47 * tip;
		if (plant_kind == 0 || plant_kind == 6) {
			// The atlas rows separate front, middle and rear foliage.
			float row = mod(floor(UV.y * (plant_kind == 6 ? 8.0 : 4.0)), 4.0);
			float core = 1.0 - step(0.5, abs(row - 2.0));
			float density = (1.0 - spread * spread) * (1.0 - 0.69 * tip);
			open_sky = clamp(1.02 - density * (0.37 + 0.26 * core), 0.43, 1.0);
			transmission *= 1.0 - 0.43 * core;
		}
		// A gently rounded normal across each patch avoids the hard hinge
		// between intersecting branch sprays and keeps underside light soft.
		vec3 up = mat3(VIEW_MATRIX) * vec3(0.0, 1.0, 0.0);
		vec3 across = cross(up, normal);
		float rake = plant_kind == 5 ? 0.38 : 0.67;
		NORMAL = normalize(normal * 0.43 + up * (rake + tip * 0.24)
			+ across * spread * 0.31 + VIEW * 0.11);
		vec3 pigment = texel.rgb * COLOR.rgb * (0.95 + 0.09 * light_variation);
		ALBEDO = pigment * mix(0.71, 1.04, open_sky);
		ROUGHNESS = mix(0.86, 0.64, thin);
		SPECULAR = 0.23;
		AO = open_sky;
		AO_LIGHT_AFFECT = 0.24;
		BACKLIGHT = pigment * vec3(0.75, 0.98, 0.51) * transmission * open_sky;
	}

 if(byway_ice>.001){
   float fine=ice_frost(frozen_world);
   vec3 nn=normalize(mat3(INV_VIEW_MATRIX)*NORMAL);
   float top=plant_kind==3 ? .04+.19*max(0.,nn.x) : .19+.47*smoothstep(.08,.96,patch_uv.y)+.18*max(0.,nn.x);
   float rim=smoothstep(.16,.80,top+.76*(fine-.5));
   if(plant_kind!=3)rim*=.62+.38*smoothstep(.02,.50,texel.g);
   float luma=dot(ALBEDO,vec3(.28,.56,.16));
   vec3 dormant=mix(ALBEDO,vec3(.67,.8,.93)*luma,.71);
   vec3 glaze=mix(dormant,vec3(.49,.64,.79)*(.33+1.5*luma+.27*fine),rim);
   ALBEDO=mix(ALBEDO,glaze,byway_ice);
   BACKLIGHT=mix(BACKLIGHT,vec3(.045,.062,.084)*rim,byway_ice);
   ROUGHNESS=mix(ROUGHNESS,.27+.26*fine,byway_ice);
   SPECULAR=mix(SPECULAR,.57,byway_ice);
 }

}
