extends Node3D
## Throwaway web spike, 2026-12-01. Not shipped: `summer/dev/*` is outside the
## source graph and must stay excluded from the players' pack (docs/tasks/P01.md).
##
## Three questions, answered on screen and in the console:
##   1. does a few hundred instanced organ capsules load in a web build,
##   2. does the joint collar read as one body instead of clipped primitives,
##   3. is there a RenderingDevice, and with it compute, on this renderer.

const PLANT_COUNT := 12
const MAX_SEGMENTS := 420

# Palette roles, docs/art-bible.md (config/palette.json is the source of truth).
const SUNLIGHT := Color("#eee2d8")
const SKY_BOUNCE := Color("#69839d")
const SKY_HORIZON := Color("#dde6ed")
const SOIL_MID := Color("#a07659")
const BARK_MID := Color("#9a7866")
const BARK_SHADE := Color("#60473a")
const LEAF_BODY := Color("#609047")
const LEAF_LIT := Color("#a7c194")
const INK_LINE := Color("#24211e")

var _rng := RandomNumberGenerator.new()
var _segments: Array[Dictionary] = []
var _label: Label
var _report := ""


func _ready() -> void:
	_rng.seed = 20261201
	_environment()
	_sun()
	_ground()
	_camera_rig()
	_organs()
	_overlay()
	call_deferred("_probe_compute")


func _environment() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = SKY_HORIZON
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = SKY_BOUNCE
	env.ambient_light_energy = 0.32
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	env.fog_enabled = true
	env.fog_light_color = SKY_HORIZON
	env.fog_density = 0.008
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
	plane.size = Vector2(80.0, 80.0)
	var material := StandardMaterial3D.new()
	material.albedo_color = SOIL_MID
	material.roughness = 1.0
	var ground := MeshInstance3D.new()
	ground.mesh = plane
	ground.material_override = material
	add_child(ground)


func _camera_rig() -> void:
	var camera := Camera3D.new()
	camera.fov = 48.0
	camera.position = Vector3(0.6, 1.75, 5.2)
	add_child(camera)
	camera.look_at(Vector3(0.0, 1.35, 0.0), Vector3.UP)


func _organs() -> void:
	# Three hero plants close to the camera, where a joint is big enough to read,
	# then a ring of neighbours for scale and shadow.
	_grow(Vector3(0.0, 0.0, -0.6), Vector3.UP, 1.45, 0.11, 0)
	_grow(Vector3(-1.7, 0.0, 0.9), Vector3.UP, 1.2, 0.09, 0)
	_grow(Vector3(1.9, 0.0, 1.4), Vector3.UP, 1.1, 0.08, 0)
	for plant in PLANT_COUNT:
		var angle := TAU * float(plant) / float(PLANT_COUNT)
		var reach := 6.0 + _rng.randf() * 10.0
		var base := Vector3(cos(angle) * reach, 0.0, sin(angle) * reach)
		_grow(base, Vector3.UP, 1.7 + _rng.randf() * 0.9, 0.07, 0)
	_multimesh()


func _grow(at: Vector3, direction: Vector3, length: float, radius: float, depth: int) -> void:
	if _segments.size() >= MAX_SEGMENTS:
		return
	var tip := at + direction.normalized() * length
	_segments.append({"a": at, "b": tip, "r": radius, "organ": 0})

	if depth >= 3:
		_leaf(tip, direction, radius)
		return

	var children := 2 if depth < 2 else 1
	for child in children:
		var side := direction.cross(Vector3.UP)
		if side.length() < 0.1:
			side = Vector3.RIGHT
		side = side.normalized().rotated(direction, TAU * _rng.randf())
		var turned := direction.rotated(side, deg_to_rad(28.0 + _rng.randf() * 34.0))
		_grow(tip, turned, length * 0.68, radius * 0.66, depth + 1)

	_leaf(tip, direction, radius)


func _leaf(at: Vector3, direction: Vector3, radius: float) -> void:
	for blade in 2:
		if _segments.size() >= MAX_SEGMENTS:
			return
		var side := direction.cross(Vector3.UP)
		if side.length() < 0.1:
			side = Vector3.RIGHT
		side = side.normalized().rotated(direction, PI * float(blade) + 0.7)
		var leaf_direction := direction.rotated(side, deg_to_rad(58.0))
		var tip := at + leaf_direction.normalized() * (0.26 + _rng.randf() * 0.16)
		_segments.append({"a": at, "b": tip, "r": radius * 1.25, "organ": 1})


func _multimesh() -> void:
	var capsule := CapsuleMesh.new()
	capsule.radius = 1.0
	capsule.height = 2.0
	capsule.radial_segments = 10
	capsule.rings = 4

	var material := ShaderMaterial.new()
	material.shader = load("res://dev/spike/joint_blend.gdshader") as Shader
	material.set_shader_parameter("sun_color", SUNLIGHT)

	var instances := MultiMesh.new()
	instances.transform_format = MultiMesh.TRANSFORM_3D
	instances.use_custom_data = true
	instances.mesh = capsule
	instances.instance_count = _segments.size()
	instances.custom_aabb = AABB(Vector3(-30.0, -2.0, -30.0), Vector3(60.0, 16.0, 60.0))

	for index in _segments.size():
		var segment: Dictionary = _segments[index]
		var from: Vector3 = segment.a
		var to: Vector3 = segment.b
		var radius: float = segment.r
		var blade := float(segment.organ)
		var axis_y := (to - from).normalized()
		var axis_x := axis_y.cross(Vector3.UP)
		if axis_x.length() < 0.1:
			axis_x = axis_y.cross(Vector3.RIGHT)
		axis_x = axis_x.normalized()
		var axis_z := axis_x.cross(axis_y).normalized()
		var width := lerpf(1.0, 3.6, blade)
		var thin := lerpf(1.0, 0.42, blade)
		var length := (to - from).length() * 0.5 + radius * 0.5
		var basis := Basis(axis_x * radius * width, axis_y * length, axis_z * radius * thin)
		instances.set_instance_transform(index, Transform3D(basis, (from + to) * 0.5))

		var color := BARK_MID.lerp(BARK_SHADE, _rng.randf() * 0.5)
		if blade > 0.5:
			color = LEAF_BODY.lerp(LEAF_LIT, _rng.randf() * 0.6)
		instances.set_instance_custom_data(index, Color(color.r, color.g, color.b, blade))

	var node := MultiMeshInstance3D.new()
	node.name = "Organs"
	node.multimesh = instances
	node.material_override = material
	add_child(node)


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
	print("SPIKE ", line)
	_report += line + "\n"
	_label.text = _report


func _probe_compute() -> void:
	_say("method=%s adapter=%s" % [RenderingServer.get_current_rendering_method(), RenderingServer.get_video_adapter_name()])
	_say("segments=%d" % _segments.size())

	var main_device := RenderingServer.get_rendering_device()
	_say("rendering device: %s" % ("yes" if main_device != null else "no"))

	# The main device cannot submit compute lists (it belongs to the renderer);
	# a local device is the supported way to ask whether compute works at all.
	var device := RenderingServer.create_local_rendering_device()
	_say("local device: %s" % ("yes" if device != null else "no"))
	if device == null:
		_say("compute: unavailable")
		return

	var source := RDShaderSource.new()
	source.language = RenderingDevice.SHADER_LANGUAGE_GLSL
	source.source_compute = "#version 450\nlayout(local_size_x = 1) in;\nlayout(set = 0, binding = 0) buffer Result { float value[]; } result;\nvoid main() { result.value[0] = 42.0; }\n"
	var spirv: RDShaderSPIRV = device.shader_compile_spirv_from_source(source, false)
	var bytecode := spirv.get_stage_bytecode(RenderingDevice.SHADER_STAGE_COMPUTE)
	if bytecode.size() == 0:
		_say("compute: SPIR-V compile failed: %s" % spirv.compile_error_compute)
		return

	var shader := device.shader_create_from_spirv(spirv, "spike_compute")
	var buffer := device.storage_buffer_create(16)
	var uniform := RDUniform.new()
	uniform.uniform_type = RenderingDevice.UNIFORM_TYPE_STORAGE_BUFFER
	uniform.binding = 0
	uniform.add_id(buffer)
	var uniform_set := device.uniform_set_create([uniform], shader, 0)
	var pipeline := device.compute_pipeline_create(shader)
	var list := device.compute_list_begin()
	device.compute_list_bind_compute_pipeline(list, pipeline)
	device.compute_list_bind_uniform_set(list, uniform_set, 0)
	device.compute_list_dispatch(list, 1, 1, 1)
	device.compute_list_end()
	device.submit()
	device.sync()
	var result: PackedByteArray = device.buffer_get_data(buffer, 0, 4)
	_say("compute: ok=%s value=%.1f" % [result.size() >= 4, result.decode_float(0)])
