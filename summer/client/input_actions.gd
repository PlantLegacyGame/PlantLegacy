extends RefCounted
## Named actions for the Summer client, built from the canonical controls config.
##
## The browser build's C01 rule is that gameplay never reads a raw key: it asks
## for a named action. This is the port's version of that layer. Every default
## key comes from `config/controls.json` through the config mirror, so a binding
## is data, and a player's rebinds are a per-device override map on top of it
## (`client/controls_store.gd`) — the config is never written.
##
## The port adds no binding of its own: every keyed action here is a browser
## action under its browser name, and its keys are read from that action's row in
## `config/controls.json`. The `camera_pan_*` actions pan the port's orbit camera;
## a plant with a motile mutation gene is the only body those keys also move, so
## a rooted player's movement keys change the view and not the plant.

const Config = preload("res://network/config.gd")
const ControlsStore = preload("res://client/controls_store.gd")

## Browser key names (the format `config/controls.json` uses) to Godot keycodes.
const KEYCODES := {
	"KeyA": KEY_A, "KeyB": KEY_B, "KeyC": KEY_C, "KeyD": KEY_D, "KeyE": KEY_E,
	"KeyF": KEY_F, "KeyG": KEY_G, "KeyH": KEY_H, "KeyI": KEY_I, "KeyJ": KEY_J,
	"KeyK": KEY_K, "KeyL": KEY_L, "KeyM": KEY_M, "KeyN": KEY_N, "KeyO": KEY_O,
	"KeyP": KEY_P, "KeyQ": KEY_Q, "KeyR": KEY_R, "KeyS": KEY_S, "KeyT": KEY_T,
	"KeyU": KEY_U, "KeyV": KEY_V, "KeyW": KEY_W, "KeyX": KEY_X, "KeyY": KEY_Y,
	"KeyZ": KEY_Z,
	"Digit0": KEY_0, "Digit1": KEY_1, "Digit2": KEY_2, "Digit3": KEY_3,
	"Digit4": KEY_4, "Digit5": KEY_5, "Digit6": KEY_6, "Digit7": KEY_7,
	"Digit8": KEY_8, "Digit9": KEY_9,
	"ArrowUp": KEY_UP, "ArrowDown": KEY_DOWN, "ArrowLeft": KEY_LEFT,
	"ArrowRight": KEY_RIGHT,
	"Space": KEY_SPACE, "Escape": KEY_ESCAPE, "Backquote": KEY_QUOTELEFT,
	"Tab": KEY_TAB, "Enter": KEY_ENTER, "Shift": KEY_SHIFT, "Control": KEY_CTRL,
}

## Short names for a key badge, so a HUD label never shows "KeyG".
const LABELS := {
	"KeyG": "G", "KeyH": "H", "KeyR": "R", "KeyE": "E", "KeyI": "I", "KeyO": "O",
	"Space": "Space", "Escape": "Esc", "Backquote": "`", "Tab": "Tab",
	"Enter": "Enter", "Shift": "Shift", "Control": "Ctrl",
	"ArrowUp": "Up", "ArrowDown": "Down", "ArrowLeft": "Left", "ArrowRight": "Right",
}

## Port action → the config action whose keys it takes. The two names are the
## same for every action: the browser's table is the port's table, so a key the
## browser owns is never claimed here for something else.
##
## There is no jump action. A player is a rooted plant (RULE_1), not a body that
## hops, and the browser has no jump verb either — its Space is
## `camera_recenter`.
const DEFINITIONS := {
	"camera_pan_forward": {
		"from": ["camera_pan_forward"],
		"hint": "Pan the camera away",
	},
	"camera_pan_backward": {
		"from": ["camera_pan_backward"],
		"hint": "Pan the camera toward you",
	},
	"camera_pan_left": {
		"from": ["camera_pan_left"],
		"hint": "Pan the camera left",
	},
	"camera_pan_right": {
		"from": ["camera_pan_right"],
		"hint": "Pan the camera right",
	},
	"grow_mode_toggle": {
		"from": ["grow_mode_toggle"],
		"hint": "Grow Mode: pick one of your plant's parts to grow",
	},
	"grow_cancel": {
		"from": ["grow_cancel"],
		"hint": "Cancel the aim, or leave Grow Mode",
	},
	"hint_card_toggle": {
		"from": ["hint_card_toggle"],
		"hint": "Show these keys",
	},
	"settings_toggle": {
		"from": ["settings_toggle"],
		"hint": "Open the settings sheet",
	},
	"camera_recenter": {
		"from": ["camera_recenter"],
		"hint": "Recenter the camera on your plant",
	},
}

static var _registered := false

## Bumped every time the InputMap is rebuilt. A view that draws a key badge
## compares this with the revision it last drew, so a rebind reaches the HUD
## without the two having to know about each other.
static var _revision := 0


## Register (or re-register) every action with its effective keys. Safe to call
## from any scene, and again after a rebind.
static func ensure() -> void:
	apply()


static func revision() -> int:
	return _revision


static func apply() -> void:
	_registered = true
	_revision += 1
	for action: String in DEFINITIONS:
		if not InputMap.has_action(action):
			InputMap.add_action(action)
		InputMap.action_erase_events(action)
		for key: String in effective_keys(action):
			var code := int(KEYCODES.get(key, KEY_NONE))
			if code == KEY_NONE:
				push_warning("controls: %s has an unknown key %s" % [action, key])
				continue
			var event := InputEventKey.new()
			event.keycode = code
			InputMap.action_add_event(action, event)


## The config's own keys for an action, before any player override.
static func configured_keys(action: String) -> Array:
	var definition: Dictionary = DEFINITIONS.get(action, {})
	var names: Array = []
	for source: String in definition.get("from", []):
		var row := _config_binding(source)
		for key: Variant in row.get("keys", []):
			names.append(String(key))
	for key: Variant in definition.get("keys", []):
		names.append(String(key))
	return names


## The keys the game is actually using: the player's override, else the config.
static func effective_keys(action: String) -> Array:
	var overrides := ControlsStore.overrides()
	if overrides.has(action):
		return overrides[action]
	return configured_keys(action)


## True when this device has changed the action away from the config.
static func is_rebound(action: String) -> bool:
	return ControlsStore.overrides().has(action)


## "G", "W / Up", or "" when the action has no key.
static func badge(action: String) -> String:
	var labels: Array = []
	for key: String in effective_keys(action):
		labels.append(key_label(key))
	return " / ".join(labels)


static func key_label(key: String) -> String:
	if LABELS.has(key):
		return String(LABELS[key])
	if key.begins_with("Key"):
		return key.substr(3)
	if key.begins_with("Digit"):
		return key.substr(5)
	return key


## The mouse binding the config gives a config action, e.g. "right_click".
static func mouse_binding(config_action: String) -> String:
	return String(_config_binding(config_action).get("mouse", ""))


## Bind `key` to `action` for this device. One key, one action: the key is taken
## from whichever action held it, and both changes are stored as overrides, so
## the config stays the untouched default table.
static func rebind(action: String, key: String) -> Dictionary:
	if not DEFINITIONS.has(action):
		return {"ok": false, "error": "unknown action"}
	if not KEYCODES.has(key):
		return {"ok": false, "error": "that key is not supported yet"}
	var taken: Array = []
	for other: String in DEFINITIONS:
		if other == action:
			continue
		var keys := effective_keys(other)
		if not keys.has(key):
			continue
		taken.append(other)
		var trimmed: Array = []
		for value: Variant in keys:
			if String(value) != key:
				trimmed.append(String(value))
		# An action that loses its only key becomes unbound, which is stored as
		# an explicit empty override — falling back to the config would hand it
		# the same key back and leave two actions on one key.
		ControlsStore.set_keys(other, trimmed)
	ControlsStore.set_keys(action, [key])
	apply()
	return {"ok": true, "error": "", "taken_from": taken}


static func reset_action(action: String) -> void:
	ControlsStore.clear_action(action)
	apply()


static func reset_device() -> void:
	ControlsStore.clear_device()
	apply()


static func is_active(action: StringName) -> bool:
	return InputMap.has_action(action) and Input.is_action_pressed(action)


static func just_pressed(action: StringName) -> bool:
	return InputMap.has_action(action) and Input.is_action_just_pressed(action)


## A two-axis vector in the browser's pan convention: +x right, +y back.
static func movement() -> Vector2:
	if not InputMap.has_action(&"camera_pan_left"):
		return Vector2.ZERO
	return Input.get_vector(
		&"camera_pan_left", &"camera_pan_right",
		&"camera_pan_forward", &"camera_pan_backward"
	)


## What an action does, in the words that are true for this body right now. A
## motile crown's movement keys move it; a rooted plant's keys pan the camera.
static func hint_text(action: String, motile: bool = false) -> String:
	var text := String(DEFINITIONS.get(action, {}).get("hint", ""))
	if motile and action.begins_with("camera_pan_"):
		text = text.replace("Pan the camera", "Move")
	return text


## The hint card's rows: every action, its keys, and what it does.
static func hints(motile: bool = false) -> Array:
	var rows: Array = []
	for action: String in DEFINITIONS:
		var definition: Dictionary = DEFINITIONS[action]
		var keys := badge(action)
		if keys.is_empty():
			continue
		rows.append({
			"action": action,
			"keys": keys,
			"hint": hint_text(action, motile),
		})
	return rows


## The settings sheet's rows, one per reboundable action.
static func rows(motile: bool = false) -> Array:
	var overrides := ControlsStore.overrides()
	var rows: Array = []
	for action: String in DEFINITIONS:
		var rebound := overrides.has(action)
		rows.append({
			"action": action,
			"hint": hint_text(action, motile),
			"keys": badge(action),
			"default_keys": configured_keys(action),
			"rebound": rebound,
		})
	return rows


static func _config_binding(config_action: String) -> Dictionary:
	var controls := Config.system("controls")
	var bindings: Variant = controls.get("bindings_desktop", [])
	if not bindings is Array:
		return {}
	for row: Variant in bindings:
		if row is Dictionary and String(row.get("action", "")) == config_action:
			return row
	return {}
