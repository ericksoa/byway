extends CompositorEffect
## Compare exported surface samples to the actual Metal camera depth. Only the
## small array of projected points returns to the CPU, a few frames later.
const RANGES := {"landmark": 2500., "bridge": 2500., "business": 75., "rail": 32.}
const WEIGHTS := {"landmark": 1.25, "bridge": 1.35, "business": 1., "rail": .65}
const PROBE := """
#version 450
layout(local_size_x = 64) in;
layout(set = 0, binding = 0) uniform sampler2D scene_depth;
layout(set = 0, binding = 1, std430) readonly buffer Samples { vec4 world[]; };
layout(set = 0, binding = 2, std430) writeonly buffer Hits { vec4 hit[]; };
layout(push_constant, std430) uniform View {
    vec4 right, up, back, eye, lens;
} camera;

void main() {
    uint i = gl_GlobalInvocationID.x;
    if (i >= uint(camera.eye.w)) return;
    hit[i] = vec4(0.);
    vec3 v = world[i].xyz - camera.eye.xyz;
    float d = length(v);
    float z = -dot(camera.back.xyz, v);
    float near = camera.lens.z, far = camera.lens.w;
    if (z <= near || z >= far || d > world[i].w) return;
    vec2 xy = vec2(dot(camera.right.xyz, v), -dot(camera.up.xyz, v));
    vec2 uv = .5 + .5 * camera.lens.xy * xy / z;
    if (any(lessThan(uv, vec2(0.))) || any(greaterThanEqual(uv, vec2(1.)))) return;
    // Forward+ uses reversed Z. Allow a small margin for TAA jitter and
    // grazing angles on the sampled surface itself.
    ivec2 size = textureSize(scene_depth, 0);
    ivec2 pixel = ivec2(uv * vec2(size));
    for (int y = -1; y <= 1; ++y) for (int x = -1; x <= 1; ++x) {
        ivec2 p = clamp(pixel + ivec2(x,y), ivec2(0), size - 1);
        float raw = texelFetch(scene_depth, p, 0).r;
        float surface = near * far / (near + raw * (far - near));
        if (raw > 0. && abs(surface - z) <= .1 + .004 * z) {
            hit[i] = vec4(uv, d, 1.);
            return;
        }
    }
}
"""

var _targets: Array
var _points := PackedFloat32Array()
var _clip := Vector2()
var _rd: RenderingDevice
var _shader: RID
var _pipeline: RID
var _sampler: RID
var _samples: RID
var _hits: RID
var _next := 0
var _pose := Transform3D()
var _visible := []


func install(camera: Camera3D, targets: Array):
	effect_callback_type = EFFECT_CALLBACK_TYPE_POST_OPAQUE
	access_resolved_depth = true
	_clip = Vector2(camera.near, camera.far)
	_targets = targets
	for target in targets:
		for p in target.samples:
			_points.append_array(PackedFloat32Array([p[0], p[1], p[2], RANGES[target.kind]]))
	var compositor := Compositor.new()
	compositor.compositor_effects = [self]
	camera.compositor = compositor


func _notification(what):
	if what == NOTIFICATION_PREDELETE and _rd:
		for rid in [_samples, _hits, _sampler, _shader]:
			if rid.is_valid():
				_rd.free_rid(rid)


func _create():
	_rd = RenderingServer.get_rendering_device()
	var source := RDShaderSource.new()
	source.source_compute = PROBE
	var code := _rd.shader_compile_spirv_from_source(source)
	if not code.compile_error_compute.is_empty():
		push_error(code.compile_error_compute)
		return
	_shader = _rd.shader_create_from_spirv(code)
	_pipeline = _rd.compute_pipeline_create(_shader)
	_sampler = _rd.sampler_create(RDSamplerState.new())
	var bytes := _points.to_byte_array()
	_samples = _rd.storage_buffer_create(bytes.size(), bytes)
	_hits = _rd.storage_buffer_create(bytes.size())


func _binding(slot: int, rid: RID) -> RDUniform:
	var u := RDUniform.new()
	u.binding = slot
	u.uniform_type = RenderingDevice.UNIFORM_TYPE_STORAGE_BUFFER
	if slot == 0:
		u.uniform_type = RenderingDevice.UNIFORM_TYPE_SAMPLER_WITH_TEXTURE
		u.add_id(_sampler)
	u.add_id(rid)
	return u


func _render_callback(_type, data):
	var now := Time.get_ticks_msec()
	if now < _next or _points.is_empty():
		return
	_next = now + 150
	if not _rd:
		_create()
	if not _pipeline.is_valid():
		return
	var scene := data.get_render_scene_data() as RenderSceneData
	var buffers := data.get_render_scene_buffers() as RenderSceneBuffersRD
	var pose := scene.get_cam_transform()
	var projection := scene.get_cam_projection()
	var view := PackedFloat32Array()
	for v in [pose.basis.x, pose.basis.y, pose.basis.z, pose.origin]:
		view.append_array(PackedFloat32Array([v.x, v.y, v.z, 0.]))
	# Metal does not supply an unsized storage array length.
	view[15] = _points.size() / 4.
	view.append_array(PackedFloat32Array([projection.x.x, absf(projection.y.y), _clip.x, _clip.y]))
	var uniforms := UniformSetCacheRD.get_cache(
		_shader, 0, [_binding(0, buffers.get_depth_layer(0)), _binding(1, _samples), _binding(2, _hits)]
	)
	var list := _rd.compute_list_begin()
	_rd.compute_list_bind_compute_pipeline(list, _pipeline)
	_rd.compute_list_bind_uniform_set(list, uniforms, 0)
	_rd.compute_list_set_push_constant(list, view.to_byte_array(), view.size() * 4)
	_rd.compute_list_dispatch(list, ceili(_points.size() / 256.), 1, 1)
	_rd.compute_list_end()
	_rd.buffer_get_data_async(_hits, _received.bind(pose, absf(projection.y.y) / projection.x.x))


func _received(bytes: PackedByteArray, pose: Transform3D, aspect: float):
	_rank.call_deferred(bytes.to_float32_array(), pose, aspect)


func _rank(hits: PackedFloat32Array, pose: Transform3D, aspect: float):
	var result := []
	var offset := 0
	for target in _targets:
		var first := offset
		offset += target.samples.size() * 4
		if target.has("normal") and offset > first:
			var direction := Vector2(pose.origin.x - _points[first], pose.origin.z - _points[first + 2])
			var normal := Vector2(target.normal[0], target.normal[1])
			if normal.dot(direction.normalized()) <= .15:
				continue
		var count := 0
		var sum := Vector2.ZERO
		var bounds := Rect2()
		var nearest := INF
		for i in range(first, offset, 4):
			if hits[i + 3] == 0.:
				continue
			var xy := Vector2(hits[i], hits[i + 1])
			bounds = bounds.expand(xy) if count else Rect2(xy, Vector2.ZERO)
			sum += xy
			count += 1
			nearest = minf(nearest, hits[i + 2])
		var extent := maxf(bounds.size.x * aspect, bounds.size.y)
		if count < 2 or extent < .012:
			continue
		var center := sum / count
		var centered_sign: bool = (
			target.kind == "business" and extent > .1
			and absf(center.x - .5) < .23 and absf(center.y - .5) < .23
		)
		var score: float = (
			(1.5 if centered_sign else 1.) * (1. - .7 * absf(center.x - .5))
			* (1. + minf(1., extent * (8. if centered_sign else 4.)))
			* (1. - .5 * nearest / RANGES[target.kind])
			* WEIGHTS[target.kind]
		)
		var row := {
			"key": target.key, "name": target.name, "kind": target.kind, "point": target.point,
			"x": center.x, "y": center.y, "distanceM": nearest, "score": score
		}
		if target.has("address"):
			row.address = target.address
		if target.has("category"):
			row.category = target.category
		result.append(row)
	result.sort_custom(func(a, b): return a.score > b.score)
	_pose = pose
	_visible = result.slice(0, 6)


func visible(camera: Camera3D) -> Array:
	# Discard late replies after a seek, orbit or switch to the chase camera.
	var current := camera.global_transform
	if _pose.origin.distance_to(current.origin) > 6. or _pose.basis.z.dot(current.basis.z) < .98:
		return []
	return _visible
