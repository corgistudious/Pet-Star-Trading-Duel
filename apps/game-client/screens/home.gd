extends "res://screens/base.gd"
## Home: the player's own house. Trainer + team Pets wander on the client only (nothing is sent to the server).

var walkers := []
var room: Control
var WALK := Rect2(80, 560, 560, 360)

func build() -> void:
	var bg := TextureRect.new(); bg.texture = Game.art("bg_home_loft", "res://assets/ui/bg_lobby_portrait.webp"); bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED; Ui.fill(bg); bg.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(bg)
	# walkable floor of the painted loft (open wooden floor around the paw rug), in background coordinates
	var a := bg_point(330, 960); var b := bg_point(900, 1300); WALK = Rect2(a, b - a)
	room = Control.new(); Ui.fill(room); room.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(room)
	_add_walker(Game.trainer_path(), 330, true)
	status_bar(); nav(); side_menus()
	_load_team_walkers()
	if args.get("welcome", false):
		Ui.toast("Chào mừng! Hãy tới Tiệm Kì Thú mở 3 trứng khởi đầu.")

## Concept status bar: avatar · name · level bar · Chiến Lực, currency pills with "+".
func status_bar() -> void:
	var m := Game.me
	var av := PanelContainer.new(); av.position = Vector2(12, 12); av.add_theme_stylebox_override("panel", Ui.box(Color("#fff3d6"), 50, Ui.GOLD, 5, 4)); add_child(av)
	var head := AtlasTexture.new(); head.atlas = Game.tex(Game.trainer_path())
	if head.atlas: head.region = Rect2(head.atlas.get_width() * 0.2, 0, head.atlas.get_width() * 0.6, head.atlas.get_width() * 0.6)
	var hi := TextureRect.new(); hi.texture = head; hi.custom_minimum_size = Vector2(78, 78); hi.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; hi.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED; av.add_child(hi)
	var nm := Ui.outlined(self, str(m.get("name", "")), 22); nm.position = Vector2(118, 12); nm.size = Vector2(300, 30); nm.autowrap_mode = TextServer.AUTOWRAP_OFF
	var lp := PanelContainer.new(); lp.position = Vector2(118, 46); lp.add_theme_stylebox_override("panel", Ui.box(Color("#6c4fd6"), 10, Color.WHITE, 2, 0)); add_child(lp)
	var ll := Ui.label(lp, "Lv.%d" % int(m.get("level", 1)), 16, Color.WHITE, true); ll.autowrap_mode = TextServer.AUTOWRAP_OFF
	# level bar from the server's real EXP (same curve as the server: 200 + level × 120 per level)
	var lvn := int(m.get("level", 1)); var e := int(m.get("exp", 0)); var need := 200; var lv := 1
	while e >= need and lv < 999: e -= need; lv += 1; need = 200 + lv * 120
	var xp := ProgressBar.new(); xp.position = Vector2(194, 52); xp.size = Vector2(150, 14); xp.show_percentage = false; xp.max_value = need; xp.value = e
	var fg := StyleBoxFlat.new(); fg.bg_color = Color("#ffcf4a"); fg.set_corner_radius_all(7); var bgs := StyleBoxFlat.new(); bgs.bg_color = Color(0, 0, 0, 0.45); bgs.set_corner_radius_all(7)
	xp.add_theme_stylebox_override("fill", fg); xp.add_theme_stylebox_override("background", bgs); add_child(xp)
	var pwp := PanelContainer.new(); pwp.position = Vector2(112, 78); pwp.add_theme_stylebox_override("panel", Ui.box(Color(0.55, 0.12, 0.2, 0.85), 14, Color("#ffb347"), 2, 2)); add_child(pwp)
	var pw := Ui.hbox(pwp, 4); Ui.icon(pw, "res://assets/ui/icons/ic_power.png", 24); Ui.outlined(pw, "Chiến Lực", 15, Color.WHITE); Ui.outlined(pw, Game.fmt(m.get("best_team_power", 0)), 22, Color("#ffe27a"))
	var x := 372.0
	for cur in [["BEAN", "ui_currency_mini_green_bean", "inventory"], ["STAR", "ui_currency_rainbow_star", "shop"]]:
		var c := PanelContainer.new(); c.position = Vector2(x, 18); c.custom_minimum_size = Vector2(166, 46); c.size = Vector2(166, 46)
		c.add_theme_stylebox_override("panel", Ui.dark_panel()); add_child(c)
		var h := Ui.hbox(c, 4); Ui.icon(h, "res://assets/ui/%s.webp" % cur[1], 34)
		var v := Ui.outlined(h, Game.fmt(Game.wallet.get(cur[0], 0)), 18); v.autowrap_mode = TextServer.AUTOWRAP_OFF; v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var plus := Button.new(); plus.text = "+"; plus.custom_minimum_size = Vector2(30, 30); plus.focus_mode = Control.FOCUS_NONE
		plus.add_theme_stylebox_override("normal", Ui.box(Color("#5fcf6b"), 15, Color.WHITE, 2, 0)); plus.add_theme_font_override("font", Ui.font_bold); plus.add_theme_font_size_override("font_size", 20)
		plus.size_flags_vertical = Control.SIZE_SHRINK_CENTER; plus.add_theme_stylebox_override("hover", Ui.box(Color("#7fe08a"), 15, Color.WHITE, 2, 0)); plus.add_theme_stylebox_override("pressed", Ui.box(Color("#4fb85b"), 15, Color.WHITE, 2, 0)); plus.pressed.connect(func(): Game.main.goto(cur[2])); h.add_child(plus)
		x += 174.0

func _menu_icon(gen_id: String, fallback: String) -> String:
	var p := "res://assets/ui/gen/%s.webp" % gen_id
	return p if Game.tex(p) else fallback

func side_menus() -> void:
	var left := Ui.vbox(self, 2); left.position = Vector2(4, 128)
	var right := Ui.vbox(self, 2); right.position = Vector2(630, 128)
	var badges := {}
	var ms := await Api.call_api("GET", "/v1/missions")
	if ms.ok: for x in ms.data.missions: if x.claimable: badges["missions"] = true
	var ml := await Api.call_api("GET", "/v1/mail")
	if ml.ok: for x in ml.data.mail: if not x.read or (x.hasItems and not x.claimed): badges["mail"] = true
	var items := [[left, "Nhiệm Vụ", "m_quest", "missions", {}], [left, "Điểm Danh", "m_checkin", "checkin", {}], [left, "Sự Kiện", "m_event", "activities", {}], [left, "Ưu Đãi", "m_offer", "inventory", {}],
		[right, "Hộp Thư", "m_mail", "mail", {}], [right, "Thành Tựu", "m_trophy", "missions", {"tab": "achievement"}], [right, "BXH", "m_rank", "more", {"tab": "board"}], [right, "Phúc Lợi", "m_welfare", "idle", {}]]
	for it in items:
		var b := Ui.side_button(it[0], it[1], _menu_icon(it[2], "res://assets/ui/icons/ic_star.png"), func():
			if it[3] == "idle": _claim_idle()
			else: Game.main.goto(it[3], it[4]), 82)
		if badges.has(it[3]):
			var dot := Panel.new(); var ds := StyleBoxFlat.new(); ds.bg_color = Color("#ff3b4f"); ds.set_corner_radius_all(10); ds.border_color = Color.WHITE; ds.set_border_width_all(2)
			dot.add_theme_stylebox_override("panel", ds); dot.position = Vector2(64, 0); dot.size = Vector2(16, 16); dot.size = Vector2(20, 20); dot.mouse_filter = Control.MOUSE_FILTER_IGNORE; b.add_child(dot)
	var deco := Ui.side_button(self, "Trang Trí", _menu_icon("m_decor", "res://assets/ui/icons/nav_home.png"), func(): Game.main.goto("decor")); deco.position = Vector2(4, 1000)
	var visit := Ui.side_button(self, "Tham Quan", _menu_icon("m_visit", "res://assets/ui/icons/nav_home.png"), func(): Game.main.goto("more", {"tab": "social"})); visit.position = Vector2(630, 1000)
	var charm := Ui.pill(self, "Hấp Dẫn: %s" % Game.fmt(Game.me.get("charm", 0)), "res://assets/ui/icons/ic_charm.png", Color(0.95, 0.42, 0.55, 0.9), 250); charm.position = Vector2(235, 1062)

func _claim_idle() -> void:
	var r := await Api.call_api("POST", "/v1/idle/claim", null, true)
	if not r.ok:
		show_err(r); return
	Ui.toast("Thu nhập treo máy: +%s Đậu Xanh Mini (%d phút)" % [Game.fmt(r.data.beans), int(r.data.minutes)])
	await Game.refresh_me(); Game.main.goto("home")

func _load_team_walkers() -> void:
	var t := await Api.call_api("GET", "/v1/teams/adventure")
	var pets := await Api.call_api("GET", "/v1/pets?sort=power")
	if not pets.ok or pets.data.pets.is_empty():
		return
	var ids: Array = t.data.slots if t.ok else []
	var shown := 0
	for p in pets.data.pets:
		if (ids.has(int(p.id)) or ids.max() == 0) and shown < 3:
			_add_walker("res://assets/pets/%s.webp" % p.formId, 170, false); shown += 1

var trainer_frames: Array[Texture2D] = []
var trainer_poses := {}
var trainer_idle: Texture2D

func _add_walker(path: String, h: float, trainer: bool) -> void:
	var s: TextureRect
	var size := Vector2(h * (0.66 if trainer else 1.0), h)
	if trainer:
		s = TextureRect.new(); s.texture = Game.tex(path); s.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; s.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED; s.size = size
		trainer_idle = s.texture
		var g := "girl" if str(Game.me.get("gender", "nam")) == "nu" else "boy"
		var outfit := str(Game.me.get("outfit", "thuong_ngay"))
		if outfit == "thuong_ngay":   # frame animation exists for the base outfit; other outfits use the outfit sprite + body motion
			for f in 6:
				var t := Game.tex("res://assets/ui/gen/walk_%s_%d.webp" % [g, f])
				if t: trainer_frames.append(t)
			for ps in ["sit", "sleep", "happy", "pet"]:
				var t2 := Game.tex("res://assets/ui/gen/pose_%s_%s.webp" % [g, ps])
				if t2: trainer_poses[ps] = t2
	else:
		var form := path.get_file().get_basename()
		s = PetAnim.make(form, size)
	s.pivot_offset = Vector2(s.size.x / 2, s.size.y)
	s.position = Vector2(WALK.position.x + randf() * WALK.size.x, WALK.position.y + randf() * WALK.size.y) - Vector2(s.size.x / 2, s.size.y)
	s.mouse_filter = Control.MOUSE_FILTER_STOP
	s.gui_input.connect(func(e):
		if e is InputEventScreenTouch and e.pressed or e is InputEventMouseButton and e.pressed:
			Sound.play("click")
			if s is PetAnim: (s as PetAnim).play_happy()
			elif trainer_poses.has("happy"): _pose(walkers[0], "happy", 1.2))
	room.add_child(s)
	walkers.append({"node": s, "target": s.position, "wait": randf() * 2.0, "trainer": trainer, "t": 0.0, "pose": ""})

func _pose(w: Dictionary, name: String, dur: float) -> void:
	if not trainer_poses.has(name): return
	w.pose = name; w.wait = dur; (w.node as TextureRect).texture = trainer_poses[name]

func _process(delta: float) -> void:
	# client-only life in the house: walk on the open floor (inside WALK, which avoids the painted furniture), rest, play
	for w in walkers:
		var n: TextureRect = w.node
		if not is_instance_valid(n): continue
		w.wait -= delta
		var d: Vector2 = w.target - n.position
		var moving: bool = d.length() > 4 and w.pose == ""
		if w.wait <= 0 and not moving:
			if w.pose != "":
				w.pose = ""
				if w.trainer: n.texture = trainer_idle
				if n is PetAnim: (n as PetAnim).set_sleep(false)
			var r := randf()
			if w.trainer and r < 0.25 and trainer_poses.size() > 0:
				_pose(w, ["sit", "happy", "pet", "sit"][randi() % 4] if randf() > 0.08 else "sleep", 2.5 + randf() * 3.0)
			elif not w.trainer and r < 0.12:
				(n as PetAnim).set_sleep(true); w.pose = "sleep"; w.wait = 4.0 + randf() * 4.0
			elif not w.trainer and r < 0.25:
				(n as PetAnim).play_happy(); w.wait = 1.0
			else:
				w.target = Vector2(WALK.position.x + randf() * WALK.size.x, WALK.position.y + randf() * WALK.size.y) - Vector2(n.size.x / 2, n.size.y)
				w.wait = 1.5 + randf() * 3.0
		if moving:
			var spd := 70.0 if w.trainer else (95.0 if (n is PetAnim and (n as PetAnim).body_type == "winged") else 80.0)
			n.position += d.normalized() * minf(spd * delta, d.length())
			n.flip_h = d.x > 0 if w.trainer else d.x < 0     # trainer frames face left; pet art faces right
			if w.trainer and trainer_frames.size() == 6:
				w.t += delta * 10.0; n.texture = trainer_frames[int(w.t) % 6]
			if n is PetAnim: (n as PetAnim).set_move(1.0)
		else:
			if w.trainer and w.pose == "": n.texture = trainer_idle
			if n is PetAnim: (n as PetAnim).set_move(0.0)
	walkers.sort_custom(func(a, b): return a.node.position.y + a.node.size.y < b.node.position.y + b.node.size.y)
	for i in walkers.size():
		if is_instance_valid(walkers[i].node):
			room.move_child(walkers[i].node, i + 1)
