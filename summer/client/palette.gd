extends RefCounted
## The art bible's palette, resolved from `config/palette.json`.
##
## Every colour in the browser's UI and world is a palette *role* pointing at a
## step of a ramp. This module is the lookup the Summer skeleton uses so a new
## surface never invents a literal: terrain asks for `soil_mid`, water for
## `water_body`, the HUD for `paper`. The config's ramps are OKLCH (l 0..1,
## c 0..1, h degrees); this converts them to linear sRGB and then to sRGB.

const Config = preload("res://network/config.gd")


static func roles() -> Array:
	var found: Variant = Config.system("palette").get("roles", [])
	return found if found is Array else []


static func ramps() -> Array:
	var found: Variant = Config.system("palette").get("ramps", [])
	return found if found is Array else []


## A named role's colour. A missing role returns white, visibly wrong in a
## screenshot rather than silently a similar brown.
static func role(name: String) -> Color:
	for raw: Variant in roles():
		if not raw is Dictionary:
			continue
		var entry: Dictionary = raw
		if String(entry.get("name", "")) == name:
			return ramp_color(String(entry.get("ramp", "")), int(entry.get("step", 500)))
	return Color.WHITE


## The nearest configured step of a ramp (`passed` clamps at the ends).
static func ramp_color(ramp_name: String, step: int) -> Color:
	for raw: Variant in ramps():
		if not raw is Dictionary or String(raw.get("name", "")) != ramp_name:
			continue
		var steps: Variant = raw.get("steps", [])
		if not steps is Array or steps.is_empty():
			return Color.WHITE
		var best: Dictionary = steps[0]
		var best_distance := absi(int(best.get("step", 0)) - step)
		for candidate: Variant in steps:
			if not candidate is Dictionary:
				continue
			var distance := absi(int(candidate.get("step", 0)) - step)
			if distance < best_distance:
				best = candidate
				best_distance = distance
		return oklch_to_color(
			float(best.get("l", 0.6)),
			float(best.get("c", 0.0)),
			float(best.get("h", 0.0)),
		)
	return Color.WHITE


## OKLCH → sRGB. `lightness` and `chroma` are 0..1, `hue` is degrees.
static func oklch_to_color(lightness: float, chroma: float, hue: float) -> Color:
	var angle := deg_to_rad(hue)
	var a := chroma * cos(angle)
	var b := chroma * sin(angle)
	var l_ := lightness + 0.3963377774 * a + 0.2158037573 * b
	var m_ := lightness - 0.1055613458 * a - 0.0638541728 * b
	var s_ := lightness - 0.0894841775 * a - 1.2914855480 * b
	var l := l_ * l_ * l_
	var m := m_ * m_ * m_
	var s := s_ * s_ * s_
	var red := 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
	var green := -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
	var blue := -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
	return Color(_encode(red), _encode(green), _encode(blue)).clamp()


## sRGB luminance, used by tests and by contrast checks; a ramp's step 100 must
## be lighter than its step 900.
static func luminance(colour: Color) -> float:
	return 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b


## The `ui.json` theme asks for roles by name; this maps a design token
## (`panel`, `paper`, `sprout`…) to its colour, with a palette role fallback.
static func token(name: String) -> Color:
	var theme: Variant = Config.system("ui").get("theme", {})
	if theme is Dictionary and theme.has(name):
		return role(String(theme[name]))
	return role(name)


static func _encode(value: float) -> float:
	var clamped := clampf(value, 0.0, 1.0)
	# Linear segment below 0.0031308, gamma 2.4 above it.
	return 12.92 * clamped if clamped <= 0.0031308 else 1.055 * pow(clamped, 1.0 / 2.4) - 0.055
