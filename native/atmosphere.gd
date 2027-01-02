extends RefCounted

var env := Environment.new()
var sun := DirectionalLight3D.new()
var night := 0.0
var probe := ReflectionProbe.new()
var _last_probe := Vector3.INF
var mat := ShaderMaterial.new()
var last_hour := -1.0
var ice := false


func _sky_texture(name: String) -> ImageTexture:
	var image = Image.load_from_file(
		ProjectSettings.globalize_path("res://sky/" + name + "_puresky.hdr")
	)
	image.generate_mipmaps()
	return ImageTexture.create_from_image(image)


func set_hour(latitude: float, hour: float) -> bool:
	# Update lighting at short solar intervals. Rebuilding the sky's radiance
	# map every frame would waste GPU time when the clock barely moves.
	if abs(hour - last_hour) < .0012:
		return false
	last_hour = hour
	var low = deg_to_rad(latitude)
	var a = (hour - 12.) * PI / 12.
	var direction = Vector3(-sin(a), cos(low) * cos(a), sin(low) * cos(a)).normalized()
	night = 1. - smoothstep(-.16, .043, direction.y)
	var noon = smoothstep(.056, .51, direction.y)
	var sky_blend = smoothstep(.54, .65, noon)
	mat.set_shader_parameter("solar", direction)
	mat.set_shader_parameter("day_sky", sky_blend)
	mat.set_shader_parameter("light_level", lerpf(.83, 1.32, sky_blend))
	mat.set_shader_parameter("dark", night)
	# Daylight bounces into shaded facades and underpasses. Lift the diffuse
	# contribution only, retaining the sky map for specular reflections.
	env.ambient_light_energy = lerpf(1.04, .37, night)
	env.ambient_light_sky_contribution = lerpf(.69,.80,night)
	env.adjustment_contrast = lerpf(1.065,1.16,night)
	env.tonemap_exposure = lerpf(.81, 1.45, night)
	env.fog_light_energy = lerpf(1.0, .15, night)
	sun.light_color = Color("#ffb36b").lerp(Color("#fff4dd"), noon).lerp(Color("#b7ceff"), night)
	sun.light_energy = lerpf(1.58 + noon * 1.1, .10, night)
	# Fade the grazing sun below the horizon before switching shadow direction.
	if direction.y < 0.:
		sun.light_energy = .10 * smoothstep(.0, .16, -direction.y)
		direction = -direction
	else:
		sun.light_energy *= smoothstep(.0, .042, direction.y)
	if ice:
		env.fog_density = .0046
		env.fog_light_color = Color(.70, .78, .84)
		env.fog_aerial_perspective = .45
		env.fog_sky_affect = .18
		env.volumetric_fog_density = .0026
		env.volumetric_fog_anisotropy = .19
		env.adjustment_saturation = .88
		env.adjustment_contrast = 1.11
		env.tonemap_exposure = lerpf(1.04, 1.44, night)
		env.ambient_light_energy = lerpf(1.23, .35, night)
		env.ambient_light_sky_contribution = .84
		sun.light_color = Color(.87, .94, 1.)
		sun.light_energy *= .29
		sun.light_angular_distance = 2.
		env.glow_hdr_threshold = .96
		env.glow_intensity = .32
	sun.look_at(-direction, Vector3.FORWARD if abs(direction.y) > .995 else Vector3.UP)
	return true


func install(root: Node3D, latitude: float, hour: float, global_illumination: bool):
	var world = WorldEnvironment.new()
	world.environment = env
	root.add_child(world)
	var sky = Sky.new()
	mat.shader = preload("res://sky.gdshader")
	mat.set_shader_parameter("cloud", _sky_texture("kloppenheim_06"))
	mat.set_shader_parameter("midday", _sky_texture("kloofendal_38d_partly_cloudy"))
	sky.sky_material = mat
	sky.radiance_size = Sky.RADIANCE_SIZE_256
	env.sky = sky
	env.background_mode = Environment.BG_SKY
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.ambient_light_color = Color(.73, .81, .98)
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_white = 4.0
	env.adjustment_enabled = true
	env.adjustment_saturation = 1.20
	env.ssr_enabled = true
	env.ssr_max_steps = 96
	env.ssr_depth_tolerance = .23
	env.ssao_enabled = true
	env.ssao_radius = 1.46
	env.ssao_power = 1.6
	env.ssao_detail = .74
	env.ssao_intensity = 2.25
	env.ssao_light_affect = .25
	env.ssil_enabled = true
	env.ssil_radius = 3.4
	env.ssil_intensity = 1.1
	env.sdfgi_enabled = global_illumination
	env.sdfgi_cascades = 4
	env.sdfgi_min_cell_size = 0.48
	env.sdfgi_use_occlusion = true
	env.sdfgi_energy = .89
	env.sdfgi_read_sky_light = true
	env.glow_enabled = true
	env.glow_normalized = true
	env.glow_hdr_threshold = 1.15
	env.glow_intensity = .28
	env.glow_strength = .83
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_ADDITIVE
	env.fog_enabled = true
	env.fog_density = .00019
	env.fog_sky_affect = .14
	env.fog_light_color = Color(.75, .83, .94)
	env.fog_sun_scatter = .055
	env.fog_aerial_perspective = .65
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = .00047
	env.volumetric_fog_anisotropy = .33
	env.volumetric_fog_sky_affect = .28
	env.volumetric_fog_length = 110.
	env.volumetric_fog_gi_inject = .19
	env.volumetric_fog_ambient_inject = .14
	root.add_child(sun)
	sun.shadow_enabled = true
	sun.shadow_bias = .032
	sun.shadow_normal_bias = 1.3
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_max_distance = 215.
	sun.directional_shadow_blend_splits = true
	sun.directional_shadow_split_1 = .078
	sun.directional_shadow_split_2 = .205
	sun.directional_shadow_split_3 = .46
	sun.light_angular_distance = .7
	sun.light_volumetric_fog_energy = .25
	set_hour(latitude, hour)
	probe.size = Vector3(74., 50., 74.)
	probe.max_distance = 225.
	probe.cull_mask = 1
	probe.intensity = .94
	probe.enable_shadows = true
	probe.update_mode = ReflectionProbe.UPDATE_ONCE
	probe.box_projection = true
	probe.blend_distance = 6.
	root.add_child(probe)


func refresh(p: Vector3):
	if p.distance_to(_last_probe) > 18.:
		_last_probe = p
		probe.position = p + Vector3.UP * 1.2
