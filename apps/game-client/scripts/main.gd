extends Control
## Root: owns the current screen, the toast layer and session handling.

var current: Control
var toast_label: Label
var layer: Control

func _ready() -> void:
	Game.main = self
	theme = Ui.theme
	var bg := ColorRect.new(); bg.color = Ui.NIGHT; Ui.fill(bg); add_child(bg)
	layer = Control.new(); Ui.fill(layer); add_child(layer)
	_apply_safe_area()
	get_viewport().size_changed.connect(_apply_safe_area)
	toast_label = Label.new()
	toast_label.add_theme_font_override("font", Ui.font_bold); toast_label.add_theme_font_size_override("font_size", 26)
	toast_label.add_theme_color_override("font_color", Color.WHITE)
	var tb := Ui.box(Color(0.12, 0.08, 0.3, 0.92), 24); tb.set_content_margin_all(18)
	toast_label.add_theme_stylebox_override("normal", tb)
	toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; toast_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	toast_label.set_anchors_preset(Control.PRESET_CENTER_BOTTOM); toast_label.position.y -= 260; toast_label.size = Vector2(620, 0)
	toast_label.anchor_left = 0.5; toast_label.anchor_right = 0.5; toast_label.offset_left = -310; toast_label.offset_right = 310
	toast_label.visible = false; toast_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(toast_label)
	Api.session_lost.connect(func(): goto("login"))
	await Game.load_config()
	var mine := str(ProjectSettings.get_setting("application/config/version", "1.0.0"))
	if _older(mine, str(Game.config.get("minClientVersion", "0.0.0"))):
		var l := Ui.outlined(layer, "Đã có phiên bản mới.\nVui lòng cập nhật trò chơi để tiếp tục.", 34); l.position = Vector2(80, 560); return
	var shot_dir := ""
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--autotest="): shot_dir = a.substr(11)
	if shot_dir != "":
		await _autotest(shot_dir); return
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--autotest-home="): await _home_check(a.substr(16)); return
	if "--autotest-movie" in OS.get_cmdline_user_args():
		await _movie(); return
	if Api.has_session() and await Game.refresh_me():
		goto("home")
	elif Api.has_session():
		var r := await Api.call_api("GET", "/v1/me")
		goto("create" if r.error == "character_required" else "login")
	else:
		goto("login")

## Keeps UI clear of notches / home indicators (Android cutouts, iOS safe area).
func _apply_safe_area() -> void:
	var screen := DisplayServer.screen_get_size()
	var safe := DisplayServer.get_display_safe_area()
	if screen.y <= 0 or safe.size.y <= 0: return
	var k := get_viewport_rect().size.y / float(screen.y)
	layer.offset_top = safe.position.y * k
	layer.offset_bottom = -(screen.y - safe.end.y) * k

func goto(screen: String, args := {}) -> void:
	if current:
		current.queue_free()
	var s: Control = load("res://screens/%s.gd" % screen).new()
	s.set_meta("args", args)
	Ui.fill(s)
	layer.add_child(s)
	current = s
	s.modulate.a = 0.0
	create_tween().tween_property(s, "modulate:a", 1.0, 0.18)

func toast(text: String) -> void:
	toast_label.text = text
	toast_label.visible = true
	toast_label.modulate.a = 1.0
	var tw := create_tween()
	tw.tween_interval(1.8)
	tw.tween_property(toast_label, "modulate:a", 0.0, 0.4)
	tw.tween_callback(func(): toast_label.visible = false)

## Dev-only smoke run (`-- --autotest=<dir>`): drives the real server through every screen and saves screenshots.
func _autotest(dir: String) -> void:
	var user := "qa%d" % (Time.get_unix_time_from_system() as int)
	var r := await Api.call_api("POST", "/v1/auth/register", {"email": user + "@qa.local", "password": "QaPass!2345"})
	if not r.ok: push_error("register " + str(r)); get_tree().quit(1); return
	Api.save_tokens(r.data.accessToken, r.data.refreshToken)
	goto("create"); await _shot(dir, "01_create")
	r = await Api.call_api("POST", "/v1/character", {"name": "Tester%d" % (randi() % 900 + 100), "gender": "nu"})
	if not r.ok: push_error("character " + str(r)); get_tree().quit(1); return
	await Api.call_api("POST", "/v1/eggs/open", {"eggId": "trung_thuong", "count": 3}, true)
	await Game.refresh_me()
	var team := await Api.call_api("GET", "/v1/teams/adventure")
	var pets := await Api.call_api("GET", "/v1/pets")
	var ids := []
	for p in pets.data.pets: ids.append(int(p.id))
	ids.resize(mini(ids.size(), 3))
	while ids.size() < 6: ids.append(0)
	await Api.call_api("PUT", "/v1/teams/adventure", {"slots": ids})
	await Api.call_api("PUT", "/v1/teams/tower", {"slots": ids})
	for s in [["home", {}], ["pets", {}], ["pet_detail", {"id": int(pets.data.pets[0].id)}], ["team", {"mode": "adventure"}], ["shop", {}], ["adventure", {}], ["tower", {}], ["more", {"tab": "board"}]]:
		goto(s[0], s[1]); await _shot(dir, "%02d_%s" % [10 + ["home","pets","pet_detail","team","shop","adventure","tower","more"].find(s[0]), s[0]])
	goto("tower_prep", {}); await _shot(dir, "18_tower_prep")
	goto("tower_rewards", {}); await _shot(dir, "19_tower_rewards")
	goto("battle", {"kind": "adventure", "n": 1}); await _shot(dir, "30_battle_mid", 3.0)
	current.set("skipping", true)   # same as pressing "Bỏ qua"
	await _shot(dir, "31_battle_end", 3.0)
	goto("pets", {}); await _shot(dir, "32_pets_after")
	goto("gear", {}); await _shot(dir, "33_gear")
	goto("pet_detail", {"id": int(pets.data.pets[0].id)}); await _shot(dir, "34_pet_gear")
	current.get_node(".").call("_pick", "vu_khi"); await _shot(dir, "35_pick_weapon")
	goto("more", {"tab": "account"}); await _shot(dir, "36_account")
	await Api.call_api("PUT", "/v1/teams/boss", {"slots": ids})
	await Api.call_api("PUT", "/v1/teams/arena_defense", {"slots": ids})
	for sc in ["activities", "boss", "arena", "expedition", "garden", "academy", "codex"]:
		goto(sc, {}); await _shot(dir, "4%d_%s" % [["activities", "boss", "arena", "expedition", "garden", "academy", "codex"].find(sc), sc])
	goto("battle", {"kind": "boss", "endpoint": "/v1/boss/attack", "body": {}, "back": "boss"}); await _shot(dir, "50_boss_fight", 3.0)
	current.set("skipping", true); await _shot(dir, "51_boss_result", 3.0)
	await Api.call_api("POST", "/v1/home/buy", {"itemId": "sofa_may", "count": 1}, true)
	await Api.call_api("POST", "/v1/home/buy", {"itemId": "cay_dao", "count": 1}, true)
	await Api.call_api("POST", "/v1/home/buy", {"itemId": "tham_sao", "count": 1}, true)
	await Api.call_api("PUT", "/v1/home", {"layout": [{"id": "sofa_may", "x": 1, "y": 0}, {"id": "cay_dao", "x": 0, "y": 0}, {"id": "tham_sao", "x": 3, "y": 3}], "showcase": [int(pets.data.pets[0].id)], "version": 0})
	await Api.call_api("POST", "/v1/checkin")
	for sc in ["missions", "checkin", "mail", "inventory", "decor"]:
		goto(sc, {}); await _shot(dir, "6%d_%s" % [["missions", "checkin", "mail", "inventory", "decor"].find(sc), sc])
	goto("visit", {"uid": int(Game.me.uid)}); await _shot(dir, "66_visit")
	get_tree().quit(0)

func _shot(dir: String, name: String, wait := 2.0) -> void:
	await get_tree().create_timer(wait).timeout
	if OS.get_environment("DCTC_DEBUG_TREE") != "": _dump(current, 0)
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png("%s/%s.png" % [dir, name])
	print("shot ", name)

func _dump(n: Node, depth: int) -> void:
	if depth > 6: return
	if n is Control: print("  ".repeat(depth), n.get_class(), " ", n.position, " ", n.size, " vis=", n.visible)
	for c in n.get_children().slice(0, 4): _dump(c, depth + 1)

static func _older(a: String, b: String) -> bool:
	var x := a.split("."); var y := b.split(".")
	for i in 3:
		var p := int(x[i]) if i < x.size() else 0; var q := int(y[i]) if i < y.size() else 0
		if p != q: return p < q
	return false

## Dev-only: home walk check — screenshots while the trainer walks, outfit change mid-walk, FPS / memory samples.
func _home_check(dir: String) -> void:
	var user := "hm%d" % (Time.get_unix_time_from_system() as int)
	var r := await Api.call_api("POST", "/v1/auth/register", {"email": user + "@qa.local", "password": "QaPass!2345"})
	Api.save_tokens(r.data.accessToken, r.data.refreshToken)
	await Api.call_api("POST", "/v1/character", {"name": "Huấn Luyện %d" % (randi() % 900 + 100), "gender": "nam"})
	await Api.call_api("POST", "/v1/eggs/open", {"eggId": "trung_thuong", "count": 3}, true)
	await _team_all()
	await Api.call_api("POST", "/v1/home/buy", {"itemId": "sofa_may", "count": 1}, true)
	await Api.call_api("POST", "/v1/home/buy", {"itemId": "cay_dao", "count": 1}, true)
	await Api.call_api("PUT", "/v1/home", {"layout": [{"id": "sofa_may", "x": 1, "y": 0}, {"id": "cay_dao", "x": 5, "y": 1}], "showcase": [], "version": 0})
	await Game.refresh_me()
	goto("home", {})
	for i in 8:
		await _shot(dir, "home_walk_%d" % i, 1.2); _perf("home")
	r = await Api.call_api("POST", "/v1/fashion/buy", {"outfit": "phu_thuy"})
	r = await Api.call_api("POST", "/v1/fashion/wear", {"outfit": "phu_thuy"})
	print("outfit wear ", r.ok)
	await Game.refresh_me(); current.call("refresh_look")
	for i in 4:
		await _shot(dir, "home_outfit_%d" % i, 1.2); _perf("home")
	get_tree().quit(0)

func _team_all() -> void:
	var pets := await Api.call_api("GET", "/v1/pets")
	var ids := []
	for p in pets.data.pets: ids.append(int(p.id))
	ids.resize(mini(ids.size(), 3))
	while ids.size() < 6: ids.append(0)
	await Api.call_api("PUT", "/v1/teams/adventure", {"slots": ids})

func _perf(tag: String) -> void:
	print("PERF %s fps=%d mem_static_mb=%.1f vram_mb=%.1f objects=%d draw_calls=%d" % [tag, Engine.get_frames_per_second(), Performance.get_monitor(Performance.MEMORY_STATIC) / 1048576.0, Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED) / 1048576.0, Performance.get_monitor(Performance.OBJECT_COUNT), Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)])

## Dev-only: a short scripted session for Movie Maker (`--write-movie x.avi --fixed-fps 30 -- --autotest-movie`).
func _movie() -> void:
	var user := "mv%d" % (Time.get_unix_time_from_system() as int)
	var r := await Api.call_api("POST", "/v1/auth/register", {"email": user + "@qa.local", "password": "QaPass!2345"})
	Api.save_tokens(r.data.accessToken, r.data.refreshToken)
	await Api.call_api("POST", "/v1/character", {"name": "Huấn Luyện %d" % (randi() % 900 + 100), "gender": "nam"})
	await Api.call_api("POST", "/v1/eggs/open", {"eggId": "trung_thuong", "count": 3}, true)
	await _team_all()
	await Api.call_api("POST", "/v1/home/buy", {"itemId": "sofa_may", "count": 1}, true)
	await Api.call_api("POST", "/v1/home/buy", {"itemId": "cay_dao", "count": 1}, true)
	await Api.call_api("PUT", "/v1/home", {"layout": [{"id": "sofa_may", "x": 1, "y": 0}, {"id": "cay_dao", "x": 5, "y": 1}], "showcase": [], "version": 0})
	await Game.refresh_me()
	var w := func(t: float): await get_tree().create_timer(t).timeout
	goto("home", {}); await w.call(14.0)                       # walking, Pets following, turning and stopping, poses
	await Api.call_api("POST", "/v1/fashion/buy", {"outfit": "phu_thuy"})
	await Api.call_api("POST", "/v1/fashion/wear", {"outfit": "phu_thuy"})
	await Game.refresh_me(); current.call("refresh_look"); await w.call(8.0)   # outfit swapped while moving
	goto("pets", {}); await w.call(3.0)
	goto("team", {"mode": "adventure"}); await w.call(3.0)
	await Api.call_api("POST", "/v1/checkin")   # real day-1 reward (+3.000 Đậu) pays for one Trứng Thường
	await Game.refresh_me()
	goto("shop", {}); await w.call(3.0)
	current.call("_open", Game.config.eggs[0], 1); await w.call(7.0)
	goto("adventure", {}); await w.call(3.0)
	goto("tower", {}); await w.call(3.0)
	goto("tower_prep", {}); await w.call(2.5)
	goto("battle", {"kind": "adventure", "n": 1}); await w.call(16.0)
	get_tree().quit(0)
