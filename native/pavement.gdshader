shader_type spatial;
#include "res://ice.gdshaderinc"
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;

// Only base colour textures are sRGB. Normal, occlusion and roughness are data.
uniform sampler2D base_scan : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D aggregate_scan : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D normal_scan : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D arm_scan : filter_linear_mipmap_anisotropic, repeat_enable;
uniform int surface_kind = 0;
uniform bool has_section = false;
uniform float repeat_metres = 3.0;
uniform float dampness : hint_range(0.0, 1.0) = 0.22;

// Across-road metres, route station, and the cross-section at each vertex.
// The same coordinates are used on either side of a streamed mesh boundary.
varying vec2 road_m;
varying vec4 section;

void vertex() {
	road_m = UV * 6.0;
	section = has_section ? CUSTOM0 : vec4(0.0);
}

float hash2(vec2 cell) {
	vec3 h = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
	h += dot(h, h.yzx + 33.33);
	return fract((h.x + h.y) * h.z);
}

float noise2(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
		mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0)), f.x), f.y);
}

// Area-filter millimetre features so they disappear naturally into the distance.
float seam(float distance_m, float radius_m) {
	float aa = max(0.0005, 0.58 * fwidth(distance_m));
	return (1.0 - smoothstep(radius_m - aa, radius_m + aa, abs(distance_m)))
		* min(1.0, 2.0 * radius_m / aa);
}

// Running bond in road metres. Each cell carries a mineral tint, a recessed
// joint and the two components of the worn, rounded shoulder of the stone.
vec4 pavingBlock(vec2 m, float sett, float grit) {
	vec2 span = mix(vec2(0.384, 0.192), vec2(0.212, 0.141), sett);
	vec2 footprint = max(fwidth(m), vec2(0.0001));
	vec2 coverage = footprint / span;
	float fade = 1.0 - smoothstep(0.21, 0.93, max(coverage.x, coverage.y));
	vec2 coord = m + (grit - 0.5) * mix(0.003, 0.009, sett);
	float row = floor(coord.y / span.y);
	float shift = hash2(vec2(row, 31.0)) - 0.5;
	coord.x += span.x * (0.5 * mod(row, 2.0) + shift * mix(0.05, 0.47, sett));
	vec2 tile = floor(coord / span);
	float mineral = hash2(tile) - 0.5;
	vec2 local = coord - (tile + 0.5) * span;
	float radius = mix(0.011, 0.024, sett) + 0.006 * mineral;
	vec2 edge = abs(local) - span * 0.5 + radius;
	vec2 rim = max(edge, vec2(0.0));
	float d = radius - length(rim) - min(max(edge.x, edge.y), 0.0);
	vec2 axis = edge.x > edge.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
	vec2 outward = sign(local) * (length(rim) > 0.0001 ? normalize(rim) : axis);
	float aa = max(0.001, dot(abs(outward), footprint) * 0.57);
	float gap = mix(0.0046, 0.0079, sett) + 0.002 * mineral;
	float mortar = 1.0 - smoothstep(gap - aa, gap + aa, d);
	float bevel = (1.0 - smoothstep(gap, gap + radius + aa, d)) * (1.0 - mortar);
	vec2 slope = outward * bevel * mix(0.26, 0.48, sett);
	return vec4(mineral * fade, mix(0.087, mortar, fade), slope * fade);
}

// Derive the UV basis from the actual road triangles. No precomputed tangents
// are needed, including on grade changes, wide turns and thin marking strips.
vec3 perturb(vec3 n, vec3 point, vec2 metres, vec2 slope) {
	vec3 px = dFdx(point);
	vec3 py = dFdy(point);
	vec2 ux = dFdx(metres);
	vec2 uy = dFdy(metres);
	float sign_uv = sign(ux.x * uy.y - uy.x * ux.y);
	vec3 t = (px * uy.y - py * ux.y) * sign_uv;
	vec3 b = (py * ux.x - px * uy.x) * sign_uv;
	t *= inversesqrt(max(1e-20, dot(t,t)));
	b *= inversesqrt(max(1e-20, dot(b,b)));
	return normalize(n + t * slope.x + b * slope.y);
}

void fragment() {
	vec2 m = road_m;
	float range_m = length(VERTEX);
	float close = 1.0 - smoothstep(14.0, 66.0, range_m);
	vec2 uv = m / repeat_metres;
	// Vary the registration of repairs over many metres. Keep all three
	// scanned channels in lockstep and the line paint at its surveyed UV.
	if (surface_kind == 0) {
		vec2 skew = vec2(noise2(m * vec2(0.34, 0.17)), noise2(m * 0.12 + 49.1));
		uv += (skew - vec2(0.5)) * 0.21;
	}
	vec3 albedo = texture(base_scan, uv).rgb;
	vec3 detail = texture(normal_scan, uv).rgb * 2.0 - 1.0;
	vec3 arm = texture(arm_scan, uv).rgb;
	float visibility = mix(1.0, arm.r, 0.68);
	float rough = arm.g;
	float metal = arm.b * 0.1;
	float strength = 0.70;
	float film = 0.0;
	float spec = 0.42;
	vec2 bevel_slope = vec2(0.0);
	vec3 tint = COLOR.rgb;

	if (surface_kind == 0) {
		float broad = noise2(m * vec2(0.19, 0.073));
		float coarse = noise2(m * vec2(0.52, 0.18));
		float grit = noise2(m * vec2(3.7, 1.3));
		// A second orientation breaks the scan repeat. Rotate its normal
		// back into the first UV frame before blending the two lobes.
		mat2 rotation = mat2(vec2(0.788, -0.616), vec2(0.616, 0.788));
		vec2 uv_b = rotation * uv * 0.93 + vec2(0.13, 0.475);
		float weight = smoothstep(0.21, 0.79, broad * 0.67 + coarse * 0.33);
		albedo = mix(albedo, texture(base_scan, uv_b).rgb, weight);
		vec3 second = texture(normal_scan, uv_b).rgb * 2.0 - 1.0;
		second.xy = transpose(rotation) * second.xy;
		detail = mix(detail, second, weight);
		vec3 packed = mix(arm, texture(arm_scan, uv_b).rgb, weight);
		visibility = mix(1.0, packed.r, 0.63);
		vec3 stone = texture(aggregate_scan, m / 2.1).rgb;
		albedo *= clamp(0.79 + 3.65 * stone, vec3(0.72), vec3(1.65));
		albedo *= clamp(tint * 1.39, vec3(0.21), vec3(1.1));
		albedo *= 0.84 + 0.19 * coarse + 0.14 * grit;

		vec3 aggregate = albedo;
		float route = step(0.1, section.x);
		float deck = route * step(1.5, section.w);
		float gutter = (1.0 - deck) * route * step(0.5, section.w);
		float edge_distance = section.x - abs(m.x);
		float shoulder = route * (1.0 - smoothstep(0.08, 0.77, edge_distance));
		float lane_width = max(1.75, section.z);
		float lane = (m.x - section.y) / lane_width;
		float lane_id = floor(lane + 0.5);
		float room = (section.x - abs(section.y + lane_id * lane_width)) / lane_width;
		float driven = smoothstep(0.08, 0.5, room);
		float lateral = (lane - lane_id) * lane_width;
		float drift = (noise2(vec2(lane_id, m.y * 0.073)) - 0.5) * 0.27;
		float track_gap = abs(abs(lateral + drift) - 0.79);
		float wheel = driven * route * (1.0 - smoothstep(0.045, 0.37, track_gap));
		float rubber = wheel * (0.33 + 0.43 * coarse + 0.24 * grit);
		float bonded = seam(abs(lateral) - 0.5 * lane_width, 0.013);
		float line = seam(mod(m.y + 2.4, 4.8) - 2.4, 0.016);
		float tar = seam(m.x + 0.073 * (coarse - 0.5) + 0.013 * grit, 0.011);
		float joint = route * mix(max(bonded, tar) * smoothstep(0.31, 0.81, coarse),
			max(bonded, line), deck);
		albedo = mix(albedo, albedo * vec3(1.45, 1.42, 1.37), deck);
		albedo *= 1.0 + 0.14 * shoulder - 0.27 * rubber;

		// Irregular, slightly darker utility cuts and narrow tar-sealed edges.
		vec2 block = vec2(lane_id, floor(m.y / 15.0));
		float seed = hash2(block);
		vec2 box = abs(vec2(lateral, mod(m.y, 15.0) - 7.5)
			- vec2((seed - 0.65) * 1.8, (hash2(block + 3.0) - 0.5) * 5.0))
			- vec2(0.39 + seed * 0.29, 0.35 + seed * 0.91);
		float cut = max(box.x, box.y) + (grit - 0.5) * 0.063;
		float repair = driven * step(0.795, seed) * route * (1.0 - deck) * close;
		float apron = repair * (1.0 - smoothstep(-0.012, 0.012, cut));
		float seal = max(seam(cut, 0.018) * repair, joint);
		float pan = gutter * (1.0 - smoothstep(0.213, 0.253, edge_distance));
		float lip = gutter * seam(edge_distance - 0.251, 0.011);
		albedo *= 1.0 - 0.34 * apron;
		albedo = mix(albedo, vec3(0.173, 0.164, 0.147) * (0.83 + 0.27 * grit), pan * 0.82);
		albedo *= 1.0 - 0.64 * max(seal, lip);
		albedo *= 1.0 - 0.44 * pan * (1.0 - smoothstep(0.0, 0.093, edge_distance));

		// A thin film forms first in rough depressions and dries in the tracks.
		float basin = 0.45 * coarse + 0.27 * grit + 0.28 * broad;
		float rough_basin = basin + 0.086 * (stone.r * 8.0 - 0.5) + (0.74 - packed.r) * 0.11;
		float retention = smoothstep(0.455, 0.74, rough_basin + 0.115 * shoulder - 0.14 * wheel);
		film = dampness * (0.11 + 0.89 * retention) * (1.0 - 0.8 * pan);
		rough = clamp(0.07 + packed.g * 0.77 + (grit - 0.5) * 0.11
			+ shoulder * 0.073 - rubber * 0.118 - 0.052 * apron + pan * 0.1, 0.36, 0.86);
		strength = mix(0.84, 0.48, rubber);

		// Flush iron covers occur only along streets with curb data.
		float id = floor(m.y / 53.0);
		float rnd = hash2(vec2(id, 4.0));
		vec2 p = vec2(m.x - (rnd - 0.48) * 1.32, mod(m.y, 53.0) - 13.0 - rnd * 24.0);
		float r = length(p);
		float aa = max(0.001, fwidth(r) * 0.66);
		float iron = (1.0 - smoothstep(0.37 - aa, 0.37 + aa, r)) * gutter * close;
		float rim = seam(r - 0.33, 0.013) + seam(r - 0.27, 0.006);
		float tread = seam(mod((p.x + p.y) * 0.707, 0.043) - 0.0215, 0.005);
		albedo = mix(albedo, vec3(0.073, 0.071, 0.065)
			* (0.87 + 0.21 * grit - 0.67 * rim + 0.29 * tread), iron);
		metal = mix(metal, 0.74, iron);
		rough = mix(rough, 0.52 - 0.11 * rim, iron);
		strength *= 1.0 - iron * 0.72;
		// Blocks replace the asphalt seams, tar patches and concrete joins on
		// explicitly mapped paving_stones and sett spans only.
		if (route > 0.5 && section.w > 2.5) {
			float sett = step(3.5, section.w);
			vec4 relief = pavingBlock(m, sett, grit);
			vec3 mineral = mix(vec3(0.148, 0.141, 0.129), vec3(0.116, 0.118, 0.122), sett);
			vec3 base_stone = mineral * (0.73 + 0.32 * coarse + 0.17 * grit + 0.46 * relief.x);
			albedo = (base_stone + 0.56 * aggregate) * (1.0 - 0.68 * relief.y - 0.15 * rubber);
			rough = 0.635 + 0.13 * relief.x + 0.20 * relief.y - 0.11 * rubber;
			film = mix(film, dampness * 0.89, relief.y);
			visibility *= 1.0 - 0.39 * relief.y;
			strength *= 0.61;
			bevel_slope = relief.zw;
		}
	} else if (surface_kind == 1) {
		float fine = noise2(m * vec2(85.0, 49.0));
		float grit = noise2(m * vec2(13.0, 9.0));
		float gloss = noise2(m * vec2(3.7, 0.48));
		float wear = grit * 0.43 + fine * 0.57;
		float near_paint = 1.0 - smoothstep(7.0, 34.0, range_m);
		float edge = 1.0 - abs(section.w);
		float chip = smoothstep(0.19, 0.32, wear + gloss * 0.15);
		float line_edge = smoothstep(-0.035, 0.03, edge - (0.18 * grit + 0.063 * fine) * near_paint);
		if ((chip * line_edge + 1.0 - near_paint) < 0.46) {
			discard;
		}
		// Preserve chroma if the mesh encoder normalized HDR paint colours.
		vec3 pigment = tint / max(0.001, max(max(tint.r, tint.g), tint.b));
		float grain = clamp(dot(albedo, vec3(0.89, 2.86, 0.29)), 0.56, 1.23);
		albedo = pigment * grain * mix(0.72, 0.49 + 0.22 * wear + 0.15 * gloss, near_paint);
		strength = 0.51;
		spec = 0.51;
		film = dampness * (0.16 + 0.68 * gloss);
		rough = clamp(arm.g * 0.57 + 0.08 * wear, 0.37, 0.68);
	} else {
		// Preserve the mesh's contact shade and real slab spacing. Fine
		// mortar joints and slight aggregate changes break up long sidewalks.
		float stain = noise2(m * vec2(1.1, 0.67));
		float speckle = noise2(m * vec2(12.0, 19.0));
		float slab = hash2(floor(m / 1.8));
		float score = seam(mod(m.y + 0.9, 1.8) - 0.9, 0.004);
		albedo *= vec3(1.01, 1.11, 1.22) * tint * (0.79 + 0.16 * slab + 0.24 * stain);
		albedo *= 1.0 - 0.33 * score;
		rough = clamp(arm.g + 0.085 * (speckle - 0.5), 0.54, 0.94);
		film = dampness * (0.06 + 0.64 * smoothstep(0.39, 0.73, stain));
		strength = 0.72;
		if (surface_kind == 3) {
			// The road detail batch also carries the dark drain slots and
			// the bright reflector lenses. Retain their original pigments.
			float peak = max(tint.r,max(tint.g,tint.b));
			if (peak < .075 || peak > .80) {
				albedo = tint;
				film = 0.0;
				rough = peak > .80 ? .27 : .82;
				strength = .14;
			} else {
				// Curb return UVs start at the top lip and run down the face.
				// Keep vertical concrete dry above the splash line.
				float stain_line = smoothstep(.015,.21,m.y) * (1.0-step(1.01,m.y));
				// Tints baked for a flat material need less attenuation when
				// multiplied by the captured concrete's own albedo and AO.
				albedo /= max(.16, peak);
				albedo *= .46 + .38*peak;
				albedo *= (.94 + .21*speckle) * (1.0-.25*stain_line);
				visibility *= .96-.12*stain_line;
				film *= .28;
				spec = .27;
			}
		}
	}
	float variance = 1.0 - clamp(length(detail), 0.0, 1.0);
	vec2 slope = detail.xy / max(0.42, detail.z);
	// Both windings occur on bridge returns and curb faces.
	vec3 geometric = normalize(NORMAL);
	if (dot(geometric, VIEW) < 0.0) {
		geometric = -geometric;
	}
	if (surface_kind == 3) {
		// Round the upper edge optically to catch light from the sky.
		vec3 up = mat3(VIEW_MATRIX) * vec3(0.0,1.0,0.0);
		float side = 1.0-smoothstep(.08,.42,abs(dot(up,geometric)));
		float lip = 1.0-smoothstep(.0,.045,m.y);
		geometric = normalize(geometric + up*side*(.18+.65*lip));
	}
	NORMAL = perturb(geometric, VERTEX, m, (slope * strength + bevel_slope) * (1.0 - 0.71 * film));
	ALBEDO = max(vec3(0.0), albedo * (1.0 - 0.39 * film));
	ROUGHNESS = clamp(mix(rough, 0.27, film) + variance * 0.30, 0.2, 0.96);
	METALLIC = metal;
	SPECULAR = spec;
	AO = visibility;
	AO_LIGHT_AFFECT = 0.23;
	CLEARCOAT = 0.28 * film;
	CLEARCOAT_ROUGHNESS = 0.16 + 0.13 * rough;

 if (byway_ice > .001) {
  float up = max((mat3(INV_VIEW_MATRIX)*geometric).y,0.);
  float mass = byway_ice * smoothstep(.24,.84,up);
  vec3 world = (INV_VIEW_MATRIX * vec4(VERTEX,1.)).xyz;
  // Ruts follow the road's lane references through bends. Keep the
  // cleared strips glassy; wind carries granules to the shoulder.
  float hard = surface_kind == 0 || surface_kind == 1 ? 1. : 0.;
  float lane = max(1.9,section.z);
  float drift=(noise2(vec2(m.y*.062,32.))-.5)*.25;
  float lateral = (fract((m.x-section.y)/lane+.5)-.5)*lane;
  float groove = abs(abs(lateral+drift)-.778);
  float flecks = ice_frost(world);
  float edge = smoothstep(-1.03,.10,abs(m.x)-section.x+.33*(flecks-.5));
  float abrasion = 1.-smoothstep(.085,.37,groove+.055*(flecks-.5));
  float scatter = smoothstep(.38,.8,flecks);
  float run = noise2(m*vec2(18.2,.17));
  float packed_ice = .22 + .37*scatter;
  if (has_section && surface_kind==0){
    packed_ice = .04 + .39*scatter + .12*run + .62*edge;
    packed_ice *= 1.-.91*abrasion;
  } else if(surface_kind==1) {
    packed_ice = .14+.32*scatter;
  } else if(surface_kind!=0) {
    packed_ice = .64+.3*scatter;
  }
  float crust = clamp(packed_ice,0.,1.);
  vec3 frozen = mix(ALBEDO*vec3(.51,.63,.74)+vec3(.022,.034,.041), vec3(.64,.77,.87)*(.62+.41*flecks),crust);
  // Ice over paint still transmits the underlying pigment.
  if(surface_kind==1) frozen=mix(ALBEDO,frozen,.42);
  ALBEDO=mix(ALBEDO,frozen,mass);
  float glass=hard*(1.-crust);
  ROUGHNESS=mix(ROUGHNESS,.57-.478*glass+.05*run,mass);
  SPECULAR=mix(SPECULAR,.51,mass);
  CLEARCOAT=mix(CLEARCOAT,.28+.67*glass,mass);
  CLEARCOAT_ROUGHNESS=mix(CLEARCOAT_ROUGHNESS,.065+.24*crust,mass);
  NORMAL=normalize(mix(NORMAL,geometric,mass*glass*.74));
 }

}
