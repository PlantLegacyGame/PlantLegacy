extends Node3D
## The growth direction gizmo: a fan of arrows drawn in the world for the chosen
## part, clipped to that node type's gene sector.
##
## The browser draws an arrow gizmo while the player drags an aim. The port's
## aim is the same vertical-plane gesture, but until now the only feedback was a
## text readout. This node makes the gene constraint visible: every candidate
## direction that `Growth.validate_direction` accepts is drawn as a green arrow,
## and the sector's edge is drawn in the hazard colour. It owns no rule — it
## samples the same `growth.gd` constraints the authority enforces.

const Growth = preload("res://network/growth.gd")
const Palette = preload("res://client/palette.gd")

const ARROW_LENGTH := 0.9
const SAMPLES := 16

var _mesh := ImmediateMesh.new()
var _instance: MeshInstance3D
var _parent_position := Vector3.ZERO
var _node_type := ""
var _aim := Vector3.ZERO


func _ready() -> void:
	name = "GrowthGizmo"
	_instance = MeshInstance3D.new()
	_instance.name = "Arrows"
	_instance.mesh = _mesh
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.vertex_color_use_as_albedo = true
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	_instance.material_override = material
	add_child(_instance)
	hide_gizmo()


func show_for(parent_position: Vector3, node_type: String) -> void:
	# Called every frame while aiming; only rebuild when the part or its world
	# position actually changed.
	if visible and node_type == _node_type and parent_position.is_equal_approx(_parent_position):
		return
	_parent_position = parent_position
	_node_type = node_type
	global_position = parent_position
	redraw()


func hide_gizmo() -> void:
	visible = false
	_aim = Vector3.ZERO


## The live pointer/screen aim, so the player sees the chosen vector as well as
## the sector it has to fit. Invalid aims are drawn in the hazard colour instead
## of being hidden: the player needs to see where they are aiming before they
## can correct it.
func set_aim(direction: Vector3) -> void:
	if direction.is_equal_approx(_aim):
		return
	_aim = direction
	if visible:
		redraw()


func aim_direction() -> Vector3:
	return _aim


## Redraw the fan. Called on selection and every frame while the aim moves, so
## the gizmo follows a plant that is still filling in (and a body that walks).
func redraw() -> void:
	if _node_type.is_empty():
		hide_gizmo()
		return
	visible = true
	global_position = _parent_position + Vector3(0.0, 0.015, 0.0)
	_mesh.clear_surfaces()
	# A translucent cone makes the sector readable from any angle; the lines
	# below add the actual sampled directions and their arrowheads.
	var valid := Palette.role("accent_life")
	var invalid := Palette.role("accent_hazard")
	var limits: Dictionary = Growth.CONSTRAINTS.get(_node_type, Growth.CONSTRAINTS["stem"])
	# Use a sampled, validated direction for the cone: deriving a height from the
	# middle of the vertical band could put the cone outside a narrow horizontal
	# bound (tuber's maxHorizontal is 0.9, for one).
	var fill_direction: Vector3 = directions(_node_type, 4)[0]
	var fill_y := clampf(fill_direction.y, -0.98, 0.98)
	var fill_h := sqrt(maxf(0.0, 1.0 - fill_y * fill_y))
	var fill_segments := 24
	_mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
	for step in fill_segments:
		var a0 := TAU * float(step) / float(fill_segments)
		var a1 := TAU * float(step + 1) / float(fill_segments)
		var p0 := Vector3(cos(a0) * fill_h, fill_y, sin(a0) * fill_h) * ARROW_LENGTH
		var p1 := Vector3(cos(a1) * fill_h, fill_y, sin(a1) * fill_h) * ARROW_LENGTH
		var tint := Color(valid.r, valid.g, valid.b, 0.16)
		_mesh.surface_set_color(tint)
		_mesh.surface_add_vertex(Vector3.ZERO)
		_mesh.surface_set_color(tint)
		_mesh.surface_add_vertex(p0)
		_mesh.surface_set_color(tint)
		_mesh.surface_add_vertex(p1)
	_mesh.surface_end()
	_mesh.surface_begin(Mesh.PRIMITIVE_LINES)
	for direction: Vector3 in directions(_node_type, SAMPLES):
		var ok := bool(Growth.validate_direction(_node_type, direction).get("ok", false))
		_line(Vector3.ZERO, direction * ARROW_LENGTH, valid if ok else invalid)
		var side := direction.cross(Vector3.UP)
		if side.length_squared() < 0.0001:
			side = direction.cross(Vector3.RIGHT)
		side = side.normalized()
		var tip := direction * ARROW_LENGTH
		var barb := ARROW_LENGTH * 0.22
		_line(tip, tip - direction * barb + side * barb * 0.6, valid if ok else invalid)
		_line(tip, tip - direction * barb - side * barb * 0.6, valid if ok else invalid)
	# The vertical sector edges, so a root's cone and a shoot's cone read apart
	# even before a candidate is drawn.
	var vertical := clampf(float(limits.get("minY", -1.0)), -1.0, 1.0)
	var top := clampf(float(limits.get("maxY", 1.0)), -1.0, 1.0)
	_line(Vector3.ZERO, Vector3(0.0, vertical, 0.0) * ARROW_LENGTH, invalid)
	_line(Vector3.ZERO, Vector3(0.0, top, 0.0) * ARROW_LENGTH, invalid)
	if _aim.length_squared() > 0.0001:
		var aim := _aim.normalized()
		var aim_ok := bool(Growth.validate_direction(_node_type, aim).get("ok", false))
		var aim_colour := valid if aim_ok else invalid
		var aim_tip := aim * ARROW_LENGTH * 1.3
		_line(Vector3.ZERO, aim_tip, aim_colour)
		var aim_side := aim.cross(Vector3.UP)
		if aim_side.length_squared() < 0.0001:
			aim_side = aim.cross(Vector3.RIGHT)
		aim_side = aim_side.normalized()
		var barb := ARROW_LENGTH * 0.28
		_line(aim_tip, aim_tip - aim * barb + aim_side * barb * 0.65, aim_colour)
		_line(aim_tip, aim_tip - aim * barb - aim_side * barb * 0.65, aim_colour)
	_mesh.surface_end()


## Directions inside a node type's gene sector. The sector is a band of vertical
## and horizontal components; this walks the vertical band and puts a ring of
## azimuths at every height whose horizontal magnitude is also allowed.
static func directions(node_type: String, count: int = SAMPLES) -> Array[Vector3]:
	var limits: Dictionary = Growth.CONSTRAINTS.get(node_type, Growth.CONSTRAINTS["stem"])
	var min_y := clampf(float(limits.get("minY", -1.0)), -1.0, 1.0)
	var max_y := clampf(float(limits.get("maxY", 1.0)), -1.0, 1.0)
	var min_h := clampf(float(limits.get("minHorizontal", 0.0)), 0.0, 1.0)
	var max_h := clampf(float(limits.get("maxHorizontal", 1.0)), 0.0, 1.0)
	var verticals: Array[float] = []
	for step in 9:
		var t := float(step) / 8.0
		var y := clampf(lerpf(min_y, max_y, t), -1.0, 1.0)
		var horizontal := sqrt(maxf(0.0, 1.0 - y * y))
		if horizontal < min_h - 0.001 or horizontal > max_h + 0.001:
			continue
		var duplicate := false
		for existing: float in verticals:
			if absf(existing - y) < 0.02:
				duplicate = true
				break
		if not duplicate:
			verticals.append(y)
	if verticals.is_empty():
		return [Growth.default_direction(node_type)]
	# Two heights, not every sampled height: a 36-spoke ball of arrows is noise.
	# A low and a high ring read as a cone, which is the sector's shape.
	var chosen: Array[float] = [verticals[0]]
	if verticals.size() > 1:
		chosen.append(verticals[verticals.size() - 1])
	if verticals.size() > 3:
		chosen.append(verticals[verticals.size() / 2])
	var ring := maxi(3, count / maxi(1, chosen.size()))
	var found: Array[Vector3] = []
	for y: float in chosen:
		var horizontal := sqrt(maxf(0.0, 1.0 - y * y))
		for step in ring:
			var angle := TAU * float(step) / float(ring)
			found.append(Vector3(cos(angle) * horizontal, y, sin(angle) * horizontal).normalized())
	var straight_up := Vector3.UP
	if bool(Growth.validate_direction(node_type, straight_up).get("ok", false)):
		found.append(straight_up)
	return found


func _line(from: Vector3, to: Vector3, colour: Color) -> void:
	_mesh.surface_set_color(colour)
	_mesh.surface_add_vertex(from)
	_mesh.surface_set_color(colour)
	_mesh.surface_add_vertex(to)
