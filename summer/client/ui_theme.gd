extends RefCounted
## The Summer HUD's theme, built from the browser's design tokens.
##
## The browser's UI inventory names three styling systems and one palette. This
## is the single seam the port uses instead: a Godot `Theme` whose colours are
## `ui.json` tokens resolved through `palette.json` (never literals), with
## readable type sizes and the same warm-dark panel the browser uses. Applying
## it to a Control themes every Button, Label and PanelContainer below it.

const Config = preload("res://network/config.gd")
const Palette = preload("res://client/palette.gd")


static func build() -> Theme:
	var theme := Theme.new()
	var paper := Palette.role("paper")
	var muted := Palette.role("ink_dim")
	var accent := Palette.role("accent_life")
	var sprout := Palette.role("accent_sprout")
	theme.default_font_size = Config.integer("ui", "hud_font_secondary_px", 14)
	theme.set_color("font_color", "Label", paper)
	theme.set_color("font_color", "Button", paper)
	theme.set_color("font_hover_color", "Button", Color.WHITE)
	theme.set_color("font_pressed_color", "Button", Color.WHITE)
	theme.set_color("font_disabled_color", "Button", muted)
	theme.set_color("font_color", "RichTextLabel", paper)
	theme.set_stylebox("normal", "Button", _button_style(Palette.role("ui_panel"), accent))
	theme.set_stylebox("hover", "Button", _button_style(Palette.role("ui_panel").lightened(0.1), sprout))
	theme.set_stylebox("pressed", "Button", _button_style(Palette.role("ui_panel").darkened(0.2), sprout))
	theme.set_stylebox("disabled", "Button", _button_style(Palette.role("ui_panel").darkened(0.1), muted))
	theme.set_stylebox("focus", "Button", _focus_style(sprout))
	theme.set_stylebox("panel", "PanelContainer", _panel_style())
	theme.set_color("font_color", "CheckBox", paper)
	theme.set_color("font_color", "OptionButton", paper)
	theme.set_stylebox("normal", "LineEdit", _button_style(Palette.role("ui_ground"), accent))
	return theme


static func _button_style(fill: Color, border: Color) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.border_color = border
	style.set_border_width_all(1)
	style.set_corner_radius_all(8)
	style.content_margin_left = 12
	style.content_margin_right = 12
	style.content_margin_top = 7
	style.content_margin_bottom = 7
	return style


static func _focus_style(accent: Color) -> StyleBoxFlat:
	var style := _button_style(Color(accent.r, accent.g, accent.b, 0.0), accent)
	style.set_border_width_all(2)
	return style


static func _panel_style() -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = Palette.token("panel")
	style.border_color = Palette.role("ink_line")
	style.set_border_width_all(1)
	style.set_corner_radius_all(10)
	style.content_margin_left = 14
	style.content_margin_right = 14
	style.content_margin_top = 10
	style.content_margin_bottom = 10
	return style
