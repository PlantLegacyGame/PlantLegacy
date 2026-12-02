extends RefCounted
## Procedural organ meshes, the skeleton of the browser's plant renderer.
##
## The browser builds every part from rules — a root is a tapered tube, a leaf
## is a blade, a flower is a ring of petals — and never imports a model. This is
## the Summer equivalent for one organ at a time: deterministic, cheap meshes a
## MultiMesh or a single node can instance. A caller supplies the transform; the
## mesh points along +Y from its base at the origin.

const LEAF_TYPES := ["leaf", "cotyledon", "floating_leaf"]
const ROOT_TYPES := ["radicle", "root", "lateral_root", "rhizome", "pneumatophore", "tuber", "stolon"]


static func mesh_for(node_type: String) -> ArrayMesh:
	if node_type == "seed":
		return sphere_mesh(0.5, 16, 10)
	if node_type == "flower":
		return flower_mesh(0.22, 5)
	if node_type == "spore_sac":
		return sphere_mesh(0.16, 12, 8)
	if node_type in LEAF_TYPES:
		return leaf_mesh(0.55, 0.17)
	if node_type in ROOT_TYPES:
		return tapered_tube(0.8, 0.09, 0.035, 8)
	return tapered_tube(1.0, 0.07, 0.045, 8)


## A tube whose radius falls from base to tip. Two rings of `segments` plus a
## tip cap; normals follow the slope so a stem is lit as a cylinder, not a tube
## of flat faces.
static func tapered_tube(height: float, base_radius: float, tip_radius: float, segments: int = 8) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var rings := 4
	for ring in rings:
		var t := float(ring) / float(rings)
		var y := height * t
		var radius := lerpf(base_radius, tip_radius, t)
		var radius_next := lerpf(base_radius, tip_radius, t + 1.0 / float(rings))
		var y_next := height * (t + 1.0 / float(rings))
		for segment in segments:
			var a0 := TAU * float(segment) / float(segments)
			var a1 := TAU * float(segment + 1) / float(segments)
			var p0 := Vector3(cos(a0) * radius, y, sin(a0) * radius)
			var p1 := Vector3(cos(a1) * radius, y, sin(a1) * radius)
			var q0 := Vector3(cos(a0) * radius_next, y_next, sin(a0) * radius_next)
			var q1 := Vector3(cos(a1) * radius_next, y_next, sin(a1) * radius_next)
			_triangle(st, p0, q0, q1)
			_triangle(st, p0, q1, p1)
	# One tip fan closes the top.
	var top := Vector3(0.0, height, 0.0)
	for segment in segments:
		var a0 := TAU * float(segment) / float(segments)
		var a1 := TAU * float(segment + 1) / float(segments)
		var p0 := Vector3(cos(a0) * tip_radius, height, sin(a0) * tip_radius)
		var p1 := Vector3(cos(a1) * tip_radius, height, sin(a1) * tip_radius)
		_triangle(st, top, p0, p1)
	return st.commit()


## A flat diamond blade in the XY plane, base at the origin and tip at +Y. It is
## two triangles; the renderer's material is two-sided, as a leaf is.
static func leaf_mesh(length: float, width: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var base := Vector3.ZERO
	var left := Vector3(-width, length * 0.42, 0.0)
	var tip := Vector3(0.0, length, 0.0)
	var right := Vector3(width, length * 0.42, 0.0)
	_triangle(st, base, left, tip)
	_triangle(st, base, tip, right)
	return st.commit()


## A flower: a small centre sphere ringed by petal triangles that tilt outward.
static func flower_mesh(radius: float, petals: int) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var centre := Vector3(0.0, radius, 0.0)
	for petal in maxi(3, petals):
		var angle := TAU * float(petal) / float(petals)
		var next := TAU * float(petal + 1) / float(petals)
		var a := Vector3(cos(angle) * radius, radius, sin(angle) * radius)
		var b := Vector3(cos(next) * radius, radius, sin(next) * radius)
		var tip := Vector3(cos(angle + PI / float(petals)) * radius * 1.7, radius * 1.35, sin(angle + PI / float(petals)) * radius * 1.7)
		_triangle(st, centre, a, tip)
		_triangle(st, centre, tip, b)
	return st.commit()


## A UV sphere, used for the seed coat, a spore sac and the flower's heart.
static func sphere_mesh(radius: float, segments: int, rings: int) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for ring in rings:
		var v0 := PI * float(ring) / float(rings)
		var v1 := PI * float(ring + 1) / float(rings)
		for segment in segments:
			var u0 := TAU * float(segment) / float(segments)
			var u1 := TAU * float(segment + 1) / float(segments)
			var a := _sphere_point(v0, u0, radius)
			var b := _sphere_point(v1, u0, radius)
			var c := _sphere_point(v1, u1, radius)
			var d := _sphere_point(v0, u1, radius)
			_triangle(st, a, b, c)
			if ring > 0 and ring < rings - 1:
				_triangle(st, a, c, d)
	return st.commit()


static func _sphere_point(polar: float, azimuth: float, radius: float) -> Vector3:
	var ring := sin(polar)
	return Vector3(ring * cos(azimuth), cos(polar), ring * sin(azimuth)) * radius


static func _triangle(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3) -> void:
	var normal := (b - a).cross(c - a).normalized()
	for point in [a, b, c]:
		st.set_normal(normal)
		st.add_vertex(point)
