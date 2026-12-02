extends Node
## What each player runs: choose a seed, join the grove, show every plant, and
## ask the authority to grow a selected part toward a chosen point.
##
## The browser build's two-step interaction is the source of truth: select a
## part, choose a node type from the server's list, then click the ground to
## aim. The client never adds a node or a resource total.

const Game = preload("res://network/game.gd")
const Growth = preload("res://network/growth.gd")
const Archetypes = preload("res://network/archetypes.gd")
const GrowthAim = preload("res://client/growth_aim.gd")
const PlayerArchetype = preload("res://client/player_archetype.tres")
const TerrainView = preload("res://client/terrain_view.gd")
const PlantView = preload("res://client/plant_view.gd")
const TouchControls = preload("res://client/touch_controls.gd")
const SowPanel = preload("res://client/sow_panel.gd")
const GameHud = preload("res://client/game_hud.gd")
const SettingsSheet = preload("res://client/settings_sheet.gd")
const InputActions = preload("res://client/input_actions.gd")
const CameraRig = preload("res://client/camera_rig.gd")
const Config = preload("res://network/config.gd")
const Genes = preload("res://network/genes.gd")
const SkyView = preload("res://client/sky_view.gd")
const GrowthGizmo = preload("res://client/growth_gizmo.gd")
const DEV_PROBE_PATH := "res://dev/dev_probe.gd"

var spawner: SummerNetworkSpawner
var waiting := {}          # entity id -> pose group that arrived before its entity
var plant_views := {}      # plant id -> PlantView
var pending_graphs := {}   # plant id -> graph group that arrived before its plant
var pending_progress := {} # plant id -> progress group that arrived before its plant
var plants_root: Node3D
var touch_controls: Control
var sow_panel: Control
var hud: Control
var settings: Control
var camera_rig: Node3D
var sky: WorldEnvironment
var growth_gizmo: Node3D
var joined := false
var player_motile := false
var genome: Array[String] = []
var aim_dragging := false
var own_plant_id := ""
var last_garden_nodes := -1
var reported_graph_nodes := {}
var watched_graphs := {}


func _ready() -> void:
	# A capture exercises rebinding through the real input path. Keep that exercise
	# in a throwaway profile; otherwise it overwrites the player's Grow key and
	# every later screenshot shows the harness's key instead of the config's.
	if not OS.get_environment("PL_CAPTURE_PATH").is_empty() \
			and OS.get_environment("PL_CONTROLS_PATH").is_empty():
		OS.set_environment("PL_CONTROLS_PATH", "user://controls_ui_capture.json")
	# Bind the config's keys before anything can read an action.
	InputActions.ensure()
	genome = Genes.player_genome()
	player_motile = Genes.can_locomote(genome)
	_build_scenery()
	_enable_dev_probe()
	_enable_ui_capture()
	spawner = Game.build_network(self, PlayerArchetype)
	# Connect before joining, or the first values arrive unseen.
	spawner.state_group_created.connect(_on_group_created)
	spawner.entity_spawned.connect(_on_entity_spawned)
	var initialized: SummerResult = await Summer.initialize().get_result_or_completed_signal()
	if not initialized.ok:
		push_error(initialized.message)
		return
	var join := Summer.client.join(SummerJoinTarget.queue(Game.QUEUE))
	# Hosted matchmaking may ask the player to accept a match.
	join.acceptance_required.connect(func(proposal: SummerMatchmakingProposal) -> void: proposal.accept())
	var joined_result: SummerResult = await join.get_result_or_completed_signal()
	if not joined_result.ok:
		push_error("join failed: %s %s" % [joined_result.code, joined_result.message])
		return
	if not spawner.is_network_ready():
		await spawner.network_ready
	# Sowing is a real decision made before the body exists in the World.
	var seed_id := await _choose_seed()
	if seed_id.is_empty():
		push_error("no seed chosen")
		return
	var entered := await command({"c": "join", "seed": seed_id})
	if not entered.ok:
		push_error("could not enter the match: %s" % entered.error)
		return
	var result: Dictionary = entered.get("result", {})
	own_plant_id = String(result.get("plant", ""))
	joined = true
	touch_controls.set_gameplay_active(true)
	_set_players_controllable(true)
	hud.visible = true
	hud.set_genome(genome)
	print("PLANT_LEGACY_CLIENT_JOINED seed=%s plant=%s" % [seed_id, own_plant_id])
	_enable_grow_probe()
	_enable_aim_probe()


## A headless Local Play run cannot press a seed card. The choice is still
## explicit: the probe asks for a named seed, and the authority revalidates it.
## Per-frame client behaviour that is not input: a rooted plant's movement keys
## pan the camera (the browser's `camera_pan_*`), and the growth gizmo follows
## the selected part while an aim is open.
func _process(delta: float) -> void:
	if camera_rig == null:
		return
	if joined and not player_motile \
			and (settings == null or not settings.open) and not hud.aiming:
		var movement := InputActions.movement()
		if movement != Vector2.ZERO:
			camera_rig.pan_world(movement, delta)
	_update_growth_gizmo()


func _update_growth_gizmo() -> void:
	if growth_gizmo == null:
		return
	if not hud.aiming:
		growth_gizmo.hide_gizmo()
		return
	var view: PlantView = plant_views.get(own_plant_id)
	var parent_id := String(hud.selected_parent)
	var node_type := String(hud.selected_type)
	if view == null or parent_id.is_empty() or node_type.is_empty():
		growth_gizmo.hide_gizmo()
		return
	growth_gizmo.show_for(view.node_world_position(parent_id), node_type)


func _choose_seed() -> String:
	var wanted := OS.get_environment("PL_SEED_ID")
	if not wanted.is_empty() and Archetypes.exists(wanted):
		sow_panel.visible = false
		return wanted
	if DisplayServer.get_name() == "headless":
		sow_panel.visible = false
		return Archetypes.DEFAULT
	sow_panel.visible = true
	return await sow_panel.choose()


## Windowed screenshot harness: dev-only, and only when a path is asked for.
func _enable_ui_capture() -> void:
	if not OS.is_debug_build():
		return
	if OS.get_environment("PL_CAPTURE_PATH").is_empty():
		return
	var script := load("res://dev/ui_capture.gd") as Script
	if script == null:
		push_warning("ui capture probe missing")
		return
	add_child(script.new())


## A settings sheet is a modal: the body keeps its accepted pose, but no walk or
## world tap reaches the grove while it is open.
func _on_settings_visibility(is_open: bool) -> void:
	touch_controls.set_gameplay_active(joined and not is_open and not hud.grow_mode)
	if joined:
		_set_players_controllable(not is_open)


func _build_scenery() -> void:
	# The browser's sky is procedural and palette-driven; the port had Godot's
	# default grey because no WorldEnvironment was added. Noon is half of the
	# configured day cycle.
	sky = SkyView.new()
	add_child(sky)
	sky.set_time_seconds(Config.number("daynight", "cycle_length_s", 3600.0) * 0.5)

	var terrain := TerrainView.new()
	terrain.name = "Terrain"
	add_child(terrain)
	touch_controls = TouchControls.new()
	touch_controls.name = "TouchControls"
	add_child(touch_controls)
	# Do not accept movement input until the player has actually planted a seed;
	# a connecting client has no body of its own yet.
	touch_controls.set_gameplay_active(false)

	plants_root = Node3D.new()
	plants_root.name = "Plants"
	add_child(plants_root)

	# The direction fan for the part being aimed, clipped to its gene sector.
	growth_gizmo = GrowthGizmo.new()
	growth_gizmo.name = "GrowthGizmo"
	add_child(growth_gizmo)

	# The camera is the browser's orbit rig, not a fixed child of the body: the
	# player can orbit, pan and zoom around the plant before it grows a frame.
	camera_rig = CameraRig.new()
	add_child(camera_rig)

	hud = GameHud.new()
	hud.name = "Hud"
	hud.visible = false
	add_child(hud)
	hud.grow_mode_changed.connect(_on_grow_mode_changed)

	sow_panel = SowPanel.new()
	sow_panel.name = "SowPanel"
	add_child(sow_panel)

	settings = SettingsSheet.new()
	settings.name = "Settings"
	settings.set_motile(player_motile)
	add_child(settings)
	settings.sheet_visibility_changed.connect(_on_settings_visibility)


## The autopilot and the cheat probe are development only: a release build has
## OS.is_debug_build() false, so the script is never loaded, and the export
## excludes dev/* so it is not even in the players' pack.
func _enable_dev_probe() -> void:
	if not OS.is_debug_build() or OS.get_environment("PL_DEV_PROBE") != "1":
		return
	var script := load(DEV_PROBE_PATH) as Script
	if script == null:
		push_warning("dev probe missing")
		return
	add_child(script.new())
	print("PLANT_LEGACY_DEV_PROBE_ON")


## Development-only paid-growth driver. It sends the same Commands a growth UI
## would send, so the probe exercises the authority's charge and gate instead
## of calling a growth helper on the client.
func _enable_grow_probe() -> void:
	if not OS.is_debug_build() or OS.get_environment("PL_GROW_PROBE") != "1":
		return
	var script := load("res://dev/grow_probe.gd") as Script
	if script == null:
		push_warning("grow probe missing")
		return
	var probe: Node = script.new()
	probe.main = self
	add_child(probe)
	print("PLANT_LEGACY_GROW_PROBE_ON")


func _enable_aim_probe() -> void:
	if not OS.is_debug_build() or OS.get_environment("PL_AIM_PROBE") != "1":
		return
	var script := load("res://dev/aim_probe.gd") as Script
	if script == null:
		push_warning("aim probe missing")
		return
	var probe: Node = script.new()
	probe.main = self
	add_child(probe)
	print("PLANT_LEGACY_AIM_PROBE_ON")


func _set_players_controllable(value: bool) -> void:
	for entity in get_node("Entities").get_children():
		_set_controllable_recursive(entity, value)


func _set_controllable_recursive(node: Node, value: bool) -> void:
	if node.has_method("set_control_enabled"):
		node.set_control_enabled(value)
	for child in node.get_children():
		_set_controllable_recursive(child, value)


## Sends one Command and waits for the authority's answer.
func command(payload: Dictionary) -> Dictionary:
	var admission := spawner.enqueue_command(Game.CMD, Game.pack(payload))
	if not admission.is_enqueued():
		return {"ok": false, "error": String(admission.get_code())}
	var handle := admission.get_handle()
	if not handle.is_terminal():
		await handle.completed
	if handle.get_outcome() == SummerNetworkCommandHandle.OUTCOME_ACCEPTED:
		return {"ok": true, "error": "", "result": Game.unpack(handle.get_result())}
	return {"ok": false, "error": String(handle.get_reason())}


func _on_group_created(group: SummerNetworkStateGroup) -> void:
	match group.get_stream_id():
		Game.MOTION:
			_attach_pose(group, int(group.get_state().entity))
		Game.PLANT:
			_add_plant(group)
		Game.GRAPH:
			_add_graph(group)
		Game.PROGRESS:
			_add_progress(group)
		Game.GARDEN:
			_watch_garden(group)


## The pose group and the player's entity can arrive in either order.
func _attach_pose(group: SummerNetworkStateGroup, entity_id: int) -> void:
	var entity := spawner.get_entity(entity_id)
	if entity == null or entity.root == null:
		waiting[entity_id] = group
		return
	entity.root.bind(group)


func _on_entity_spawned(entity: SummerNetworkEntity) -> void:
	if entity.root != null and entity.root.has_method("set_control_enabled"):
		entity.root.set_control_enabled(joined)
		# This port streams one body per client (everyone else is a PlantView),
		# so the first entity is the player's own; the rig ignores any later one.
		if camera_rig != null and not camera_rig.has_body():
			camera_rig.follow(entity.root)
	if waiting.has(entity.entity_id):
		_attach_pose(waiting[entity.entity_id], entity.entity_id)
		waiting.erase(entity.entity_id)


func _plant_id(state: Dictionary) -> String:
	var number := int(state.get("plant", -1))
	return "p%d" % number if number > 0 else ""


func _add_plant(group: SummerNetworkStateGroup) -> void:
	var id := _plant_id(group.get_state())
	if id.is_empty():
		return
	var view: PlantView = plant_views.get(id)
	if view == null:
		view = PlantView.new()
		view.name = "Plant_%s" % id
		plants_root.add_child(view)
		plant_views[id] = view
	view.bind(group, id)
	if pending_graphs.has(id):
		var pending: SummerNetworkStateGroup = pending_graphs[id]
		_bind_graph(view, id, pending)
		pending_graphs.erase(id)
	if pending_progress.has(id):
		var progress: SummerNetworkStateGroup = pending_progress[id]
		view.bind_progress(progress)
		pending_progress.erase(id)
	# A graph can arrive before the plant, and the garden can arrive before the
	# join reply. The document names the plant, so take it from there too.
	if own_plant_id.is_empty() and not joined and view.node_count() > 0:
		own_plant_id = id


func _add_graph(group: SummerNetworkStateGroup) -> void:
	var id := _plant_id(group.get_state())
	if id.is_empty():
		return
	var view: PlantView = plant_views.get(id)
	if view == null:
		pending_graphs[id] = group
		return
	_bind_graph(view, id, group)


func _add_progress(group: SummerNetworkStateGroup) -> void:
	var id := _plant_id(group.get_state())
	if id.is_empty():
		return
	var view: PlantView = plant_views.get(id)
	if view == null:
		pending_progress[id] = group
		return
	view.bind_progress(group)


## Connect the reporter after the view's own handler, so the printed count is
## the graph just installed rather than the previous revision.
func _bind_graph(view: PlantView, id: String, group: SummerNetworkStateGroup) -> void:
	view.bind_graph(group)
	if not watched_graphs.has(id):
		watched_graphs[id] = true
		group.state_installed.connect(func(_state: Dictionary, _revision: int, _reset: bool) -> void:
			var current: PlantView = plant_views.get(id)
			if current != null:
				_report_graph(id, current)
		)
	_report_graph(id, view)


## One line per paid-node change, not per frame: this is what proves the
## renderer received the authority's updated graph and not just the body totals.
func _report_graph(id: String, view: PlantView) -> void:
	var nodes := view.node_count()
	if int(reported_graph_nodes.get(id, -1)) == nodes:
		return
	reported_graph_nodes[id] = nodes
	if OS.get_environment("PL_GROW_PROBE") == "1" or OS.get_environment("PL_GRAPH_TRACE") == "1":
		print("PLANT_LEGACY_GRAPH_BOUND plant=%s nodes=%d" % [id, nodes])


func _watch_garden(group: SummerNetworkStateGroup) -> void:
	group.state_installed.connect(func(state: Dictionary, _revision: int, _reset: bool) -> void:
		_apply_garden(state)
	)
	_apply_garden(group.get_state())


func _apply_garden(state: Dictionary) -> void:
	var document := Game.unpack(state)
	if document.is_empty():
		return
	if own_plant_id.is_empty():
		own_plant_id = String(document.get("plant", ""))
	var nodes := int(document.get("nodes", 0))
	if nodes != last_garden_nodes:
		last_garden_nodes = nodes
		if OS.get_environment("PL_GARDEN_TRACE") == "1":
			print("PLANT_LEGACY_GARDEN plant=%s nodes=%d energy=%.1f water=%.1f minerals=%.1f" % [
				String(document.get("plant", "")), nodes, float(document.get("energy", 0.0)),
				float(document.get("water", 0.0)), float(document.get("minerals", 0.0))])
	if document.has("genes"):
		_apply_genome(Genes.genome_from_array(document.get("genes", [])))
	if hud.visible:
		hud.set_garden(document)


## The authority owns the genome. A successful growth can therefore change the
## body between two garden revisions; this is the one place that turns that
## document change into movement, HUD copy, settings copy and body collision.
func _apply_genome(genes: Array[String]) -> void:
	if genes == genome:
		return
	var was_motile := player_motile
	genome = genes
	player_motile = Genes.can_locomote(genome)
	hud.set_genome(genome)
	settings.set_motile(player_motile)
	for entity in get_node("Entities").get_children():
		if entity.has_method("set_genome"):
			entity.set_genome(genome)
	if was_motile != player_motile or OS.get_environment("PL_GARDEN_TRACE") == "1":
		print("PLANT_LEGACY_GENOME genome=%s motile=%s" % [",".join(genome), str(player_motile)])



func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.is_action_pressed(&"settings_toggle") and settings != null:
			settings.toggle()
			get_viewport().set_input_as_handled()
			return
		if event.is_action_pressed(&"hint_card_toggle"):
			# The keys are worth reading before a seed is chosen, so this one
			# does not wait for the join.
			hud.toggle_hints()
			get_viewport().set_input_as_handled()
			return
	if settings != null and settings.open:
		return
	# The camera is not gameplay state, so its drags work before a seed is chosen
	# and while the plant is only being looked at.
	if _camera_input(event):
		get_viewport().set_input_as_handled()
		return
	if not joined:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		if event.is_action_pressed(&"grow_mode_toggle"):
			hud.toggle_grow_mode()
			get_viewport().set_input_as_handled()
		elif event.is_action_pressed(&"grow_cancel"):
			if hud.aiming:
				_cancel_aim()
			elif hud.grow_mode:
				hud.set_grow_mode(false)
			elif hud.hints_visible:
				hud.toggle_hints(false)
			get_viewport().set_input_as_handled()
		elif event.is_action_pressed(&"camera_recenter"):
			if camera_rig != null:
				camera_rig.recenter()
			get_viewport().set_input_as_handled()
		return
	if event is InputEventScreenTouch:
		if event.pressed:
			if hud.aiming:
				aim_dragging = true
				hud.show_message("Drag, then release to grow.", 2.0)
			elif hud.grow_mode:
				_pick_growth_node(event.position)
			else:
				# The browser's `select_part` is `tap` as well as `left_click`:
				# a normal-mode tap frames the part under the finger.
				_focus_node(event.position)
			get_viewport().set_input_as_handled()
		elif aim_dragging:
			aim_dragging = false
			_commit_aim(event.position)
			get_viewport().set_input_as_handled()
		return
	if event is InputEventMouseMotion and hud.aiming and aim_dragging:
		_preview_aim(event.position)
		return
	# What is left of the mouse: a release that was a click, not a drag.
	if event is InputEventMouseButton:
		if event.pressed:
			if event.button_index == MOUSE_BUTTON_LEFT and hud.aiming:
				aim_dragging = true
				hud.show_message("Drag, then release to grow.", 2.0)
				get_viewport().set_input_as_handled()
			return
		if event.button_index == MOUSE_BUTTON_RIGHT \
				and InputActions.mouse_binding("grow_cancel") == "right_click" \
				and (hud.aiming or hud.grow_mode):
			_cancel_aim()
			hud.set_grow_mode(false)
			get_viewport().set_input_as_handled()
		elif event.button_index == MOUSE_BUTTON_LEFT:
			if hud.aiming:
				if aim_dragging:
					aim_dragging = false
					_commit_aim(event.position)
				get_viewport().set_input_as_handled()
			elif hud.grow_mode:
				_pick_growth_node(event.position)
				get_viewport().set_input_as_handled()
			else:
				# Normal mode: the browser's `select_part` click frames the part
				# instead of opening growth options.
				if _focus_node(event.position):
					get_viewport().set_input_as_handled()


## A normal-mode click on one of your own parts frames it, as the browser's
## `select_part` does. Returns true when something was framed.
func _focus_node(screen_position: Vector2) -> bool:
	if camera_rig == null:
		return false
	var view: PlantView = plant_views.get(own_plant_id)
	if view == null:
		return false
	var node_id := view.nearest_node(screen_position, get_viewport().get_camera_3d())
	if node_id.is_empty():
		return false
	camera_rig.focus_on(view.node_world_position(node_id))
	return true


## Mouse input for the orbit rig: wheel zoom, press/motion/release drags. Returns
## true when the camera used the event. A release that never moved is left to
## the click handlers above (select a part, cancel growth), which is also how the
## browser keeps click and drag apart.
func _camera_input(event: InputEvent) -> bool:
	if camera_rig == null:
		return false
	if event is InputEventScreenTouch or event is InputEventScreenDrag:
		# A growth aim owns the finger, and the stick overlay consumed its own
		# touches before this point; everything left is camera gesture space. A
		# grow-mode finger may still orbit: the browser does not gate the camera
		# on its mode either.
		if joined and hud.aiming:
			return false
		return camera_rig.touch(event, get_viewport().get_visible_rect().size)
	if event is InputEventMouseButton:
		if joined and hud.aiming and event.button_index == MOUSE_BUTTON_LEFT:
			return false
		if event.pressed:
			if event.button_index == MOUSE_BUTTON_WHEEL_UP:
				camera_rig.zoom_by(1.0)
				return true
			if event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
				camera_rig.zoom_by(-1.0)
				return true
			return camera_rig.press(event.button_index, event.position)
		return camera_rig.release(event.button_index)
	if event is InputEventMouseMotion:
		if joined and hud.aiming and aim_dragging:
			return false
		return camera_rig.motion(event.position, get_viewport().get_visible_rect().size)
	return false


func _cancel_aim() -> void:
	aim_dragging = false
	hud.cancel_aim()


## The browser build draws the aim direction on the plant while the pointer
## moves; this is the same readout in text, and it uses the same direction
## check the commit does, so the message never promises an aim the authority
## would refuse.
func _preview_aim(screen_position: Vector2) -> void:
	var parent_id := String(hud.selected_parent)
	var node_type := String(hud.selected_type)
	var view: PlantView = plant_views.get(own_plant_id)
	var camera := get_viewport().get_camera_3d()
	if view == null or camera == null or parent_id.is_empty() or node_type.is_empty():
		return
	var aim := GrowthAim.direction(
		view.node_world_position(parent_id),
		camera.project_ray_origin(screen_position),
		camera.project_ray_normal(screen_position),
		-camera.global_transform.basis.z,
	)
	if not bool(aim.get("ok", false)):
		if growth_gizmo != null:
			growth_gizmo.set_aim(Vector3.ZERO)
		hud.set_aim_preview("Aim farther from the selected part.")
		return
	var direction: Vector3 = aim.direction
	if growth_gizmo != null:
		growth_gizmo.set_aim(direction)
	if not bool(Growth.validate_direction(node_type, direction).get("ok", false)):
		hud.set_aim_preview("Aim farther to the side for %s." % node_type.replace("_", " "))
		return
	hud.set_aim_preview("%s · %s · release to grow" % [
		node_type.replace("_", " "), _direction_word(direction)])


func _direction_word(direction: Vector3) -> String:
	if direction.y > 0.35:
		return "upward"
	if direction.y < -0.35:
		return "downward"
	return "sideways"


func _on_grow_mode_changed(active: bool) -> void:
	# The movement overlay must not swallow a world tap or a drag while the
	# player is choosing and aiming growth.
	if joined:
		touch_controls.set_gameplay_active(not active)


func _pick_growth_node(screen_position: Vector2) -> void:
	var view: PlantView = plant_views.get(own_plant_id)
	if view == null:
		hud.show_message("No plant is bound.")
		return
	var node_id := view.nearest_node(screen_position, get_viewport().get_camera_3d())
	if node_id.is_empty():
		hud.show_message("No part of your plant is there.")
		return
	_inspect_node(node_id)


func _inspect_node(parent_id: String) -> void:
	var reply := await command({"c": "inspect", "parent": parent_id})
	if not reply.ok:
		hud.show_message("Cannot inspect: %s" % reply.error)
		return
	hud.show_options(reply.get("result", {}))


func _commit_aim(screen_position: Vector2) -> void:
	var parent_id := String(hud.selected_parent)
	var node_type := String(hud.selected_type)
	var view: PlantView = plant_views.get(own_plant_id)
	var camera := get_viewport().get_camera_3d()
	if view == null or camera == null or parent_id.is_empty() or node_type.is_empty():
		hud.cancel_aim()
		return
	var aim := GrowthAim.direction(
		view.node_world_position(parent_id),
		camera.project_ray_origin(screen_position),
		camera.project_ray_normal(screen_position),
		-camera.global_transform.basis.z,
	)
	if not bool(aim.get("ok", false)):
		hud.show_message("Aim farther from the selected part.")
		return
	var direction: Vector3 = aim.direction
	var chosen_type := node_type
	# The authority is still the judge. This local check only stops a drag the
	# selected part's sector cannot use, so a straight-up cotyledon aim says so
	# instead of spending a round trip on a refusal.
	if not bool(Growth.validate_direction(chosen_type, direction).get("ok", false)):
		hud.show_message("Aim farther to the side for %s." % chosen_type.replace("_", " "))
		return
	aim_dragging = false
	hud.cancel_aim()
	var reply := await command({
		"c": "grow", "parent": parent_id, "type": chosen_type,
		"dir": [direction.x, direction.y, direction.z],
	})
	if not reply.ok:
		hud.show_message("Not grown: %s" % hud._reason_name(String(reply.error)))
		return
	var result: Dictionary = reply.get("result", {})
	hud.show_message("Growing %s · energy %.0f · water %.1f · minerals %.1f" % [
		chosen_type.replace("_", " "),
		float(result.get("energy", 0.0)),
		float(result.get("water", 0.0)),
		float(result.get("minerals", 0.0)),
	])
