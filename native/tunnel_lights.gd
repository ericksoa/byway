extends RefCounted

# The road export puts the eye 1.64 m above the driving lane. The tunnel
# roof is 6.2 m above the asphalt. Keep distances on a route-wide grid so
# that adjoining sections keep the same spacing, even after a lane change.
const PITCH := 10.0


static func _lens(size: Vector3, color: Color, energy: float) -> BoxMesh:
	var lens := BoxMesh.new()
	lens.size = size
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.emission_enabled = true
	material.emission = color
	material.emission_energy_multiplier = energy
	lens.material = material
	return lens


static func _fixture(parent: Node3D, mesh: BoxMesh, basis: Basis, center: Vector3):
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.transform = Transform3D(basis, center)
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(node)


static func install(root: Node3D, chunk: Dictionary):
	var rows: Array = chunk.get("signs", []).filter(
		func(r): return r.get("type") == "road" and r.get("tunnel", false) and r.has("until")
	)
	if rows.is_empty():
		return
	var fixture := _lens(Vector3(.34, .095, 2.6), Color("#fff1da"), 3.1)
	var marker := _lens(Vector3(.055, .115, .38), Color("#ffc160"), .88)
	var frames: Array = chunk.frames
	var stations := PackedFloat64Array()
	for frame in frames:
		stations.append(frame.distanceM)
	var layer := Node3D.new()
	layer.name = "Tunnel lighting"
	root.add_child(layer)
	for road in rows:
		var lanes := clampi(int(road.get("lanes", 2)), 1, 10)
		var freeway: bool = road.get("highway") in ["motorway", "trunk"]
		var width := float(road.get("width", lanes * (3.63 if freeway else 3.17) + .64))
		var lane := (width - .48) / lanes
		var offset := lane * .5 if lanes % 2 == 0 else 0.
		var d := ceilf(maxf(road.at + 1.5, stations[0]) / PITCH) * PITCH
		var end := minf(road.until - 1.5, stations[-1])
		while d <= end:
			var i := clampi(stations.bsearch(d) - 1, 0, frames.size() - 2)
			var a: Array = frames[i].position
			var b: Array = frames[i + 1].position
			var from_pos := Vector3(a[0], a[1], a[2])
			var to_pos := Vector3(b[0], b[1], b[2])
			var f := inverse_lerp(stations[i], stations[i + 1], d)
			var basis := Basis.looking_at(to_pos - from_pos, Vector3.UP)
			var base := from_pos.lerp(to_pos, f) - basis.x * offset - Vector3.UP * 1.64
			for side in [-1., 1.]:
				var lens: Vector3 = base + basis.x * side * width * .26 + Vector3.UP * 6.07
				_fixture(layer, fixture, basis, lens)
				_fixture(
					layer,
					marker,
					basis,
					base + basis.x * side * (width * .5 - .11) + Vector3.UP * .88
				)
				var spot := SpotLight3D.new()
				spot.position = lens + Vector3.DOWN * .11
				spot.rotation.x = -PI * .5
				spot.light_color = Color("#ffeacf")
				spot.light_energy = 23.
				spot.light_specular = .5
				spot.spot_angle = 68.
				spot.spot_range = 15.
				spot.spot_angle_attenuation = 1.1
				spot.distance_fade_enabled = true
				spot.distance_fade_begin = 82.
				spot.distance_fade_length = 40.
				layer.add_child(spot)
			d += PITCH
