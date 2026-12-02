extends SceneTree
## Checks the UI control layer: every port action is registered with the keys
## `config/controls.json` declares, a rebind reaches the HUD's badges and key
## card without a restart, the settings sheet's key-capture path behaves, and no
## gameplay script reads a raw key.
##
## It runs on the real nodes rather than a mock HUD, because the bug this test
## exists for was the HUD keeping the keys it drew at startup.

const Config = preload("res://network/config.gd")
const InputActions = preload("res://client/input_actions.gd")
const ControlsStore = preload("res://client/controls_store.gd")
const GameHud = preload("res://client/game_hud.gd")
const SettingsSheet = preload("res://client/settings_sheet.gd")

const GAMEPLAY := [
	"res://client/main.gd",
	"res://client/player_owner.gd",
	"res://client/touch_controls.gd",
	"res://client/game_hud.gd",
]

var _failures: Array = []
var _store_path := "user://pl_controls_test.json"


func _init() -> void:
	_run.call_deferred()


func _run() -> void:
	await process_frame
	OS.set_environment("PL_CONTROLS_PATH", _store_path)
	ControlsStore.reset_cache()
	DirAccess.remove_absolute(ProjectSettings.globalize_path(_store_path))
	InputActions.apply()

	_check_config_defaults()
	await _check_live_rebuild()
	_check_capture_path()
	_check_overrides()
	_check_browser_parity()
	_check_sources()

	DirAccess.remove_absolute(ProjectSettings.globalize_path(_store_path))
	if _failures.is_empty():
		print("SUMMER_INPUT_ACTIONS_OK actions=%d hints=%d grow=%s cancel=%s move=%s mouse=%s live_rebuild=true capture=press/unsupported/cancel" % [
			InputActions.DEFINITIONS.size(),
			InputActions.hints().size(),
			InputActions.badge("grow_mode_toggle"),
			InputActions.badge("grow_cancel"),
			InputActions.badge("camera_pan_forward"),
			InputActions.mouse_binding("grow_cancel"),
		])
		quit()
		return
	for failure: String in _failures:
		printerr("input actions: %s" % failure)
	print("SUMMER_INPUT_ACTIONS_FAIL %s" % "; ".join(_failures))
	quit(1)


func _check_config_defaults() -> void:
	var move_keys := InputActions.configured_keys("camera_pan_forward")
	if not move_keys.has("KeyW") or not move_keys.has("ArrowUp"):
		_fail("camera_pan_forward is not W/ArrowUp: %s" % str(move_keys))
	var expected := {
		"grow_mode_toggle": "KeyG",
		"grow_cancel": "Escape",
		"hint_card_toggle": "KeyH",
		"settings_toggle": "KeyO",
		"camera_recenter": "Space",
	}
	for action: String in expected:
		if not InputActions.configured_keys(action).has(expected[action]):
			_fail("%s is not %s" % [action, expected[action]])
	if InputActions.mouse_binding("grow_cancel") != "right_click":
		_fail("grow_cancel mouse is not right_click")
	if InputActions.badge("grow_mode_toggle") != "G":
		_fail("grow mode badge is %s" % InputActions.badge("grow_mode_toggle"))
	if InputActions.badge("camera_pan_forward") != "W / Up":
		_fail("pan badge is %s" % InputActions.badge("camera_pan_forward"))
	if InputActions.badge("camera_recenter") != "Space":
		_fail("recenter badge is %s" % InputActions.badge("camera_recenter"))
	var keyed := 0
	for action: String in InputActions.DEFINITIONS:
		if not InputMap.has_action(action):
			_fail("%s is not registered" % action)
			continue
		if InputActions.badge(action).is_empty():
			continue
		keyed += 1
		if InputMap.action_get_events(action).is_empty():
			_fail("%s has a badge but no key event" % action)
	var rows := InputActions.hints()
	if rows.size() != keyed:
		_fail("hint card has %d rows for %d keyed actions" % [rows.size(), keyed])
	for row: Variant in rows:
		if String(row.get("keys", "")).is_empty() or String(row.get("hint", "")).is_empty():
			_fail("a hint row is missing keys or text")


## A rebind changes the InputMap, not the HUD: the HUD has to notice and redraw
## its badges and key card, or the bar keeps advertising the old key.
func _check_live_rebuild() -> void:
	var hud: Control = GameHud.new()
	root.add_child(hud)
	await process_frame
	await process_frame
	if hud.grow_badge_text() != "Grow  [G]":
		_fail("HUD grow badge starts as %s" % hud.grow_badge_text())
	if not String(hud.hint_row_text("grow_mode_toggle")).begins_with("G "):
		_fail("key card grow row starts as %s" % hud.hint_row_text("grow_mode_toggle"))

	var sheet: Control = SettingsSheet.new()
	root.add_child(sheet)
	await process_frame
	sheet.set_open(true)
	sheet.begin_rebind("grow_mode_toggle")
	sheet.handle_input(_key(KEY_K))
	if sheet.capturing() != "":
		_fail("the sheet is still capturing after a supported key")
	if InputActions.badge("grow_mode_toggle") != "K":
		_fail("rebind did not apply: %s" % InputActions.badge("grow_mode_toggle"))

	await process_frame
	await process_frame
	if hud.grow_badge_text() != "Grow  [K]":
		_fail("HUD grow badge did not rebuild after the rebind: %s" % hud.grow_badge_text())
	if not String(hud.hint_row_text("grow_mode_toggle")).begins_with("K "):
		_fail("key card did not rebuild after the rebind: %s" % hud.hint_row_text("grow_mode_toggle"))
	if hud.hint_row_count() != InputActions.hints().size():
		_fail("key card rows are %d, keyed actions are %d" % [
			hud.hint_row_count(), InputActions.hints().size()])

	sheet.set_open(false)
	sheet.queue_free()
	hud.queue_free()
	await process_frame


## The sheet's own capture path: press a supported key, refuse an unsupported
## one, and Escape cancels without changing anything.
func _check_capture_path() -> void:
	var sheet: Control = SettingsSheet.new()
	root.add_child(sheet)
	sheet.set_open(true)

	sheet.begin_rebind("hint_card_toggle")
	sheet.handle_input(_key(KEY_F5))
	if sheet.capturing() != "hint_card_toggle":
		_fail("an unsupported key ended the capture")
	if sheet.status_text() != SettingsSheet.MESSAGE_UNSUPPORTED:
		_fail("an unsupported key said: %s" % sheet.status_text())
	if InputActions.badge("hint_card_toggle") != "H":
		_fail("an unsupported key changed the binding: %s" % InputActions.badge("hint_card_toggle"))

	sheet.handle_input(_key(KEY_ESCAPE))
	if sheet.capturing() != "":
		_fail("Escape did not cancel the capture")
	if InputActions.badge("hint_card_toggle") != "H":
		_fail("Escape changed the binding")

	var close := InputEventAction.new()
	close.action = &"grow_cancel"
	close.pressed = true
	sheet.handle_input(close)
	if sheet.open:
		_fail("grow_cancel did not close the sheet")

	sheet.queue_free()


func _check_overrides() -> void:
	InputActions.reset_device()
	# Taking the key from a single-key action leaves it unbound; it must not fall
	# back to the config and end up on the same key as the action that took it.
	InputActions.rebind("grow_mode_toggle", "KeyM")
	var steal := InputActions.rebind("hint_card_toggle", "KeyM")
	if not Array(steal.get("taken_from", [])).has("grow_mode_toggle"):
		_fail("the steal was not reported")
	if not InputActions.badge("grow_mode_toggle").is_empty():
		_fail("grow kept the key it lost")
	if _owners_of("KeyM") != ["hint_card_toggle"]:
		_fail("KeyM is bound to %s" % str(_owners_of("KeyM")))

	if not ControlsStore.overrides("touch").is_empty():
		_fail("the touch device inherited desktop overrides")

	InputActions.reset_action("grow_mode_toggle")
	if InputActions.badge("grow_mode_toggle") != "G":
		_fail("reset did not restore the config's key")
	InputActions.reset_device()
	if not ControlsStore.overrides().is_empty():
		_fail("reset device left overrides behind")


## The port's keys are the browser's keys. Every keyed port action has to be a
## row in the browser's own table with the same keys, and no port action may
## declare a literal key — that is how the two tables could drift apart.
func _check_browser_parity() -> void:
	var browser := {}
	var bindings: Variant = Config.system("controls").get("bindings_desktop", [])
	if not bindings is Array:
		_fail("the controls config has no bindings_desktop")
		return
	for row: Variant in bindings:
		if row is Dictionary:
			browser[String(row.get("action", ""))] = row
	for action: String in InputActions.DEFINITIONS:
		var definition: Dictionary = InputActions.DEFINITIONS[action]
		var literal: Array = definition.get("keys", [])
		if not literal.is_empty():
			_fail("%s declares its own keys instead of taking the browser's" % action)
		if not browser.has(action):
			_fail("%s is not an action in the browser's controls table" % action)
			continue
		var expected: Array = []
		for key: Variant in browser[action].get("keys", []):
			expected.append(String(key))
		if InputActions.configured_keys(action) != expected:
			_fail("%s is %s here but %s in the browser" % [action, str(InputActions.configured_keys(action)), str(expected)])


func _check_sources() -> void:
	var owners := {}
	for action: String in InputActions.DEFINITIONS:
		for key: String in InputActions.configured_keys(action):
			if owners.has(key):
				_fail("%s is bound to both %s and %s" % [key, owners[key], action])
			owners[key] = action
	for path: String in GAMEPLAY:
		var text := FileAccess.get_file_as_string(path)
		if text.is_empty():
			_fail("cannot read %s" % path)
			continue
		if text.contains("event.keycode ==") or text.contains("KEY_ESCAPE ") or text.contains("KEY_G "):
			_fail("%s reads a raw key" % path)


func _key(code: int, pressed := true) -> InputEventKey:
	var event := InputEventKey.new()
	event.keycode = code
	event.pressed = pressed
	return event


func _has_key(action: String, code: int) -> bool:
	for event: InputEvent in InputMap.action_get_events(action):
		if event is InputEventKey and event.keycode == code:
			return true
	return false


func _owners_of(key_name: String) -> Array:
	var owners: Array = []
	var code := int(InputActions.KEYCODES.get(key_name, KEY_NONE))
	for action: String in InputActions.DEFINITIONS:
		if _has_key(action, code):
			owners.append(action)
	owners.sort()
	return owners


func _fail(message: String) -> void:
	_failures.append(message)
