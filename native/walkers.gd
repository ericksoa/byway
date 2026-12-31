extends Node3D
## Articulated city walkers. Paths follow the exported sidewalk triangles.
## All actors share meshes and materials, including the moving limbs.
var batches := {}
var counts := {}
var residents := []
var _detail := true
var time_offset := 0.0
var root_pose := Transform3D.IDENTITY
var _center: Array = []
var _until := -1.
const OVERLAP := 164.
const PARTS := {
	"oval": 28, "tube": 16, "shade": 3, "sleeve": 4, "pants": 4, "jacket": 1,
	"head": 1, "hair": 2, "pack": 2, "shoe": 4
}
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


# Stack elliptical profiles to contour the shoulders, jaw and sleeves. Each
# ring describes height, half-width, depth, rear offset and cloth shading.
# A lower exponent gives the canvas bag its rounded rectangular cross-section.
func _form(rows: Array, segments: int = 12, exponent: float = 1., fabric := false) -> ArrayMesh:
	var points := PackedVector3Array()
	var indices := PackedInt32Array()
	var shades := PackedColorArray()
	var normals := PackedVector3Array()
	for i in rows.size():
		var row: Array = rows[i]
		for j in segments:
			var t := TAU * j / segments
			var x := sin(t)
			var z := cos(t)
			var p := Vector3(
				float(row[1])*signf(x)*pow(absf(x),exponent), row[0],
				float(row[2])*signf(z)*pow(absf(z),exponent)+row[3]
			)
			points.append(p)
			var shade: float = row[4]
			# Subtle side seams and hem shading stay attached to the cloth.
			shade *= .94 + .06 * absf(z)
			shades.append(Color(shade,shade,shade))
			if i > 0:
				var a := (i-1)*segments+j
				var b := (i-1)*segments+(j+1)%segments
				indices.append_array(PackedInt32Array([a,a+segments,b,b,a+segments,b+segments]))
	for i in rows.size():
		for j in segments:
			var across := points[i*segments+(j+1)%segments] - points[i*segments+(j-1+segments)%segments]
			var rise := points[mini(i+1,rows.size()-1)*segments+j]-points[maxi(0,i-1)*segments+j]
			var normal := across.cross(rise).normalized()
			if fabric:
				# Hide the bright rings where fabric overlaps a bent knee.
				normal.y *= .11
			normals.append(normal.normalized())
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX]=points
	arrays[Mesh.ARRAY_NORMAL]=normals
	arrays[Mesh.ARRAY_COLOR]=shades
	arrays[Mesh.ARRAY_INDEX]=indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
	return mesh


func _clothing(mat: Material, n: int) -> void:
	_batch("jacket",_form([
		[-.094,.012,.012,0,.36],[-.087,.173,.119,.009,.64],
		[-.066,.177,.121,.009,.7],[-.057,.165,.113,.006,.56],
		[-.038,.175,.122,.006,.96],[.055,.169,.111,.003,.91],
		[.072,.162,.105,.003,.8],[.089,.164,.11,.003,.98],
		[.153,.149,.101,0,.9],[.262,.158,.114,-.008,.98],
		[.351,.18,.129,-.007,1.],[.412,.194,.124,0,.93],
		[.454,.199,.102,.003,.99],[.482,.168,.084,.002,1.],
		[.519,.081,.068,-.009,.76],[.526,.048,.054,-.011,.46]
	],16,.88),n*PARTS.jacket,mat)
	_batch("head",_form([
		[-.186,.061,.061,.036,.72],[-.106,.05,.054,.028,.62],
		[-.092,.047,.064,-.011,.62],[-.084,.049,.082,-.018,.88],
		[-.061,.066,.092,-.005,.91],[-.016,.079,.103,.004,.93],
		[.013,.078,.098,.005,.86],[.033,.078,.104,.005,.99],
		[.067,.078,.1,.006,.98],[.106,.064,.071,.011,.93],[.126,.008,.016,.01,.85]
	],16,.91),n*PARTS.head,mat)
	_batch("hair",_form([
		[-.066,.032,.029,.071,.52],[-.048,.065,.052,.056,.72],
		[.007,.083,.072,.039,.81],[.049,.087,.101,.015,.94],
		[.062,.084,.111,.002,.88],[.092,.081,.099,.009,1.],
		[.121,.059,.071,.015,.85],[.134,.023,.038,.016,.98],[.136,.004,.009,.017,.93]
	],13),n*PARTS.hair,mat)
	# A shared tailored tube tapers from the proximal to the distal joint.
	_batch("sleeve",_form([
		[-.565,.11,.12,0,.52],[-.505,.734,.741,0,.69],
		[-.412,.754,.751,0,.81],[-.397,.713,.71,0,.61],
		[-.349,.803,.811,0,.98],[.014,.9,.906,0,.91],
		[.155,.881,.89,0,.94],[.31,.989,.99,0,1.],
		[.42,.913,.961,0,.97],[.53,.666,.66,0,.86],[.568,.11,.12,0,.74]
	],9,1.,true),n*PARTS.sleeve,mat)
	_batch("pants",_form([
		[-.537,.61,.65,0,.58],[-.51,.731,.76,0,.79],
		[-.472,.766,.782,0,.85],[-.443,.755,.773,0,.75],
		[-.313,.791,.801,0,.93],[-.185,.816,.82,0,.91],
		[.061,.877,.889,0,.94],[.24,.954,.953,0,1.],
		[.4,.971,.98,0,.97],[.51,.928,.945,0,.93],
		[.555,.707,.717,0,.73]
	],9,1.,true),n*PARTS.pants,mat)
	_batch("pack",_form([
		[-.206,.066,.036,.006,.51],[-.19,.132,.082,.002,.62],
		[-.157,.15,.087,0,.72],[-.096,.147,.088,0,.88],
		[.075,.148,.083,0,.84],[.091,.145,.081,0,.53],
		[.105,.148,.09,0,.98],[.157,.136,.078,-.006,.86],
		[.195,.108,.059,-.02,.94],[.205,.03,.017,-.02,.74]
	],12,.54),n*PARTS.pack,mat)
	_batch("shoe",_form([
		[.002,.042,.106,-.052,.48],[.008,.055,.135,-.055,.88],
		[.026,.057,.136,-.055,.92],[.032,.056,.137,-.055,.43],
		[.047,.056,.132,-.053,.79],[.065,.053,.118,-.046,.92],
		[.077,.05,.083,-.019,.87],[.115,.045,.055,.005,.74],
		[.123,.023,.027,.005,.5]
	],10,.82),n*PARTS.shoe,mat)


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
		# Choose secondary traits after the original draws. Wardrobe, height,
		# route position and timing remain stable for existing scene exports.
		residents[-1].stride = rng.randf_range(1.13, 1.39)
		residents[-1].swing = rng.randf_range(.22, .42)
		residents[-1].glance = rng.randf_range(-PI, PI)
		residents[-1].style = rng.randi() % 4
		residents[-1].trim = Color(COATS[rng.randi() % COATS.size()]).srgb_to_linear()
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
	mat.roughness = .91
	mat.metallic_specular = .11
	# Dither distant silhouettes before the outer edge of the overlap.
	mat.distance_fade_mode = BaseMaterial3D.DISTANCE_FADE_PIXEL_DITHER
	mat.distance_fade_min_distance = 145.
	mat.distance_fade_max_distance = 112.
	var ball := SphereMesh.new()
	ball.radius = 1.
	ball.height = 2.
	ball.radial_segments = 9
	ball.rings = 4
	_batch("oval", ball, n * PARTS.oval, mat)
	var tube := CylinderMesh.new()
	tube.top_radius = .96
	tube.bottom_radius = .77
	tube.height = 1.
	tube.radial_segments = 7
	tube.rings = 1
	_clothing(mat, n)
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


func _segment(key: String, a: Vector3, b: Vector3, r: float, c: Color):
	var dir := a - b
	var tilt := Basis(Quaternion(Vector3.UP, dir.normalized()))
	_part(key, (a + b) * .5, Vector3(r, dir.length(), r), c, tilt)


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
	# Blend centered headings across metres instead of snapping at each vertex.
	var tangent := (path[i+1] - path[i-1]).lerp(
		path[mini(path.size()-1,i+2)] - path[i],cursor-i
	)
	var grade := tangent.y / maxf(.01, Vector2(tangent.x, tangent.z).length())
	var turn := smoothstep(duration, period, phase)
	var yaw := atan2(-tangent.x, -tangent.z) + (PI if reverse else 0.) + turn * PI
	var size: float = person.size
	root_pose = Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3.ONE * size), pivot)
	var slope := grade * (-1. if reverse else 1.) * cos(turn * PI)
	var cross_grade := grade * (-1. if reverse else 1.) * sin(turn * PI)
	var floor_basis := Basis(Vector3.RIGHT, atan(slope))
	var amp := smoothstep(0., .48, minf(phase, duration - phase))
	var stride: float = person.stride
	var cycle := travel / (stride*size)
	var beat := cycle*TAU
	var sway: float = .022*sin(beat+.14)*amp + .012*sin(t*2.+person.glance)*(1.-amp)
	var hip := .95 - (.021 + .021*cos(2.*beat))*amp
	var width: float = person.wide
	var coat: Color = person.colors[0]
	var pants: Color = person.colors[1].lightened(.013)
	var skin: Color = person.colors[2]
	var hair: Color = person.colors[3]
	var trim: Color = person.trim
	var style: int = person.style
	var near := _detail
	var axis := root_pose
	var torso := Vector3(sway,hip,0)
	var swing := cos(beat-.29)*amp + .16*sin(turn*TAU)
	var jacket := Basis(Vector3.UP,.116*swing)*Basis(Vector3.FORWARD,.034*sin(beat)*amp)
	jacket = jacket * Basis(Vector3.RIGHT, -.043*amp - (.064 if person.bag else .009))
	_part("shade",Vector3.UP*.007,Vector3(.93,1,1.08),Color.WHITE,floor_basis)
	_oval(torso, Vector3(.166*width,.102,.115),pants)
	# Shoulder, pack and collar all turn together about the waist.
	root_pose=axis*Transform3D(jacket,torso)
	_part("jacket",Vector3.ZERO,Vector3(width,1.,1.),coat)
	_oval(Vector3(0,.51,.002),Vector3(.097,.045,.088),trim if style==1 else coat.darkened(.19))
	if near:
		_limb(Vector3(0,.069,-.115),Vector3(0,.349,-.135),.005,coat.darkened(.45))
		_limb(Vector3(0,.334,-.134),Vector3(0,.465,-.093),.005,coat.darkened(.4))
		if style==3:
			# A fitted overshirt and contrasting belt line.
			_oval(Vector3(0,.02,.004),Vector3(.178*width,.031,.122),pants.darkened(.4))
		if style==1:
			_limb(Vector3(.051,.49,-.082),Vector3(.087,.277,-.13),.026,trim)
		if style==2:
			_oval(Vector3(0,.452,.095),Vector3(.139,.135,.082),coat.darkened(.22))
	if person.bag:
		var canvas := Color(.088,.055,.032) if style==2 else pants.lightened(.041)
		_part("pack",Vector3(.0,.267,.18),Vector3(width,.97,1.),canvas)
		if near:
			_part("pack",Vector3(0,.18,.266),Vector3(.79*width,.39,.29),pants.lightened(.014))
			_limb(Vector3(-.104,.254,.279),Vector3(.104,.254,.279),.005,canvas.lightened(.16))
			_limb(Vector3(-.084,.228,.296),Vector3(-.084,.26,.296),.006,Color(.44,.32,.16))
			_limb(Vector3(-.071,.468,.153),Vector3(.071,.468,.153),.014,pants)
			for side in [-1.,1.]:
				var x: float = side*.119*width
				_limb(Vector3(x,.453,.157),Vector3(x,.491,-.045),.021,canvas)
				_limb(Vector3(x,.48,-.051),Vector3(x,.317,-.122),.021,pants)
				_limb(Vector3(x,.316,-.122),Vector3(x*1.28,.141,.047),.018,pants)
				_oval(Vector3(x,.323,-.122),Vector3(.024,.031,.011),Color(.24,.19,.12))
	# Neck and skull are independent of the shoulder counter-rotation.
	var glance := .206*sin(.87*t+person.glance) + .054*sin(beat+.36)*amp
	var head := Vector3(0,.635,-.037)
	root_pose=root_pose*Transform3D(Basis(Vector3.UP,glance)*Basis(Vector3.RIGHT,.015+.033*sin(beat*2.)),head)
	_part("head",Vector3.ZERO,Vector3.ONE,skin)
	_part("hair",Vector3.ZERO,Vector3.ONE,hair)
	if person.long_hair:
		_part("hair",Vector3(0,-.093,.033),Vector3(1.13,1.46,.71),hair.darkened(.07))
		if near:
			_oval(Vector3(.026,-.135,.095),Vector3(.047,.105,.042), hair)
	if person.hat:
		_oval(Vector3(0,.097,.006),Vector3(.098,.062,.116),trim)
		_oval(Vector3(0,.069,-.099),Vector3(.085,.008,.075),trim.darkened(.16))
	if near:
		_oval(Vector3(0,-.011,-.1),Vector3(.013,.026,.016),skin)
		_oval(Vector3(0,-.052,-.1),Vector3(.024,.004,.004),skin.darkened(.46))
		for side in [-1.,1.]:
			_oval(Vector3(side*.078,-.009,.008),Vector3(.013,.026,.018),skin.darkened(.08))
			_oval(Vector3(side*.032,.006,-.086),Vector3(.011,.005,.005),hair.darkened(.36))
			_oval(Vector3(side*.032,.021,-.089),Vector3(.02,.004,.005),hair)
	root_pose=axis
	for side in [-1.,1.]:
		var phase_foot := fposmod(cycle+(.5 if side>0 else 0.),1.)
		var u := clampf((phase_foot-.56)/.44,0.,1.)
		var step_z: float = stride*amp*(.28-phase_foot+u*u*u*(10.+u*(-15.+u*6.))) + side*.046*(1.-amp)
		var lift := .105*pow(sin(PI*u),2.)*amp
		# Plant the sole in the local sidewalk plane during stance. Roll at
		# toe-off and heel-strike only while there is clearance in swing.
		var roll := -.22*sin(PI*u)*sin(TAU*u)*amp
		var boot := floor_basis*Basis(Vector3.RIGHT,roll)
		var foot_x: float = side*.083*width
		var foot := Vector3(foot_x,lift+slope*step_z+cross_grade*foot_x,-step_z)
		var ankle := foot+boot*Vector3.UP*.088
		var socket := torso+Vector3(side*.086*width,0,side*.028*swing)
		var reach := ankle-socket
		var bend := sqrt(maxf(0.,.434*.434-.25*reach.length_squared()))
		var knee := (socket+ankle)*.5+Vector3(0,-reach.z,reach.y).normalized()*bend
		_segment("pants",socket,knee,.09*width,pants)
		_segment("pants",knee,ankle,.071*width,pants)
		_oval(knee,Vector3(.059*width,.055,.064),pants.darkened(.27))
		var shoe := pants.darkened(.56) if style%2==0 else Color(.091,.063,.041)
		_part("shoe",foot,Vector3.ONE,shoe,boot)
		if near:
			_part("shoe",foot,Vector3(1.04,.22,1.01),Color(.27,.26,.24) if style==0 else Color(.03,.027,.024),boot)
		_part("shade",Vector3(foot.x,.01-foot.z*slope+cross_grade*foot.x,foot.z),Vector3(.32,1,.47),Color.WHITE,floor_basis)
		var arm: float = side*person.swing*swing-.075+.035*sin(t*1.6+person.glance)*(1.-amp)
		var crook: float = .365+.085*sin(beat+.46)*amp*side
		var shoulder := torso+jacket*Vector3(side*.191*width,.427,0)
		var elbow := shoulder+Vector3(side*.038,-.294*cos(arm),-.294*sin(arm))
		var wrist := elbow+Vector3(-side*.014,-.256*cos(arm+crook),-.256*sin(arm+crook))
		_oval(shoulder,Vector3(.068,.065,.073),coat)
		_segment("sleeve",shoulder,elbow,.07,coat)
		_segment("sleeve",elbow,wrist,.06,coat)
		_oval(elbow,Vector3(.055,.053,.056),coat.darkened(.08))
		_part("oval",wrist+Vector3(-side*.003,-.047,-.014),Vector3(.028,.07,.041),skin,Basis(Vector3.RIGHT,.23+arm*.46))


func update(time_s: float, center: Vector3):
	for key in batches:
		counts[key] = 0
	for person in residents:
		# Include the longest possible walk beyond the fade radius. The
		# driver can still see a person approaching around a bend.
		if center.distance_squared_to(person.path[0]) > 180. * 180.:
			continue
		_detail = center.distance_squared_to(person.path[0]) < 65. * 65.
		_walk(person, time_s + time_offset)
	for key in batches:
		batches[key].visible_instance_count = counts[key]
