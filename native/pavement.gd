extends RefCounted

## Local texture library for the native road meshes. Images live beside the
## Godot project, so the renderer and browser use the same attributed scans.
const SURFACE_SHADER := preload("res://pavement.gdshader")
const SURFACES := {
	"asphalt": [0, "asphalt", "asphalt_02", 3.0],
	"paint": [1, "asphalt_04", "asphalt_04", 4.04],
	"concrete": [2, "concrete_pavement_02", "concrete_pavement_02", 1.8],
	"curb": [3, "concrete_pavement_02", "concrete_pavement_02", 1.8],
}

var _directory: String
var _textures := {}
var _materials := {}
var _dampness := 0.22
var _share: Callable


func setup(public_root: String, share := Callable()) -> void:
	_share = share
	var folder := public_root.path_join("surface").simplify_path()
	if folder == _directory:
		return
	_directory = folder
	_materials.clear()
	_textures.clear()


func _texture(stem: String, fallback: Color) -> ImageTexture:
	if _textures.has(stem):
		return _textures[stem]
	var path := _directory.path_join(stem + ".webp")
	var decode := _decode.bind(path, fallback)
	var texture: ImageTexture = _share.call(path, decode) if _share.is_valid() else decode.call()
	_textures[stem] = texture
	return texture


static func _decode(path: String, fallback: Color) -> ImageTexture:
	var image := Image.load_from_file(path)
	if image == null or image.is_empty():
		push_warning("Missing pavement scan: " + path)
		image = Image.create(2, 2, false, Image.FORMAT_RGB8)
		image.fill(fallback)
	# The length of an averaged tangent normal records the unresolved
	# microstructure, used to soften grazing-angle specular glints.
	image.generate_mipmaps(false)
	return ImageTexture.create_from_image(image)


func material(kind: String, has_road_section: bool = false) -> ShaderMaterial:
	if _directory.is_empty():
		setup(ProjectSettings.globalize_path("res://").path_join("../public"))
	if kind == "sidewalk":
		kind = "concrete"
	if not SURFACES.has(kind):
		push_error("Unknown pavement material: " + kind)
		return null
	var key := kind + ("-section" if has_road_section else "")
	if _materials.has(key):
		return _materials[key]
	var spec: Array = SURFACES[kind]
	var surface := ShaderMaterial.new()
	surface.resource_name = key
	surface.shader = SURFACE_SHADER
	surface.set_shader_parameter("surface_kind", spec[0])
	surface.set_shader_parameter("has_section", has_road_section)
	surface.set_shader_parameter("repeat_metres", spec[3])
	surface.set_shader_parameter("dampness", _dampness)
	var base := _texture(spec[1], Color(0.38, 0.38, 0.38))
	surface.set_shader_parameter("base_scan", base)
	surface.set_shader_parameter("normal_scan", _texture(spec[2] + "_nor_gl", Color(0.5, 0.5, 1.0)))
	surface.set_shader_parameter("arm_scan", _texture(spec[2] + "_arm", Color(1.0, 0.78, 0.0)))
	var grain := _texture("fine-asphalt", Color(0.27, 0.27, 0.27)) if kind == "asphalt" else base
	surface.set_shader_parameter("aggregate_scan", grain)
	_materials[key] = surface
	return surface


func set_dampness(value: float) -> void:
	_dampness = clampf(value, 0.0, 1.0)
	for surface in _materials.values():
		surface.set_shader_parameter("dampness", _dampness)
