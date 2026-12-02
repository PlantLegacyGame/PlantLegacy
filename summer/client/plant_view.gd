extends Node3D
## One plant as the clients see it. The state group owns the base, height, stage
## and planted archetype; the graph group owns every paid node. This is the M1
## mesh path: one instanced capsule per node, with the seed drawn as its coat.
## The browser's procedural materials and Root Sight cutaway are M2.

const PlantSnapshot = preload("res://network/plant_snapshot.gd")
const PlantMesh = preload("res://client/plant_mesh.gd")

const TYPE_COLOURS := {
	"seed": Color(0.55, 0.42, 0.28),
	"radicle": Color(0.82, 0.72, 0.55),
	"root": Color(0.77, 0.67, 0.49),
	"lateral_root": Color(0.80, 0.70, 0.52),
	"stem": Color(0.42, 0.62, 0.28),
	"branch": Color(0.45, 0.55, 0.30),
	"trunk": Color(0.50, 0.43, 0.30),
	"rhizome": Color(0.72, 0.62, 0.44),
	"culm": Color(0.58, 0.70, 0.34),
	"pneumatophore": Color(0.68, 0.66, 0.48),
	"stolon": Color(0.66, 0.73, 0.38),
	"tuber": Color(0.69, 0.55, 0.38),
	"thorn": Color(0.43, 0.35, 0.25),
	"floating_leaf": Color(0.50, 0.75, 0.43),
	"vine": Color(0.48, 0.66, 0.32),
	"leaf": Color(0.55, 0.78, 0.34),
	"cotyledon": Color(0.70, 0.85, 0.50),
	"flower": Color(0.85, 0.65, 0.35),
	"spore_sac": Color(0.65, 0.55, 0.70),
}

var group: SummerNetworkStateGroup
var graph: SummerNetworkStateGroup
var progress_group: SummerNetworkStateGroup
var plant_id := ""

var _state := {}
var _nodes := {}          # node id -> decoded node
var _node_positions := {} # node id -> local position
var _node_order: Array[String] = []
var _segment_index := {} # node id -> MultiMesh instance index
var _pending_progress := {}
var _seed: MeshInstance3D
var _fallback_stem: MeshInstance3D
var _body: MultiMeshInstance3D
var _seed_scale := 1.0


func _ready() -> void:
	_seed = MeshInstance3D.new()
	# The seed coat is a procedural mesh, not an imported model: the skeleton of
	# the browser's rule-built plant renderer.
	_seed.mesh = PlantMesh.sphere_mesh(0.5, 16, 8)
	_seed.material_override = _material(Color(0.55, 0.42, 0.28))
	add_child(_seed)

	_fallback_stem = MeshInstance3D.new()
	_fallback_stem.mesh = PlantMesh.tapered_tube(1.0, 0.12, 0.05, 8)
	_fallback_stem.material_override = _material(Color(0.35, 0.62, 0.25))
	add_child(_fallback_stem)

	_body = MultiMeshInstance3D.new()
	_body.name = "Organs"
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.use_colors = true
	multi.mesh = PlantMesh.tapered_tube(1.0, 0.10, 0.06, 7)
	_body.multimesh = multi
	_body.material_override = _material(Color.WHITE)
	add_child(_body)


func bind(plant: SummerNetworkStateGroup, id: String) -> void:
	plant_id = id
	group = plant
	group.state_installed.connect(_on_state_installed)
	_apply_state(group.get_state())


func bind_graph(snapshot: SummerNetworkStateGroup) -> void:
	graph = snapshot
	graph.state_installed.connect(_on_graph_installed)
	_apply_graph(graph.get_state())


func bind_progress(snapshot: SummerNetworkStateGroup) -> void:
	progress_group = snapshot
	progress_group.state_installed.connect(_on_progress_installed)
	_apply_progress(progress_group.get_state())


func _on_progress_installed(state: Dictionary, _revision: int, _reset: bool) -> void:
	_apply_progress(state)


func _apply_progress(state: Dictionary) -> void:
	if state.is_empty():
		return
	var bytes: Variant = state.get("b", PackedByteArray())
	if not bytes is PackedByteArray:
		return
	var values := PlantSnapshot.decode_progress(bytes, _node_order.size())
	if values.is_empty():
		# The progress revision may arrive before its graph revision. Hold it
		# until the node order exists rather than losing the animation.
		_pending_progress = state.duplicate()
		return
	_pending_progress = {}
	var changed: Array[String] = []
	var seed_changed := false
	for index in range(_node_order.size()):
		var id := _node_order[index]
		var node: Dictionary = _nodes[id]
		if not is_equal_approx(float(node.progress), values[index]):
			changed.append(id)
			seed_changed = seed_changed or id == "seed"
		node["progress"] = values[index]
	if changed.is_empty():
		return
	if OS.get_environment("PL_PROGRESS_TRACE") == "1":
		print("PLANT_LEGACY_PROGRESS plant=%s nodes=%d changed=%d last=%.2f" % [
			plant_id, _node_order.size(), changed.size(), values[-1]])
	# Only the organs whose progress byte moved are rewritten. A 2,000-node
	# plant does not touch 2,000 transforms four times a second.
	for id: String in changed:
		if _segment_index.has(id):
			_set_segment(id)
	if seed_changed:
		_refresh_seed()


func _on_state_installed(state: Dictionary, _revision: int, _reset: bool) -> void:
	_apply_state(state)


func _on_graph_installed(state: Dictionary, _revision: int, _reset: bool) -> void:
	_apply_graph(state)


func _apply_state(state: Dictionary) -> void:
	if state.is_empty():
		return
	_state = state.duplicate()
	global_position = state.position
	_seed_scale = clampf(float(state.get("seed_scale", 1.0)), 0.5, 2.0)
	_refresh_seed()
	if _nodes.is_empty():
		# Before the graph arrives the authority's paid height is still a true
		# statement about the body. It is a fallback, never the portrait.
		_fallback_stem.visible = true
		var height := maxf(float(state.height), 0.05)
		_fallback_stem.scale = Vector3(1.0, height, 1.0)
		_fallback_stem.position = Vector3(0.0, height * 0.5, 0.0)


func _apply_graph(state: Dictionary) -> void:
	if state.is_empty():
		return
	var bytes: Variant = state.get("b", PackedByteArray())
	if not bytes is PackedByteArray:
		return
	var decoded := PlantSnapshot.decode(bytes)
	if OS.get_environment("PL_GROW_PROBE") == "1":
		print("PLANT_LEGACY_GRAPH_STATE plant=%s bytes=%d nodes=%d" % [
			plant_id, bytes.size(), (decoded.get("nodes", []) as Array).size()])
	if decoded.is_empty():
		return
	_nodes.clear()
	_node_positions.clear()
	_node_order.clear()
	var base: Vector3 = _state.get("position", global_position)
	for raw: Variant in decoded.nodes:
		var node: Dictionary = raw
		var at: Vector3 = node.position
		if _state.is_empty():
			base = at if String(node.type) == "seed" else base
		var local := at - base
		_nodes[String(node.id)] = node
		_node_positions[String(node.id)] = local
		_node_order.append(String(node.id))
	if _state.is_empty():
		global_position = base
	_fallback_stem.visible = false
	_rebuild_body()
	if not _pending_progress.is_empty():
		var held := _pending_progress
		_pending_progress = {}
		_apply_progress(held)


func _rebuild_body() -> void:
	_segment_index.clear()
	var count := 0
	for id: String in _node_order:
		if String(_nodes[id].type) == "seed":
			continue
		_segment_index[id] = count
		count += 1
	var multi := _body.multimesh
	multi.instance_count = count
	for id: String in _segment_index:
		_set_segment(id)
	_refresh_seed()


## One organ's drawn length, from its own progress byte. Shared by the full
## rebuild and the per-progress update path.
func _set_segment(id: String) -> void:
	var index: int = _segment_index.get(id, -1)
	if index < 0 or not _nodes.has(id):
		return
	var node: Dictionary = _nodes[id]
	var start: Vector3 = _node_positions.get(String(node.parent), Vector3.ZERO)
	var end: Vector3 = _node_positions[id]
	var progress := clampf(float(node.progress), 0.03, 1.0)
	var tip := start.lerp(end, progress)
	var delta := tip - start
	var length := delta.length()
	if length < 0.005:
		# A just-paid node still has a visible joint. Do not draw a zero
		# transform inside a MultiMesh, which can produce a NaN basis.
		length = 0.005
		delta = Vector3(0.0, length, 0.0)
	var direction := delta.normalized()
	var basis := Basis(Quaternion(Vector3.UP, direction))
	var radius := _radius_for(String(node.type))
	basis = basis.scaled(Vector3(radius, length, radius))
	_body.multimesh.set_instance_transform(index, Transform3D(basis, start + delta * 0.5))
	_body.multimesh.set_instance_color(index, TYPE_COLOURS.get(String(node.type), Color(0.5, 0.65, 0.4)))


func _refresh_seed() -> void:
	var seed_scale := _seed_scale
	var seed_progress := 1.0
	if _nodes.has("seed"):
		seed_progress = clampf(float(_nodes.seed.get("progress", 1.0)), 0.12, 1.0)
	_seed.visible = not _nodes.is_empty()
	_seed.scale = Vector3(0.23, 0.17, 0.23) * seed_scale * seed_progress
	_seed.position = Vector3(0.0, 0.07 * seed_scale, 0.0)


func _radius_for(node_type: String) -> float:
	if node_type in ["leaf", "cotyledon", "floating_leaf", "flower", "spore_sac"]:
		return 0.055
	if node_type in ["root", "radicle", "lateral_root", "rhizome", "tuber"]:
		return 0.07
	if node_type in ["trunk", "branch"]:
		return 0.11
	return 0.085


func _material(colour: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = colour
	material.vertex_color_use_as_albedo = true
	material.roughness = 0.72
	return material


## Which paid node is under the pointer. The client only names a parent; the
## authority decides whether it may grow and what that costs.
func nearest_node(screen_position: Vector2, camera: Camera3D, radius_px: float = 20.0) -> String:
	if camera == null:
		return ""
	var best := ""
	var best_distance := radius_px
	for raw_id: Variant in _node_positions:
		var world: Vector3 = global_position + _node_positions[raw_id]
		if camera.is_position_behind(world):
			continue
		var screen := camera.unproject_position(world)
		var distance := screen.distance_to(screen_position)
		var limit := radius_px * (1.4 if String(raw_id) == "seed" else 1.0)
		if distance <= limit and distance < best_distance:
			best = String(raw_id)
			best_distance = distance
	return best


func node_world_position(node_id: String) -> Vector3:
	if not _node_positions.has(node_id):
		return global_position
	return global_position + _node_positions[node_id]


func node_count() -> int:
	return _nodes.size()
