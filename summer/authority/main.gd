extends Node
## The grove server. It runs headless, owns every rule, and keeps the place
## between visits.
##
## P0.6 is deliberately a topology spike: the authority proves the persistent
## shape (restore before admission, 16 seats, 32 plants, checkpoint commits)
## before the port spends weeks on rendering and systems. A failed restore stops
## the World; starting empty would overwrite the grove on the next save.

signal checkpoint_finished

const Game = preload("res://network/game.gd")
const Growth = preload("res://network/growth.gd")
const GroveSave = preload("res://network/grove_save.gd")
const Terrain = preload("res://network/terrain.gd")
const WorldManifest = preload("res://network/world_manifest.gd")
const Archetypes = preload("res://network/archetypes.gd")
const Genes = preload("res://network/genes.gd")
const PlantSnapshot = preload("res://network/plant_snapshot.gd")
const PlayerArchetype = preload("res://authority/player_archetype.tres")
const CHECKPOINT_SECONDS := 60.0
const PROGRESS_PUBLISH_SECONDS := 0.25

## How far a player may move in one burst after a network stall, in metres.
const BURST_FRACTION := 0.5

var spawner: SummerNetworkSpawner
var world: SummerNetworkWorld
var seat_of := {}       # session_id -> seat, held until the Session leaves
var allowance := {}     # seat -> metres the player may still move
var refilled_at := {}   # seat -> msec of the last allowance refill
var plants := {}        # plant_id -> record; outlives the owner's Session
var seat_plant := {}    # seat -> plant_id
var garden_groups := {} # session_id -> private body-state document

var saves: SummerAuthorityWorld
var save_revision := "0"
var save_sequence := 0
var checkpoint_busy := false
var saving_stopped := false
var restored := false
var world_dirty := false
var snapshot_requests: Array[String] = []
var next_plant_id := 1
var grove_ticks := 0

var _running := false
var _tick_accum := 0.0
var _ticks := 0
var _accepted := 0
var _refused := 0
var _growth_ticks := 1
var _progress_accum := 0.0
var _probe_checkpoint_done := false


func _ready() -> void:
	_growth_ticks = maxi(1, int(round(Game.tick_hz() / Game.growth_step_hz())))
	spawner = Game.build_network(self, PlayerArchetype)
	world = $World
	spawner.entity_spawned.connect(_on_player_spawned)
	spawner.command_received.connect(_on_command)
	world.session_left.connect(_on_session_left)
	var initialized: SummerResult = await Summer.initialize().get_result_or_completed_signal()
	if not initialized.ok:
		push_error(initialized.message)
		return
	# Restore before waiting for binding_ready: players are admitted only after
	# the World confirms its restore.
	if not await _restore_world():
		push_error("could not restore this grove; not starting")
		get_tree().quit(1)
		return
	if not world.is_ready():
		await world.binding_ready
	if not spawner.is_network_ready():
		await spawner.network_ready
	if not _restore_plant_groups():
		push_error("could not recreate plant state groups; not starting")
		get_tree().quit(1)
		return
	if OS.is_debug_build() and OS.get_environment("PL_RESTORE_HARNESS") == "1":
		_run_restore_harness()
	_running = true
	_print_ready()
	var checkpoints := Timer.new()
	checkpoints.wait_time = CHECKPOINT_SECONDS
	checkpoints.timeout.connect(_on_checkpoint_timer)
	add_child(checkpoints)
	checkpoints.start()
	if OS.get_environment("PL_TOPOGRAPHY_PROBE") == "1":
		var probe := Timer.new()
		probe.wait_time = 2.0
		probe.one_shot = true
		probe.timeout.connect(_probe_checkpoint)
		add_child(probe)
		probe.start()


func _print_ready() -> void:
	var active: Variant = Summer.get_world()
	if active == null:
		print("PL_GROVE_READY world_id= local=true")
		return
	print("PL_GROVE_READY world_id=%s placement=%s definition=%s queue=%s local=%s" % [
		active.world_id, active.placement, active.definition_id, active.queue, str(active.local)])


## Loads the last checkpoint, or starts a fresh grove when there is none. A
## corrupt or incompatible save is a stop, never an empty replacement.
func _restore_world() -> bool:
	saves = Summer.authority.world
	saves.save_requested.connect(_on_save_requested)
	# Local Play binds the World on the frame after initialize; let it pass.
	await get_tree().process_frame
	var loading := saves.load_save()
	var result: SummerResult = await loading.get_result_or_completed_signal()
	if not result.ok:
		push_error("load_save: %s %s" % [result.code, result.message])
		return false
	var saved := loading.get_save()
	if saved.get_schema() != GroveSave.SAVE_SCHEMA:
		if saved.get_schema() == GroveSave.LEGACY_SCHEMA:
			push_error("legacy_grove: schema %s has no world generation guard; migrate it" % saved.get_schema())
		else:
			push_error("grove save schema %s, expected %s" % [saved.get_schema(), GroveSave.SAVE_SCHEMA])
		return false
	if saved.has_save():
		var doc: Variant = JSON.parse_string(saved.get_data().get_string_from_utf8())
		if not doc is Dictionary:
			push_error("grove save is malformed")
			return false
		if not _apply_save(doc):
			push_error("grove save is malformed")
			return false
		print("PL_GROVE_SAVE has_save=true schema=%s plants=%d nodes=%d ticks=%d" % [
			GroveSave.SAVE_SCHEMA, plants.size(), _node_total(), grove_ticks])
	else:
		print("PL_GROVE_SAVE has_save=false schema=%s" % GroveSave.SAVE_SCHEMA)
	var finished: SummerResult = await saves.finish_restore(saved).get_result_or_completed_signal()
	if not finished.ok:
		push_error("finish_restore: %s %s" % [finished.code, finished.message])
		return false
	save_revision = saved.get_revision()
	save_sequence = int(saved.get_state_sequence())
	restored = true
	# A save request may have arrived before this point.
	var pending := saves.get_snapshot_request_id()
	if not pending.is_empty():
		_on_save_requested(pending, saves.get_snapshot_deadline_unix_msec())
	print("PL_GROVE_RESTORED plants=%d nodes=%d tallest=%.2f energy=%.2f water=%.2f minerals=%.2f revision=%s sequence=%d" % [
		plants.size(), _node_total(), _tallest(), _resource_total("total_energy"),
		_resource_total("stored_water"), _resource_total("stored_minerals"), save_revision, save_sequence])
	return true


## The save is bound to the field that produced it. A save without the block is
## a v1 save and is refused; a block that names another field is a hard stop.
func _validate_worldgen(doc: Dictionary) -> bool:
	var manifest: Variant = doc.get("worldgen", null)
	if not manifest is Dictionary:
		push_error("legacy_grove: save has no worldgen block")
		return false
	var field = Terrain.live_field()
	var check: Dictionary = WorldManifest.validate(manifest, field)
	if not bool(check.get("ok", false)):
		push_error("worldgen_mismatch: %s" % String(check.get("reason", "unknown")))
		return false
	print("PL_GROVE_WORLDGEN signature=%d checksum=%d" % [
		int(field.signature_hash()), int(manifest.get("height_checksum", 0)),
	])
	return true


## The save boundary. By default a document must name this schema and carry a
## matching worldgen block; tests that exercise only plant parsing pass false.
func _apply_save(doc: Dictionary, require_worldgen := true) -> bool:
	if require_worldgen:
		if String(doc.get("schema", "")) != GroveSave.SAVE_SCHEMA:
			push_error("grove save document schema %s, expected %s" % [
				String(doc.get("schema", "")), GroveSave.SAVE_SCHEMA])
			return false
		if not _validate_worldgen(doc):
			return false
	var raw: Variant = doc.get("plants", {})
	if not raw is Dictionary:
		return false
	if raw.size() > Game.MAX_PLANTS:
		return false
	if doc.has("grove_ticks") and not _bounded_integer(doc.grove_ticks, 0, 1000000000000):
		return false
	if doc.has("next_plant_id") and not _bounded_integer(doc.next_plant_id, 1, 1000000000):
		return false
	var parsed := {}
	var owners := {}
	for raw_id: Variant in raw:
		if not raw_id is String or String(raw_id).is_empty() or String(raw_id).length() > 32:
			return false
		if _plant_id_number(String(raw_id)) <= 0:
			return false
		var record: Variant = raw[raw_id]
		if not record is Dictionary:
			return false
		if not record.has_all(["owner_id", "position", "height", "stage", "last_seen_unix"]):
			return false
		if not record.owner_id is String or String(record.owner_id).is_empty():
			return false
		var genome: Array[String] = []
		var raw_genes: Variant = record.get("genes", [])
		if not raw_genes is Array or (raw_genes as Array).size() > 64:
			return false
		for raw_gene: Variant in raw_genes:
			if not raw_gene is String or not Genes.exists(String(raw_gene)) or genome.has(String(raw_gene)):
				return false
			genome.append(String(raw_gene))
		var raw_position: Variant = record.position
		if not raw_position is Dictionary:
			return false
		if not raw_position.has_all(["x", "y", "z"]):
			return false
		if not (raw_position.x is int or raw_position.x is float) \
				or not (raw_position.y is int or raw_position.y is float) \
				or not (raw_position.z is int or raw_position.z is float):
			return false
		if not _is_number(record.height) or float(record.height) < 0.0:
			return false
		if not _is_number(record.stage) or float(record.stage) < 0.0 or float(record.stage) != floor(float(record.stage)):
			return false
		if not _is_number(record.last_seen_unix) or not is_finite(float(record.last_seen_unix)) or float(record.last_seen_unix) < 0.0:
			return false
		var x := float(raw_position.x)
		var y := float(raw_position.y)
		var z := float(raw_position.z)
		var height := float(record.height)
		var stage := int(record.stage)
		var last_seen := int(record.last_seen_unix)
		if not is_finite(x) or not is_finite(y) or not is_finite(z) or not is_finite(height):
			return false
		var base := Vector3(x, y, z)
		if not Game.in_bounds(base):
			return false
		var owner_id := String(record.owner_id)
		if owners.has(owner_id):
			return false
		owners[owner_id] = true
		var plant_id := String(raw_id)
		var growth_value: Variant = record.get("growth", null)
		var seed_id := String(record.get("archetype", ""))
		if seed_id.is_empty() and growth_value is Dictionary:
			seed_id = String(growth_value.get("archetype", ""))
		if seed_id.is_empty():
			seed_id = Archetypes.DEFAULT
		if not Archetypes.exists(seed_id):
			seed_id = Archetypes.DEFAULT
		var growth: Dictionary
		if growth_value == null:
			# v1 saves written before the paid graph landed carry a summary only.
			# Preserve that body as a fully filled graph; never drop the plant.
			growth = _legacy_growth(plant_id, owner_id, base, height)
			if growth.is_empty() or not Growth.valid_plant(growth):
				return false
			height = _height_from_growth(growth, base)
			stage = _stage(height)
		else:
			growth = _decode_growth(growth_value, plant_id, owner_id, base)
			if growth.is_empty():
				return false
			height = _height_from_growth(growth, base)
			stage = _stage(height)
		growth["archetype"] = seed_id
		parsed[plant_id] = {
			"id": plant_id,
			"owner_id": owner_id,
			"position": base,
			"height": maxf(Game.seed_height(), height),
			"stage": maxi(0, stage),
			"last_seen_unix": last_seen,
			"seat": -1,
			"group": null,
			"graph_group": null,
			"archetype": seed_id,
			"seed_scale": Archetypes.seed_scale(seed_id),
			"genome": genome,
			"growth": growth,
		}
	plants = parsed
	next_plant_id = maxi(int(doc.get("next_plant_id", parsed.size() + 1)), parsed.size() + 1)
	for raw_id: Variant in parsed:
		next_plant_id = maxi(next_plant_id, _plant_id_number(String(raw_id)) + 1)
	grove_ticks = maxi(0, int(doc.get("grove_ticks", 0)))
	return true


func _is_number(value: Variant) -> bool:
	return value is int or value is float


func _bounded_integer(value: Variant, minimum: int, maximum: int) -> bool:
	if not _is_number(value):
		return false
	var number := float(value)
	return is_finite(number) and number == floor(number) and number >= float(minimum) and number <= float(maximum)


func _decode_growth(raw: Variant, plant_id: String, owner_id: String, base: Vector3) -> Dictionary:
	if not raw is Dictionary:
		return {}
	if not raw.has_all(["biomass", "energy", "water", "minerals", "cooldown", "seq", "next_id"]):
		return {}
	var raw_nodes: Variant = raw.get("nodes")
	if not raw_nodes is Array:
		return {}
	# A save written before the crown fields existed has no `is_seed` flag. Infer
	# establishment from any canopy part in the graph: a radicle-only body is
	# still a seed crown, while a stem/cotyledon body is established.
	var established := false
	for raw_node: Variant in raw_nodes:
		if raw_node is Dictionary and Growth.layer_for(String(raw_node.get("type", ""))) == "canopy":
			established = true
	var nodes: Array = []
	for raw_node: Variant in raw_nodes:
		if not raw_node is Dictionary:
			return {}
		if not raw_node.has_all(["id", "type", "parent", "x", "y", "z", "biomass", "progress", "seconds", "tick"]):
			return {}
		var node_type := String(raw_node.get("type", ""))
		var x: Variant = raw_node.get("x")
		var y: Variant = raw_node.get("y")
		var z: Variant = raw_node.get("z")
		if not _is_number(x) or not _is_number(y) or not _is_number(z):
			return {}
		nodes.append({
			"id": String(raw_node.get("id", "")),
			"type": node_type,
			"parent": String(raw_node.get("parent", "")),
			# Normalise the crown flag from the graph rather than trusting an
			# explicit save field: any canopy part means the seed is established,
			# and a seed with no canopy is still a legal seed even if an old save
			# left the flag false.
			"is_seed": node_type == "seed" and not established,
			"position": Vector3(float(x), float(y), float(z)),
			"biomass": raw_node.get("biomass", 0.0),
			"target_biomass": raw_node.get("target_biomass", raw_node.get("biomass", 0.0)),
			"growth_progress": raw_node.get("progress", 0.0),
			"growth_time_seconds": raw_node.get("seconds", 0.0),
			"growth_started_tick": raw_node.get("tick", 0),
		})
	var seed_id := String(raw.get("archetype", "verdant"))
	if not Archetypes.exists(seed_id):
		seed_id = Archetypes.DEFAULT
	var plant := {
		"id": plant_id,
		"owner_id": owner_id,
		"position": base,
		"archetype": seed_id,
		"root_node_id": String(raw.get("root_node_id", "seed")),
		"nodes": nodes,
		"total_biomass": raw.get("biomass", 0.0),
		"total_energy": raw.get("energy", 0.0),
		"stored_water": raw.get("water", 0.0),
		"stored_minerals": raw.get("minerals", 0.0),
		"cooldown_until": raw.get("cooldown", 0.0),
		"growth_seq": raw.get("seq", 0),
		"next_id": raw.get("next_id", 0),
	}
	# Older port graphs could place a stem directly on a buried radicle. Move
	# that stem to the crown before validation so an upgrade preserves the body
	# instead of failing the whole grove. New growth still refuses this shape.
	var root_id := String(plant.get("root_node_id", "seed"))
	var by_id := {}
	for node: Variant in plant.nodes:
		if node is Dictionary:
			by_id[String(node.get("id", ""))] = node
	if by_id.has(root_id):
		for node: Variant in plant.nodes:
			if not node is Dictionary or String(node.get("type", "")) != "stem":
				continue
			var parent_id := String(node.get("parent", ""))
			if parent_id == root_id or not by_id.has(parent_id):
				continue
			var parent_node: Dictionary = by_id[parent_id]
			if Growth.layer_for(String(parent_node.get("type", ""))) == "root":
				node["parent"] = root_id
	if not Growth.valid_plant(plant):
		return {}
	var seed_position: Vector3 = plant.nodes[0].position
	for node: Variant in plant.nodes:
		if String(node.type) == "seed":
			seed_position = node.position
			break
	if not seed_position.is_equal_approx(base):
		return {}
	return plant


## Old v1 saves stored a height and stage, not a node graph. Turn that summary
## into a filled graph so the place keeps the body it had: the radicle, the two
## cotyledons the lifecycle expects, and a crown stem ending at the saved
## height. The old height was not paid for under the new rules, but deleting a
## player's plant on upgrade is worse than preserving it as a legacy body.
func _legacy_growth(plant_id: String, owner_id: String, base: Vector3, height: float) -> Dictionary:
	var plant := Growth.new_plant(plant_id, owner_id, base)
	plant["root_node_id"] = "seed"
	plant["archetype"] = Archetypes.DEFAULT
	# A legacy summary is untrusted save data too. Clamp it to the current
	# plant ceiling before synthesising geometry, then validate the result.
	height = clampf(maxf(Game.seed_height(), height), Game.seed_height(), Game.plant_max_height())
	if height <= Game.seed_height() + 0.0001:
		return plant
	plant.nodes[0]["is_seed"] = false
	var radicle_position := base + Vector3(0.0, -0.85, 0.0)
	var radicle_quote := Growth.quote("radicle")
	var cotyledon_quote := Growth.quote("cotyledon")
	var stem_quote := Growth.quote("stem")
	var nodes: Array = plant.nodes
	nodes.append({
		"id": "n_1",
		"type": "radicle",
		"parent": "seed",
		"is_seed": false,
		"position": radicle_position,
		"biomass": radicle_quote.biomass,
		"target_biomass": radicle_quote.biomass,
		"growth_progress": 1.0,
		"growth_time_seconds": radicle_quote.seconds,
		"growth_started_tick": 0,
	})
	# A stem leaves the established crown, not the buried radicle. The two
	# cotyledons are synthesised so the preserved body follows the same
	# seed-crown lifecycle as a freshly grown one.
	nodes.append({
		"id": "n_2",
		"type": "stem",
		"parent": "seed",
		"is_seed": false,
		"position": base + Vector3(0.0, height, 0.0),
		"biomass": stem_quote.biomass,
		"target_biomass": stem_quote.biomass,
		"growth_progress": 1.0,
		"growth_time_seconds": stem_quote.seconds,
		"growth_started_tick": 0,
	})
	nodes.append({
		"id": "n_3",
		"type": "cotyledon",
		"parent": "seed",
		"is_seed": false,
		"position": base + Vector3(0.07, 0.07, 0.0),
		"biomass": cotyledon_quote.biomass,
		"target_biomass": cotyledon_quote.biomass,
		"growth_progress": 1.0,
		"growth_time_seconds": cotyledon_quote.seconds,
		"growth_started_tick": 0,
	})
	nodes.append({
		"id": "n_4",
		"type": "cotyledon",
		"parent": "seed",
		"is_seed": false,
		"position": base + Vector3(-0.07, 0.07, 0.0),
		"biomass": cotyledon_quote.biomass,
		"target_biomass": cotyledon_quote.biomass,
		"growth_progress": 1.0,
		"growth_time_seconds": cotyledon_quote.seconds,
		"growth_started_tick": 0,
	})
	plant.nodes = nodes
	plant.next_id = 5
	plant.growth_seq = 5
	plant.total_biomass = 1.0 + float(radicle_quote.biomass) + float(stem_quote.biomass) + 2.0 * float(cotyledon_quote.biomass)
	return plant


## Height is the highest point a paid node has actually reached, measured from
## the plant's base. A node's tip moves from its parent's tip to its final
## position as it fills in, so height rises with progress, never from a free
## timer. Roots below the base contribute nothing to this display height.
func _height_from_growth(plant: Dictionary, base: Vector3) -> float:
	var nodes_value: Variant = plant.get("nodes", [])
	if not nodes_value is Array or nodes_value.is_empty():
		return Game.seed_height()
	var by_id := {}
	for raw: Variant in nodes_value:
		if raw is Dictionary:
			by_id[String(raw.get("id", ""))] = raw
	var memo := {}
	var max_y := base.y
	for node_id: Variant in by_id:
		var tip := _node_tip(String(node_id), by_id, base, memo, {})
		max_y = maxf(max_y, tip.y)
	return clampf(maxf(Game.seed_height(), max_y - base.y), 0.0, Game.plant_max_height())


## Iterative so a 2,000-node stem is not a 2,000-frame recursion. The chain is
## resolved from the nearest memoised ancestor outward, which also lets a save
## list its nodes in any order.
func _node_tip(node_id: String, by_id: Dictionary, base: Vector3, memo: Dictionary, visiting: Dictionary) -> Vector3:
	if memo.has(node_id):
		return memo[node_id]
	if not by_id.has(node_id):
		return base
	var chain: Array[String] = []
	var at := node_id
	while at != "" and not memo.has(at):
		if not by_id.has(at) or visiting.has(at):
			return base
		visiting[at] = true
		chain.append(at)
		var current: Dictionary = by_id[at]
		at = String(current.get("parent", ""))
	var start := base
	if at != "" and memo.has(at):
		start = memo[at]
	for index in range(chain.size() - 1, -1, -1):
		var id := chain[index]
		var node: Dictionary = by_id[id]
		var position: Vector3 = node.get("position", base)
		var progress := clampf(float(node.get("growth_progress", 1.0)), 0.0, 1.0)
		var tip := Vector3(position.x, lerpf(start.y, position.y, progress), position.z)
		memo[id] = tip
		start = tip
	if memo.has(node_id):
		return memo[node_id]
	return base


func _publish_plant(record: Dictionary) -> void:
	var group: SummerNetworkStateGroup = record.get("group", null)
	if group == null or not group.active:
		return
	var pose := group.get_state()
	pose.height = record.height
	pose.stage = record.stage
	pose.seed_scale = float(record.get("seed_scale", 1.0))
	group.reset(pose)


## The full node graph is separate from the cheap height/pose update. It is
## republished only when a node is paid for, not on every growth tick.
func _publish_graph(record: Dictionary) -> void:
	var group: SummerNetworkStateGroup = record.get("graph_group", null)
	if group == null or not group.active:
		return
	var bytes := PlantSnapshot.encode(record.get("growth", {}))
	if bytes.is_empty():
		return
	var nodes := (record.get("growth", {}).get("nodes", []) as Array).size()
	group.reset({"plant": Game.plant_number(String(record.id)), "b": bytes})
	print("PL_GROVE_GRAPH plant=%s nodes=%d bytes=%d" % [String(record.id), nodes, bytes.size()])


func _create_graph_group(record: Dictionary) -> SummerNetworkStateGroup:
	var bytes := PlantSnapshot.encode(record.get("growth", {}))
	if bytes.is_empty():
		push_error("plant %s has no encodable graph" % record.id)
		return null
	return spawner.create_state_group(Game.GRAPH, Game.graph_key(String(record.id)), {
		"plant": Game.plant_number(String(record.id)),
		"b": bytes,
	})


func _create_progress_group(record: Dictionary) -> SummerNetworkStateGroup:
	var bytes := PlantSnapshot.encode_progress(record.get("growth", {}))
	if bytes.is_empty():
		push_error("plant %s has no encodable progress" % record.id)
		return null
	return spawner.create_state_group(Game.PROGRESS, Game.progress_key(String(record.id)), {
		"plant": Game.plant_number(String(record.id)),
		"b": bytes,
	})


## Only the progress byte array changes while a paid node fills. Publishing it
## at 4 Hz keeps the plant visibly growing without resending the whole graph on
## every tick or making the big graph stream a per-frame cost.
func _publish_progress(record: Dictionary) -> bool:
	var group: SummerNetworkStateGroup = record.get("progress_group", null)
	if group == null or not group.active:
		return false
	var bytes := PlantSnapshot.encode_progress(record.get("growth", {}))
	if bytes.is_empty():
		return false
	group.reset({"plant": Game.plant_number(String(record.id)), "b": bytes})
	return true


func _publish_progress_updates() -> void:
	for raw_id: Variant in plants:
		var record: Dictionary = plants[raw_id]
		if not bool(record.get("progress_dirty", false)):
			continue
		if _publish_progress(record):
			record.progress_dirty = false


func _garden_document(record: Dictionary) -> Dictionary:
	var growth: Dictionary = record.get("growth", {})
	var capacity := Growth.resource_capacity(growth)
	var genome := Genes.genome_from_array(record.get("genome", []))
	return {
		"plant": String(record.id),
		"arch": String(record.get("archetype", Archetypes.DEFAULT)),
		"biomass": snappedf(float(growth.get("total_biomass", 0.0)), 0.01),
		"energy": snappedf(float(growth.get("total_energy", 0.0)), 0.01),
		"water": snappedf(float(growth.get("stored_water", 0.0)), 0.01),
		"minerals": snappedf(float(growth.get("stored_minerals", 0.0)), 0.01),
		"energy_cap": snappedf(float(capacity.energy), 0.01),
		"water_cap": snappedf(float(capacity.water), 0.01),
		"mineral_cap": snappedf(float(capacity.minerals), 0.01),
		"health": snappedf(Growth.plant_health(growth), 0.001),
		"nodes": (growth.get("nodes", []) as Array).size(),
		"height": snappedf(float(record.get("height", Game.seed_height())), 0.01),
		"stage": int(record.get("stage", 0)),
		"genes": genome,
		"motile": Genes.can_locomote(genome),
	}


func _ensure_garden_group(session: SummerSession, seat: int, record: Dictionary) -> SummerNetworkStateGroup:
	var existing: SummerNetworkStateGroup = garden_groups.get(session.session_id)
	if existing != null and existing.active:
		return existing
	# A previous Session may have held this seat. Its private group cannot be
	# retargeted, so retire it before reusing the bounded seat key.
	var key := StringName("garden%d" % seat)
	var stale: SummerNetworkStateGroup = spawner.get_state_group(Game.GARDEN, key)
	if stale != null and stale.active:
		stale.retire()
		for raw_session: Variant in garden_groups.keys():
			if garden_groups[raw_session] == stale:
				garden_groups.erase(raw_session)
	var group := spawner.create_state_group(Game.GARDEN, key, {
		"b": JSON.stringify(_garden_document(record)).to_utf8_buffer(),
	}, null, null, session)
	if group == null:
		push_error("could not create the private garden document for seat %d" % seat)
		return null
	garden_groups[session.session_id] = group
	return group


func _publish_garden_for(session_id: String) -> void:
	var group: SummerNetworkStateGroup = garden_groups.get(session_id)
	if group == null or not group.active:
		return
	var seat: int = seat_of.get(session_id, -1)
	if seat < 0 or not seat_plant.has(seat):
		return
	var record: Dictionary = plants.get(seat_plant[seat], {})
	if record.is_empty():
		return
	group.reset({"b": JSON.stringify(_garden_document(record)).to_utf8_buffer()})


func _publish_gardens() -> void:
	for raw_session: Variant in garden_groups.keys():
		_publish_garden_for(String(raw_session))


func _node_total() -> int:
	var total := 0
	for raw_id: Variant in plants:
		var growth: Dictionary = plants[raw_id].get("growth", {})
		total += (growth.get("nodes", []) as Array).size()
	return total


func _resource_total(key: String) -> float:
	var total := 0.0
	for raw_id: Variant in plants:
		var growth: Dictionary = plants[raw_id].get("growth", {})
		total += float(growth.get(key, 0.0))
	return total


func _active_group_count() -> int:
	var count := 0
	for raw_id: Variant in plants:
		var group: SummerNetworkStateGroup = plants[raw_id].get("group", null)
		if group != null and group.active:
			count += 1
	return count


func _unique_group_count() -> int:
	var unique := {}
	for raw_id: Variant in plants:
		var group: SummerNetworkStateGroup = plants[raw_id].get("group", null)
		if group != null and group.active:
			unique[group.get_instance_id()] = true
	return unique.size()


func _graph_group_count() -> int:
	var count := 0
	for raw_id: Variant in plants:
		var group: SummerNetworkStateGroup = plants[raw_id].get("graph_group", null)
		if group != null and group.active:
			count += 1
	return count


func _progress_group_count() -> int:
	var count := 0
	for raw_id: Variant in plants:
		var group: SummerNetworkStateGroup = plants[raw_id].get("progress_group", null)
		if group != null and group.active:
			count += 1
	return count


func _plants_for_owner(owner_id: String) -> Array:
	var owned: Array = []
	for raw_id: Variant in plants:
		if String(plants[raw_id].owner_id) == owner_id:
			owned.append(String(raw_id))
	return owned


## Generated plant ids are `p<number>`; a save with any other id is malformed.
func _plant_id_number(plant_id: String) -> int:
	if not plant_id.begins_with("p") or not plant_id.substr(1).is_valid_int():
		return -1
	return int(plant_id.substr(1))


## State groups can only be created once the Spawner is network-ready, which is
## after restore. The saved plant records are the source; the groups are views.
func _restore_plant_groups() -> bool:
	var matched := 0
	var graphs := 0
	var progresses := 0
	for raw_id: Variant in plants:
		var record: Dictionary = plants[raw_id]
		record.group = _create_plant_group(record)
		record.graph_group = _create_graph_group(record)
		record.progress_group = _create_progress_group(record)
		record.progress_dirty = false
		# Re-read by key, not just by the record's pointer: this catches a group
		# created under the wrong plant key or with the wrong published state.
		var keyed: SummerNetworkStateGroup = spawner.get_state_group(Game.PLANT, Game.plant_key(String(raw_id)))
		var group: SummerNetworkStateGroup = record.get("group", null)
		if keyed != null and group != null and keyed == group:
			var state := group.get_state()
			if Vector3(state.position).is_equal_approx(record.position) \
					and is_equal_approx(float(state.height), float(record.height)) \
					and int(state.stage) == int(record.stage):
				matched += 1
		var keyed_graph: SummerNetworkStateGroup = spawner.get_state_group(Game.GRAPH, Game.graph_key(String(raw_id)))
		var graph: SummerNetworkStateGroup = record.get("graph_group", null)
		if keyed_graph != null and graph != null and keyed_graph == graph and graph.active:
			var decoded := PlantSnapshot.decode(graph.get_state().get("b", PackedByteArray()))
			if not decoded.is_empty() and (decoded.nodes as Array).size() == (record.growth.nodes as Array).size():
				graphs += 1
		var keyed_progress: SummerNetworkStateGroup = spawner.get_state_group(Game.PROGRESS, Game.progress_key(String(raw_id)))
		var progress: SummerNetworkStateGroup = record.get("progress_group", null)
		if keyed_progress != null and progress != null and keyed_progress == progress and progress.active:
			var decoded_progress := PlantSnapshot.decode_progress(
				progress.get_state().get("b", PackedByteArray()), (record.growth.nodes as Array).size())
			if not decoded_progress.is_empty():
				progresses += 1
	var expected := plants.size()
	var active := _active_group_count()
	var unique := _unique_group_count()
	var graph_groups := _graph_group_count()
	var progress_groups := _progress_group_count()
	var ok := matched == expected and active == expected and unique == expected \
		and graphs == expected and graph_groups == expected and progresses == expected \
		and progress_groups == expected
	print("PL_GROVE_GROUPS_RESTORED expected=%d active=%d unique=%d matched=%d graphs=%d graph_groups=%d progress=%d progress_groups=%d" % [
		expected, active, unique, matched, graphs, graph_groups, progresses, progress_groups])
	if not ok:
		print("PL_GROVE_GROUPS_FAIL matched=%d expected=%d active=%d unique=%d graphs=%d graph_groups=%d progress=%d progress_groups=%d" % [
			matched, expected, active, unique, graphs, graph_groups, progresses, progress_groups])
		return false
	world_dirty = false
	return true


## Drives a seeded save through the leave/reclaim path against real state
## groups. PL_RESTORE_HARNESS is set only by tools/summer-restore-harness.mjs;
## without it this code is not reachable in a normal run.
func _run_restore_harness() -> void:
	var owner_id := "respawn-owner"
	var owned := _plants_for_owner(owner_id)
	if plants.size() != 2 or owned.size() != 1:
		print("PL_GROVE_RESPAWN_FAIL reason=seed_shape plants=%d owned=%d" % [plants.size(), owned.size()])
		return
	var plant_id := String(owned[0])
	var record: Dictionary = plants[plant_id]
	var original_group: SummerNetworkStateGroup = record.group
	var expected_groups := _active_group_count()
	var expected_unique := _unique_group_count()
	_assign_plant(15, owner_id)
	var claimed := String(seat_plant.get(15, ""))
	var claimed_group: SummerNetworkStateGroup = record.group
	var claimed_same := claimed_group == original_group
	seat_of["harness-session"] = 15
	var left_seat := _release_session("harness-session", "harness_leave")
	var left_active := claimed_group != null and claimed_group.active
	var left_body := int(record.seat) == -1
	var seat_cleared := not seat_plant.has(15) and not seat_of.has("harness-session")
	# A real respawn commonly lands on another seat; the body and group must not
	# be tied to the old one.
	_assign_plant(14, owner_id)
	var respawn_group: SummerNetworkStateGroup = record.group
	var respawn_same := respawn_group == original_group
	var one_owner := _plants_for_owner(owner_id).size() == 1
	var groups := _active_group_count()
	var unique := _unique_group_count()
	var ok := claimed == plant_id and claimed_same and left_seat == 15 and left_body and int(record.seat) == 14 \
		and left_active and seat_cleared and respawn_same and one_owner \
		and groups == expected_groups and unique == expected_unique and groups == unique
	if ok:
		print("PL_GROVE_RESPAWN_OK plants=%d owner=%s plant=%s groups=%d active=%d unique=%d same_group=true cleared=true seat=14" % [
			plants.size(), owner_id, plant_id, groups, groups, unique])
	else:
		print("PL_GROVE_RESPAWN_FAIL claimed=%s same=%s left_seat=%d left_active=%s cleared=%s respawn_same=%s seat=%d owned=%d groups=%d unique=%d" % [
			claimed, str(claimed_same), left_seat, str(left_active), str(seat_cleared), str(respawn_same), int(record.seat),
			_plants_for_owner(owner_id).size(), groups, unique])
	_release_seat(14, "harness_done")
	print("PL_GROVE_HARNESS_DONE")


func _create_plant_group(record: Dictionary) -> SummerNetworkStateGroup:
	return spawner.create_state_group(Game.PLANT, Game.plant_key(String(record.id)), {
		"plant": Game.plant_number(String(record.id)),
		"position": record.position,
		"height": record.height,
		"stage": record.stage,
		"seed_scale": float(record.get("seed_scale", 1.0)),
	})


## The world clock: one fixed step per configured tick, owned here so growth
## and every other rule hang off it instead of off frame time.
func _physics_process(delta: float) -> void:
	if not _running:
		return
	var step := 1.0 / Game.tick_hz()
	_tick_accum += delta
	_progress_accum += delta
	if _progress_accum >= PROGRESS_PUBLISH_SECONDS:
		_progress_accum = 0.0
		_publish_progress_updates()
	while _tick_accum >= step:
		_tick_accum -= step
		_ticks += 1
		grove_ticks += 1
		if _ticks % _growth_ticks == 0:
			_grow()
		if _ticks % int(Game.tick_hz()) == 0:
			_publish_gardens()
			print("PLANT_LEGACY_TICK t=%d accepted=%d refused=%d plants=%d tallest=%.2f" % [
				int(_ticks / Game.tick_hz()), _accepted, _refused, plants.size(), _tallest()])


## Every stored plant fills its already-paid nodes on the tick, including a body
## whose owner is offline: the place keeps living while the World is awake.
## This loop never adds a node or a metre; only _try_grow does that, after the
## quote and gate have charged the plant's own resources.
func _grow() -> void:
	var dt := 1.0 / Game.growth_step_hz()
	_absorb_resources(dt)
	_advance_growth(dt)


## Root-layer tissue feeds the plant from the soil on the same cadence as node
## growth. The soil comes through `Terrain`, the same play-surface adapter the
## mesh and gravity use, at the plant's offset from the arena origin; Growth
## still caps storage by the plant's own root biomass.
func _absorb_resources(dt: float) -> void:
	for raw_id: Variant in plants.keys():
		var record: Dictionary = plants[raw_id]
		var growth: Dictionary = record.get("growth", {})
		if growth.is_empty():
			continue
		var energy_before := float(growth.get("total_energy", 0.0))
		var at: Variant = growth.get("position", record.get("position", Vector3.ZERO))
		var offset := Vector2.ZERO
		if at is Vector3:
			offset = Vector2(at.x, at.z)
		var gained := Growth.absorb_resources(
			growth, dt, Terrain.soil_moisture_at(offset.x, offset.y), Terrain.soil_minerals_at(offset.x, offset.y))
		Growth.keep_first_leaf_reserve(growth)
		if float(gained.get("water", 0.0)) > 0.0 or float(gained.get("minerals", 0.0)) > 0.0 \
				or float(growth.get("total_energy", 0.0)) > energy_before:
			world_dirty = true


func _advance_growth(dt: float) -> void:
	for raw_id: Variant in plants.keys():
		var record: Dictionary = plants[raw_id]
		var growth: Dictionary = record.get("growth", {})
		if growth.is_empty():
			continue
		if Growth.step(growth, dt, Archetypes.growth_speed(String(record.get("archetype", Archetypes.DEFAULT)))) <= 0:
			continue
		record.progress_dirty = true
		world_dirty = true
		var height := _height_from_growth(growth, record.position)
		var stage := _stage(height)
		if is_equal_approx(height, float(record.height)) and stage == int(record.stage):
			continue
		record.height = height
		record.stage = stage
		_publish_plant(record)


func _stage(height: float) -> int:
	var stages := maxi(1, Game.plant_stages())
	var share := clampf(height / maxf(Game.plant_max_height(), 0.001), 0.0, 1.0)
	return int(minf(share * float(stages), float(stages - 1)))


func _tallest() -> float:
	var tallest := 0.0
	for raw_id: Variant in plants:
		tallest = maxf(tallest, float(plants[raw_id].height))
	return tallest


## A seat is a player's place in this World for their whole stay, across
## reconnects. Returns -1 when the World is full.
func _seat(session: SummerSession) -> int:
	if seat_of.has(session.session_id):
		return seat_of[session.session_id]
	var taken := seat_of.values()
	for seat in Game.MAX_PLAYERS:
		if seat not in taken:
			seat_of[session.session_id] = seat
			return seat
	return -1


## The stable account id, never a client-supplied payload field. Local Play has
## a synthetic player, so its user id is still the right owner key.
func _player_id(session: SummerSession) -> String:
	var player_id := String(session.session_id)
	if session.player != null:
		var user_id := String(session.player.user_id)
		if not user_id.is_empty():
			player_id = user_id
	return player_id


func _on_player_spawned(entity: SummerNetworkEntity) -> void:
	var seat := _seat(entity.session)
	if seat < 0:
		push_warning("no free seat")
		return
	allowance[seat] = burst()
	refilled_at[seat] = Time.get_ticks_msec()
	var group := spawner.create_state_group(Game.MOTION, Game.motion_key(seat), Game.spawn_pose(seat, entity.entity_id), entity.session, entity)
	group.set_acceptance_policy(_accept_motion.bind(seat))
	# Sowing is the player's join command, not a side effect of connecting.
	print("PLANT_LEGACY_PLAYER_SPAWNED seat=%d entity=%d" % [seat, entity.entity_id])


## Claim the plant this owner already has, without creating a state group.
## This is the reconnect decision, kept separate so it can be tested without a
## live Spawner. Returns the plant id, or "" when the owner has no record.
func _claim_plant(seat: int, player_id: String) -> String:
	# A reconnect spawns the entity again while the seat still points at its
	# plant. Bind that same record; never mint a second body for one owner.
	if seat_plant.has(seat):
		var bound_id := String(seat_plant[seat])
		if plants.has(bound_id):
			var bound: Dictionary = plants[bound_id]
			if String(bound.owner_id) == player_id:
				return bound_id
			# A stale seat must never hand one player another player's plant.
			# Release the record too, or the compost scan skips it forever.
			bound.seat = -1
			bound.last_seen_unix = int(Time.get_unix_time_from_system())
			world_dirty = true
		seat_plant.erase(seat)
	for raw_id: Variant in plants:
		var record: Dictionary = plants[raw_id]
		if String(record.owner_id) == player_id:
			# The same account may have arrived on a new seat before the old
			# seat map was cleared; move the binding rather than duplicating it.
			for bound_seat: Variant in seat_plant.keys().duplicate():
				if seat_plant[bound_seat] == raw_id:
					seat_plant.erase(bound_seat)
			record.seat = -1
			return String(raw_id)
	return ""


## Release one seat's binding without touching the plant body. The body belongs
## to the place and survives the leave; its group stays active so a reconnect
## can bind the same record again. Kept separate from the Session signal so the
## restore harness can exercise the same path.
func _release_seat(seat: int, reason: String) -> void:
	if seat < 0:
		return
	seat_plant.erase(seat)
	for raw_id: Variant in plants:
		var record: Dictionary = plants[raw_id]
		if int(record.seat) == seat:
			record.seat = -1
			record.last_seen_unix = int(Time.get_unix_time_from_system())
			break
	world_dirty = true
	print("PLANT_LEGACY_SEAT_RELEASED seat=%d reason=%s" % [seat, reason])


## Bind the player's existing plant, or plant a new one if the 32-plant grove
## has room. A body whose owner has been absent for 14 days is composted first.
func _assign_plant(seat: int, player_id: String, seed_id: String = Archetypes.DEFAULT) -> String:
	var existing := _claim_plant(seat, player_id)
	if existing != "":
		return existing if _bind_plant(seat, existing) else ""
	if plants.size() >= Game.MAX_PLANTS and not _compost_one():
		print("PL_GROVE_NO_PLANT seat=%d reason=full" % seat)
		return ""
	if not Archetypes.exists(seed_id):
		seed_id = Archetypes.DEFAULT
	var plant_id := "p%d" % next_plant_id
	next_plant_id += 1
	var pose := Game.plant_pose(seat)
	var growth := Growth.new_plant(plant_id, player_id, pose.position)
	growth["archetype"] = seed_id
	var capacity := Growth.resource_capacity(growth)
	growth["stored_water"] = minf(float(growth.stored_water), float(capacity.water))
	growth["stored_minerals"] = minf(float(growth.stored_minerals), float(capacity.minerals))
	var record := {
		"id": plant_id,
		"owner_id": player_id,
		"position": pose.position,
		"height": Game.seed_height(),
		"stage": 0,
		"last_seen_unix": int(Time.get_unix_time_from_system()),
		"seat": seat,
		"group": null,
		"graph_group": null,
		"progress_group": null,
		"progress_dirty": false,
		"archetype": seed_id,
		"seed_scale": Archetypes.seed_scale(seed_id),
		"genome": Genes.player_genome(),
		"growth": growth,
	}
	record.group = _create_plant_group(record)
	if record.group == null:
		push_error("plant %s could not publish its body state" % plant_id)
		plants.erase(plant_id)
		seat_plant.erase(seat)
		return ""
	record.graph_group = _create_graph_group(record)
	record.progress_group = _create_progress_group(record)
	if record.graph_group == null or record.progress_group == null:
		push_error("plant %s could not publish its graph/progress" % plant_id)
		record.group.retire()
		if record.graph_group != null:
			record.graph_group.retire()
		plants.erase(plant_id)
		seat_plant.erase(seat)
		return ""
	plants[plant_id] = record
	seat_plant[seat] = plant_id
	world_dirty = true
	print("PLANT_LEGACY_PLANTED id=%s seat=%d arch=%s at=%s" % [plant_id, seat, seed_id, str(pose.position)])
	print("PLANT_LEGACY_SOWN id=%s seat=%d arch=%s genome=%s motile=%s" % [
		plant_id, seat, seed_id, ",".join(record.genome), str(Genes.can_locomote(record.genome))])
	return plant_id


func _bind_plant(seat: int, plant_id: String) -> bool:
	var record: Dictionary = plants[plant_id]
	if record.group == null:
		record.group = _create_plant_group(record)
	if record.get("graph_group", null) == null:
		record.graph_group = _create_graph_group(record)
	if record.get("progress_group", null) == null:
		record.progress_group = _create_progress_group(record)
	if record.group == null or record.get("graph_group", null) == null \
			or record.get("progress_group", null) == null:
		push_error("plant %s could not be bound: its state groups are missing" % plant_id)
		return false
	seat_plant[seat] = plant_id
	record.seat = seat
	record.last_seen_unix = int(Time.get_unix_time_from_system())
	world_dirty = true
	print("PLANT_LEGACY_PLANT_RECLAIMED id=%s seat=%d" % [plant_id, seat])
	return true


func _compost_one() -> bool:
	var now := int(Time.get_unix_time_from_system())
	var oldest_id := ""
	var oldest_seen := now
	for raw_id: Variant in plants:
		var record: Dictionary = plants[raw_id]
		if int(record.seat) >= 0 or seat_plant.values().has(raw_id):
			continue
		var seen := int(record.last_seen_unix)
		if now - seen < Game.COMPOST_AFTER_SECONDS:
			continue
		if oldest_id == "" or seen < oldest_seen:
			oldest_id = str(raw_id)
			oldest_seen = seen
	if oldest_id == "":
		return false
	var record: Dictionary = plants[oldest_id]
	var group: SummerNetworkStateGroup = record.group
	if group != null and group.active:
		group.retire()
	var graph: SummerNetworkStateGroup = record.get("graph_group", null)
	if graph != null and graph.active:
		graph.retire()
	var progress: SummerNetworkStateGroup = record.get("progress_group", null)
	if progress != null and progress.active:
		progress.retire()
	plants.erase(oldest_id)
	world_dirty = true
	print("PL_GROVE_COMPOSTED id=%s age_s=%d" % [oldest_id, now - oldest_seen])
	return true


func burst() -> float:
	return Game.max_speed() * BURST_FRACTION


## Runs on every pose an owner submits. True accepts it unchanged; false
## refuses it, and the owner snaps back to the last accepted pose.
func _accept_motion(candidate: Dictionary, current: Dictionary, seat: int) -> bool:
	if candidate.entity != current.entity:
		return _refuse(seat, "wrong_entity")   # a player can move, never become someone else
	var position: Vector3 = candidate.position
	if not Game.in_bounds(position) or not is_finite(candidate.yaw):
		return _refuse(seat, "out_of_bounds")
	# A distance allowance refilled at MAX_SPEED: bursts after a stall pass,
	# speed hacks and teleports do not.
	var now := Time.get_ticks_msec()
	var budget := minf(float(allowance[seat]) + Game.max_speed() * (now - int(refilled_at[seat])) / 1000.0, burst())
	refilled_at[seat] = now
	var distance := position.distance_to(current.position)
	if distance > budget:
		allowance[seat] = budget
		return _refuse(seat, "too_fast")
	allowance[seat] = budget - distance
	_accepted += 1
	return true


func _refuse(seat: int, reason: String) -> bool:
	_refused += 1
	print("PLANT_LEGACY_POSE_REFUSED seat=%d reason=%s" % [seat, reason])
	return false


## Moves a player on purpose (respawn, portal). The owner snaps to it.
func teleport(seat: int, position: Vector3) -> void:
	var group := spawner.get_state_group(Game.MOTION, Game.motion_key(seat))
	if group != null and group.active:
		var pose := group.get_state()
		pose.position = position
		allowance[seat] = burst()
		group.reset(pose)


## The only path that adds an organ. It calls the same tested quote/gate/commit
## used by the golden runner, so a client cannot name a price or a plant; the
## seat is resolved here and the charge happens before the group is published.
func _try_grow(seat: int, parent_id: String, node_type: String, direction: Vector3, now_seconds: float) -> Dictionary:
	if not seat_plant.has(seat):
		return {"ok": false, "reason": "no_plant"}
	var plant_id := String(seat_plant[seat])
	if not plants.has(plant_id):
		return {"ok": false, "reason": "no_plant"}
	var record: Dictionary = plants[plant_id]
	var growth: Dictionary = record.get("growth", {})
	if growth.is_empty():
		return {"ok": false, "reason": "no_growth"}
	var result := Growth.try_grow(growth, parent_id, node_type, direction, grove_ticks, now_seconds)
	if not bool(result.get("ok", false)):
		var reason := String(result.get("reason", "growth_refused"))
		print("PL_GROVE_GROW_REFUSED seat=%d plant=%s type=%s reason=%s" % [seat, plant_id, node_type, reason])
		return {"ok": false, "reason": reason}
	var height := _height_from_growth(growth, record.position)
	var stage := _stage(height)
	record.height = height
	record.stage = stage
	_publish_plant(record)
	_publish_graph(record)
	_publish_progress(record)
	record.progress_dirty = false
	world_dirty = true
	var mutation := _roll_mutation(record)
	var quote: Dictionary = result.get("quote", {})
	print("PL_GROVE_GROW seat=%d plant=%s type=%s energy=%.1f water=%.2f minerals=%.2f height=%.2f" % [
		seat, plant_id, node_type, float(growth.total_energy), float(growth.stored_water),
		float(growth.stored_minerals), height])
	return {
		"ok": true,
		"reason": "",
		"plant": plant_id,
		"node": String(result.get("node", {}).get("id", "")),
		"quote": quote,
		"height": height,
		"stage": stage,
		"energy": float(growth.total_energy),
		"water": float(growth.stored_water),
		"minerals": float(growth.stored_minerals),
		"gene": mutation,
	}


## A paid growth is the browser's mutation receipt: roll once against the
## plant's own id, sequence and world tick, then persist the granted gene with
## the garden. `PL_MUTATION_FORCE` is a development seam for proving the motile
## hand-off deterministically; it is not consulted by a normal run.
func _roll_mutation(record: Dictionary) -> String:
	var genome := Genes.genome_from_array(record.get("genome", []))
	var gene := ""
	var forced := OS.get_environment("PL_MUTATION_FORCE").trim_prefix(Genes.MOTION_PREFIX)
	if not forced.is_empty() and Genes.exists(forced) and not genome.has(forced):
		gene = forced
	else:
		var growth: Dictionary = record.get("growth", {})
		var sample := Genes.growth_sample(
			String(record.get("id", "")), int(growth.get("growth_seq", 0)), grove_ticks)
		gene = Genes.roll_for_growth(sample, genome)
	if gene.is_empty() or not Genes.exists(gene) or genome.has(gene):
		return ""
	genome.append(gene)
	record["genome"] = genome
	world_dirty = true
	print("PLANT_LEGACY_MUTATION plant=%s gene=%s genome=%s motile=%s" % [
		String(record.get("id", "")), gene, ",".join(genome), str(Genes.can_locomote(genome))])
	return gene


func _on_command(request: SummerNetworkCommandRequest) -> void:
	var command := Game.unpack(request.payload)
	match str(command.get("c", "")):
		"join":
			_join(request, command)
		"inspect":
			_inspect_command(request, command)
		"grow":
			_grow_command(request, command)
		_:
			request.refuse(&"unknown_command")


## The client asks to grow one child of one known parent. It never names a
## plant, owner, price or resource total; all of those come from the seat and
## the saved graph on this side.
func _grow_command(request: SummerNetworkCommandRequest, command: Dictionary) -> void:
	var seat := _seat(request.get_session())
	if seat < 0:
		request.refuse(&"match_full")
		return
	if not seat_plant.has(seat):
		request.refuse(&"not_sown")
		return
	var parent_id := String(command.get("parent", ""))
	var node_type := String(command.get("type", ""))
	if parent_id.length() > 32 or node_type.length() > 32:
		request.refuse(&"invalid_growth")
		return
	var raw_direction: Variant = command.get("dir", [])
	if not raw_direction is Array or raw_direction.size() != 3:
		request.refuse(&"invalid_direction")
		return
	for component: Variant in raw_direction:
		if not _is_number(component) or not is_finite(float(component)):
			request.refuse(&"invalid_direction")
			return
	var direction := Vector3(
		float(raw_direction[0]),
		float(raw_direction[1]),
		float(raw_direction[2]),
	)
	var result := _try_grow(seat, parent_id, node_type, direction, float(grove_ticks) / Game.tick_hz())
	if not bool(result.get("ok", false)):
		request.refuse(StringName(_reason_code(String(result.get("reason", "")))))
		return
	_publish_garden_for(request.get_session().session_id)
	request.accept({}, Game.pack({
		"ok": true,
		"node": result.node,
		"height": result.height,
		"stage": result.stage,
		"energy": result.energy,
		"water": result.water,
		"minerals": result.minerals,
	}))


## The authority's option list for one selected part. It dry-runs the same
## growth rule on a copy, so a cost or a refusal on a button is the cost or
## refusal the committed command will produce.
func _inspect_options(record: Dictionary, parent_id: String) -> Dictionary:
	var growth: Dictionary = record.get("growth", {})
	var parent: Dictionary = {}
	for raw: Variant in growth.get("nodes", []):
		if raw is Dictionary and String(raw.get("id", "")) == parent_id:
			parent = raw
			break
	if parent.is_empty():
		return {"ok": false, "reason": "unknown_parent"}
	var parent_type := String(parent.get("type", ""))
	var candidates: Array = Growth.available_types(parent_type).duplicate()
	# A stem leaves the established crown even though it is not a generic child
	# of the seed type. The menu offers it; the same lifecycle gate can refuse it
	# until the radicle and both cotyledons exist.
	if parent_type == "seed" and "stem" not in candidates:
		candidates.append("stem")
	var now_seconds := float(grove_ticks) / Game.tick_hz()
	var options: Array = []
	for raw_type: Variant in candidates:
		var node_type := String(raw_type)
		var attempt := Growth.preview(
			growth, parent_id, node_type, Growth.default_direction(node_type), grove_ticks, now_seconds)
		var ok := bool(attempt.get("ok", false))
		var quote: Dictionary = attempt.get("quote", {})
		if ok:
			options.append([
				node_type, 1,
				int(quote.get("energy", 0)),
				snappedf(float(quote.get("biomass", 0.0)), 0.01),
				snappedf(float(quote.get("seconds", 0.0)), 0.01),
			])
		else:
			# A six-option refusal is the largest menu a stem can produce. Keep
			# each failure to a short code so the whole result stays inside the
			# 256-byte Command result budget.
			options.append([node_type, 0, _reason_code(String(attempt.get("reason", "")))])
	return {"p": parent_id, "o": options}


func _reason_code(reason: String) -> String:
	var lower := reason.to_lower()
	if lower.begins_with("insufficient energy"):
		return "energy"
	if lower.begins_with("insufficient stored water"):
		return "water"
	if lower.begins_with("insufficient stored minerals") or lower.begins_with("insufficient minerals"):
		return "minerals"
	if lower.begins_with("insufficient nutrients"):
		return "nutrients"
	if lower.begins_with("plant health") or lower.contains("health"):
		return "health"
	if lower == "cooldown":
		return "recovering"
	match lower:
		"max_cotyledons_reached":
			return "max_cotyledons"
		"radicle_required_before_cotyledon":
			return "need_radicle"
		"establish_seed_before_stem":
			return "need_seedling"
		"canopy_from_crown_only":
			return "crown_only"
		"type_not_available":
			return "unavailable"
		"cannot_cross_layer":
			return "layer"
		"invalid_direction":
			return "bad_aim"
	if reason.length() <= 20:
		return reason
	return "refused"


func _inspect_command(request: SummerNetworkCommandRequest, command: Dictionary) -> void:
	var seat := _seat(request.get_session())
	if seat < 0 or not seat_plant.has(seat):
		request.refuse(&"not_sown")
		return
	var parent_id := String(command.get("parent", ""))
	if parent_id.is_empty() or parent_id.length() > 32:
		request.refuse(&"invalid_parent")
		return
	var record: Dictionary = plants[seat_plant[seat]]
	var options := _inspect_options(record, parent_id)
	if not bool(options.get("ok", true)):
		request.refuse(&"unknown_parent")
		return
	request.accept({}, Game.pack({"p": options.p, "o": options.o}))


## A client sends "join" with the seed it chose. The seed is rechecked here;
## the client's choice decides the temperament, never the plant id or owner.
func _join(request: SummerNetworkCommandRequest, command: Dictionary = {}) -> void:
	var session := request.get_session()
	var seat := _seat(session)
	if seat < 0:
		request.refuse(&"match_full")
		return
	var seed_id := String(command.get("seed", Archetypes.DEFAULT))
	if not Archetypes.exists(seed_id):
		request.refuse(&"unknown_seed")
		return
	var plant_id := _assign_plant(seat, _player_id(session), seed_id)
	if plant_id.is_empty():
		request.refuse(&"grove_full")
		return
	var record: Dictionary = plants[plant_id]
	if _ensure_garden_group(session, seat, record) == null:
		# Do not admit a body the player cannot see the state of. The persistent
		# record stays for the next join attempt; only this admission refuses.
		request.refuse(&"garden_unavailable")
		return
	request.accept({}, Game.pack({"seat": seat, "plant": plant_id, "arch": String(record.get("archetype", seed_id))}))
	print("PLANT_LEGACY_PLAYER_JOINED seat=%d plant=%s arch=%s" % [seat, plant_id, String(record.get("archetype", seed_id))])


## The Session ended for good: free the seat, keep the plant as the place's
## body, and let the next player claim a different one.
## Clear the session's seat mapping and release its plant binding. This is the
## exact helper _on_session_left uses, kept string-addressable so the restore
## harness can drive the same cleanup without inventing a live Session.
func _release_session(session_id: String, reason: String) -> int:
	var seat: int = seat_of.get(session_id, -1)
	seat_of.erase(session_id)
	_release_seat(seat, reason)
	return seat


func _on_session_left(session: SummerSession, reason: String) -> void:
	var garden: SummerNetworkStateGroup = garden_groups.get(session.session_id)
	if garden != null and garden.active:
		garden.retire()
	garden_groups.erase(session.session_id)
	var seat := _release_session(session.session_id, reason)
	print("PLANT_LEGACY_PLAYER_LEFT seat=%d reason=%s" % [seat, reason])


func _on_checkpoint_timer() -> void:
	if world_dirty and not checkpoint_busy and not saving_stopped:
		_checkpoint()


func _probe_checkpoint() -> void:
	if _probe_checkpoint_done:
		return
	_probe_checkpoint_done = true
	print("PL_GROVE_PROBE_CHECKPOINT")
	await _checkpoint()


## Commits one consistent copy of the grove. One save at a time; a retry resends
## exactly the same five arguments.
func _checkpoint() -> SummerWorldSaveReceipt:
	while checkpoint_busy:
		await checkpoint_finished
	if saving_stopped or not restored:
		return null
	checkpoint_busy = true
	world_dirty = false
	save_sequence += 1
	var sequence := str(save_sequence)
	var save_id := "grove-" + sequence
	var document := GroveSave.build_document(
		plants, int(Time.get_unix_time_from_system()), grove_ticks, next_plant_id)
	if document.is_empty():
		_stop_saving("grove save refused: live field has no valid manifest")
		checkpoint_busy = false
		checkpoint_finished.emit()
		return null
	var bytes := JSON.stringify(document).to_utf8_buffer()
	if bytes.size() > GroveSave.SAVE_MAX_BYTES:
		_stop_saving("grove save is %d bytes; the platform limit is %d" % [bytes.size(), GroveSave.SAVE_MAX_BYTES])
		checkpoint_busy = false
		checkpoint_finished.emit()
		return null
	var expected := save_revision
	var failure_code: StringName = &"world_save_unavailable"
	for attempt in 3:
		var save_op := saves.commit_save(expected, save_id, GroveSave.SAVE_SCHEMA, bytes, sequence)
		var result: SummerResult = await save_op.get_result_or_completed_signal()
		if result.ok:
			var receipt := save_op.get_receipt()
			save_revision = receipt.get_revision()
			print("PL_GROVE_SAVE_COMMITTED id=%s revision=%s plants=%d" % [
				save_id, save_revision, plants.size()])
			checkpoint_busy = false
			checkpoint_finished.emit()
			return receipt
		failure_code = result.code
		if not result.retryable:
			break
	# Exhausted retries can still hide a successful commit. Stop this authority;
	# never let a later timer mint a new id from the stale base.
	_stop_saving("grove save failed or unconfirmed: %s" % failure_code)
	checkpoint_busy = false
	checkpoint_finished.emit()
	return null


func _stop_saving(reason: String) -> void:
	saving_stopped = true
	push_error(reason)
	get_tree().quit(1)


## The platform asks for a final save before it stops or moves this World.
func _on_save_requested(request_id: String, _deadline_unix_msec: int) -> void:
	if not restored or saving_stopped or request_id in snapshot_requests:
		return
	snapshot_requests.append(request_id)
	var receipt := await _checkpoint()
	if receipt == null:
		return
	for attempt in 3:
		var result: SummerResult = await saves.finish_snapshot(request_id, receipt).get_result_or_completed_signal()
		if result.ok:
			return
		if not result.retryable:
			break
	_stop_saving("final save acknowledgment failed or unconfirmed")
