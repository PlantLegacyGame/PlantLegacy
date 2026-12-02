extends SceneTree
## Measures the worst-case grove save before the authority reaches the platform
## limit. This is the P01 open item: 32 plants x 2,000 nodes is the largest graph
## the live rules permit, so it is the only number worth testing against 16 MiB.
##
## This runner builds legal plant records in the authority's stored shape and
## calls the shared checkpoint builder, so the measured JSON is the save module's
## contract rather than a test-local copy. It does not call commit_save: the
## platform store is a Local Play service and the hosted limit is a separate
## check.
##
## Run:
##   Summer.exe --headless --path summer --script res://tests/save_budget_runner.gd

const Growth = preload("res://network/growth.gd")
const GroveSave = preload("res://network/grove_save.gd")

const PLANTS := 32
const NODES_PER_PLANT := 2000

var failures: Array[String] = []


func _initialize() -> void:
	var plants := {}
	for index in range(PLANTS):
		var plant_id := "p%d" % (index + 1)
		var base := _base_for(index)
		var plant := _build_full_plant(plant_id, "owner-%d" % index, base)
		if not Growth.valid_plant(plant):
			failures.append("%s is not a valid graph" % plant_id)
			continue
		plants[plant_id] = {
			"id": plant_id,
			"owner_id": "owner-%d" % index,
			"position": base,
			"height": 3.0,
			"stage": 3,
			"last_seen_unix": 1700000000 + index,
			"seat": -1,
			"group": null,
			"growth": plant,
		}

	var document: Dictionary = GroveSave.build_document(plants, 1700000000, 12345, PLANTS + 1)
	var bytes := JSON.stringify(document).to_utf8_buffer()
	var nodes := PLANTS * NODES_PER_PLANT
	var per_node := float(bytes.size()) / float(maxi(nodes, 1))
	var mib := float(bytes.size()) / (1024.0 * 1024.0)
	print("SUMMER_SAVE_BUDGET plants=%d nodes=%d bytes=%d mib=%.2f per_node=%.1f limit=%d" % [
		PLANTS, nodes, bytes.size(), mib, per_node, GroveSave.SAVE_MAX_BYTES,
	])
	if bytes.size() > GroveSave.SAVE_MAX_BYTES:
		failures.append("save is %d bytes, above the 16 MiB platform limit" % bytes.size())

	if failures.is_empty():
		print("SUMMER_SAVE_BUDGET_OK under_limit=true")
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_SAVE_BUDGET_FAIL %s" % message)
	quit(1)


func _base_for(index: int) -> Vector3:
	# The graph bound is 100 m from the plant base. Spread the 32 bodies over
	# the grove so this is a legal set of records, not 32 copies at the origin.
	var angle := TAU * float(index) / float(PLANTS)
	return Vector3(cos(angle) * 7.0, 0.5, sin(angle) * 7.0)


func _build_full_plant(plant_id: String, owner_id: String, base: Vector3) -> Dictionary:
	var plant := Growth.new_plant(plant_id, owner_id, base)
	plant["root_node_id"] = "seed"
	plant["next_id"] = NODES_PER_PLANT
	plant["growth_seq"] = NODES_PER_PLANT
	plant["total_energy"] = 1000.0
	plant["stored_water"] = 1000.0
	plant["stored_minerals"] = 1000.0
	plant["total_biomass"] = float(NODES_PER_PLANT)
	var nodes: Array = plant.nodes
	nodes[0]["is_seed"] = false
	nodes.append(_node("n_1", "radicle", "seed", base + Vector3(0, -0.85, 0)))
	nodes.append(_node("n_2", "cotyledon", "seed", base + Vector3(0.06, 0.08, 0)))
	nodes.append(_node("n_3", "cotyledon", "seed", base + Vector3(-0.06, 0.08, 0)))
	nodes.append(_node("n_4", "stem", "seed", base + Vector3(0, 0.35, 0)))
	# A legal chain of stems is enough to exercise the encoder; a decoded body
	# must not be rejected just because the graph is at its node ceiling.
	for index in range(5, NODES_PER_PLANT):
		var parent := "n_%d" % (index - 1)
		var angle := float(index) * 0.37
		var at := base + Vector3(cos(angle) * 2.0, 0.35 + float(index % 40) * 0.03, sin(angle) * 2.0)
		nodes.append(_node("n_%d" % index, "stem", parent, at))
	plant["nodes"] = nodes
	return plant


func _node(id: String, type: String, parent: String, at: Vector3) -> Dictionary:
	return {
		"id": id,
		"type": type,
		"parent": parent,
		"is_seed": false,
		"position": at,
		"biomass": 1.0,
		"target_biomass": 1.0,
		"growth_progress": 1.0,
		"growth_time_seconds": 0.0,
		"growth_started_tick": 0,
	}
