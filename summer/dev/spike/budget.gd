extends Node3D
## Throwaway budget harness. It draws the same capsule, with the same shader, as
## spike.tscn, and raises the instance count until the renderer stops holding 60
## fps. Prints one line per step and a final BUDGET_RESULT, then quits itself.

const STEPS: Array[int] = [1000, 2000, 4000, 8000, 16000, 24576, 32768]
const WARMUP_SECONDS := 1.5
const WINDOW_SECONDS := 2.0
## Vsync caps at 60, so "holds 60" is measured as "stays at the cap".
const FPS_FLOOR := 55.0
## spike.tscn draws 420 capsules over 15 plants.
const CAPSULES_PER_PLANT := 28

const SUNLIGHT := Color("#eee2d8")
const SKY_BOUNCE := Color("#69839d")
const SKY_HORIZON := Color("#dde6ed")
const SOIL_MID := Color("#a07659")
const BARK_MID := Color("#9a7866")
const BARK_SHADE := Color("#60473a")
const LEAF_BODY := Color("#609047")
const LEAF_LIT := Color("#a7c194")
const INK_LINE := Color("#24211e")

var _instances: MultiMeshInstance3D
var _transforms: Array[Transform3D] = []
var _colors: Array[Color] = []
var _step := 0
var _elapsed := 0.0
var _frames := 0
var _warming := true
var _measuring := false
var _best := 0
var _label: Label
var _report := ""
var _rng := RandomNumberGenerator.new()


func _ready() -> void:
	_rng.seed = 20261201
	_environment()
	_sun()
	_ground()
	_camera()
	_build_instances()
	_overlay()
	_apply(STEPS[0])


func _process(delta: float) -> void:
	if not _measuring:
		return
	_elapsed += delta
	_frames += 1

	if _warming:
		if _elapsed >= WARMUP_SECONDS:
			_elapsed = 0.0
			_frames = 0
			_warming = false
		return

	if _elapsed < WINDOW_SECONDS:
		return

	var fps := float(_frames) / _elapsed
	var count: int = STEPS[_step]
	_say("capsules=%d fps=%.1f engine_fps=%d" % [count, fps, Engine.get_frames_per_second()])
	_measuring = false
	if fps < FPS_FLOOR:
		_finish("best=%d plants~%d" % [_best, int(_best / float(CAPSULES_PER_PLANT))])
		return
	_best = count
	_step += 1
	if _step >= STEPS.size():
		_finish("best=%d plants~%d unsaturated=yes" % [_best, int(_best / float(CAPSULES_PER_PLANT))])
		return
	_apply(STEPS[_step])


func _finish(summary: String) -> void:
	_say("BUDGET_RESULT %s" % summary)
	get_tree().quit()


func _apply(count: int) -> void:
	_instances.multimesh.instance_count = count
	for index in count:
		_instances.multimesh.set_instance_transform(index, _transforms[index])
		_instances.multimesh.set_instance_custom_data(index, _colors[index])
	_elapsed = 0.0
	_frames = 0
	_warming = true
	_measuring = true
	_say("step capsules=%d" % count)


func _environment() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = SKY_HORIZON
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = SKY_BOUNCE
	env.ambient_light_energy = 0.32
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var world := WorldEnvironment.new()
	world.environment = env
	add_child(world)


func _sun() -> void:
	var sun := DirectionalLight3D.new()
	sun.light_color = SUNLIGHT
	sun.light_energy = 1.0
	sun.shadow_enabled = true
	sun.rotation_degrees = Vector3(-42.0, -32.0, 0.0)
	add_child(sun)


func _ground() -> void:
	var plane := PlaneMesh.new()
	plane.size = Vector2(90.0, 90.0)
	var material := StandardMaterial3D.new()
	material.albedo_color = SOIL_MID
	material.roughness = 1.0
	var ground := MeshInstance3D.new()
	ground.mesh = plane
	ground.material_override = material
	add_child(ground)


func _camera() -> void:
	var camera := Camera3D.new()
	camera.fov = 55.0
	camera.position = Vector3(0.0, 16.0, 32.0)
	add_child(camera)
	camera.look_at(Vector3(0.0, 0.8, 0.0), Vector3.UP)


func _build_instances() -> void:
	var capsule := CapsuleMesh.new()
	capsule.radius = 1.0
	capsule.height = 2.0
	capsule.radial_segments = 10
	capsule.rings = 4

	var material := ShaderMaterial.new()
	material.shader = load("res://dev/spike/joint_blend.gdshader") as Shader
	material.set_shader_parameter("sun_color", SUNLIGHT)

	var columns := 192
	for index in STEPS[STEPS.size() - 1]:
		var column: int = index % columns
		var row: int = index / columns
		var position := Vector3(
			(float(column) - columns * 0.5) * 0.62,
			0.0,
			(float(row) - 2.0) * 0.62 + _rng.randf() * 0.1
		)
		var height := 0.9 + _rng.randf() * 0.7
		var radius := 0.07 + _rng.randf() * 0.03
		var basis := Basis.from_scale(Vector3(radius, height * 0.5, radius))
		_transforms.append(Transform3D(basis, position + Vector3(0.0, height * 0.5, 0.0)))
		var color := BARK_MID.lerp(BARK_SHADE, _rng.randf() * 0.5)
		if index % 3 == 0:
			color = LEAF_BODY.lerp(LEAF_LIT, _rng.randf() * 0.6)
		_colors.append(Color(color.r, color.g, color.b, 0.0 if index % 3 != 0 else 1.0))

	_instances = MultiMeshInstance3D.new()
	_instances.name = "Budget"
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_custom_data = true
	multimesh.mesh = capsule
	multimesh.instance_count = 0
	multimesh.custom_aabb = AABB(Vector3(-70.0, 0.0, -70.0), Vector3(140.0, 4.0, 140.0))
	_instances.multimesh = multimesh
	_instances.material_override = material
	add_child(_instances)


func _overlay() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 10
	add_child(layer)
	_label = Label.new()
	_label.position = Vector2(16.0, 12.0)
	_label.add_theme_font_size_override("font_size", 14)
	_label.add_theme_color_override("font_color", INK_LINE)
	layer.add_child(_label)


func _say(line: String) -> void:
	print("BUDGET ", line)
	_report += line + "\n"
	_label.text = _report
