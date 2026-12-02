extends Node3D
## Draws the same height field the authority places players and plants on.
## The mesh is also the collision surface: the static-floor placeholder was
## removed so the visible ground and the walked ground are one object.

const Terrain = preload("res://network/terrain.gd")
const Palette = preload("res://client/palette.gd")
const STEPS := 64


func _ready() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var size := Terrain.extent()
	var cell := size / float(STEPS)
	var half := size * 0.5
	for iz in STEPS:
		for ix in STEPS:
			var x0 := -half + float(ix) * cell
			var z0 := -half + float(iz) * cell
			var p00 := _point(x0, z0)
			var p10 := _point(x0 + cell, z0)
			var p01 := _point(x0, z0 + cell)
			var p11 := _point(x0 + cell, z0 + cell)
			_triangle(st, p00, p01, p11)
			_triangle(st, p00, p11, p10)
	var mesh := st.commit()

	var body := StaticBody3D.new()
	body.name = "GroundBody"
	var collision := CollisionShape3D.new()
	collision.name = "GroundShape"
	var shape: ConcavePolygonShape3D = mesh.create_trimesh_shape()
	# The mesh is drawn two-sided; the collider must be too. A one-sided
	# trimesh lets a player fall through the field from above.
	shape.backface_collision = true
	collision.shape = shape
	body.add_child(collision)
	add_child(body)

	var view := MeshInstance3D.new()
	view.name = "Ground"
	view.mesh = mesh
	var material := StandardMaterial3D.new()
	# The art bible's soil, not a hand-picked green-grey; the albedo comes from
	# the same palette role the UI's ground token uses.
	material.albedo_color = Palette.role("soil_mid")
	material.roughness = 0.94
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	view.material_override = material
	add_child(view)


func _point(x: float, z: float) -> Vector3:
	return Vector3(x, Terrain.height_at(x, z), z)


func _triangle(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3) -> void:
	var normal := (b - a).cross(c - a).normalized()
	for point in [a, b, c]:
		st.set_normal(normal)
		st.add_vertex(point)
