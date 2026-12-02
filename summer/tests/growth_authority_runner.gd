extends SceneTree
## Authority-level paid growth proof.
##
## This runner calls the authority's own _try_grow and _grow methods, not a
## copy of them. It checks what the pure golden vectors cannot:
##   - a committed node is charged before its state is published;
##   - the tick fills already-paid nodes but never adds free height;
##   - the seed-crown lifecycle refuses an early cotyledon, a second radicle,
##     a stem from a buried root, a stem before establishment and a third
##     cotyledon;
##   - the shipped 40/40 seed can recover through root uptake and reach a stem;
##   - the tested gate refuses a node once the plant is dry.
##
## Run:
##   Summer.exe --headless --path summer --script res://tests/growth_authority_runner.gd

const Authority = preload("res://authority/main.gd")
const Game = preload("res://network/game.gd")
const Growth = preload("res://network/growth.gd")
const GroveSave = preload("res://network/grove_save.gd")

var failures: Array[String] = []


func _initialize() -> void:
	var authority := Authority.new()
	var base := Vector3(4.0, 0.576957, 0.0)
	var growth := Growth.new_plant("p1", "owner", base)
	growth["total_energy"] = 100.0
	growth["stored_water"] = 200.0
	growth["stored_minerals"] = 200.0
	var record := {
		"id": "p1",
		"owner_id": "owner",
		"position": base,
		"height": Game.seed_height(),
		"stage": 0,
		"last_seen_unix": 0,
		"seat": 0,
		"group": null,
		"growth": growth,
	}
	authority.plants = {"p1": record}
	authority.seat_plant = {0: "p1"}

	# The layer vocabulary and the one cross-layer opening are the shared rules,
	# not a second copy local to this runner.
	_expect_text("layer_seed", Growth.layer_for("seed"), "root")
	_expect_text("layer_cotyledon", Growth.layer_for("cotyledon"), "canopy")
	_expect_bool("cross_seed_cotyledon", Growth.can_cross_layer("seed", "cotyledon"), true)
	_expect_bool("cross_seed_stem", Growth.can_cross_layer("seed", "stem"), false)
	_expect_bool("cross_stolon_root", Growth.can_cross_layer("stolon", "root"), true)

	# A fresh seed has no paid growth. A tick may advance a filling node, but it
	# cannot make the plant taller on its own.
	authority._grow()
	_expect_float("seed_height", float(record.height), Game.seed_height())

	# The original's stepwise germination: no cotyledon before a radicle.
	var early_cotyledon := authority._try_grow(0, "seed", "cotyledon", Vector3(0.5, 0.5, 0), 0.0)
	_expect_bool("early_cotyledon_refused", bool(early_cotyledon.get("ok", true)), false)
	_expect_text("early_cotyledon_reason", String(early_cotyledon.get("reason", "")), "radicle_required_before_cotyledon")

	var radicle := authority._try_grow(0, "seed", "radicle", Vector3(0, -1, 0), 0.0)
	_expect_bool("radicle_ok", bool(radicle.get("ok", false)), true)
	_expect_int("radicle_nodes", (record.growth.nodes as Array).size(), 2)
	_expect_float("radicle_energy", float(growth.total_energy), 92.0)
	_expect_float("radicle_water", float(growth.stored_water), 190.4)
	_expect_float("radicle_minerals", float(growth.stored_minerals), 187.2)
	_expect_float("radicle_height", float(record.height), Game.seed_height())

	# A radicle fills downward and does not raise the plant.
	authority._advance_growth(8.0)
	_expect_float("radicle_filled", float(growth.nodes[1].growth_progress), 1.0)
	_expect_float("radicle_still_short", float(record.height), Game.seed_height())

	# A stem cannot leave a buried radicle. It has to wait for the crown and the
	# full cotyledon complement, matching the original growth rule.
	var stem_from_radicle := authority._try_grow(0, "n_1", "stem", Vector3(0, 1, 0), 1.0)
	_expect_bool("stem_from_radicle_refused", bool(stem_from_radicle.get("ok", true)), false)
	_expect_text("stem_from_radicle_reason", String(stem_from_radicle.get("reason", "")), "canopy_from_crown_only")
	var early_stem := authority._try_grow(0, "seed", "stem", Vector3(0, 1, 0), 1.0)
	_expect_bool("early_stem_refused", bool(early_stem.get("ok", true)), false)
	_expect_text("early_stem_reason", String(early_stem.get("reason", "")), "establish_seed_before_stem")
	var second_radicle := authority._try_grow(0, "seed", "radicle", Vector3(0, -1, 0), 1.0)
	_expect_bool("second_radicle_refused", bool(second_radicle.get("ok", true)), false)
	_expect_text("second_radicle_reason", String(second_radicle.get("reason", "")), "radicle_exists")

	var cotyledon1 := authority._try_grow(0, "seed", "cotyledon", Vector3(0.5, 0.5, 0), 1.0)
	_expect_bool("cotyledon1_ok", bool(cotyledon1.get("ok", false)), true)
	_expect_float("cotyledon1_energy", float(growth.total_energy), 86.0)
	_expect_float("cotyledon1_water", float(growth.stored_water), 185.0)
	_expect_float("cotyledon1_minerals", float(growth.stored_minerals), 180.0)
	_expect_bool("seed_established", bool(growth.nodes[0].is_seed), false)

	var cotyledon2 := authority._try_grow(0, "seed", "cotyledon", Vector3(0.5, 0.5, 0), 2.0)
	_expect_bool("cotyledon2_ok", bool(cotyledon2.get("ok", false)), true)
	_expect_float("cotyledon2_energy", float(growth.total_energy), 80.0)
	_expect_float("cotyledon2_water", float(growth.stored_water), 179.6)
	_expect_float("cotyledon2_minerals", float(growth.stored_minerals), 172.8)
	_expect_int("cotyledon_nodes", (growth.nodes as Array).size(), 4)

	var cotyledon3 := authority._try_grow(0, "seed", "cotyledon", Vector3(0.5, 0.5, 0), 3.0)
	_expect_bool("cotyledon_limit", bool(cotyledon3.get("ok", true)), false)
	_expect_text("cotyledon_limit_reason", String(cotyledon3.get("reason", "")), "max_cotyledons_reached")

	var stem := authority._try_grow(0, "seed", "stem", Vector3(0, 1, 0), 3.0)
	_expect_bool("stem_ok", bool(stem.get("ok", false)), true)
	_expect_float("stem_energy", float(growth.total_energy), 68.0)
	_expect_float("stem_water", float(growth.stored_water), 161.6)
	_expect_float("stem_minerals", float(growth.stored_minerals), 148.8)
	authority._advance_growth(10.0)
	_expect_float("stem_height", float(record.height), 0.35, 0.0001)

	# The graph and its resource totals survive the save encoder/decoder.
	var encoded := GroveSave.encode_growth(growth)
	var decoded := authority._decode_growth(encoded, "p1", "owner", base)
	_expect_bool("save_round_trip", not decoded.is_empty(), true)
	_expect_int("save_nodes", (decoded.nodes as Array).size(), 5)
	_expect_float("save_energy", float(decoded.total_energy), float(growth.total_energy))
	_expect_float("save_water", float(decoded.stored_water), float(growth.stored_water))
	_expect_bool("save_root", String(decoded.root_node_id) == "seed", true)
	_expect_bool("save_established", bool(decoded.nodes[0].is_seed), false)
	# The linear-time parent walk must still reject a cycle, not only accept a
	# legal chain. Point the paid stem at itself and validate the body.
	var cyclic: Dictionary = decoded.duplicate(true)
	for raw_node: Variant in cyclic.nodes:
		if raw_node is Dictionary and String(raw_node.get("id", "")) == "n_4":
			raw_node["parent"] = "n_4"
	_expect_bool("save_cycle_rejected", Growth.valid_plant(cyclic), false)
	# A branch is a legal second child of the stem; a cycle between that child
	# and its parent is not. This covers a non-chain cycle as well as a branch.
	var branching: Dictionary = decoded.duplicate(true)
	branching.nodes.append({
		"id": "n_5", "type": "branch", "parent": "n_4", "is_seed": false,
		"position": base + Vector3(0.4, 0.5, 0.0), "biomass": 1.0,
		"target_biomass": 1.0, "growth_progress": 1.0,
		"growth_time_seconds": 0.0, "growth_started_tick": 0,
	})
	branching["next_id"] = 6
	_expect_bool("save_branch_valid", Growth.valid_plant(branching), true)
	var non_chain_cycle: Dictionary = branching.duplicate(true)
	for raw_node: Variant in non_chain_cycle.nodes:
		if raw_node is Dictionary and String(raw_node.get("id", "")) == "n_4":
			raw_node["parent"] = "n_5"
		elif raw_node is Dictionary and String(raw_node.get("id", "")) == "n_5":
			raw_node["parent"] = "n_4"
	_expect_bool("save_non_chain_cycle_rejected", Growth.valid_plant(non_chain_cycle), false)

	# A graph written before the crown fields existed must still load: the crown
	# id defaults to the seed and the flag is inferred from its canopy.
	var old_encoded: Dictionary = encoded.duplicate(true)
	old_encoded.erase("root_node_id")
	for raw_node: Variant in old_encoded.nodes:
		if raw_node is Dictionary:
			raw_node.erase("is_seed")
	var old_decoded := authority._decode_growth(old_encoded, "p1", "owner", base)
	_expect_bool("old_save_decodes", not old_decoded.is_empty(), true)
	_expect_bool("old_save_root", String(old_decoded.get("root_node_id", "")) == "seed", true)

	# The same lifecycle gate must reject a save that could only dead-end.
	var bad_cotyledon := Growth.new_plant("bad-cot", "owner", base)
	bad_cotyledon.nodes[0]["is_seed"] = false
	bad_cotyledon.nodes.append({
		"id": "n_1", "type": "cotyledon", "parent": "seed", "is_seed": false,
		"position": base, "biomass": 3.6, "growth_progress": 1.0,
		"growth_time_seconds": 6.0, "growth_started_tick": 0,
	})
	bad_cotyledon["next_id"] = 2
	_expect_bool("bad_cotyledon_rejected", Growth.valid_plant(bad_cotyledon), false)
	var bad_stem := Growth.new_plant("bad-stem", "owner", base)
	bad_stem.nodes[0]["is_seed"] = false
	bad_stem.nodes.append({
		"id": "n_1", "type": "radicle", "parent": "seed", "is_seed": false,
		"position": base + Vector3(0, -0.85, 0), "biomass": 4.8, "growth_progress": 1.0,
		"growth_time_seconds": 8.0, "growth_started_tick": 0,
	})
	bad_stem.nodes.append({
		"id": "n_2", "type": "stem", "parent": "n_1", "is_seed": false,
		"position": base + Vector3(0, 0.35, 0), "biomass": 7.2, "growth_progress": 1.0,
		"growth_time_seconds": 10.0, "growth_started_tick": 0,
	})
	bad_stem["next_id"] = 3
	_expect_bool("bad_stem_rejected", Growth.valid_plant(bad_stem), false)
	var migrated := authority._decode_growth(GroveSave.encode_growth(bad_stem), "old", "owner", base)
	_expect_bool("old_buried_stem_migrates", not migrated.is_empty(), true)
	if not migrated.is_empty():
		_expect_bool("old_buried_stem_parent", String(migrated.nodes[2].parent) == "seed", true)

	# Exactly at the minimum-reserve gate is still not enough to pay for a stem.
	# The full quote must be charged at commit, not clamped away.
	growth["stored_water"] = 12.0
	growth["stored_minerals"] = 14.0
	authority.world_dirty = false
	var nodes_before := (growth.nodes as Array).size()
	var energy_before := float(growth.total_energy)
	var height_before := float(record.height)
	var boundary := authority._try_grow(0, "seed", "stem", Vector3(0, 1, 0), 4.0)
	_expect_bool("boundary_refused", bool(boundary.get("ok", true)), false)
	_expect_text("boundary_reason", String(boundary.get("reason", "")), "Insufficient stored water (12.0 < 18.0)")
	_expect_int("boundary_nodes", (growth.nodes as Array).size(), nodes_before)
	_expect_float("boundary_energy", float(growth.total_energy), energy_before)
	_expect_float("boundary_height", float(record.height), height_before)
	_expect_bool("boundary_not_dirty", authority.world_dirty, false)
	var boundary_gate := Growth.can_grow(growth, 0.0, "stem")
	_expect_bool("boundary_gate", bool(boundary_gate.get("ok", true)), false)
	_expect_text("boundary_gate_reason", String(boundary_gate.get("reason", "")), "Insufficient stored water (12.0 < 18.0)")

	# The same predicate also owns energy and type validity.
	growth["stored_water"] = 200.0
	growth["stored_minerals"] = 200.0
	growth["total_energy"] = 0.0
	var no_energy_gate := Growth.can_grow(growth, 0.0, "stem")
	_expect_bool("no_energy_gate", bool(no_energy_gate.get("ok", true)), false)
	_expect_text("no_energy_reason", String(no_energy_gate.get("reason", "")), "Insufficient energy")
	var unknown_gate := Growth.can_grow(growth, 0.0, "not_a_node")
	_expect_bool("unknown_type_gate", bool(unknown_gate.get("ok", true)), false)
	_expect_text("unknown_type_reason", String(unknown_gate.get("reason", "")), "unknown_type")
	growth["total_energy"] = energy_before

	# With no water at all the minimum gate refuses even earlier, without
	# changing the graph, energy, published height or dirty flag.
	growth["stored_water"] = 0.0
	authority.world_dirty = false
	var denied := authority._try_grow(0, "seed", "stem", Vector3(0, 1, 0), 5.0)
	_expect_bool("gate_refused", bool(denied.get("ok", true)), false)
	_expect_text("gate_reason", String(denied.get("reason", "")), "Insufficient stored water (0.0 < 12.0)")
	_expect_int("gate_nodes", (growth.nodes as Array).size(), nodes_before)
	_expect_float("gate_energy", float(growth.total_energy), energy_before)
	_expect_float("gate_height", float(record.height), height_before)
	_expect_bool("gate_not_dirty", authority.world_dirty, false)

	# The shipped 40/40 seed must reach a stem too. The two required cotyledons
	# spend the reserve below the stem gate; root uptake is the original way out
	# of that dead end, so prove it with the unmodified new_plant totals.
	var fresh_authority := Authority.new()
	var fresh_growth := Growth.new_plant("fresh", "owner", Vector3(2.0, 0.5, 0.0))
	var fresh_record := {
		"id": "fresh",
		"owner_id": "owner",
		"position": Vector3(2.0, 0.5, 0.0),
		"height": Game.seed_height(),
		"stage": 0,
		"last_seen_unix": 0,
		"seat": 0,
		"group": null,
		"growth": fresh_growth,
	}
	fresh_authority.plants = {"fresh": fresh_record}
	fresh_authority.seat_plant = {0: "fresh"}
	var fresh_radicle := fresh_authority._try_grow(0, "seed", "radicle", Vector3(0, -1, 0), 0.0)
	_expect_bool("fresh_radicle", bool(fresh_radicle.get("ok", false)), true)
	var fresh_cot1 := fresh_authority._try_grow(0, "seed", "cotyledon", Vector3(0.5, 0.5, 0), 1.0)
	_expect_bool("fresh_cot1", bool(fresh_cot1.get("ok", false)), true)
	var fresh_cot2 := fresh_authority._try_grow(0, "seed", "cotyledon", Vector3(0.5, 0.5, 0), 2.0)
	_expect_bool("fresh_cot2", bool(fresh_cot2.get("ok", false)), true)
	for _step in range(40):
		fresh_authority._absorb_resources(0.5)
	var fresh_stem := fresh_authority._try_grow(0, "seed", "stem", Vector3(0, 1, 0), 3.0)
	_expect_bool("fresh_stem", bool(fresh_stem.get("ok", false)), true)
	fresh_authority.free()

	# A leafless seedling cannot spend its first-leaf energy on roots. The tick
	# floor also restores the reserve for an old zero-energy save.
	var guarded := Growth.new_plant("guarded", "owner", Vector3(3.0, 0.5, 0.0))
	Growth.try_grow(guarded, "seed", "radicle", Vector3(0, -1, 0), 0, 0.0)
	guarded["total_energy"] = 10.0
	var reserve_refusal := Growth.try_grow(guarded, "n_1", "lateral_root", Vector3(0.5, -0.5, 0), 1, 1.0)
	_expect_bool("seed_reserve_refused", bool(reserve_refusal.get("ok", true)), false)
	_expect_text("seed_reserve_reason", String(reserve_refusal.get("reason", "")), "seed_reserve")
	guarded["total_energy"] = 0.0
	Growth.keep_first_leaf_reserve(guarded)
	_expect_float("seed_reserve_floor", float(guarded.total_energy), 6.0)

	authority.free()
	if failures.is_empty():
		print("SUMMER_GROWTH_AUTHORITY_OK charged=true free_height=false gate=true")
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_GROWTH_AUTHORITY_FAIL %s" % message)
	quit(1)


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
