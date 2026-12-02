extends CharacterBody3D
## Your own player. You move it locally and publish where it is; the
## authority only snaps you somewhere on spawn, teleport or a refused pose.
##
## Nothing here can move a player outside the rules: local movement is input
## only, and the authority's pose check decides what everyone else sees.

const Game = preload("res://network/game.gd")
const InputActions = preload("res://client/input_actions.gd")
const Genes = preload("res://network/genes.gd")
const PlantMesh = preload("res://client/plant_mesh.gd")
const Palette = preload("res://client/palette.gd")
const Planet = preload("res://network/planet.gd")
const PlanetSurface = preload("res://network/planet_surface.gd")
const SEND_INTERVAL := 1.0 / 20.0

var group: SummerNetworkStateGroup
var control_enabled := false
var _motile := false
var _pose := {}          # the full pose; only position and yaw change
var _sent := {}
var _send_elapsed := 0.0


func _ready() -> void:
	# The actions come from config/controls.json, not from a raw key here.
	InputActions.ensure()
	# Read the genome once, not every physics frame: a mutation arrives with the
	# plant, not mid-step, and the catalog lookup should not be per-frame work.
	_motile = Genes.can_locomote(Genes.player_genome())
	# The body is a seed, not a white placeholder capsule: the visual is the
	# procedural seed coat, while the capsule collider stays for the physics.
	var body := get_node_or_null("Body") as MeshInstance3D
	if body != null:
		body.mesh = PlantMesh.sphere_mesh(0.5, 14, 10)
		body.scale = Vector3(0.75, 1.15, 0.75)
		# The capsule visual sat centred at y=1; the seed's lowest point must meet
		# the collider's feet, or it hangs above the soil.
		body.position.y = 0.5 * 1.15
		var material := StandardMaterial3D.new()
		material.albedo_color = Palette.role("bark_mid")
		material.roughness = 0.85
		body.material_override = material


func bind(motion: SummerNetworkStateGroup) -> void:
	group = motion
	group.state_installed.connect(_on_installed)
	_on_installed(group.get_state(), group.get_revision(), true)


func _on_installed(state: Dictionary, _revision: int, reset: bool) -> void:
	# Accepted poses are not echoed back to you (skip_writer_echo). A reset is
	# the authority moving you: spawn, teleport, or a pose it refused.
	if not reset or state.is_empty():
		return
	_pose = state.duplicate()
	_sent = state.duplicate()
	global_position = state.position
	rotation.y = state.yaw
	velocity = Vector3.ZERO
	print("PLANT_LEGACY_OWNER_RESET pos=%s" % str(state.position))


## Held false until the player has chosen a seed and entered the grove. The
## body still settles onto the ground, but a connecting client cannot walk its
## avatar around a place it has not been planted in yet.
func set_control_enabled(value: bool) -> void:
	control_enabled = value
	if not value:
		velocity.x = 0.0
		velocity.z = 0.0


func _physics_process(delta: float) -> void:
	if group == null or not group.active:
		return
	# The arena is a planet patch. Up is the local surface normal, not global +Y,
	# and gravity pulls toward the planet centre instead of a fixed world vector.
	var gravity_direction := PlanetSurface.gravity_at(global_position.x, global_position.z)
	up_direction = -gravity_direction
	if not is_on_floor():
		velocity += gravity_direction * Planet.gravity() * delta
	if not control_enabled:
		velocity.x = 0.0
		velocity.z = 0.0
		move_and_slide()
		return
	# A plant is rooted. Only a mutation with `movement.translocate` (motile
	# crown) lets the body leave the spot it grew from; without one the
	# movement keys are the camera's, not the body's.
	if not _motile:
		velocity.x = 0.0
		velocity.z = 0.0
		move_and_slide()
		return
	var input := InputActions.movement()
	velocity.x = input.x * Game.walk_speed()
	velocity.z = input.y * Game.walk_speed()
	if input != Vector2.ZERO:
		rotation.y = atan2(-input.x, -input.y)
	move_and_slide()
	_publish(delta)


## The genome is owned by the server-side plant now. A mutation can arrive
## while the body is standing here, so refresh the gate instead of freezing the
## read taken in `_ready`.
func set_genome(genome: Array[String]) -> void:
	_motile = Genes.can_locomote(genome)


## Publishes the pose 20 times a second, and only when it changed.
func _publish(delta: float) -> void:
	_send_elapsed += delta
	if _send_elapsed < SEND_INTERVAL:
		return
	_send_elapsed = 0.0
	_pose.position = global_position
	_pose.yaw = rotation.y
	if _pose == _sent:
		return
	group.submit(_pose)
	_sent = _pose.duplicate()
