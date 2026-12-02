extends SceneTree
## The graph state document is what every client draws. This runner builds the
## same legal 2,000-node body the save-budget runner measures, encodes it for
## the wire, decodes it, and checks the pieces a renderer relies on: ids,
## parentage, types, positions and paid progress.
##
## Run:
##   Summer.exe --headless --path summer --script res://tests/plant_graph_runner.gd

const Growth = preload("res://network/growth.gd")
const PlantSnapshot = preload("res://network/plant_snapshot.gd")

const NODES := 2000

var failures: Array[String] = []


func _initialize() -> void:
	_expect_int("type_count", PlantSnapshot.NODE_TYPES.size(), 19)
	_expect_text("first_type", String(PlantSnapshot.NODE_TYPES[0]), "seed")
	_expect_text("last_type", String(PlantSnapshot.NODE_TYPES[18]), "spore_sac")

	var plant := _build_full_plant()
	var bytes := PlantSnapshot.encode(plant)
	if bytes.is_empty():
		failures.append("a legal 2,000-node graph did not encode")
	else:
		_expect_int("wire_bytes", bytes.size(), PlantSnapshot.HEADER_BYTES + NODES * PlantSnapshot.NODE_BYTES)
		if bytes.size() > PlantSnapshot.MAX_BYTES:
			failures.append("wire snapshot is %d bytes, above the %d-byte budget" % [bytes.size(), PlantSnapshot.MAX_BYTES])
		var decoded := PlantSnapshot.decode(bytes)
		if decoded.is_empty():
			failures.append("the wire snapshot did not decode")
		else:
			var nodes: Array = decoded.nodes
			_expect_int("decoded_nodes", nodes.size(), NODES)
			if nodes.size() == NODES:
				_expect_text("seed_id", String(nodes[0].id), "seed")
				_expect_text("last_id", String(nodes[-1].id), "n_1999")
				_expect_text("last_parent", String(nodes[-1].parent), "n_1998")
				_expect_float("last_x", float(nodes[-1].position.x), float(plant.nodes[-1].position.x))
				_expect_float("last_progress", float(nodes[-1].progress), 1.0, 0.01)
		var progress := PlantSnapshot.encode_progress(plant)
		_expect_int("progress_bytes", progress.size(), NODES)
		var progress_values := PlantSnapshot.decode_progress(progress, NODES)
		_expect_int("progress_values", progress_values.size(), NODES)
		if progress_values.size() == NODES:
			_expect_float("progress_last", progress_values[-1], 1.0, 0.01)
		plant.nodes[0]["growth_progress"] = 0.5
		var half := PlantSnapshot.decode_progress(PlantSnapshot.encode_progress(plant), NODES)
		_expect_float("progress_half", half[0], 0.5, 0.01)
		_expect_bool("progress_short_rejected", PlantSnapshot.decode_progress(progress, NODES - 1).is_empty(), true)
		_expect_bool("progress_truncated_rejected", PlantSnapshot.decode_progress(progress.slice(0, progress.size() - 1), NODES).is_empty(), true)
		var truncated := bytes.slice(0, bytes.size() - 1)
		_expect_bool("truncated_rejected", PlantSnapshot.decode(truncated).is_empty(), true)
		var corrupted := bytes.duplicate()
		corrupted.encode_u32(0, 0)
		_expect_bool("magic_rejected", PlantSnapshot.decode(corrupted).is_empty(), true)
		var bad_parent := bytes.duplicate()
		bad_parent.encode_u16(PlantSnapshot.HEADER_BYTES + 2, 0xFFFF - 1)
		_expect_bool("parent_rejected", PlantSnapshot.decode(bad_parent).is_empty(), true)
		var bad_type := bytes.duplicate()
		bad_type.encode_u8(PlantSnapshot.HEADER_BYTES + 4, 255)
		_expect_bool("type_rejected", PlantSnapshot.decode(bad_type).is_empty(), true)
		_expect_bool("empty_rejected", PlantSnapshot.decode(PackedByteArray()).is_empty(), true)

	if failures.is_empty():
		print("SUMMER_PLANT_GRAPH_OK nodes=%d bytes=%d" % [NODES, bytes.size()])
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_PLANT_GRAPH_FAIL %s" % message)
	quit(1)


func _build_full_plant() -> Dictionary:
	var base := Vector3(4.0, 0.5, 0.0)
	var plant := Growth.new_plant("p1", "owner", base)
	plant["root_node_id"] = "seed"
	plant["next_id"] = NODES
	plant["growth_seq"] = NODES
	plant["total_energy"] = 1000.0
	plant["stored_water"] = 1000.0
	plant["stored_minerals"] = 1000.0
	plant["total_biomass"] = float(NODES)
	var nodes: Array = plant.nodes
	nodes[0]["is_seed"] = false
	nodes.append(_node("n_1", "radicle", "seed", base + Vector3(0, -0.85, 0)))
	nodes.append(_node("n_2", "cotyledon", "seed", base + Vector3(0.06, 0.08, 0)))
	nodes.append(_node("n_3", "cotyledon", "seed", base + Vector3(-0.06, 0.08, 0)))
	nodes.append(_node("n_4", "stem", "seed", base + Vector3(0, 0.35, 0)))
	for index in range(5, NODES):
		var parent := "n_%d" % (index - 1)
		var angle := float(index) * 0.37
		var at := base + Vector3(cos(angle) * 2.0, 0.35 + float(index % 40) * 0.03, sin(angle) * 2.0)
		nodes.append(_node("n_%d" % index, "stem", parent, at))
	plant["nodes"] = nodes
	return plant


func _node(id: String, type: String, parent: String, at: Vector3) -> Dictionary:
	return {
		"id": id, "type": type, "parent": parent, "is_seed": false,
		"position": at, "biomass": 1.0, "target_biomass": 1.0,
		"growth_progress": 1.0, "growth_time_seconds": 0.0, "growth_started_tick": 0,
	}


func _expect_float(label: String, actual: float, expected: float, tolerance: float = 0.0001) -> void:
	if not is_finite(actual) or absf(actual - expected) > tolerance:
		failures.append("%s: got %.9f, expected %.9f" % [label, actual, expected])


func _expect_int(label: String, actual: int, expected: int) -> void:
	if actual != expected:
		failures.append("%s: got %d, expected %d" % [label, actual, expected])


func _expect_bool(label: String, actual: bool, expected: bool) -> void:
	if actual != expected:
		failures.append("%s: got %s, expected %s" % [label, str(actual), str(expected)])


func _expect_text(label: String, actual: String, expected: String) -> void:
	if actual != expected:
		failures.append("%s: got '%s', expected '%s'" % [label, actual, expected])
