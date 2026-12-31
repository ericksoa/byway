extends RefCounted

## The light mesh is offset from its pole. Recover the lens position from
## the exported geometry, including the transform of each lamp instance.
var _colors := PackedColorArray()
var _heights := PackedFloat32Array()
var _heads := PackedVector3Array()
var _spots: Array[SpotLight3D] = []
var _lights: Node3D
var _glow: StandardMaterial3D


func collect(obj: GeometryInstance3D, tint: Color) -> void:
	if obj is MultiMeshInstance3D:
		var source: MultiMesh = obj.multimesh
		var center := source.mesh.get_aabb().get_center()
		for i in source.instance_count:
			_colors.append(tint)
			_heights.append(center.y*source.get_instance_transform(i).basis.y.length())
			_heads.append(obj.transform * (source.get_instance_transform(i) * center))
	elif obj is MeshInstance3D:
		_colors.append(tint)
		_heights.append(obj.mesh.get_aabb().get_center().y)
		_heads.append(obj.transform * obj.mesh.get_aabb().get_center())


func _install(root: Node3D) -> void:
	_lights = Node3D.new()
	_lights.name = "Street lighting"
	root.add_child(_lights)
	# One transparent draw for the soft lens bloom. It obeys scene depth.
	var ramp := Gradient.new()
	ramp.offsets = PackedFloat32Array([0.0, 0.11, 0.29, 0.59, 1.0])
	ramp.colors = PackedColorArray(
		[
			Color(1, 1, 1, 0.9),
			Color(1, 1, 1, 0.48),
			Color(1, 1, 1, 0.14),
			Color(1, 1, 1, 0.035),
			Color(1, 1, 1, 0)
		]
	)
	var field := GradientTexture2D.new()
	field.gradient = ramp
	field.fill = GradientTexture2D.FILL_RADIAL
	field.fill_from = Vector2(0.5, 0.5)
	field.fill_to = Vector2(1.0, 0.5)
	_glow = StandardMaterial3D.new()
	_glow.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_glow.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	_glow.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_glow.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	_glow.albedo_texture = field
	_glow.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	var quad := QuadMesh.new()
	quad.size = Vector2(2.55, 2.55)
	quad.material = _glow
	var halos := MultiMesh.new()
	halos.transform_format = MultiMesh.TRANSFORM_3D
	halos.mesh = quad
	halos.instance_count = _heads.size()
	for i in _heads.size():
		var spot := SpotLight3D.new()
		spot.position = _heads[i] + Vector3.DOWN * 0.10
		spot.rotation.x = -PI * 0.5
		spot.light_color = _colors[i]
		spot.spot_angle = 65.0
		spot.spot_angle_attenuation = 1.38
		spot.spot_range = 3. * clampf(_heights[i], 6., 17.)
		spot.spot_attenuation = 1.86
		spot.light_specular = 0.72
		spot.light_volumetric_fog_energy = 0.34
		spot.distance_fade_enabled = true
		spot.distance_fade_begin = 116.0
		spot.distance_fade_length = 64.0
		spot.shadow_enabled = false
		_lights.add_child(spot)
		_spots.append(spot)
		halos.set_instance_transform(i, Transform3D(Basis.IDENTITY, spot.position))
	var glow := MultiMeshInstance3D.new()
	glow.multimesh = halos
	glow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	glow.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
	_lights.add_child(glow)


func set_night(root: Node3D, darkness: float) -> void:
	if _heads.is_empty():
		return
	var power := smoothstep(0.02, 0.73, darkness)
	if power < 0.001:
		if _lights != null:
			_lights.visible = false
		return
	if _lights == null:
		_install(root)
	_lights.visible = true
	for i in _spots.size():
		_spots[i].light_energy = 78.0 * power * pow(clampf(_heights[i], 6., 17.) / 7.69, 2.)
	_glow.albedo_color = Color(1.0, 0.80, 0.54, 0.77 * power)
