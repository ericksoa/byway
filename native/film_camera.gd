extends RefCounted
## Vehicle-relative tracking shots for offline exports only. Both preview
## stills and the movie evaluate the same pose at the same absolute second.
## Supply two endpoints as angle (from behind), radius, height and vertical FOV.

var first := Vector4.ZERO
var last := Vector4.ZERO
var aim := Vector2(0., .82)
var begin := 0.
var duration := 1.


func setup(options: Dictionary, fps: float, frames: int) -> bool:
	var path := str(options.tracking).split(",", false)
	var focus := str(options.get("aim", "0,.82")).split(",", false)
	if path.size() != 8 or focus.size() != 2:
		return false
	for value in Array(path) + Array(focus):
		if not value.is_valid_float() or not is_finite(float(value)):
			return false
	for i in 4:
		first[i] = float(path[i])
		last[i] = float(path[i + 4])
	for v in [first, last]:
		if v.y < 1.3 or v.y > 80. or v.z < .15 or v.z > 70. or v.w < 12. or v.w > 85.:
			return false
	aim = Vector2(float(focus[0]), float(focus[1]))
	begin = float(options.get("at", 0))
	duration = maxf(1., frames - 1.) / fps
	return true


func place(camera: Camera3D, car: Transform3D, time: float) -> void:
	var f := clampf((time - begin) / duration, 0., 1.)
	var v := first.lerp(last, lerpf(f, smoothstep(0., 1., f), .64))
	var angle := deg_to_rad(v.x)
	var offset := Vector3(sin(angle) * v.y, v.z, cos(angle) * v.y)
	camera.global_position = car * offset
	camera.look_at(car * Vector3(0., aim.y, -aim.x), Vector3.UP)
	camera.fov = v.w
