extends Node3D
## Articulated city walkers. Paths follow the exported sidewalk triangles.
## All actors share meshes and materials, including the moving limbs.
var batches := {}
var counts := {}
var residents := []
var time_offset := 0.0
var root_pose := Transform3D.IDENTITY
var _center: Array = []
var _until := -1.
const OVERLAP := 164.
const PARTS := {"oval": 36, "tube": 16, "shade": 3}
const COATS := [
	"47646b",
	"97392e",
	"a17846",
	"38353c",
	"426589",
	"bf9142",
	"654a71",
	"3f5442",
	"b8ad9d",
	"79404c"
]
const JEANS := ["202631", "2c415b", "4b4741", "353437", "877760"]
const SKIN := ["b67850", "995c40", "dfab87", "744532", "d9996c"]
const HAIR := ["493124", "281f1c", "735741", "ad8254", "2d2627", "998d83"]


func _batch(key: String, mesh: Mesh, count: int, mat: Material):
	var node := MultiMeshInstance3D.new()
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.mesh = mesh
	mm.instance_count = count
	mm.visible_instance_count = 0
	node.multimesh = mm
	node.material_override = mat
	add_child(node)
	batches[key] = mm


# Keep the already-visible walk, including both turn points. Adjacent tile
# origins can differ even on a straight street.
func _reproject(person: Dictionary, next: Array):
	if next == _center or next.size() != 2 or _center.size() != 2:
		return
	var old_scale := 111320. * cos(deg_to_rad(_center[0]))
	var new_scale := 111320. * cos(deg_to_rad(next[0]))
	var east := wrapf(_center[1] - next[1], -180., 180.) * new_scale
	var south: float = (next[0] - _center[0]) * 111320.
	var path: PackedVector3Array = person.path
	for i in path.size():
		var p := path[i]
		path[i] = Vector3(p.x / old_scale * new_scale + east, p.y, p.z + south)
	person.path = path


func setup(scene_data: Dictionary):
	var start: float = scene_data.get("startM", 0.)
	var next: Array = scene_data.get("center", [])
	var continuous := _until >= 0. and absf(_until - start) < .01
	var prior := residents
	residents = []
	if continuous:
		for person in prior:
			if (
				person.has("end_m")
				and person.end_m >= start - OVERLAP
				and person.start_m <= start + OVERLAP
			):
				_reproject(person, next)
				residents.append(person)
	else:
		# Only the first clip may supply a playback origin. Later clips use
		# the actual elapsed simulation time, including slow turns and stops.
		time_offset = scene_data.get("timeOffsetS", 0.)
	_until = scene_data.get("endM", -1.)
	_center = next
	var rng := RandomNumberGenerator.new()
	for row in scene_data.get("walkers", []):
		if continuous and row.has("startM") and row.startM <= start + OVERLAP:
			continue
		rng.seed = int(row.id) + 191919
		var path := PackedVector3Array()
		for p in row.path:
			path.append(Vector3(p[0], p[1], p[2]))
		if path.size() < 5:
			continue
		var wardrobe := []
		for palette in [COATS, JEANS, SKIN, HAIR]:
			wardrobe.append(Color(palette[rng.randi() % palette.size()]).srgb_to_linear())
		residents.append(
			{
				"id": row.id,
				"path": path,
				"colors": wardrobe,
				"size": row.scale * rng.randf_range(.96, 1.04),
				"pace": row.speed * rng.randf_range(.94, 1.06),
				"offset": rng.randf() * 2.,
				"wide": rng.randf_range(.88, 1.12),
				"bag": rng.randf() < .4,
				"hat": rng.randf() < .28,
				"long_hair": rng.randf() < .34
			}
		)
		if row.has("startM") and row.has("endM"):
			residents[-1].start_m = row.startM
			residents[-1].end_m = row.endM
	var n := residents.size()
	if not batches.is_empty():
		for key in batches:
			var mm: MultiMesh = batches[key]
			mm.visible_instance_count = 0
			var capacity: int = n * PARTS[key]
			if mm.instance_count < capacity:
				mm.instance_count = capacity
		return
	if n == 0:
		return
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.roughness = .83
	# Dither distant silhouettes before the outer edge of the overlap.
	mat.distance_fade_mode = BaseMaterial3D.DISTANCE_FADE_PIXEL_DITHER
	mat.distance_fade_min_distance = 145.
	mat.distance_fade_max_distance = 112.
	var ball := SphereMesh.new()
	ball.radius = 1.
	ball.height = 2.
	ball.radial_segments = 12
	ball.rings = 7
	_batch("oval", ball, n * PARTS.oval, mat)
	var tube := CylinderMesh.new()
	tube.top_radius = .96
	tube.bottom_radius = .77
	tube.height = 1.
	tube.radial_segments = 12
	_batch("tube", tube, n * PARTS.tube, mat)
	var shadow := ShaderMaterial.new()
	shadow.shader = Shader.new()
	shadow.shader.code = """shader_type spatial;
render_mode unshaded,depth_draw_never;
void fragment(){
 vec2 p=UV*2.-1.;
 ALBEDO=vec3(.012,.009,.008);
 ALPHA=.46*pow(max(0.,1.-dot(p,p)),2.)*(1.-smoothstep(100.,135.,length(VERTEX)));
}"""
	var plane := PlaneMesh.new()
	plane.size = Vector2.ONE
	_batch("shade", plane, n * PARTS.shade, shadow)
	get_child(-1).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _part(key: String, p: Vector3, s: Vector3, color: Color, basis_local := Basis.IDENTITY):
	var mm: MultiMesh = batches[key]
	var i: int = counts[key]
	mm.set_instance_transform(i, root_pose * Transform3D(basis_local.scaled_local(s), p))
	mm.set_instance_color(i, color)
	counts[key] = i + 1


func _oval(p: Vector3, s: Vector3, c: Color):
	_part("oval", p, s, c)


func _limb(a: Vector3, b: Vector3, r: float, c: Color):
	var dir: Vector3 = a - b
	var tilt := Basis(Quaternion(Vector3.UP, dir.normalized()))
	_part("tube", (a + b) * .5, Vector3(r, dir.length() + .036, r), c, tilt)


func _walk(person: Dictionary, t: float):
	var path: PackedVector3Array = person.path
	var length := float(path.size() - 3)
	var duration: float = length / person.pace
	var period := duration + 1.45
	var local: float = t + person.offset * period
	var phase := fposmod(local, period)
	var reverse := floori(local / period) % 2 == 1
	var travel: float = minf(phase, duration) * person.pace
	var cursor := 1. + (length - travel if reverse else travel)
	var i := clampi(floori(cursor), 0, path.size() - 2)
	var pivot := path[i].lerp(path[i + 1], cursor - i)
	var tangent := path[i + 1] - path[i]
	var grade := tangent.y / maxf(.01, Vector2(tangent.x, tangent.z).length())
	var turn := smoothstep(duration, period, phase)
	var yaw := atan2(-tangent.x, -tangent.z) + (PI if reverse else 0.) + turn * PI
	var size: float = person.size
	root_pose = Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3.ONE * size), pivot)
	var slope := grade * (-1. if reverse else 1.) * cos(turn * PI)
	var floor_basis := Basis(Vector3.RIGHT, atan(slope))
	var amp := smoothstep(0., .48, minf(phase, duration - phase))
	var cycle := travel / (1.30 * size)
	var sway := .022 * sin(cycle * TAU) * amp
	var hip := .902 - .017 * cos(2. * cycle * TAU) * amp
	var width: float = person.wide
	var coat: Color = person.colors[0]
	var pants: Color = person.colors[1]
	var skin: Color = person.colors[2]
	var hair: Color = person.colors[3]
	var torso := Vector3(sway, hip, 0)
	var head := torso + Vector3(0, .695, -.033)
	_part("shade", Vector3.UP * .008, Vector3(.99, 1, 1.2), Color.WHITE, floor_basis)
	_oval(torso, Vector3(.174 * width, .116, .113), pants)
	_part(
		"tube",
		torso + Vector3.UP * .235,
		Vector3(.207 * width, .51, .121),
		coat,
		Basis(Vector3.UP, .10 * sin(cycle * TAU) * amp)
	)
	_oval(torso + Vector3.UP * .448, Vector3(.211 * width, .091, .118), coat)
	_oval(torso + Vector3.UP * .539, Vector3(.061, .10, .064), skin)
	_oval(head, Vector3(.091, .126, .106), skin)
	_oval(head + Vector3(0, -.009, -.101), Vector3(.017, .024, .018), skin)
	_oval(head + Vector3(0, .063, .017), Vector3(.101, .084, .109), hair)
	_oval(head + Vector3(0, .005, .065), Vector3(.094, .092, .062), hair)
	if person.long_hair:
		_oval(head + Vector3(0, -.084, .088), Vector3(.109, .149, .064), hair)
	if person.hat:
		_oval(head + Vector3.UP * .108, Vector3(.111, .068, .129), pants)
		_oval(head + Vector3(0, .074, -.099), Vector3(.099, .009, .096), pants)
	if person.bag:
		_oval(torso + Vector3(0, .284, .146), Vector3(.166, .219, .092), pants)
		_oval(torso + Vector3(0, .215, .215), Vector3(.123, .099, .039), pants.lightened(.045))
	for side in [-1., 1.]:
		_oval(head + Vector3(side * .086, -.004, 0), Vector3(.018, .03, .018), skin)
		_oval(head + Vector3(side * .037, .008, -.098), Vector3(.014, .006, .006), hair)
		if person.bag:
			_limb(
				torso + Vector3(side * .134, .513, -.045),
				torso + Vector3(side * .15, .18, -.09),
				.016,
				pants
			)
		var foot_phase := fposmod(cycle + (.5 if side > 0 else 0.), 1.)
		var u := clampf((foot_phase - .56) / .44, 0., 1.)
		var step_z: float = (
			1.30 * amp * (.28 - foot_phase + u * u * u * (10. + u * (-15. + u * 6.)))
		)
		var lift := .096 * pow(sin(PI * u), 2.) * amp
		var ankle := Vector3(side * .086 * width, .083 + lift + slope * step_z, -step_z)
		var socket := Vector3(side * .086 * width + sway, hip, 0.)
		var reach := ankle - socket
		var bend := sqrt(maxf(0., .442 * .442 - .25 * reach.length_squared()))
		var knee: Vector3 = (
			(socket + ankle) * .5 + Vector3(0, -reach.z, reach.y).normalized() * bend
		)
		_limb(socket, knee, .09 * width, pants)
		_limb(knee, ankle, .071 * width, pants)
		_oval(knee, Vector3(.068, .078, .074), pants)
		var shoe := ankle + floor_basis * Vector3(0, -.033, -.044)
		_part("oval", shoe, Vector3(.056, .049, .144), pants.darkened(.56), floor_basis)
		_part(
			"oval",
			shoe - floor_basis.y * .035,
			Vector3(.057, .014, .145),
			pants.lightened(.054),
			floor_basis
		)
		_part(
			"shade",
			Vector3(shoe.x, .01 - shoe.z * slope, shoe.z),
			Vector3(.36, 1, .53),
			Color.WHITE,
			floor_basis
		)
		var swing: float = .43 * side * cos(cycle * TAU - .28) * amp
		var shoulder := torso + Vector3(side * .208 * width, .432, 0)
		var elbow := shoulder + Vector3(side * .023, -.292 * cos(swing), .028 - .292 * sin(swing))
		var hand := elbow + Vector3(0, -.259 * cos(swing + .34), -.259 * sin(swing + .34))
		_oval(shoulder, Vector3(.075, .084, .082), coat)
		_limb(shoulder, elbow, .076, coat)
		_limb(elbow, hand, .064, coat)
		_oval(elbow, Vector3(.061, .062, .061), coat)
		_oval(hand + Vector3(0, -.045, -.016), Vector3(.035, .067, .043), skin)


func update(time_s: float, center: Vector3):
	for key in batches:
		counts[key] = 0
	for person in residents:
		# Include the longest possible walk beyond the fade radius. The
		# driver can still see a person approaching around a bend.
		if center.distance_squared_to(person.path[0]) > 180. * 180.:
			continue
		_walk(person, time_s + time_offset)
	for key in batches:
		batches[key].visible_instance_count = counts[key]
