class_name PetAnim
extends TextureRect
## Animated Pet: per-body-type motion (shader) + action animations (tweens). Pure client-side presentation.
const SHADER := preload("res://shaders/pet_motion.gdshader")
const BODY := {"quadruped": 0, "biped": 1, "winged": 2, "serpent": 3, "floating": 4}
var body_type := "quadruped"
var mat: ShaderMaterial
var base_pos := Vector2.ZERO
var still: Texture2D
var move_frames: Array[Texture2D] = []    # hand-drawn cycles for key Pets (petmove_<form>_0..5), facing right
var atk_frames: Array[Texture2D] = []     # petatk_<form>_0..3
var moving := 0.0
var cycle := 0.0
var acting := false

static func make(form_id: String, size: Vector2) -> PetAnim:
	var p := PetAnim.new()
	p.texture = Game.pet_tex(form_id); p.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; p.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	p.size = size; p.pivot_offset = Vector2(size.x / 2.0, size.y); p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	p.body_type = str(Game.display.get("forms", {}).get(form_id, {}).get("bodyType", "quadruped"))
	p.mat = ShaderMaterial.new(); p.mat.shader = SHADER; p.material = p.mat
	p.mat.set_shader_parameter("body", BODY.get(p.body_type, 0)); p.mat.set_shader_parameter("phase", randf() * 6.28)
	p.still = p.texture
	for i in 6:
		var t := Game.tex("res://assets/ui/gen/petmove_%s_%d.webp" % [form_id, i])
		if t: p.move_frames.append(t)
	for i in 4:
		var t := Game.tex("res://assets/ui/gen/petatk_%s_%d.webp" % [form_id, i])
		if t: p.atk_frames.append(t)
	return p

func _process(delta: float) -> void:
	if move_frames.is_empty() or acting: return
	if moving > 0.0:
		cycle += delta * 10.0 * moving
		texture = move_frames[int(cycle) % move_frames.size()]
	elif texture != still:
		texture = still

func _ready() -> void:
	base_pos = position

func set_move(m: float) -> void:   # 0 idle, 1 walk, 2 run
	moving = m
	# Pets with a drawn cycle animate their own legs/wings; the shader then only adds a light idle breath
	mat.set_shader_parameter("move", 0.0 if not move_frames.is_empty() else m)

func _play_frames(frames: Array[Texture2D], dur: float) -> void:
	if frames.is_empty(): return
	acting = true
	for f in frames:
		texture = f
		await get_tree().create_timer(dur / frames.size()).timeout
	texture = still; acting = false

func set_sleep(on: bool) -> void:
	mat.set_shader_parameter("sleep", 1.0 if on else 0.0)
	modulate = Color(0.85, 0.85, 1.0) if on else Color.WHITE

func _p(name: String, from: float, to: float, dur: float) -> Tween:
	var tw := create_tween(); tw.tween_method(func(v): mat.set_shader_parameter(name, v), from, to, dur)
	return tw

## Basic attack: wind-up, lunge toward the target, snap back. Winged pets swoop, serpents strike low.
func attack(dir: Vector2, speed := 1.0) -> void:
	base_pos = position
	var tw := create_tween()
	var lunge := 70.0 if body_type != "winged" else 90.0
	if not atk_frames.is_empty():
		flip_h = dir.x < 0
		_play_frames(atk_frames, 0.36 / speed)
	tw.tween_property(self, "scale", Vector2(1.08, 0.9), 0.08 / speed)
	if body_type == "winged": tw.parallel().tween_property(self, "position", base_pos + Vector2(0, -24), 0.08 / speed)
	tw.tween_property(self, "position", base_pos + dir.normalized() * lunge, 0.09 / speed).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tw.parallel().tween_property(self, "scale", Vector2(0.94, 1.08), 0.09 / speed)
	tw.tween_property(self, "position", base_pos, 0.16 / speed).set_trans(Tween.TRANS_BACK)
	tw.parallel().tween_property(self, "scale", Vector2.ONE, 0.16 / speed)
	await tw.finished

## Skill: rise and charge (gold glow), release burst.
func skill(speed := 1.0) -> void:
	base_pos = position
	var tw := create_tween()
	tw.tween_property(self, "position", base_pos + Vector2(0, -30), 0.18 / speed)
	tw.parallel().tween_property(self, "scale", Vector2(1.12, 1.12), 0.18 / speed)
	_p("glow", 0.0, 1.0, 0.2 / speed)
	tw.tween_interval(0.08 / speed)
	tw.tween_property(self, "position", base_pos, 0.16 / speed)
	tw.parallel().tween_property(self, "scale", Vector2.ONE, 0.16 / speed)
	await tw.finished
	_p("glow", 1.0, 0.0, 0.2 / speed)

func hit(from_dir: Vector2, crit := false, speed := 1.0) -> void:
	base_pos = position
	_p("flash", 1.0, 0.0, 0.22 / speed)
	var tw := create_tween()
	tw.tween_property(self, "position", base_pos - from_dir.normalized() * (22.0 if crit else 12.0), 0.06 / speed)
	tw.parallel().tween_property(self, "rotation", -0.12 if from_dir.x > 0 else 0.12, 0.06 / speed)
	tw.tween_property(self, "position", base_pos, 0.14 / speed); tw.parallel().tween_property(self, "rotation", 0.0, 0.14 / speed)

func dodge(speed := 1.0) -> void:
	base_pos = position
	var tw := create_tween(); var side := Vector2(36, -8) if randf() < 0.5 else Vector2(-36, -8)
	tw.tween_property(self, "position", base_pos + side, 0.08 / speed).set_trans(Tween.TRANS_QUAD)
	tw.parallel().tween_property(self, "modulate:a", 0.5, 0.08 / speed)
	tw.tween_property(self, "position", base_pos, 0.14 / speed); tw.parallel().tween_property(self, "modulate:a", 1.0, 0.14 / speed)

func defend(speed := 1.0) -> void:
	var tw := create_tween()
	tw.tween_property(self, "scale", Vector2(1.06, 0.94), 0.08 / speed); tw.tween_property(self, "scale", Vector2.ONE, 0.18 / speed)
	mat.set_shader_parameter("tint", Color(0.8, 0.9, 1.25)); await get_tree().create_timer(0.3 / speed).timeout; mat.set_shader_parameter("tint", Color.WHITE)

func defeat(speed := 1.0) -> void:
	var tw := create_tween()
	tw.tween_property(self, "rotation", 0.5 if randf() < 0.5 else -0.5, 0.25 / speed)
	tw.parallel().tween_property(self, "position:y", position.y + 14, 0.25 / speed)
	_p("dissolve", 0.0, 0.7, 0.5 / speed)
	tw.tween_property(self, "modulate:a", 0.25, 0.3 / speed)

func victory() -> void:
	var tw := create_tween().set_loops(3)
	tw.tween_property(self, "position:y", position.y - 26, 0.18).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tw.tween_property(self, "position:y", position.y, 0.2).set_trans(Tween.TRANS_BOUNCE)

func play_happy() -> void:
	var tw := create_tween()
	tw.tween_property(self, "scale", Vector2(1.1, 0.9), 0.08); tw.tween_property(self, "scale", Vector2(0.92, 1.1), 0.1)
	tw.tween_property(self, "position:y", position.y - 30, 0.14); tw.tween_property(self, "position:y", position.y, 0.18).set_trans(Tween.TRANS_BOUNCE)
	tw.tween_property(self, "scale", Vector2.ONE, 0.1)
