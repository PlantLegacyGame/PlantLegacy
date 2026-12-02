extends SceneTree
## Data-level restore proof for the grove authority.
##
## The platform save path is exercised separately by
## tools/summer-restore-harness.mjs with a seeded `saved_world`. This runner
## exercises the pure parts in isolation: validating a saved document and graph,
## and applying the 14-day compost rule.

const Authority = preload("res://authority/main.gd")
const Growth = preload("res://network/growth.gd")
const Terrain = preload("res://network/terrain.gd")
const Manifest = preload("res://network/world_manifest.gd")

var failures: Array[String] = []


func _initialize() -> void:
	var authority := Authority.new()
	var now := int(Time.get_unix_time_from_system())
	var old_seen := now - 15 * 24 * 60 * 60
	var doc := {
		"schema": "plant_legacy.grove.v2",
		"grove_ticks": 4242,
		"next_plant_id": 3,
		"plants": {
			"p1": {
				"owner_id": "user-old",
				"position": {"x": 1.5, "y": 0.25, "z": -2.0},
				"height": 0.8,
				"stage": 1,
				"last_seen_unix": old_seen,
			},
			"p2": {
				"owner_id": "user-recent",
				"position": {"x": -3.0, "y": 0.1, "z": 4.0},
				"height": 2.4,
				"stage": 2,
				"last_seen_unix": now,
			},
		},
	}
	_expect_bool("apply", authority._apply_save(doc, false), true)
	_expect_int("plants", authority.plants.size(), 2)
	_expect_int("next_plant_id", authority.next_plant_id, 3)
	_expect_int("grove_ticks", authority.grove_ticks, 4242)
	var p2: Dictionary = authority.plants.get("p2", {})
	_expect_float("height", float(p2.get("height", 0.0)), 2.4)
	_expect_float("position.x", float(p2.get("position", Vector3.ZERO).x), -3.0)
	# A pre-paid-graph save keeps its body by synthesising a filled legacy graph.
	var legacy_growth: Dictionary = p2.get("growth", {})
	_expect_bool("legacy_growth", not legacy_growth.is_empty(), true)
	_expect_bool("legacy_growth_valid", Growth.valid_plant(legacy_growth), true)
	_expect_int("legacy_growth_nodes", (legacy_growth.nodes as Array).size(), 5)
	_expect_bool("legacy_stem_parent", String(legacy_growth.nodes[2].parent) == "seed", true)
	# A finite but absurd legacy height is clamped to the current ceiling before
	# geometry is synthesised, and the result is a graph the loader will accept.
	var huge_legacy := authority._legacy_growth("p7", "user-huge", Vector3.ZERO, 1000000000.0)
	_expect_bool("legacy_huge_valid", Growth.valid_plant(huge_legacy), true)
	_expect_float("legacy_huge_height", float(huge_legacy.nodes[2].position.y), 3.0, 0.0001)
	_expect_bool("compost", authority._compost_one(), true)
	_expect_int("after_compost", authority.plants.size(), 1)
	_expect_bool("compost_keeps_recent", authority.plants.has("p2"), true)
	_expect_bool("compost_keeps_old_absent", authority._compost_one(), false)

	# A malformed record is a failed restore, and a failed restore leaves the
	# previous plants untouched rather than replacing them with a partial map.
	var bad := {"plants": {"p3": {"owner_id": "user", "height": 1.0}}}
	_expect_bool("reject_malformed", authority._apply_save(bad, false), false)
	_expect_int("reject_leaves_state", authority.plants.size(), 1)
	var bad_height := {"plants": {"p4": {
		"owner_id": "user",
		"position": {"x": 0, "y": 0, "z": 0},
		"height": "tall",
		"stage": 0,
		"last_seen_unix": now,
	}}}
	_expect_bool("reject_non_numeric_height", authority._apply_save(bad_height, false), false)
	var bad_growth := {"plants": {"p6": {
		"owner_id": "user",
		"position": {"x": 0, "y": 0, "z": 0},
		"height": 0.2,
		"stage": 0,
		"last_seen_unix": now,
		"growth": {
			"nodes": [{
				"id": "n_1", "type": "stem", "parent": "",
				"x": 0, "y": 0, "z": 0, "biomass": 1.0,
				"progress": 1.0, "seconds": 0.0, "tick": 0,
			}],
			"biomass": 1.0, "energy": 1.0, "water": 1.0, "minerals": 1.0,
			"cooldown": 0.0, "seq": 1, "next_id": 2,
		},
	}}}
	_expect_bool("reject_bad_growth", authority._apply_save(bad_growth, false), false)
	_expect_int("reject_bad_growth_leaves_state", authority.plants.size(), 1)
	var bad_bounds := {"plants": {"p8": {
		"owner_id": "user-eight",
		"position": {"x": 1000, "y": 0, "z": 0},
		"height": 0.2,
		"stage": 0,
		"last_seen_unix": now,
	}}}
	_expect_bool("reject_out_of_bounds", authority._apply_save(bad_bounds, false), false)
	var shared_owner := {"plants": {
		"p9": {"owner_id": "same", "position": {"x": 0, "y": 0, "z": 0}, "height": 0.2, "stage": 0, "last_seen_unix": now},
		"p10": {"owner_id": "same", "position": {"x": 1, "y": 0, "z": 0}, "height": 0.2, "stage": 0, "last_seen_unix": now},
	}}
	_expect_bool("reject_duplicate_owner", authority._apply_save(shared_owner, false), false)
	var bad_next := {"next_plant_id": 1.5, "plants": {"p11": {
		"owner_id": "user-eleven", "position": {"x": 0, "y": 0, "z": 0},
		"height": 0.2, "stage": 0, "last_seen_unix": now,
	}}}
	_expect_bool("reject_fractional_next_id", authority._apply_save(bad_next, false), false)
	var missing_resources := {"plants": {"p12": {
		"owner_id": "user-twelve", "position": {"x": 0, "y": 0, "z": 0},
		"height": 0.2, "stage": 0, "last_seen_unix": now,
		"growth": {"nodes": [{
			"id": "seed", "type": "seed", "parent": "",
			"x": 0, "y": 0, "z": 0, "biomass": 1.0,
			"progress": 1.0, "seconds": 0.0, "tick": 0,
		}]},
	}}}
	_expect_bool("reject_missing_resources", authority._apply_save(missing_resources, false), false)
	var p5 := {"next_plant_id": 2, "plants": {"p5": {
		"owner_id": "user-five",
		"position": {"x": 0, "y": 0, "z": 0},
		"height": 1.0,
		"stage": 0,
		"last_seen_unix": now,
	}}}
	_expect_bool("apply_p5", authority._apply_save(p5, false), true)
	_expect_int("next_id_after_p5", authority.next_plant_id, 6)
	var many := {"next_plant_id": 33, "plants": {}}
	for i in range(1, 33):
		many.plants["p%d" % i] = {
			"owner_id": "user-%d" % i,
			"position": {"x": 0, "y": 0, "z": 0},
			"height": 1.0,
			"stage": 0,
			"last_seen_unix": now,
		}
	_expect_bool("apply_32", authority._apply_save(many, false), true)
	_expect_int("plant_cap", authority.plants.size(), 32)
	var too_many: Dictionary = many.duplicate(true)
	too_many.plants["p33"] = many.plants["p1"]
	_expect_bool("reject_33", authority._apply_save(too_many, false), false)
	_expect_int("reject_33_leaves_state", authority.plants.size(), 32)
	authority.free()

	# The default boundary enforces both the document schema and the live-field
	# manifest, not just the platform save metadata checked by `_restore_world`.
	var boundary := Authority.new()
	var live_manifest: Dictionary = Manifest.build(Terrain.live_field())
	var guarded := {"schema": "plant_legacy.grove.v2", "worldgen": live_manifest, "plants": {}}
	_expect_bool("apply_guarded", boundary._apply_save(guarded), true)
	_expect_bool("reject_missing_worldgen", boundary._apply_save({
		"schema": "plant_legacy.grove.v2", "plants": {},
	}), false)
	_expect_bool("reject_wrong_document_schema", boundary._apply_save({
		"schema": "plant_legacy.grove.v1", "worldgen": live_manifest, "plants": {},
	}), false)
	boundary.free()

	if failures.is_empty():
		print("SUMMER_RESTORE_OK apply=true compost=oldest malformed=rejected cap=32")
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_RESTORE_FAIL %s" % message)
	quit(1)


func _expect_float(label: String, actual: float, expected: float, tolerance: float = 0.000001) -> void:
	if not is_finite(actual) or absf(actual - expected) > tolerance:
		failures.append("%s: got %.9f, expected %.9f" % [label, actual, expected])


func _expect_int(label: String, actual: int, expected: int) -> void:
	if actual != expected:
		failures.append("%s: got %d, expected %d" % [label, actual, expected])


func _expect_bool(label: String, actual: bool, expected: bool) -> void:
	if actual != expected:
		failures.append("%s: got %s, expected %s" % [label, str(actual), str(expected)])
