extends Control
## The local M1 HUD. It is deliberately plain: body state top-left, one Grow
## action bottom-centre, the authority's growth options on the right. Every
## number is from a state document; this file never decrements a resource or
## decides that a growth is legal.

signal grow_mode_changed(active: bool)

const Archetypes = preload("res://network/archetypes.gd")
const InputActions = preload("res://client/input_actions.gd")
const Growth = preload("res://network/growth.gd")
const Genes = preload("res://network/genes.gd")
const Palette = preload("res://client/palette.gd")
const UiTheme = preload("res://client/ui_theme.gd")

var INK := Palette.role("paper")
var MUTED := Palette.role("ink_dim")
var PANEL := Palette.token("panel")
var SPROUT := Palette.role("accent_life")
var HAZARD := Palette.role("accent_hazard")

var grow_mode := false
var aiming := false
var hints_visible := false
var aim_preview_text := ""
var selected_parent := ""
var selected_type := ""

var _status_name: Label
var _status_body: Label
var _status_resources: Label
var _status_place: Label
var _status_gene: Label
var _mode_label: Label
var _grow_button: Button
var _message: Label
var _aim_label: Label
var _options_panel: PanelContainer
var _options_title: Label
var _options_list: VBoxContainer
var _hints_button: Button
var _hints_panel: PanelContainer
var _hints_list: VBoxContainer
var _message_until := 0.0
var _bindings_revision := -1
var _hint_rows := {}   # action -> its key-card label
var _touch_hint: Label
var _motile := false
var _status_arch := ""
var _status_stage := 0


func _ready() -> void:
	name = "GameHud"
	theme = UiTheme.build()
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	z_index = 50
	process_mode = Node.PROCESS_MODE_ALWAYS
	_build_status()
	_build_action_bar()
	_build_options()
	_build_hints()
	set_grow_mode(false)


func _process(_delta: float) -> void:
	# A rebind in the settings sheet changes the InputMap, not this HUD; the
	# revision is how the badges and the key card learn about it.
	if InputActions.revision() != _bindings_revision:
		refresh_bindings()
	if _message_until > 0.0 and Time.get_ticks_msec() / 1000.0 >= _message_until:
		_message_until = 0.0
		_message.text = ""


## Re-read every key this HUD shows from the action table. Cheap, and it is the
## only place the badge text and the key card are written.
func refresh_bindings() -> void:
	_bindings_revision = InputActions.revision()
	if _grow_button != null:
		_grow_button.text = _badge_text("Grow", "grow_mode_toggle", "G")
	if _hints_button != null:
		_hints_button.text = _badge_text("Hints", "hint_card_toggle", "H")
	_rebuild_hint_rows()


func _build_status() -> void:
	var panel := PanelContainer.new()
	panel.position = Vector2(18.0, 18.0)
	panel.custom_minimum_size = Vector2(360.0, 0.0)
	panel.add_theme_stylebox_override("panel", _panel_style())
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(panel)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 2)
	panel.add_child(column)
	_status_name = _label(18, INK)
	_status_body = _label(14, INK)
	_status_resources = _label(12, MUTED)
	_status_place = _label(12, MUTED)
	_status_gene = _label(11, MUTED)
	column.add_child(_status_name)
	column.add_child(_status_body)
	column.add_child(_status_resources)
	column.add_child(_status_place)
	column.add_child(_status_gene)
	_status_name.text = "Not planted"
	_status_body.text = "Choose a seed."
	_status_resources.text = ""
	_status_place.text = ""
	_status_gene.text = "Rooted · no mutation genes"


func _build_action_bar() -> void:
	var bar := HBoxContainer.new()
	bar.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	bar.grow_horizontal = Control.GROW_DIRECTION_BOTH
	bar.grow_vertical = Control.GROW_DIRECTION_BEGIN
	bar.position = Vector2(-150.0, -58.0)
	bar.custom_minimum_size = Vector2(300.0, 40.0)
	bar.alignment = BoxContainer.ALIGNMENT_CENTER
	bar.add_theme_constant_override("separation", 12)
	add_child(bar)

	_grow_button = Button.new()
	_grow_button.text = _badge_text("Grow", "grow_mode_toggle", "G")
	_grow_button.toggle_mode = true
	_grow_button.custom_minimum_size = Vector2(112.0, 40.0)
	_grow_button.focus_mode = Control.FOCUS_NONE
	_grow_button.pressed.connect(toggle_grow_mode)
	bar.add_child(_grow_button)

	_hints_button = Button.new()
	_hints_button.text = _badge_text("Hints", "hint_card_toggle", "H")
	_hints_button.custom_minimum_size = Vector2(104.0, 40.0)
	_hints_button.focus_mode = Control.FOCUS_NONE
	_hints_button.pressed.connect(toggle_hints)
	bar.add_child(_hints_button)

	# The mode chip sits above the bar, not in it: putting it in the HBox made
	# the Grow button jump sideways whenever the mode was toggled.
	_mode_label = _label(13, SPROUT)
	_mode_label.text = ""
	_mode_label.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	# Explicit offsets, stacked clear of the bar: setting `position` after an
	# anchor preset left the chip inside the bar and behind Hints.
	_mode_label.offset_left = -360.0
	_mode_label.offset_right = 360.0
	_mode_label.offset_top = -174.0
	_mode_label.offset_bottom = -152.0
	_mode_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_mode_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_mode_label)

	_message = _label(14, INK)
	_message.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	_message.offset_left = -360.0
	_message.offset_right = 360.0
	_message.offset_top = -124.0
	_message.offset_bottom = -102.0
	_message.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_message.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_message)

	_aim_label = _label(14, INK)
	_aim_label.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	_aim_label.offset_left = -360.0
	_aim_label.offset_right = 360.0
	_aim_label.offset_top = -150.0
	_aim_label.offset_bottom = -126.0
	_aim_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_aim_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_aim_label.text = ""
	add_child(_aim_label)


func _build_options() -> void:
	_options_panel = PanelContainer.new()
	_options_panel.set_anchors_and_offsets_preset(Control.PRESET_CENTER_RIGHT)
	_options_panel.position = Vector2(-392.0, -180.0)
	_options_panel.custom_minimum_size = Vector2(360.0, 0.0)
	_options_panel.add_theme_stylebox_override("panel", _panel_style())
	_options_panel.visible = false
	add_child(_options_panel)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 8)
	_options_panel.add_child(column)
	_options_title = _label(18, INK)
	column.add_child(_options_title)
	_options_list = VBoxContainer.new()
	_options_list.add_theme_constant_override("separation", 6)
	column.add_child(_options_list)


## A button label whose key comes from config/controls.json, so the bar and the
## input path cannot disagree about which key grows.
func _badge_text(title: String, action: String, fallback: String) -> String:
	var badge := InputActions.badge(action)
	return "%s  [%s]" % [title, badge if not badge.is_empty() else fallback]


func _build_hints() -> void:
	_hints_panel = PanelContainer.new()
	_hints_panel.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	_hints_panel.position = Vector2(-224.0, -150.0)
	_hints_panel.custom_minimum_size = Vector2(448.0, 0.0)
	_hints_panel.add_theme_stylebox_override("panel", _panel_style())
	_hints_panel.visible = false
	add_child(_hints_panel)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 6)
	_hints_panel.add_child(column)
	var title := _label(18, INK)
	title.text = "Keys"
	column.add_child(title)
	_hints_list = VBoxContainer.new()
	_hints_list.add_theme_constant_override("separation", 4)
	column.add_child(_hints_list)
	_touch_hint = _label(12, MUTED)
	_touch_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	column.add_child(_touch_hint)
	_update_touch_hint()
	_rebuild_hint_rows()


func _rebuild_hint_rows() -> void:
	if _hints_list == null:
		return
	for child in _hints_list.get_children():
		_hints_list.remove_child(child)
		child.queue_free()
	_hint_rows.clear()
	for row: Variant in InputActions.hints(_motile):
		var line := _label(14, INK)
		line.text = "%-14s %s" % [String(row.get("keys", "")), String(row.get("hint", ""))]
		_hints_list.add_child(line)
		_hint_rows[String(row.get("action", ""))] = line


## How many rows the key card actually built, for the capture probe and the
## live-rebuild test.
func hint_row_count() -> int:
	return _hints_list.get_child_count() if _hints_list != null else 0


## One action's row text, so a test asks by action instead of guessing which row
## is which from the words in it.
func hint_row_text(action: String) -> String:
	var row: Variant = _hint_rows.get(action)
	return row.text if row is Label else ""


func toggle_hints(force: Variant = null) -> void:
	var target: bool = (not hints_visible) if force == null else bool(force)
	hints_visible = target
	_hints_panel.visible = target


func _panel_style() -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = Color(PANEL.r, PANEL.g, PANEL.b, 0.92)
	style.corner_radius_top_left = 6
	style.corner_radius_top_right = 6
	style.corner_radius_bottom_left = 6
	style.corner_radius_bottom_right = 6
	style.content_margin_left = 12
	style.content_margin_right = 12
	style.content_margin_top = 9
	style.content_margin_bottom = 9
	return style


func _label(size: int, colour: Color) -> Label:
	var label := Label.new()
	label.add_theme_font_size_override("font_size", size)
	label.add_theme_color_override("font_color", colour)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


## The mutation genome line. Until mutations are rolled by the server this is
## the dev grant (`PL_GENE`), but it is the same read the movement gate uses.
func set_genome(genome: Array[String]) -> void:
	if _status_gene == null:
		return
	_motile = Genes.can_locomote(genome)
	_update_status_name()
	_status_gene.text = "Movement: %s" % Genes.describe(genome)
	_status_gene.add_theme_color_override("font_color", SPROUT if _motile else MUTED)
	_rebuild_hint_rows()
	_update_touch_hint()


## The state word follows the same genome the movement gate uses; a plant that
## mutates mid-session must not keep reading "Rooted" above a moving body.
func _update_status_name() -> void:
	if _status_name == null or _status_arch.is_empty():
		return
	var state := "Seed" if _status_stage <= 1 else ("Motile" if _motile else "Rooted")
	_status_name.text = "%s · %s" % [_status_arch, state]


func _update_touch_hint() -> void:
	if _touch_hint == null:
		return
	_touch_hint.text = "Touch: left thumb %s, Grow disables the stick." % ("moves" if _motile else "pans")


func set_garden(document: Dictionary) -> void:
	if document.is_empty():
		return
	var arch := Archetypes.resolve(String(document.get("arch", "")))
	var name := String(arch.get("name", document.get("arch", "")))
	var stage := int(document.get("nodes", 0))
	_status_arch = name
	_status_stage = stage
	var biomass := float(document.get("biomass", 0.0))
	var health := clampf(float(document.get("health", 1.0)), 0.0, 1.0)
	_update_status_name()
	_status_body.text = "Biomass %.1f · Nodes %d · Health %d%%" % [biomass, stage, int(round(health * 100.0))]
	_status_resources.text = "Energy %.0f / %.0f · Water %.1f / %.1f · Minerals %.1f / %.1f" % [
		float(document.get("energy", 0.0)),
		float(document.get("energy_cap", 0.0)),
		float(document.get("water", 0.0)),
		float(document.get("water_cap", 0.0)),
		float(document.get("minerals", 0.0)),
		float(document.get("mineral_cap", 0.0)),
	]
	_status_place.text = "Stage %d · %.2f m" % [int(document.get("stage", 0)) + 1, float(document.get("height", 0.0))]


func toggle_grow_mode() -> void:
	set_grow_mode(not grow_mode)


func set_grow_mode(active: bool) -> void:
	var changed := grow_mode != active
	grow_mode = active
	_grow_button.set_pressed_no_signal(active)
	_mode_label.text = "GROW MODE · choose one of your parts" if active else ""
	if not active:
		cancel_aim()
		_options_panel.visible = false
	if changed:
		grow_mode_changed.emit(active)


## Show the authority's option arrays. Each entry is
## [type, ok, energy, biomass, seconds, reason].
func show_options(document: Dictionary) -> void:
	for child in _options_list.get_children():
		child.queue_free()
	selected_parent = String(document.get("p", ""))
	_options_title.text = "Growth at %s" % _part_name(selected_parent)
	var options: Variant = document.get("o", [])
	var any := false
	if options is Array:
		for raw: Variant in options:
			if not raw is Array or raw.size() < 3:
				continue
			any = true
			var node_type := String(raw[0])
			var ok := bool(int(raw[1]))
			var row := VBoxContainer.new()
			row.add_theme_constant_override("separation", 0)
			var button := Button.new()
			button.alignment = HORIZONTAL_ALIGNMENT_LEFT
			button.custom_minimum_size = Vector2(336.0, 36.0)
			button.disabled = not ok
			button.add_theme_font_size_override("font_size", 14)
			if ok and raw.size() >= 5:
				button.text = "%s  ·  %d energy  ·  +%.1f biomass  ·  %d s" % [
					_part_name(node_type), int(round(float(raw[2]))), float(raw[3]), int(round(float(raw[4]))),
				]
			else:
				button.text = "%s  ·  %s" % [_part_name(node_type), _reason_name(String(raw[2]))]
			button.pressed.connect(_on_option_pressed.bind(node_type))
			# The gene sector is visible on the card, not only after a refused
			# aim: the player can see which way this organ is allowed to go.
			var sector := _label(11, HAZARD if not ok else MUTED)
			sector.text = "Gene sector · %s" % Growth.sector_hint(node_type)
			row.add_child(button)
			row.add_child(sector)
			_options_list.add_child(row)
	if not any:
		var empty := _label(14, MUTED)
		empty.text = "No growth is available from this part."
		empty.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		_options_list.add_child(empty)
	set_grow_mode(true)
	_options_panel.visible = true


func _on_option_pressed(node_type: String) -> void:
	selected_type = node_type
	aiming = true
	_options_panel.visible = false
	_aim_label.text = "Aiming %s · %s · drag, then release · Esc cancels" % [
		_part_name(node_type), Growth.sector_hint(node_type)]


func cancel_aim() -> void:
	aiming = false
	selected_parent = ""
	selected_type = ""
	aim_preview_text = ""
	_aim_label.text = ""


## The live aim readout while the pointer is down. It carries no authority:
## the commit is still the client's send and the server's decision.
func set_aim_preview(text: String) -> void:
	if not aiming:
		return
	aim_preview_text = text
	_aim_label.text = text


## The action bar's Grow label, badge included; the capture probe quotes it so a
## screenshot check can assert the key came from config/controls.json.
func grow_badge_text() -> String:
	return _grow_button.text if _grow_button != null else ""


func cancel_all() -> void:
	cancel_aim()
	set_grow_mode(false)


func show_message(text: String, seconds: float = 4.0) -> void:
	_message.text = text
	_message_until = Time.get_ticks_msec() / 1000.0 + maxf(seconds, 0.1)


func _reason_name(code: String) -> String:
	match code:
		"energy":
			return "not enough energy"
		"water":
			return "not enough water"
		"minerals":
			return "not enough minerals"
		"nutrients":
			return "not enough nutrients"
		"health":
			return "too damaged"
		"recovering":
			return "still recovering"
		"seed_reserve":
			return "keep the seed reserve"
		"refused":
			return "not available"
		"max_cotyledons":
			return "the crown is full"
		"need_radicle":
			return "grow a radicle first"
		"need_seedling":
			return "finish the seedling first"
		"crown_only":
			return "only the crown can shoot"
		"unavailable":
			return "not available from this part"
		"layer":
			return "that crosses the soil line"
		"direction_y":
			return "aim farther above or below"
		"direction_horizontal":
			return "aim more to the side"
		"bad_aim":
			return "aim somewhere else"
		"too_far":
			return "too far from the base"
	return code.replace("_", " ")


func _part_name(part: String) -> String:
	var words := part.replace("_", " ").capitalize()
	return words if not words.is_empty() else "part"
