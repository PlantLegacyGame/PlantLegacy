extends RefCounted
## Pure growth rules, ported from packages/shared/src/growth and
## apps/server/src/ops/growth/rules.ts.
##
## The authority owns the plant; this file owns the arithmetic. It reads only
## `res://config/growth.json` and the `resources.json` uptake rates, so a price
## on a card and a charge in the tick cannot disagree about where a number came
## from.

const Config = preload("res://network/config.gd")
const Archetypes = preload("res://network/archetypes.gd")

## Every node type's config key is uniform: `<type>_node`. Kept in one place so
## a caller cannot invent a second spelling.
static func node_key(node_type: String) -> String:
	return node_type + "_node" if not node_type.is_empty() else ""

## The gene sectors. Values are the same as NODE_GROWTH_CONSTRAINTS in
## packages/shared/src/growth/constraints.ts.
## A graph may spread this far from its seed (100 m radius, squared). The
## grow command enforces the same bound, so a checkpoint cannot create a graph
## that restore later rejects as out of bounds.
const MAX_NODE_OFFSET_SQUARED := 10000.0

## Mirrors `packages/shared/src/growth/constraints.ts` key for key, including
## `maxReach` and the preferred-direction flags. The browser's growth example
## and the server validator use these camelCase names; a snake-case copy here
## was the drift that made the port's limits look equal while missing a field.
const CONSTRAINTS := {
	"radicle": {"maxReach": 1.5, "minY": -1.0, "maxY": -0.25, "minHorizontal": 0.0, "maxHorizontal": 0.968, "downwardPreferred": true},
	"root": {"maxReach": 2.0, "minY": -1.0, "maxY": -0.2, "minHorizontal": 0.0, "maxHorizontal": 0.98, "downwardPreferred": true},
	"lateral_root": {"maxReach": 1.8, "minY": -0.9, "maxY": -0.15, "minHorizontal": 0.25, "maxHorizontal": 0.99, "downwardPreferred": true},
	"stem": {"maxReach": 2.2, "minY": 0.35, "maxY": 1.0, "minHorizontal": 0.0, "maxHorizontal": 0.937, "upwardPreferred": true},
	"branch": {"maxReach": 2.0, "minY": -0.4, "maxY": 0.65, "minHorizontal": 0.35, "maxHorizontal": 1.0},
	"trunk": {"maxReach": 2.6, "minY": 0.45, "maxY": 1.0, "minHorizontal": 0.0, "maxHorizontal": 0.9, "upwardPreferred": true},
	"rhizome": {"maxReach": 3.0, "minY": -0.45, "maxY": -0.05, "minHorizontal": 0.75, "maxHorizontal": 1.0},
	"culm": {"maxReach": 3.2, "minY": 0.6, "maxY": 1.0, "minHorizontal": 0.0, "maxHorizontal": 0.8, "upwardPreferred": true},
	"pneumatophore": {"maxReach": 2.2, "minY": 0.2, "maxY": 0.95, "minHorizontal": 0.0, "maxHorizontal": 0.9, "upwardPreferred": true},
	"stolon": {"maxReach": 3.4, "minY": -0.25, "maxY": 0.3, "minHorizontal": 0.85, "maxHorizontal": 1.0},
	"tuber": {"maxReach": 0.6, "minY": -0.6, "maxY": -0.1, "minHorizontal": 0.0, "maxHorizontal": 0.9},
	"thorn": {"maxReach": 0.9, "minY": -0.2, "maxY": 0.8, "minHorizontal": 0.3, "maxHorizontal": 1.0},
	"floating_leaf": {"maxReach": 1.6, "minY": -0.15, "maxY": 0.12, "minHorizontal": 0.7, "maxHorizontal": 1.0},
	"vine": {"maxReach": 2.5, "minY": -0.5, "maxY": 0.65, "minHorizontal": 0.3, "maxHorizontal": 1.0},
	"leaf": {"maxReach": 1.4, "minY": 0.15, "maxY": 0.75, "minHorizontal": 0.35, "maxHorizontal": 1.0},
	"cotyledon": {"maxReach": 1.2, "minY": 0.15, "maxY": 0.75, "minHorizontal": 0.35, "maxHorizontal": 1.0},
	"flower": {"maxReach": 1.5, "minY": 0.35, "maxY": 1.0, "minHorizontal": 0.0, "maxHorizontal": 0.937, "upwardPreferred": true},
	"spore_sac": {"maxReach": 1.5, "minY": -0.2, "maxY": 0.7, "minHorizontal": 0.3, "maxHorizontal": 1.0},
	"seed": {"maxReach": 1.5, "minY": -1.0, "maxY": -0.25, "minHorizontal": 0.0, "maxHorizontal": 0.968, "downwardPreferred": true},
}


static func definition(node_type: String) -> Dictionary:
	var key := node_key(node_type)
	if key == "":
		return {}
	var value: Variant = Config.system("growth").get(key, {})
	return value if value is Dictionary else {}


## Which half of the organism a type belongs to, matching getLayerForNodeType
## in packages/shared/src/growth/nodeTypes.ts.
static func layer_for(node_type: String) -> String:
	if node_type in ["seed", "root", "radicle", "lateral_root", "rhizome", "pneumatophore", "tuber"]:
		return "root"
	return "canopy"


## Whether a parent may parent a node on the other side of the soil line.
## A stolon can root adventitiously; a seed/root crown can place cotyledons.
static func can_cross_layer(parent_type: String, target_type: String) -> bool:
	var parent_layer := layer_for(parent_type)
	var target_layer := layer_for(target_type)
	if parent_layer == target_layer:
		return true
	if parent_type == "stolon" and target_type == "root":
		return true
	if parent_layer == "root" and target_layer == "canopy":
		if parent_type == "seed":
			return target_type == "cotyledon"
		return parent_type in ["root", "radicle", "lateral_root", "rhizome", "pneumatophore"]
	return false


## What a parent may grow. This is getAvailableGrowthTypes from
## packages/shared/src/growth/nodeTypes.ts, including the stepwise germination
## exceptions and the runner's ability to place a root.
static func available_types(parent_type: String) -> Array:
	if parent_type == "seed":
		return ["radicle", "cotyledon"]
	if parent_type in ["root", "radicle", "lateral_root"]:
		return ["lateral_root", "stem"]
	if parent_type == "rhizome":
		return ["rhizome", "lateral_root", "stem", "stolon"]
	if parent_type == "pneumatophore":
		return ["pneumatophore", "lateral_root", "stem"]
	if parent_type == "tuber":
		return ["stem", "tuber"]
	if parent_type == "stem":
		return ["stem", "branch", "leaf", "flower", "spore_sac", "vine"]
	if parent_type == "trunk":
		return ["branch", "trunk", "leaf", "flower", "spore_sac", "vine"]
	if parent_type == "culm":
		return ["culm", "leaf", "branch"]
	if parent_type in ["branch", "vine"]:
		return ["leaf", "flower", "spore_sac", "vine"]
	if parent_type == "stolon":
		return ["stolon", "root", "stem", "leaf"]
	return []


static func round_mass(value: float) -> float:
	if not is_finite(value):
		return 0.0
	return round(maxf(0.0, value) * 100.0) / 100.0


## Single source of truth for growth prices (INV-GR-13 in the browser build).
static func quote(node_type: String, mass_scale: float = 1.0) -> Dictionary:
	var def := definition(node_type)
	if def.is_empty():
		return {"energy": 0, "biomass": 0.0, "seconds": 0.0, "water": 0.0, "minerals": 0.0, "nutrients": 0.0}
	var cost := float(def.get("biomass_cost", 0.0))
	var yield_fraction := Config.number("growth", "growth_biomass_yield", 1.0)
	var scale := mass_scale if is_finite(mass_scale) and mass_scale > 0.0 else 1.0
	var seconds := float(def.get("growth_time_seconds", Config.number("growth", "default_growth_time_s", 5.0)))
	return {
		"energy": ceili(cost),
		"biomass": round_mass(cost * yield_fraction * pow(scale, 3.0)),
		"seconds": seconds,
		"water": seconds * Config.number("growth", "growth_water_consumption_rate", 0.15) * cost,
		"minerals": seconds * Config.number("growth", "growth_mineral_consumption_rate", 0.1) * cost,
		"nutrients": seconds * Config.number("growth", "growth_nutrient_consumption_rate", 0.1) * cost,
	}


## Apply soil/mutation multipliers to a quote. The energy is rounded up, so a
## card can only be pessimistic; the resource draws scale with the longer time.
static func scale_quote(base: Dictionary, energy_multiplier: float = 1.0, time_multiplier: float = 1.0) -> Dictionary:
	var energy_mul := energy_multiplier if is_finite(energy_multiplier) and energy_multiplier > 0.0 else 1.0
	var time_mul := time_multiplier if is_finite(time_multiplier) and time_multiplier > 0.0 else 1.0
	var old_seconds := float(base.get("seconds", 0.0))
	var seconds := maxf(0.1, old_seconds * time_mul)
	var ratio := seconds / old_seconds if old_seconds > 0.0 else 1.0
	return {
		"energy": ceili(float(base.get("energy", 0)) * energy_mul),
		"biomass": float(base.get("biomass", 0.0)),
		"seconds": seconds,
		"water": float(base.get("water", 0.0)) * ratio,
		"minerals": float(base.get("minerals", 0.0)) * ratio,
		"nutrients": float(base.get("nutrients", 0.0)) * ratio,
	}


## Tissue health is derived, never read from a stored `health` field. A part
## that is still filling in counts as healthy; a finished part is healthy when
## it still carries the mass its own type builds. This is plantHealth from
## packages/shared/src/growth/health.ts.
static func node_health(node: Dictionary) -> float:
	var node_type := String(node.get("type", ""))
	var def := definition(node_type)
	var quota := float(def.get("biomass_cost", 0.0)) * clampf(Config.number("growth", "growth_biomass_yield", 1.0), 0.0, 1.0)
	if quota <= 0.0:
		return 1.0
	if float(node.get("growth_progress", 1.0)) < 1.0:
		return 1.0
	return clampf(float(node.get("biomass", 0.0)) / quota, 0.0, 1.0)


static func plant_health(plant: Dictionary) -> float:
	var weighted := 0.0
	var weight := 0.0
	for raw: Variant in plant.get("nodes", []):
		if not raw is Dictionary:
			continue
		var node: Dictionary = raw
		# Only the living seed reserve is excluded. Once the crown is
		# established its tissue can be damaged and must count toward health,
		# matching plantHealth's isSeed predicate rather than all seed types.
		if bool(node.get("is_seed", false)):
			continue
		var cost := maxf(float(definition(String(node.get("type", ""))).get("biomass_cost", 0.0)), 0.000001)
		weighted += node_health(node) * cost
		weight += cost
	return 1.0 if weight <= 0.0 else weighted / weight


## Storage limits, from the plant's own tissue rather than a literal. The
## original computes these from root biomass (water/minerals) and total biomass
## (energy); the port uses the same config values so uptake cannot grow without
## bound after a small seedling spends its reserve.
static func resource_capacity(plant: Dictionary) -> Dictionary:
	var root_biomass := 0.0
	var total_biomass := 0.0
	for raw: Variant in plant.get("nodes", []):
		if not raw is Dictionary:
			continue
		var node: Dictionary = raw
		var biomass := maxf(float(node.get("biomass", 0.0)), 0.0)
		total_biomass += biomass
		if layer_for(String(node.get("type", ""))) == "root":
			root_biomass += biomass
	var seed_id := String(plant.get("archetype", Archetypes.DEFAULT))
	var water_mul := Archetypes.water_capacity(seed_id)
	var mineral_mul := Archetypes.mineral_capacity(seed_id)
	return {
		"energy": maxf(
			Config.number("growth", "energy_capacity_floor", 120.0),
			total_biomass * Config.number("growth", "energy_capacity_per_biomass", 20.0),
		),
		"water": maxf(
			Config.number("growth", "water_capacity_floor", 40.0),
			root_biomass * Config.number("growth", "water_capacity_per_root_biomass", 8.0),
		) * water_mul,
		"minerals": maxf(
			Config.number("growth", "mineral_capacity_floor", 40.0),
			root_biomass * Config.number("growth", "mineral_capacity_per_root_biomass", 8.0),
		) * mineral_mul,
	}


## Energy a leafless seedling keeps for its first photosynthetic organ. Without
## this a player can spend the seed reserve on roots and make the shoot
## permanently unaffordable. This is firstPhotosynthesisReserve from the
## original rules, including the lone seed's radicle floor.
static func first_photosynthesis_reserve(plant: Dictionary) -> float:
	for raw: Variant in plant.get("nodes", []):
		if not raw is Dictionary:
			continue
		var node_type := String(raw.get("type", ""))
		var modifiers: Variant = definition(node_type).get("stat_modifiers", {})
		if modifiers is Dictionary and float(modifiers.get("photosynthesis", 0.0)) > 0.0:
			return 0.0
	if _crown(plant).is_empty():
		return 0.0
	var reserve := float(quote("cotyledon").energy)
	if (plant.get("nodes", []) as Array).size() <= 1:
		reserve = maxf(reserve, float(quote("radicle").energy))
	return reserve


## Keep the anti-soft-lock floor without crossing the energy capacity.
static func keep_first_leaf_reserve(plant: Dictionary) -> void:
	var reserve := first_photosynthesis_reserve(plant)
	if reserve <= 0.0:
		return
	var capacity := float(resource_capacity(plant).energy)
	plant["total_energy"] = maxf(float(plant.get("total_energy", 0.0)), minf(reserve, capacity))


## Root uptake: living root-layer tissue, including the seed crown, draws water
## and minerals from the soil. The original reads these from the tile store; the
## port has no tile store yet, so the authority samples the play surface's
## `Terrain.soil_moisture_at`/`soil_minerals_at` for the plant's spot and passes
## them in, and does not deplete them. Storage is still capped by the plant's own
## tissue, so this is a bridge to the original uptake loop, not unlimited income.
static func absorb_resources(plant: Dictionary, dt: float, tile_moisture: float = -1.0, tile_minerals: float = -1.0) -> Dictionary:
	var gained := {"water": 0.0, "minerals": 0.0}
	if not is_finite(dt) or dt <= 0.0:
		return gained
	var moisture := tile_moisture if is_finite(tile_moisture) and tile_moisture >= 0.0 else Config.number("resources", "tile_moisture_base", 150.0)
	var minerals := tile_minerals if is_finite(tile_minerals) and tile_minerals >= 0.0 else Config.number("resources", "tile_minerals_base", 30.0)
	var rate := maxf(Config.number("resources", "absorption_per_s", 2.4), 0.0)
	var cap := maxf(Config.number("resources", "max_absorption_per_tick", 1.0), 0.0)
	for raw: Variant in plant.get("nodes", []):
		if not raw is Dictionary:
			continue
		var node: Dictionary = raw
		var node_type := String(node.get("type", ""))
		if layer_for(node_type) != "root":
			continue
		var def := definition(node_type)
		var water_demand := minf(cap, rate * float(def.get("resource_draw_water", 0.0)) * dt)
		var mineral_demand := minf(cap, rate * float(def.get("resource_draw_minerals", 0.0)) * dt)
		gained.water += minf(water_demand, maxf(moisture, 0.0))
		gained.minerals += minf(mineral_demand, maxf(minerals, 0.0))
	var storage := resource_capacity(plant)
	var before_water := float(plant.get("stored_water", 0.0))
	var before_minerals := float(plant.get("stored_minerals", 0.0))
	plant["stored_water"] = maxf(before_water, minf(float(storage.water), before_water + float(gained.water)))
	plant["stored_minerals"] = maxf(before_minerals, minf(float(storage.minerals), before_minerals + float(gained.minerals)))
	gained.water = maxf(0.0, float(plant.stored_water) - before_water)
	gained.minerals = maxf(0.0, float(plant.stored_minerals) - before_minerals)
	return gained


## The resource gate try_grow enforces. `sharing` is a clonal-network subsidy.
## Pass `node_type` to include that node's full quote: a menu and the command
## then agree that the minimum reserve alone is not permission to underpay.
static func can_grow(plant: Dictionary, sharing: float = 0.0, node_type: String = "") -> Dictionary:
	var health := plant_health(plant)
	var min_health := Config.number("growth", "growth_min_health", 0.35)
	if health < min_health:
		return {"ok": false, "reason": "Plant health %d%% (needs %d%%)" % [roundi(health * 100.0), roundi(min_health * 100.0)]}
	var bounded := clampf(sharing, 0.0, 0.9)
	var water_need := Config.number("growth", "growth_min_water", 12.0) * (1.0 - bounded)
	# Nutrients have no store of their own; they are the mineral share a part
	# draws, so the gate is the sum of both thresholds.
	var mineral_need := (Config.number("growth", "growth_min_minerals", 6.0) + Config.number("growth", "growth_min_nutrients", 8.0)) * (1.0 - bounded)
	if float(plant.get("stored_water", 0.0)) < water_need:
		return {"ok": false, "reason": "Insufficient stored water (%.1f < %.1f)" % [float(plant.get("stored_water", 0.0)), water_need]}
	if float(plant.get("stored_minerals", 0.0)) < mineral_need:
		return {"ok": false, "reason": "Insufficient stored minerals (%.1f < %.1f)" % [float(plant.get("stored_minerals", 0.0)), mineral_need]}
	if not node_type.is_empty():
		if not CONSTRAINTS.has(node_type):
			return {"ok": false, "reason": "unknown_type"}
		var price := quote(node_type)
		if float(plant.get("total_energy", 0.0)) < float(price.energy):
			return {"ok": false, "reason": "Insufficient energy"}
		var water := float(plant.get("stored_water", 0.0))
		var minerals := float(plant.get("stored_minerals", 0.0))
		var mineral_cost := float(price.minerals) + float(price.nutrients)
		if water < float(price.water):
			return {"ok": false, "reason": "Insufficient stored water (%.1f < %.1f)" % [water, float(price.water)]}
		if minerals < mineral_cost:
			return {"ok": false, "reason": "Insufficient stored minerals (%.1f < %.1f)" % [minerals, mineral_cost]}
	return {"ok": true, "reason": ""}


static func usable_direction(direction: Vector3) -> bool:
	return direction.is_finite() and direction.length_squared() > 0.0


## The direction a growth option previews with. The player still aims the
## committed growth; this only keeps the server's option list valid before a
## pointer has chosen a target.
## A human sentence for the node type's gene sector, used by the growth panel
## and the gizmo's caption. It is the same band `validate_direction` enforces.
static func sector_hint(node_type: String) -> String:
	var limits: Dictionary = CONSTRAINTS.get(node_type, CONSTRAINTS["stem"])
	var low := float(limits.get("minY", -1.0))
	var high := float(limits.get("maxY", 1.0))
	var word := "level"
	if high <= 0.001:
		word = "down"
	elif low >= -0.001:
		word = "up"
	return "%s %.0f–%.0f%% · side %.0f–%.0f%%" % [
		word, maxf(low, 0.0) * 100.0, high * 100.0,
		float(limits.get("minHorizontal", 0.0)) * 100.0, float(limits.get("maxHorizontal", 1.0)) * 100.0,
	]


static func default_direction(node_type: String) -> Vector3:
	match node_type:
		"radicle":
			return Vector3(0.0, -1.0, 0.0)
		"root", "lateral_root":
			return Vector3(0.55, -0.84, 0.0).normalized()
		"rhizome":
			return Vector3(0.9, -0.25, 0.0).normalized()
		"pneumatophore":
			return Vector3(0.35, 0.75, 0.0).normalized()
		"tuber":
			return Vector3(0.4, -0.3, 0.0).normalized()
		"stolon", "floating_leaf":
			return Vector3(0.9, 0.02, 0.0).normalized()
		"cotyledon", "leaf", "branch", "flower", "spore_sac", "vine", "thorn":
			return Vector3(0.55, 0.6, 0.0).normalized()
		_:
			return Vector3(0.0, 1.0, 0.0)


## Validate a direction against the target type's gene sector. Same 1e-3
## tolerance as the browser rule, because a clamped vector lands on the bound.
static func validate_direction(node_type: String, direction: Vector3) -> Dictionary:
	if not usable_direction(direction):
		return {"ok": false, "reason": "invalid_direction"}
	var unit := direction.normalized()
	var limits: Dictionary = CONSTRAINTS.get(node_type, CONSTRAINTS["stem"])
	var horizontal := Vector2(unit.x, unit.z).length()
	if unit.y < float(limits.minY) - 0.001 or unit.y > float(limits.maxY) + 0.001:
		return {"ok": false, "reason": "direction_y"}
	if horizontal < float(limits.minHorizontal) - 0.001 or horizontal > float(limits.maxHorizontal) + 0.001:
		return {"ok": false, "reason": "direction_horizontal"}
	return {"ok": true, "reason": ""}


static func new_plant(plant_id: String, owner_id: String, position: Vector3) -> Dictionary:
	return {
		"id": plant_id,
		"owner_id": owner_id,
		"position": position,
		"archetype": Archetypes.DEFAULT,
		"root_node_id": "seed",
		"nodes": [{
			"id": "seed",
			"type": "seed",
			"parent": "",
			"is_seed": true,
			"position": position,
			"biomass": 1.0,
			"target_biomass": 1.0,
			"growth_progress": 1.0,
			"growth_time_seconds": 0.0,
			"growth_started_tick": 0,
		}],
		"total_biomass": 1.0,
		"total_energy": Config.number("growth", "energy_capacity_floor", 120.0) * Config.number("growth", "initial_energy_fraction", 0.5),
		"stored_water": Config.number("growth", "water_capacity_floor", 40.0),
		"stored_minerals": Config.number("growth", "mineral_capacity_floor", 40.0),
		"cooldown_until": 0.0,
		"growth_seq": 1,
		"next_id": 1,
	}


## Grow one node. This is the data-core commit: the authority owns the caller.
## Growth is charged at commit and fills in over `seconds`; a node is never
## placed at a position the server has not paid for.
## Dry-run `try_grow` without touching the live plant. The copy is deliberately
## cheap: only the top-level record, the node array and the seed crown (the one
## node dictionary `try_grow` writes to) are detached. Any future write to a
## different node must update this helper and the inspect test together.
static func preview(plant: Dictionary, parent_id: String, node_type: String,
		direction: Vector3, tick: int, now_seconds: float) -> Dictionary:
	var trial: Dictionary = plant.duplicate(false)
	var nodes: Array = (plant.get("nodes", []) as Array).duplicate()
	for index in range(nodes.size()):
		var node: Variant = nodes[index]
		if node is Dictionary and bool(node.get("is_seed", false)):
			nodes[index] = node.duplicate(true)
	trial["nodes"] = nodes
	return try_grow(trial, parent_id, node_type, direction, tick, now_seconds)


static func try_grow(plant: Dictionary, parent_id: String, node_type: String, direction: Vector3, tick: int, now_seconds: float) -> Dictionary:
	var nodes: Array = plant.get("nodes", [])
	if nodes.size() >= Config.integer("growth", "max_nodes_per_plant", 2000):
		return {"ok": false, "reason": "max_nodes"}
	if now_seconds < float(plant.get("cooldown_until", 0.0)):
		return {"ok": false, "reason": "cooldown"}
	var parent: Dictionary = {}
	for candidate: Variant in nodes:
		if candidate is Dictionary and candidate.get("id", "") == parent_id:
			parent = candidate
			break
	if parent.is_empty():
		return {"ok": false, "reason": "unknown_parent"}
	var parent_type := String(parent.get("type", ""))
	var parent_id_actual := String(parent.get("id", ""))
	var root_id := String(plant.get("root_node_id", "seed"))
	var target_layer := layer_for(node_type)
	# A stem/canopy part must come from the crown, never from a buried root.
	# A stolon is the exception: it is a runner that roots at its own nodes.
	if target_layer == "canopy" and node_type != "stolon" \
			and layer_for(parent_type) == "root" and parent_id_actual != root_id:
		return {"ok": false, "reason": "canopy_from_crown_only"}
	var is_seed_crown := parent_type == "seed" and bool(parent.get("is_seed", true))
	if node_type == "cotyledon":
		if not (is_seed_crown or parent_id_actual == root_id):
			return {"ok": false, "reason": "invalid_parent_for_cotyledon"}
		if not _has_radicle(plant, parent_id_actual):
			return {"ok": false, "reason": "radicle_required_before_cotyledon"}
		if _cotyledon_count(plant) >= Config.integer("growth", "max_cotyledons", 2):
			return {"ok": false, "reason": "max_cotyledons_reached"}
	elif node_type == "radicle":
		if not is_seed_crown:
			return {"ok": false, "reason": "radicle_only_from_seed"}
		# The original menu offers one radicle per seed; tryGrow itself only
		# refuses after establishment. The port enforces the menu rule on the
		# server too, so a forged second radicle cannot charge twice.
		if _has_radicle(plant, parent_id_actual):
			return {"ok": false, "reason": "radicle_exists"}
	elif node_type == "stem" and parent_type == "seed":
		# Stepwise germination: a stem waits until the seed crown has a radicle
		# and its full cotyledon complement.
		if not _has_radicle(plant, parent_id_actual):
			return {"ok": false, "reason": "establish_seed_before_stem"}
		if _cotyledon_count(plant) < Config.integer("growth", "max_cotyledons", 2):
			return {"ok": false, "reason": "establish_seed_before_stem"}
	elif not can_cross_layer(parent_type, node_type):
		return {"ok": false, "reason": "cannot_cross_layer"}
	elif node_type not in available_types(parent_type):
		return {"ok": false, "reason": "type_not_available"}
	var limits := validate_direction(node_type, direction)
	if not limits.ok:
		return {"ok": false, "reason": limits.reason}
	var price := quote(node_type)
	var energy := float(plant.get("total_energy", 0.0))
	if energy < float(price.energy):
		return {"ok": false, "reason": "Insufficient energy"}
	var is_establishment := node_type in ["radicle", "cotyledon"]
	var target_def := definition(node_type)
	var modifiers: Variant = target_def.get("stat_modifiers", {})
	var is_photosynthetic := modifiers is Dictionary and float(modifiers.get("photosynthesis", 0.0)) > 0.0
	if not is_establishment and not is_photosynthetic:
		var reserve := first_photosynthesis_reserve(plant)
		if reserve > 0.0 and energy - float(price.energy) < reserve:
			return {"ok": false, "reason": "seed_reserve"}
	var gate := can_grow(plant, 0.0, node_type)
	if not gate.ok:
		return {"ok": false, "reason": gate.reason}
	var water := float(plant.get("stored_water", 0.0))
	var minerals := float(plant.get("stored_minerals", 0.0))
	var mineral_cost := float(price.minerals) + float(price.nutrients)
	var def := target_def
	var length := float(def.get("segment_length", 0.1))
	# Keep a new segment proportional to the part it leaves. A seed has no
	# length of its own, so the first radicle/stem is not capped; later growth
	# is bounded by max_child_length_ratio exactly as the original geometry is.
	var parent_length := float(definition(parent_type).get("segment_length", 0.0))
	var max_ratio := Config.number("growth", "max_child_length_ratio", 1.6)
	if max_ratio > 0.0 and parent_length > 0.0:
		length = minf(length, parent_length * max_ratio)
	var unit := direction.normalized()
	var parent_position: Vector3 = parent.get("position", Vector3.ZERO)
	var position := parent_position + unit * maxf(length, 0.01)
	if position.distance_squared_to(Vector3(plant.get("position", Vector3.ZERO))) > MAX_NODE_OFFSET_SQUARED:
		return {"ok": false, "reason": "too_far"}
	var node_id := "n_%d" % int(plant.get("next_id", 1))
	var node := {
		"id": node_id,
		"type": node_type,
		"parent": parent_id,
		"is_seed": false,
		"position": position,
		# The quoted mass is the target the part grows into, not mass it owns
		# before a single tick has filled it in.
		"biomass": 0.0,
		"target_biomass": float(price.biomass),
		"growth_progress": 0.0,
		"growth_time_seconds": float(price.seconds),
		"growth_started_tick": tick,
	}
	nodes.append(node)
	plant["nodes"] = nodes
	plant["next_id"] = int(plant.get("next_id", 1)) + 1
	plant["total_energy"] = energy - float(price.energy)
	plant["stored_water"] = water - float(price.water)
	plant["stored_minerals"] = minerals - mineral_cost
	plant["growth_seq"] = int(plant.get("growth_seq", 0)) + 1
	plant["cooldown_until"] = now_seconds + Config.number("growth", "growth_cooldown", 0.5)
	# The first cotyledon is the botanical end of germination: the crown is no
	# longer a seed, but it remains the root crown for later stem growth.
	if node_type == "cotyledon":
		var crown := _crown(plant)
		if not crown.is_empty():
			crown["is_seed"] = false
	return {"ok": true, "reason": "", "node": node, "quote": price}


## Advance every unfinished node. Returns how many nodes advanced, so the
## authority can mark the save dirty without diffing the whole graph. The
## client reads the same 0..1 progress.
static func step(plant: Dictionary, dt: float, rate_scale: float = 1.0) -> int:
	if not is_finite(dt) or dt <= 0.0:
		return 0
	var scale := rate_scale if is_finite(rate_scale) and rate_scale > 0.0 else 1.0
	var advanced := 0
	for candidate: Variant in plant.get("nodes", []):
		if not candidate is Dictionary:
			continue
		var node: Dictionary = candidate
		var seconds := float(node.get("growth_time_seconds", 0.0))
		if seconds <= 0.0 or float(node.get("growth_progress", 1.0)) >= 1.0:
			continue
		var old_progress := float(node.get("growth_progress", 0.0))
		var new_progress := minf(1.0, old_progress + dt * scale / seconds)
		var target := float(node.get("target_biomass", float(node.get("biomass", 0.0))))
		var old_biomass := float(node.get("biomass", 0.0))
		var new_biomass := minf(target, maxf(old_biomass, target * new_progress))
		node["growth_progress"] = new_progress
		node["biomass"] = new_biomass
		# Accrue only the tissue that actually appeared. Old saves whose nodes
		# were already booked at full mass contribute zero here.
		plant["total_biomass"] = float(plant.get("total_biomass", 0.0)) + maxf(0.0, new_biomass - old_biomass)
		advanced += 1
	return advanced


## A graph read from a save is untrusted input. Structural and seed-crown
## lifecycle rules are checked here before the authority adopts it, so a corrupt
## checkpoint stops the World instead of letting a later tick work on a plant
## that can never grow again.
static func valid_plant(plant: Dictionary) -> bool:
	var nodes_value: Variant = plant.get("nodes")
	if not nodes_value is Array:
		return false
	var nodes: Array = nodes_value
	if nodes.is_empty() or nodes.size() > Config.integer("growth", "max_nodes_per_plant", 2000):
		return false
	for key: String in ["id", "owner_id"]:
		if not plant.get(key) is String or String(plant.get(key)).is_empty():
			return false
	var position: Variant = plant.get("position")
	if not position is Vector3 or not position.is_finite():
		return false
	var origin: Vector3 = position
	for key: String in ["total_biomass", "total_energy", "stored_water", "stored_minerals", "cooldown_until"]:
		if not _bounded_number(plant.get(key), 0.0, 1000000000.0):
			return false
	for key: String in ["growth_seq", "next_id"]:
		var value: Variant = plant.get(key)
		if not _bounded_integer(value, 0, 1000000000):
			return false
	if int(plant.get("next_id", 0)) <= 0:
		return false
	var ids := {}
	var seed_count := 0
	for raw: Variant in nodes:
		if not raw is Dictionary:
			return false
		var node: Dictionary = raw
		var node_id := String(node.get("id", ""))
		var node_type := String(node.get("type", ""))
		if node_id.is_empty() or node_id.length() > 32 or ids.has(node_id):
			return false
		if not CONSTRAINTS.has(node_type):
			return false
		var node_is_seed: Variant = node.get("is_seed")
		if not node_is_seed is bool:
			return false
		if node_type == "seed":
			seed_count += 1
			if String(node.get("parent", "")) != "":
				return false
		elif String(node.get("parent", "")) == "":
			return false
		var node_position: Variant = node.get("position")
		if not node_position is Vector3 or not node_position.is_finite():
			return false
		if node_position.length_squared() > 1000000000000.0 \
				or node_position.distance_squared_to(origin) > MAX_NODE_OFFSET_SQUARED:
			return false
		if not _bounded_number(node.get("biomass"), 0.0, 1000000000.0):
			return false
		if node.has("target_biomass"):
			if not _bounded_number(node.get("target_biomass"), 0.0, 1000000000.0):
				return false
			if float(node.get("target_biomass")) + 0.0001 < float(node.get("biomass")):
				return false
		if not _bounded_number(node.get("growth_progress"), 0.0, 1.0):
			return false
		if not _bounded_number(node.get("growth_time_seconds"), 0.0, 3600.0):
			return false
		if not _bounded_integer(node.get("growth_started_tick"), 0, 1000000000000):
			return false
		ids[node_id] = node
	if seed_count != 1:
		return false
	var root_id := String(plant.get("root_node_id", ""))
	if root_id.is_empty() or not ids.has(root_id):
		return false
	var crown: Dictionary = ids[root_id]
	if String(crown.get("type", "")) != "seed":
		return false
	var next_id := int(plant.get("next_id", 0))
	var cotyledon_count := 0
	var radicle_count := 0
	var crown_root_count := 0
	# Walk every parent chain once. The earlier per-node walk was O(n^2): a
	# legal 2,000-node stem took minutes to validate on restore.
	var walked := {}
	for node_id: String in ids:
		if node_id.begins_with("n_") and node_id.substr(2).is_valid_int():
			if int(node_id.substr(2)) >= next_id:
				return false
		var node: Dictionary = ids[node_id]
		var node_type := String(node.get("type", ""))
		if node_type != "seed" and bool(node.get("is_seed", false)):
			return false
		var parent := String(node.get("parent", ""))
		if parent != "" and not ids.has(parent):
			return false
		if node_type != "seed":
			var parent_node: Dictionary = ids[parent]
			var parent_type := String(parent_node.get("type", ""))
			# A stem from the established seed crown is the one type pair the
			# germination path adds outside the generic child menu.
			if node_type != "stem" or parent_type != "seed":
				if not can_cross_layer(parent_type, node_type):
					return false
				if node_type not in available_types(parent_type):
					return false
		if node_type == "cotyledon":
			cotyledon_count += 1
			if parent != root_id:
				return false
		elif node_type == "radicle" or node_type == "root":
			if node_type == "radicle":
				radicle_count += 1
			if parent != root_id:
				return false
			crown_root_count += 1
		# A canopy part may not leave a buried root. The crown and a stolon are
		# the two exceptions the growth rules already allow.
		if layer_for(node_type) == "canopy" and node_type != "stolon" and parent != "":
			var parent_node: Dictionary = ids[parent]
			if layer_for(String(parent_node.get("type", ""))) == "root" and parent != root_id:
				return false
		var at := node_id
		var chain: Array[String] = []
		while at != "" and not walked.has(at):
			walked[at] = 1
			chain.append(at)
			var current: Dictionary = ids[at]
			at = String(current.get("parent", ""))
		if at != "" and int(walked.get(at, 0)) == 1:
			return false
		for id: String in chain:
			walked[id] = 2
	if cotyledon_count > Config.integer("growth", "max_cotyledons", 2):
		return false
	if cotyledon_count > 0 and crown_root_count == 0:
		return false
	if radicle_count > 1:
		return false
	# A crown stem is a post-establishment organ, but an old body may have been
	# saved before the lifecycle was enforced. It remains loadable because the
	# crown can still add cotyledons; new growth must still pass try_grow.
	# An established crown with no radicle and no cotyledons has no legal next
	# step: radicle is seed-only, while cotyledon needs a radicle. Reject it at
	# the load boundary instead of admitting a plant that can never grow again.
	if not bool(crown.get("is_seed", true)) and crown_root_count == 0:
		return false
	if bool(crown.get("is_seed", true)) and cotyledon_count > 0:
		return false
	return true


static func _crown(plant: Dictionary) -> Dictionary:
	var root_id := String(plant.get("root_node_id", "seed"))
	for candidate: Variant in plant.get("nodes", []):
		if candidate is Dictionary and String(candidate.get("id", "")) == root_id:
			return candidate
	return {}


static func _has_radicle(plant: Dictionary, parent_id: String) -> bool:
	for candidate: Variant in plant.get("nodes", []):
		if not candidate is Dictionary or String(candidate.get("parent", "")) != parent_id:
			continue
		var node_type := String(candidate.get("type", ""))
		if node_type == "radicle" or node_type == "root":
			return true
	return false


static func _cotyledon_count(plant: Dictionary) -> int:
	var count := 0
	for candidate: Variant in plant.get("nodes", []):
		if candidate is Dictionary and String(candidate.get("type", "")) == "cotyledon":
			count += 1
	return count


static func _bounded_number(value: Variant, minimum: float, maximum: float) -> bool:
	if not (value is int or value is float):
		return false
	var number := float(value)
	return is_finite(number) and number >= minimum and number <= maximum


static func _bounded_integer(value: Variant, minimum: int, maximum: int) -> bool:
	if not (value is int or value is float):
		return false
	var number := float(value)
	return is_finite(number) and number == floor(number) and number >= float(minimum) and number <= float(maximum)
