extends RefCounted
## Wind is *from* the east. One world unit is a metre, X is east.
const EAST_MPH := 20.0
const WIND := Vector3(-EAST_MPH * .44704, 0., 0.)
var rain := ShaderMaterial.new()
var glass := ShaderMaterial.new()
var screen := ColorRect.new()
var _volume: MultiMeshInstance3D


func install(root: Node3D, stuck: bool):
	var drops := MultiMesh.new()
	drops.transform_format = MultiMesh.TRANSFORM_3D
	drops.use_custom_data = true
	drops.mesh = QuadMesh.new()
	drops.instance_count = 30500
	var rng := RandomNumberGenerator.new()
	rng.seed = 8484
	for i in drops.instance_count:
		drops.set_instance_transform(i, Transform3D.IDENTITY)
		drops.set_instance_custom_data(i, Color(rng.randf(), rng.randf(), rng.randf(), rng.randf()))
	drops.custom_aabb = AABB(Vector3.ONE * -33., Vector3.ONE * 66.)
	var volume := MultiMeshInstance3D.new()
	rain.shader = preload("res://freezing_rain.gdshader")
	rain.set_shader_parameter("wind", WIND)
	volume.multimesh = drops
	volume.material_override = rain
	volume.layers = 2
	volume.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(volume)
	_volume = volume
	var layer := CanvasLayer.new()
	layer.layer = -1
	root.add_child(layer)
	screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(screen)
	screen.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	glass.shader = preload("res://ice_glass.gdshader")
	glass.set_shader_parameter("stuck", stuck)
	screen.material = glass


func update(camera: Camera3D, time: float, velocity: Vector3, driver: bool, dark: float, tunnel: bool):
	_volume.visible = not tunnel
	screen.visible = driver
	if driver:
		glass.set_shader_parameter("seconds", time)
		glass.set_shader_parameter("darkness", dark)
		glass.set_shader_parameter("incline", (WIND - velocity).dot(camera.global_basis.x) / 11.)
	_volume.global_position = camera.global_position
	rain.set_shader_parameter("seconds", time)
	rain.set_shader_parameter("darkness", dark)
	rain.set_shader_parameter("eye_velocity", velocity)
