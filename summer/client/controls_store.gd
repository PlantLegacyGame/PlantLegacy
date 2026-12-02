extends RefCounted
## Per-device key overrides on top of `config/controls.json`.
##
## The config stays the source of truth for defaults. This store records only
## what a player changed, per device, in `user://controls_overrides.json`, which
## is the port's version of the browser's `plantlegacy.controls.v1` localStorage
## map. A later config fix therefore still reaches a player for every action they
## did not rebind themselves.

const SCHEMA := "plant_legacy.controls.v1"
const DEVICE_DESKTOP := "desktop"
const DEVICE_TOUCH := "touch"
const DEFAULT_PATH := "user://controls_overrides.json"

static var _document: Dictionary = {}
static var _loaded := false


## The device this run is on. Touch has fixed gestures, so it never rebinds.
static func current_device() -> String:
	return DEVICE_TOUCH if OS.has_feature("mobile") else DEVICE_DESKTOP


static func can_rebind() -> bool:
	return current_device() == DEVICE_DESKTOP


## `PL_CONTROLS_PATH` exists so a headless test never writes a real profile.
static func file_path() -> String:
	var override := OS.get_environment("PL_CONTROLS_PATH")
	return override if not override.is_empty() else DEFAULT_PATH


## `{ action: [key names] }` for one device; empty when nothing was rebound.
static func overrides(device: String = "") -> Dictionary:
	_load()
	var key := device if not device.is_empty() else current_device()
	var devices: Variant = _document.get("devices", {})
	if not devices is Dictionary:
		return {}
	var table: Variant = devices.get(key, {})
	return table.duplicate(true) if table is Dictionary else {}


## Replace one action's keys for a device and persist. An empty list is stored
## on purpose: it means "this player left the action unbound", which is what
## happens when a key is taken from a single-key action. Only `clear_action`
## drops the override and returns the action to the config's default.
static func set_keys(action: String, keys: Array, device: String = "") -> void:
	_load()
	var key := device if not device.is_empty() else current_device()
	if not _document.has("devices") or not _document.devices is Dictionary:
		_document["devices"] = {}
	var devices: Dictionary = _document["devices"]
	if not devices.has(key) or not devices[key] is Dictionary:
		devices[key] = {}
	var table: Dictionary = devices[key]
	var clean: Array = []
	for value: Variant in keys:
		clean.append(String(value))
	table[action] = clean
	_save()


static func clear_action(action: String, device: String = "") -> void:
	_load()
	var key := device if not device.is_empty() else current_device()
	var devices: Variant = _document.get("devices", {})
	if not devices is Dictionary or not devices.has(key):
		return
	var table: Variant = devices[key]
	if not table is Dictionary:
		return
	table.erase(action)
	if table.is_empty():
		devices.erase(key)
	_save()


## Drop every override for a device, which returns it to the config's table.
static func clear_device(device: String = "") -> void:
	_load()
	var key := device if not device.is_empty() else current_device()
	var devices: Variant = _document.get("devices", {})
	if devices is Dictionary and devices.has(key):
		devices.erase(key)
		_save()


## What a device looks like on disk right now, for the settings sheet's caption.
static func device_summary(device: String = "") -> String:
	var table := overrides(device)
	if table.is_empty():
		return "using the config's keys"
	return "%d rebound on this device" % table.size()


static func reset_cache() -> void:
	_document = {}
	_loaded = false


static func _load() -> void:
	if _loaded:
		return
	_loaded = true
	_document = {"schema": SCHEMA, "devices": {}}
	if not FileAccess.file_exists(file_path()):
		return
	var text := FileAccess.get_file_as_string(file_path())
	var parsed: Variant = JSON.parse_string(text)
	if not parsed is Dictionary:
		push_warning("controls: %s is not a JSON object; ignoring it" % file_path())
		return
	if String(parsed.get("schema", "")) != SCHEMA:
		push_warning("controls: %s has schema %s; ignoring it" % [file_path(), parsed.get("schema", "")])
		return
	var devices: Variant = parsed.get("devices", {})
	if not devices is Dictionary:
		return
	for device: Variant in devices:
		var table: Variant = devices[device]
		if not table is Dictionary:
			continue
		var clean := {}
		for action: Variant in table:
			var keys: Variant = table[action]
			if not keys is Array:
				continue
			var names: Array = []
			for value: Variant in keys:
				names.append(String(value))
			clean[String(action)] = names
		if not clean.is_empty():
			_document["devices"][String(device)] = clean


static func _save() -> void:
	var file := FileAccess.open(file_path(), FileAccess.WRITE)
	if file == null:
		push_error("controls: cannot write %s" % file_path())
		return
	file.store_string("%s\n" % JSON.stringify(_document, "  "))
	file.close()
