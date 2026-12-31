extends RefCounted

## The exported vegetation retains its original metre-scale geometry and
## bottom-up UVs. Share the CC0 atlases between all districts of one drive.
const FOLIAGE := preload("res://leaves.gdshader")
# Shader mode, texture path, opacity threshold, maximum tip travel in metres.
const KINDS := {
	"canopies": [0, "vegetation/canopies.webp", 0.34, 0.068],
	"boughs": [1, "vegetation/branches.webp", 0.41, 0.047],
	"herbs": [2, "vegetation/branches.webp", 0.41, 0.054],
	"bark": [3, "vegetation/bark.webp", 0.0, 0.0],
	"trees": [4, "surface/trees.webp", 0.46, 0.059],
	"blades": [5, "", 0.0, 0.025],
	"broadleaf": [6, "vegetation/broadleaf.webp", 0.28, 0.052],
	"verge": [7, "vegetation/verge.webp", 0.26, 0.044],
}

var _root: String
var _textures := {}
var _materials := {}
var _time := 0.0
var _share: Callable


func setup(public_path: String, share := Callable()) -> void:
	_share = share
	if _root == public_path:
		return
	_root = public_path
	_materials.clear()
	_textures.clear()


func _texture(path: String) -> ImageTexture:
	if _textures.has(path):
		return _textures[path]
	var file := _root.path_join(path)
	var decode := _decode.bind(file)
	var profile := "foliage-normal:" if path.ends_with("-normal.webp") else "foliage:"
	var texture: ImageTexture = _share.call(file, decode, profile) if _share.is_valid() else decode.call()
	_textures[path] = texture
	return texture


static func _decode(path: String) -> ImageTexture:
	var image := Image.load_from_file(path)
	if image == null or image.is_empty():
		push_warning("Missing vegetation texture: " + path)
		return null
	if image.detect_alpha() != Image.ALPHA_NONE:
		# Bleed nearby leaf colour into the invisible texels before filtering.
		image.fix_alpha_edges()
	image.generate_mipmaps(path.ends_with("-normal.webp"))
	return ImageTexture.create_from_image(image)


func _shade() -> StandardMaterial3D:
	# The source patch is already conformed to the terrain or curb height.
	var gradient := Gradient.new()
	gradient.offsets = PackedFloat32Array([0.0, 0.37, 0.71, 1.0])
	gradient.colors = PackedColorArray(
		[
			Color(0.04, 0.035, 0.03, 0.58),
			Color(0.04, 0.035, 0.03, 0.37),
			Color(0.04, 0.035, 0.03, 0.095),
			Color(0.04, 0.035, 0.03, 0.0)
		]
	)
	var texture := GradientTexture2D.new()
	texture.gradient = gradient
	texture.fill = GradientTexture2D.FILL_RADIAL
	texture.fill_from = Vector2(0.5, 0.5)
	texture.fill_to = Vector2(1.0, 0.5)
	var result := StandardMaterial3D.new()
	result.albedo_texture = texture
	result.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	result.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	result.cull_mode = BaseMaterial3D.CULL_DISABLED
	result.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	return result


func material(name: String) -> Material:
	if _root.is_empty():
		setup(ProjectSettings.globalize_path("res://").path_join("../public"))
	if _materials.has(name):
		return _materials[name]
	if name == "treeShade":
		_materials[name] = _shade()
		return _materials[name]
	if not KINDS.has(name):
		return null
	var spec: Array = KINDS[name]
	var result := ShaderMaterial.new()
	result.resource_name = name
	result.shader = FOLIAGE
	result.set_shader_parameter("plant_kind", spec[0])
	result.set_shader_parameter("cutoff", spec[2])
	result.set_shader_parameter("sway_metres", spec[3])
	result.set_shader_parameter("wind_time", _time)
	if not spec[1].is_empty():
		result.set_shader_parameter("foliage_map", _texture(spec[1]))
	if name == "bark":
		result.set_shader_parameter("bark_normal", _texture("vegetation/bark-normal.webp"))
	_materials[name] = result
	return result


func update(time_s: float) -> void:
	if time_s == _time:
		return
	_time = time_s
	for key in _materials:
		if key != "treeShade" and key != "bark":
			_materials[key].set_shader_parameter("wind_time", _time)
