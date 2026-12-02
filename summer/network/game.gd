extends RefCounted
## Shared by the client and the authority: ids, streams and shared rules.

const Terrain = preload("res://network/terrain.gd")

const QUEUE := &"plant_legacy"
const MOTION := &"plant_legacy.motion"
const PLANT := &"plant_legacy.plant"
const GRAPH := &"plant_legacy.graph"
const PROGRESS := &"plant_legacy.progress"
const GARDEN := &"plant_legacy.garden"
const CMD := &"plant_legacy.cmd"
## Summer has measured matches up to 16 players; a larger World is an
## experiment, not a launch promise. A grove holds at most 32 persistent plant
## records so offline bodies cannot grow the 16 MiB save without bound.
const MAX_PLAYERS := 16
const MAX_PLANTS := 32
const COMPOST_AFTER_SECONDS := 14 * 24 * 60 * 60
const COMPOSITION := preload("res://network/composition.tres")


## Adds the World, an Entities root and the Spawner under `parent`. Both sides
## pass their own player archetype; the composition is the same file.
static func build_network(parent: Node, player: SummerEntityArchetype) -> SummerNetworkSpawner:
	var world := SummerNetworkWorld.new()
	world.name = "World"
	parent.add_child(world)
	var entities := Node3D.new()
	entities.name = "Entities"
	parent.add_child(entities)
	var spawner := SummerNetworkSpawner.new()
	spawner.name = "Spawner"
	spawner.network_world_path = NodePath("../World")
	spawner.entities_root_path = NodePath("../Entities")
	spawner.archetypes = [player]
	spawner.player_archetype = &"player"   # one entity per joined player
	spawner.network_composition = COMPOSITION
	parent.add_child(spawner)
	return spawner


## Gameplay numbers live in project settings so the port starts where the
## TypeScript config left off instead of hiding constants in scripts.
static func setting(key: String, fallback: float) -> float:
	var env := OS.get_environment("PL_%s" % key.to_upper())
	if env != "":
		return float(env)   # test hook: proves one rule without editing the project
	return float(ProjectSettings.get_setting("plant_legacy/%s" % key, fallback))


## The authority's sanity bound on movement, in metres per second. Keep it
## above the fastest legitimate speed (walking, falling).
static func max_speed() -> float:
	return setting("max_speed", 15.0)


static func arena_radius() -> float:
	return setting("arena_radius", 40.0)


static func walk_speed() -> float:
	return setting("walk_speed", 6.0)


static func tick_hz() -> float:
	return setting("tick_hz", 20.0)


## The growth step runs inside the tick, not on a timer of its own.
static func growth_step_hz() -> float:
	return setting("growth_step_hz", 5.0)


static func plant_max_height() -> float:
	return setting("plant_max_height", 3.0)


static func plant_stages() -> int:
	return int(setting("plant_stages", 4.0))


## Pose groups are keyed by seat, so a stream needs at most MAX_PLAYERS keys.
static func motion_key(seat: int) -> StringName:
	return StringName("p%d" % seat)


## Plants outlive the Session that planted them, so their key is the plant id,
## not a seat that another player will reuse.
static func plant_key(plant_id: String) -> StringName:
	return StringName("plant_%s" % plant_id)


static func graph_key(plant_id: String) -> StringName:
	return StringName("graph_%s" % plant_id)


static func progress_key(plant_id: String) -> StringName:
	return StringName("progress_%s" % plant_id)


## Plant state groups carry the numeric id so a graph can find its body
## without parsing the group key.
static func plant_number(plant_id: String) -> int:
	return int(plant_id.substr(1)) if plant_id.begins_with("p") and plant_id.substr(1).is_valid_int() else -1


## Seats spawn on a circle, on the ground. `entity` ties the pose to the
## player's entity.
static func spawn_pose(seat: int, entity_id: int) -> Dictionary:
	var angle := TAU * float(seat) / MAX_PLAYERS
	var x := cos(angle) * 4.0
	var z := sin(angle) * 4.0
	return {"entity": entity_id, "position": Vector3(x, Terrain.height_at(x, z) + 1.0, z), "yaw": 0.0}


## The plant each seat grows, planted where that player's body stands.
static func plant_pose(seat: int) -> Dictionary:
	var angle := TAU * float(seat) / MAX_PLAYERS
	var x := cos(angle) * 4.0
	var z := sin(angle) * 4.0
	return {"position": Vector3(x, Terrain.height_at(x, z), z), "height": seed_height(), "stage": 0}


static func seed_height() -> float:
	return setting("seed_height", 0.15)


static func in_bounds(position: Vector3) -> bool:
	return position.is_finite() and Vector2(position.x, position.z).length() <= arena_radius() \
		and position.y > -10.0 and position.y < 30.0


## Commands and results travel as JSON bytes: a network String holds at most
## 256 bytes.
static func pack(document: Dictionary) -> Dictionary:
	return {"b": JSON.stringify(document).to_utf8_buffer()}


static func unpack(fields: Dictionary) -> Dictionary:
	var parsed: Variant = JSON.parse_string((fields.get("b", PackedByteArray()) as PackedByteArray).get_string_from_utf8())
	return parsed if parsed is Dictionary else {}
