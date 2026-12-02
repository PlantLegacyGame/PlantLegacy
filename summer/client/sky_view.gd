extends WorldEnvironment
## Procedural sky and sun for the port, following the browser's day/night rules.
##
## The browser draws its sky from `config/palette.json` at the world clock's
## hour: a zenith/horizon pair, a ground haze, a sun that warms as it sets and a
## night wash. This node owns that look in Summer. It is procedural — no sky
## texture is imported — and every colour is a palette role. `sky_colours()` is
## pure so the day/night curve can be tested without a rendered frame.

const Config = preload("res://network/config.gd")
const Palette = preload("res://client/palette.gd")

var sun: DirectionalLight3D
var _sky: ProceduralSkyMaterial
var _seconds := 0.0
var _default_fog_density := 0.0009


func _ready() -> void:
	name = "Sky"
	_sky = ProceduralSkyMaterial.new()
	_sky.sun_angle_max = 18.0
	_sky.sun_curve = 0.12
	_sky.use_debanding = true
	var sky := Sky.new()
	sky.sky_material = _sky
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_sky_contribution = 0.6
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.fog_enabled = true
	env.fog_light_color = Palette.role("sky_horizon")
	env.fog_density = _default_fog_density
	env.fog_sky_affect = 0.4
	env.fog_aerial_perspective = 0.6
	environment = env
	sun = DirectionalLight3D.new()
	sun.name = "Sun"
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 120.0
	add_child(sun)
	set_time_seconds(0.0)


func set_time_seconds(seconds: float) -> void:
	_seconds = maxf(0.0, seconds)
	var cycle := maxf(60.0, Config.number("daynight", "cycle_length_s", 3600.0))
	var fraction := fmod(_seconds / cycle, 1.0)
	var elevation := sun_elevation(fraction)
	apply_elevation(elevation, fraction)


## The sun's height on its arc, -1 (midnight) through 0 (horizon) to 1 (noon).
## At fraction 0 the sun is at midnight, 0.25 rises, 0.5 peaks and 0.75 sets.
static func sun_elevation(day_fraction: float) -> float:
	return -cos(TAU * day_fraction)


## Apply a sun elevation and hour. Exposed for tests and the planet preview.
func apply_elevation(elevation: float, day_fraction: float = 0.5) -> void:
	if _sky == null or sun == null:
		return
	var colours := sky_colours(elevation)
	_sky.sky_top_color = colours.zenith
	_sky.sky_horizon_color = colours.horizon
	_sky.ground_bottom_color = colours.ground
	_sky.ground_horizon_color = colours.horizon
	sun.light_color = colours.sun
	sun.light_energy = colours.sun_energy
	sun.rotation = Vector3(-maxf(elevation, 0.02) * PI * 0.5 + 0.12, TAU * (day_fraction - 0.25), 0.0)
	if environment != null:
		environment.ambient_light_color = colours.ambient
		environment.fog_light_color = colours.horizon


## The day/night curve. Sunset warms the horizon, night dims everything and
## keeps a blue ambient so a plant is not invisible at midnight.
static func sky_colours(elevation: float) -> Dictionary:
	var lit := clampf(elevation, 0.0, 1.0)
	var daylight := smoothstep(-0.15, 0.25, elevation)
	var golden := clampf(1.0 - absf(elevation) * 3.2, 0.0, 1.0) if elevation > -0.2 else 0.0
	var night := Palette.role("sky_zenith").darkened(0.82)
	var zenith := Palette.role("sky_zenith").lerp(night, 1.0 - daylight)
	var horizon_day := Palette.role("sky_horizon").lerp(Palette.role("sunlight"), golden * 0.55)
	var horizon := horizon_day.lerp(night, 1.0 - daylight)
	var ground := Palette.role("soil_shade").lerp(night, 1.0 - daylight)
	var sun_colour := Palette.role("sunlight").lerp(Color.WHITE, lit)
	var ambient := Palette.role("sky_horizon").lerp(night, 1.0 - daylight)
	return {
		"zenith": zenith.darkened(0.02 * (1.0 - lit)),
		"horizon": horizon,
		"ground": ground,
		"sun": sun_colour,
		"sun_energy": lerpf(0.05, 1.15, daylight),
		"ambient": ambient,
		"daylight": daylight,
	}
