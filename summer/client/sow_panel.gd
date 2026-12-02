extends Control
## The sowing choice before a player enters the grove. Four cards from
## `config/archetypes.json`; the authority validates the chosen id again when it
## creates the plant. This is a decision, not a class select: every card is a
## temperament, and no card is marked as recommended.

signal sown(seed_id: String)

const Archetypes = preload("res://network/archetypes.gd")
const UiTheme = preload("res://client/ui_theme.gd")

var _choice := ""


func _ready() -> void:
	name = "SowPanel"
	theme = UiTheme.build()
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	z_index = 60
	process_mode = Node.PROCESS_MODE_ALWAYS

	var shade := ColorRect.new()
	shade.color = Color(0.035, 0.045, 0.03, 0.86)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(shade)

	var centre := CenterContainer.new()
	centre.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(centre)

	var panel := PanelContainer.new()
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.075, 0.09, 0.06, 0.97)
	style.corner_radius_top_left = 8
	style.corner_radius_top_right = 8
	style.corner_radius_bottom_left = 8
	style.corner_radius_bottom_right = 8
	style.content_margin_left = 28
	style.content_margin_right = 28
	style.content_margin_top = 24
	style.content_margin_bottom = 24
	panel.add_theme_stylebox_override("panel", style)
	panel.custom_minimum_size = Vector2(600.0, 0.0)
	centre.add_child(panel)

	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 12)
	panel.add_child(column)

	var title := Label.new()
	title.text = "Sow a seed"
	title.add_theme_font_size_override("font_size", 28)
	title.add_theme_color_override("font_color", Color(0.93, 0.90, 0.81))
	column.add_child(title)

	var note := Label.new()
	note.text = "Choose the body you will grow. It is planted where you enter the grove."
	note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	note.add_theme_font_size_override("font_size", 14)
	note.add_theme_color_override("font_color", Color(0.76, 0.79, 0.69))
	column.add_child(note)

	var first: Button = null
	for raw: Variant in Archetypes.definitions():
		if not raw is Dictionary:
			continue
		var seed_def: Dictionary = raw
		var seed_id := String(seed_def.get("id", ""))
		if seed_id.is_empty():
			continue
		var button := Button.new()
		button.text = "%s\n%s" % [String(seed_def.get("name", seed_id)), String(seed_def.get("description", ""))]
		button.alignment = HORIZONTAL_ALIGNMENT_LEFT
		button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		button.custom_minimum_size = Vector2(540.0, 76.0)
		button.add_theme_font_size_override("font_size", 16)
		button.add_theme_color_override("font_color", Color.from_string(String(seed_def.get("color", "#cfc8b2")), Color(0.82, 0.78, 0.70)))
		button.pressed.connect(_on_seed_pressed.bind(seed_id))
		column.add_child(button)
		if first == null:
			first = button
	if first != null:
		first.grab_focus()


## The main scene awaits this once its network is ready. Returning an empty
## string means the panel was freed before a choice, which the caller treats as
## a cancelled run rather than inventing a seed.
func choose() -> String:
	if not _choice.is_empty():
		return _choice
	visible = true
	_choice = await sown
	return _choice


func _on_seed_pressed(seed_id: String) -> void:
	_choice = seed_id
	visible = false
	sown.emit(seed_id)
