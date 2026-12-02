extends RefCounted
## The grove checkpoint's wire shape, shared by the authority and the save-budget
## test. One builder means the test cannot drift into measuring a document the
## authority no longer writes.

const SAVE_SCHEMA := "plant_legacy.grove.v2"
const LEGACY_SCHEMA := "plant_legacy.grove.v1"
const SAVE_MAX_BYTES := 16 * 1024 * 1024
const Terrain = preload("res://network/terrain.gd")
const WorldManifest = preload("res://network/world_manifest.gd")


## Encode one live growth graph into the compact save representation.
static func encode_growth(plant: Dictionary) -> Dictionary:
	var nodes: Array = []
	for raw_node: Variant in plant.get("nodes", []):
		var node: Dictionary = raw_node
		var position: Vector3 = node.position
		nodes.append({
			"id": node.id,
			"type": node.type,
			"parent": node.parent,
			"is_seed": bool(node.get("is_seed", String(node.type) == "seed")),
			"x": position.x,
			"y": position.y,
			"z": position.z,
			"biomass": node.biomass,
			"target_biomass": node.get("target_biomass", node.biomass),
			"progress": node.growth_progress,
			"seconds": node.growth_time_seconds,
			"tick": node.growth_started_tick,
		})
	return {
		"root_node_id": plant.get("root_node_id", "seed"),
		"archetype": plant.get("archetype", "verdant"),
		"nodes": nodes,
		"biomass": plant.get("total_biomass", 0.0),
		"energy": plant.get("total_energy", 0.0),
		"water": plant.get("stored_water", 0.0),
		"minerals": plant.get("stored_minerals", 0.0),
		"cooldown": plant.get("cooldown_until", 0.0),
		"seq": plant.get("growth_seq", 0),
		"next_id": plant.get("next_id", 0),
	}


## Build the exact JSON document committed by the authority. The plant records
## are the authority's own live dictionaries; this module only serialises them.
static func build_document(plants: Dictionary, saved_at_unix: int, grove_ticks: int, next_plant_id: int) -> Dictionary:
	var manifest := WorldManifest.build(Terrain.live_field())
	if manifest.is_empty():
		push_error("grove save refused: live field has no valid manifest")
		return {}
	var document := {
		"schema": SAVE_SCHEMA,
		"saved_at_unix": saved_at_unix,
		"grove_ticks": grove_ticks,
		"next_plant_id": next_plant_id,
		"worldgen": manifest,
		"plants": {},
	}
	for raw_id: Variant in plants:
		var record: Dictionary = plants[raw_id]
		var entry := {
			"owner_id": record.owner_id,
			"archetype": record.get("archetype", "verdant"),
			"genes": record.get("genome", []),
			"position": {"x": record.position.x, "y": record.position.y, "z": record.position.z},
			"height": record.height,
			"stage": record.stage,
			"last_seen_unix": record.last_seen_unix,
		}
		var growth: Dictionary = record.get("growth", {})
		if not growth.is_empty():
			entry["growth"] = encode_growth(growth)
		document.plants[str(raw_id)] = entry
	return document
