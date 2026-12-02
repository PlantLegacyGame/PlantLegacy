extends Control
## Settings → Controls: per-device rebinding on top of the input action table.
##
## The config's keys are the defaults; a change made here is stored as an
## override for this device only (`client/controls_store.gd`), so the same
## profile opened on another device keeps that device's own layout. Touch has
## fixed gestures and says so instead of offering rows that cannot change.

## `visibility_changed` is already a Control signal, so this one is named after
## the sheet rather than the node.
signal sheet_visibility_changed(is_open: bool)

const InputActions = preload("res://client/input_actions.gd")
const ControlsStore = preload("res://client/controls_store.gd")
const UiTheme = preload("res://client/ui_theme.gd")

const INK := Color(0.94, 0.91, 0.82)
const MUTED := Color(0.72, 0.76, 0.66)
## Opaque on purpose: the HUD's aim readout sits under the sheet and must not
## read through the rows.
const PANEL := Color(0.055, 0.07, 0.05, 1.0)
const SPROUT := Color(0.48, 0.72, 0.35)
const WARN := Color(0.86, 0.62, 0.42)
const MESSAGE_UNSUPPORTED := "That key is not supported yet; try another."

var open := false
var motile := false
var _capturing := ""
var _panel: PanelContainer
var _device_label: Label
var _status: Label
var _list: VBoxContainer
var _reset_device: Button
var _keycodes := {}


func _ready() -> void:
	name = "SettingsSheet"
	theme = UiTheme.build()
	process_mode = Node.PROCESS_MODE_ALWAYS
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	z_index = 70
	visible = false
	_keycodes = _reverse_keycodes()
	_build()
	refresh()


func toggle() -> void:
	set_open(not open)


func set_open(value: bool) -> void:
	if open == value:
		return
	open = value
	visible = value
	_capturing = ""
	if value:
		refresh()
	sheet_visibility_changed.emit(value)


## The sheet's copy follows the body: a motile crown's keys move it, a rooted
## plant's keys pan the camera.
func set_motile(value: bool) -> void:
	if motile == value:
		return
	motile = value
	if _list != null:
		refresh()


func _build() -> void:
	var dim := ColorRect.new()
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.0, 0.0, 0.0, 0.45)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(dim)

	_panel = PanelContainer.new()
	_panel.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	_panel.position = Vector2(-290.0, -286.0)
	_panel.custom_minimum_size = Vector2(580.0, 572.0)
	_panel.add_theme_stylebox_override("panel", _panel_style())
	add_child(_panel)

	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 10)
	_panel.add_child(column)

	var title := _label(20, INK)
	title.text = "Settings · Controls"
	column.add_child(title)

	_device_label = _label(13, MUTED)
	_device_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	column.add_child(_device_label)

	var scroll := ScrollContainer.new()
	scroll.custom_minimum_size = Vector2(556.0, 404.0)
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	column.add_child(scroll)

	_list = VBoxContainer.new()
	_list.add_theme_constant_override("separation", 4)
	_list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(_list)

	var footer := HBoxContainer.new()
	footer.add_theme_constant_override("separation", 12)
	column.add_child(footer)

	_reset_device = Button.new()
	_reset_device.text = "Reset this device"
	_reset_device.focus_mode = Control.FOCUS_NONE
	_reset_device.pressed.connect(_on_reset_device)
	footer.add_child(_reset_device)

	_status = _label(13, MUTED)
	_status.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	footer.add_child(_status)

	var close := Button.new()
	close.text = "Close  [%s]" % _close_badge()
	close.focus_mode = Control.FOCUS_NONE
	close.pressed.connect(func() -> void: set_open(false))
	footer.add_child(close)


func refresh() -> void:
	if _list == null:
		return
	for child in _list.get_children():
		_list.remove_child(child)
		child.queue_free()
	var device := ControlsStore.current_device()
	if ControlsStore.can_rebind():
		_device_label.text = "%s · %s. The keys in config/controls.json stay the defaults." % [
			device.capitalize(), ControlsStore.device_summary(),
		]
	else:
		_device_label.text = "Touch · gestures are fixed (one-finger walk); only desktop keys can be rebound."
	_reset_device.disabled = not ControlsStore.can_rebind() or ControlsStore.overrides().is_empty()
	for row: Variant in InputActions.rows(motile):
		_list.add_child(_row(row))
	_set_status("")


## How many action rows the sheet built, for the capture probe.
func row_count() -> int:
	return _list.get_child_count() if _list != null else 0


func _row(row: Variant) -> Control:
	var action := String(row.get("action", ""))
	var keys := String(row.get("keys", ""))
	var rebound := bool(row.get("rebound", false))
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 8)

	var text := VBoxContainer.new()
	text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	line.add_child(text)
	var hint := _label(14, INK)
	hint.text = String(row.get("hint", action))
	text.add_child(hint)
	var key_label := _label(12, WARN if keys.is_empty() else (SPROUT if rebound else MUTED))
	key_label.text = "unbound" if keys.is_empty() else keys
	text.add_child(key_label)

	var rebind := Button.new()
	rebind.text = "Press a key…" if _capturing == action else "Rebind"
	rebind.custom_minimum_size = Vector2(120.0, 34.0)
	rebind.focus_mode = Control.FOCUS_NONE
	rebind.disabled = not ControlsStore.can_rebind()
	rebind.pressed.connect(begin_rebind.bind(action))
	line.add_child(rebind)

	var reset := Button.new()
	reset.text = "Reset"
	reset.custom_minimum_size = Vector2(74.0, 34.0)
	reset.focus_mode = Control.FOCUS_NONE
	reset.disabled = not rebound
	reset.pressed.connect(_on_reset.bind(action))
	line.add_child(reset)
	return line


func begin_rebind(action: String) -> void:
	if not ControlsStore.can_rebind():
		return
	_capturing = action
	_set_status("Press the key you want for %s · Esc cancels" % action.replace("_", " "))
	refresh()


func _on_reset(action: String) -> void:
	InputActions.reset_action(action)
	refresh()


func _on_reset_device() -> void:
	InputActions.reset_device()
	refresh()


func _input(event: InputEvent) -> void:
	if handle_input(event):
		get_viewport().set_input_as_handled()


## The sheet's own input, without the viewport bookkeeping, so the key-capture
## path (press, unsupported key, Escape cancel) can be driven headlessly.
## Returns true when the sheet consumed the event.
func handle_input(event: InputEvent) -> bool:
	if not open:
		return false
	if _capturing.is_empty():
		if event.is_action_pressed(&"settings_toggle") or event.is_action_pressed(&"grow_cancel"):
			set_open(false)
			return true
		return false
	if not (event is InputEventKey and event.pressed and not event.echo):
		return false
	# Escape is read raw here and only here: while a binding is being captured
	# the escape key must cancel, whatever the table says.
	if event.keycode == KEY_ESCAPE:
		_capturing = ""
		_set_status("")
		refresh()
		return true
	var key := String(_keycodes.get(event.keycode, ""))
	if key.is_empty():
		_set_status(MESSAGE_UNSUPPORTED)
		return true
	var result := InputActions.rebind(_capturing, key)
	if not bool(result.get("ok", false)):
		_set_status("Could not bind that key: %s" % result.get("error", ""))
		return true
	var taken: Array = result.get("taken_from", [])
	var name := _capturing
	_capturing = ""
	refresh()
	if taken.is_empty():
		_set_status("%s is now %s" % [name.replace("_", " "), InputActions.key_label(key)])
	else:
		_set_status("%s is now %s · %s lost that key" % [
			name.replace("_", " "), InputActions.key_label(key),
			", ".join(taken).replace("_", " "),
		])
	return true


func status_text() -> String:
	return _status.text if _status != null else ""


func capturing() -> String:
	return _capturing


func _set_status(text: String) -> void:
	if _status != null:
		_status.text = text


func _close_badge() -> String:
	var badge := InputActions.badge("settings_toggle")
	return badge if not badge.is_empty() else "O"


func _reverse_keycodes() -> Dictionary:
	var table := {}
	for name: String in InputActions.KEYCODES:
		var code := int(InputActions.KEYCODES[name])
		if not table.has(code):
			table[code] = name
	return table


func _panel_style() -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = PANEL
	style.corner_radius_top_left = 8
	style.corner_radius_top_right = 8
	style.corner_radius_bottom_left = 8
	style.corner_radius_bottom_right = 8
	style.content_margin_left = 16
	style.content_margin_right = 16
	style.content_margin_top = 14
	style.content_margin_bottom = 14
	return style


func _label(size: int, colour: Color) -> Label:
	var label := Label.new()
	label.add_theme_font_size_override("font_size", size)
	label.add_theme_color_override("font_color", colour)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label
