extends SceneTree
## The growth menu's contract, without a window:
##   - the authority returns the same prices and refusals a grow command uses;
##   - a seed offers a radicle, cotyledons and a gated stem, and the stem opens
##     only after the crown is established;
##   - the command result stays inside the 256-byte command budget;
##   - the selected archetype changes the modelled traits and the private body
##     document stays inside its 1,024-byte state budget.
##
## Run:
##   Summer.exe --headless --path summer --script res://tests/growth_ui_runner.gd

const Authority = preload("res://authority/main.gd")
const Archetypes = preload("res://network/archetypes.gd")
const Game = preload("res://network/game.gd")
const Growth = preload("res://network/growth.gd")

var failures: Array[String] = []


func _initialize() -> void:
	var authority := Authority.new()
	var base := Vector3(4.0, 0.576957, 0.0)
	var growth := Growth.new_plant("p1", "owner", base)
	growth["total_energy"] = 100.0
	growth["stored_water"] = 200.0
	growth["stored_minerals"] = 200.0
	var record := {
		"id": "p1", "owner_id": "owner", "position": base,
		"height": Game.seed_height(), "stage": 0, "last_seen_unix": 0,
		"seat": 0, "group": null, "graph_group": null,
		"archetype": "verdant", "seed_scale": 1.0, "growth": growth,
	}
	authority.plants = {"p1": record}
	authority.seat_plant = {0: "p1"}
	authority.grove_ticks = 60

	var before_nodes: Array = growth.nodes.duplicate(true)
	var seed_options := authority._inspect_options(record, "seed")
	_expect_bool("seed_options", bool(seed_options.get("ok", true)), true)
	_expect_option(seed_options, "radicle", true, "radicle from a seed")
	_expect_option(seed_options, "cotyledon", false, "cotyledon before radicle")
	_expect_option(seed_options, "stem", false, "stem before establishment")
	var packed := Game.pack(seed_options)
	if (packed.b as PackedByteArray).size() > 256:
		failures.append("seed option result is %d bytes, above the 256-byte command budget" % (packed.b as PackedByteArray).size())

	_expect_bool("inspect_kept_nodes", growth.nodes.size() == 1, true)
	_expect_bool("inspect_kept_seed", bool(growth.nodes[0].is_seed), true)
	_expect_bool("inspect_kept_graph", str(growth.nodes) == str(before_nodes), true)
	var unknown := authority._inspect_options(record, "n_999")
	_expect_bool("unknown_parent", bool(unknown.get("ok", true)), false)

	# The largest menu is a stem's six options. With no energy every row is a
	# refusal, the case that overflowed when reasons were verbose.
	var starved := _starved_stem_record(base)
	var starved_options := authority._inspect_options(starved, "n_4")
	_expect_int("starved_option_count", (starved_options.get("o", []) as Array).size(), 6)
	var starved_bytes := (Game.pack(starved_options).b as PackedByteArray).size()
	if starved_bytes > 256:
		failures.append("six-option refusal result is %d bytes, above the 256-byte command budget" % starved_bytes)
	_expect_option(starved_options, "stem", false, "starved stem")

	authority._try_grow(0, "seed", "radicle", Vector3(0, -1, 0), 0.0)
	authority._try_grow(0, "seed", "cotyledon", Vector3(0.5, 0.5, 0), 1.0)
	authority._try_grow(0, "seed", "cotyledon", Vector3(0.5, 0.5, 0), 2.0)
	var established := authority._inspect_options(record, "seed")
	_expect_option(established, "stem", true, "stem after establishment")
	_expect_option(established, "radicle", false, "second radicle")
	_expect_option(established, "cotyledon", false, "third cotyledon")
	if (Game.pack(established).b as PackedByteArray).size() > 256:
		failures.append("established option result is above 256 bytes")

	var body := authority._garden_document(record)
	var body_bytes := JSON.stringify(body).to_utf8_buffer()
	if body_bytes.size() > 1024:
		failures.append("garden document is %d bytes, above its 1,024-byte state budget" % body_bytes.size())
	_expect_text("garden_arch", String(body.arch), "verdant")
	_expect_int("garden_nodes", int(body.nodes), 4)
	_expect_float("garden_water", float(body.water), float(growth.stored_water), 0.02)

	# The four cards are data, and the traits used here come from the mirror.
	var deeproot := Growth.new_plant("p2", "owner", base)
	deeproot["archetype"] = "deeproot"
	var deep_capacity := Growth.resource_capacity(deeproot)
	var verdant_capacity := Growth.resource_capacity(growth)
	_expect_bool("deeproot_wider_water", float(deep_capacity.water) > float(verdant_capacity.water), true)
	_expect_float("deeproot_growth", Archetypes.growth_speed("deeproot"), 0.9)
	var slow := Growth.new_plant("slow", "owner", base)
	slow["nodes"][0]["growth_progress"] = 0.0
	slow["nodes"][0]["growth_time_seconds"] = 10.0
	var normal := Growth.new_plant("normal", "owner", base)
	normal["nodes"][0]["growth_progress"] = 0.0
	normal["nodes"][0]["growth_time_seconds"] = 10.0
	Growth.step(slow, 1.0, 0.5)
	Growth.step(normal, 1.0, 1.0)
	_expect_bool("rate_scale", float(slow.nodes[0].growth_progress) < float(normal.nodes[0].growth_progress), true)
	_expect_bool("unknown_seed_refused", Archetypes.exists("not_a_seed"), false)

	authority.free()
	if failures.is_empty():
		print("SUMMER_GROWTH_UI_OK inspect=true costs=true seed=verdant six_option_bytes=%d" % starved_bytes)
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_GROWTH_UI_FAIL %s" % message)
	quit(1)


func _expect_option(document: Dictionary, node_type: String, expected_ok: bool, label: String) -> void:
	var options: Variant = document.get("o", [])
	if not options is Array:
		failures.append("%s: options are not an array" % label)
		return
	for raw: Variant in options:
		if raw is Array and raw.size() >= 3 and String(raw[0]) == node_type:
			var actual := bool(int(raw[1]))
			if actual != expected_ok:
				failures.append("%s: %s ok=%s, expected %s" % [label, node_type, str(actual), str(expected_ok)])
			if expected_ok and (raw.size() < 5 or float(raw[2]) <= 0.0):
				failures.append("%s: %s has no energy price" % [label, node_type])
			return
	failures.append("%s: %s missing from options" % [label, node_type])


## A graph with a paid crown and one stem, but no stored energy. It is enough
## to exercise the six-option stem menu without creating a real plant record.
func _starved_stem_record(base: Vector3) -> Dictionary:
	var growth := Growth.new_plant("p9", "owner", base)
	growth.nodes.append({
		"id": "n_1", "type": "radicle", "parent": "seed", "is_seed": false,
		"position": base + Vector3(0, -0.8, 0), "biomass": 1.0,
		"target_biomass": 1.0, "growth_progress": 1.0,
		"growth_time_seconds": 1.0, "growth_started_tick": 0,
	})
	growth.nodes.append({
		"id": "n_2", "type": "cotyledon", "parent": "seed", "is_seed": false,
		"position": base + Vector3(0.2, 0.2, 0), "biomass": 1.0,
		"target_biomass": 1.0, "growth_progress": 1.0,
		"growth_time_seconds": 1.0, "growth_started_tick": 0,
	})
	growth.nodes.append({
		"id": "n_3", "type": "cotyledon", "parent": "seed", "is_seed": false,
		"position": base + Vector3(-0.2, 0.2, 0), "biomass": 1.0,
		"target_biomass": 1.0, "growth_progress": 1.0,
		"growth_time_seconds": 1.0, "growth_started_tick": 0,
	})
	growth.nodes.append({
		"id": "n_4", "type": "stem", "parent": "seed", "is_seed": false,
		"position": base + Vector3(0, 0.35, 0), "biomass": 1.0,
		"target_biomass": 1.0, "growth_progress": 1.0,
		"growth_time_seconds": 1.0, "growth_started_tick": 0,
	})
	growth["total_energy"] = 0.0
	growth["stored_water"] = 0.0
	growth["stored_minerals"] = 0.0
	return {
		"id": "p9", "owner_id": "owner", "position": base,
		"height": 0.35, "stage": 0, "last_seen_unix": 0,
		"seat": 0, "group": null, "graph_group": null,
		"archetype": "verdant", "seed_scale": 1.0, "growth": growth,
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
