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
	status_bar(); nav(); side_menus()
	_load_team_walkers()
	if args.get("welcome", false):
		Ui.toast("Chào mừng! Hãy tới Tiệm Kì Thú mở 3 trứng khởi đầu.")

## Concept status bar: avatar · name · level bar · Chiến Lực, currency pills with "+".
func status_bar() -> void:
	var m := Game.me
	var bar := Ui.margin(self, 10, 10, 10, 0); bar.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	var row := Ui.hbox(bar, 8)
	# avatar in a gold ring (head crop of the current outfit sprite)
	var av := PanelContainer.new(); av.add_theme_stylebox_override("panel", Ui.box(Color("#fff3d6"), 48, Color("#ffcf4a"), 5, 4)); av.size_flags_vertical = Control.SIZE_SHRINK_BEGIN; row.add_child(av)
	var head := AtlasTexture.new(); head.atlas = Game.tex(Game.trainer_path())
	if head.atlas: head.region = Rect2(head.atlas.get_width() * 0.2, 0, head.atlas.get_width() * 0.6, head.atlas.get_width() * 0.6)
	var hi := TextureRect.new(); hi.texture = head; hi.custom_minimum_size = Vector2(84, 84); hi.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; hi.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED; av.add_child(hi)
	# name / level+exp / power, stacked with real spacing
	var info := Ui.vbox(row, 6); info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var nm := Ui.outlined(info, str(m.get("name", "")), 22); nm.autowrap_mode = TextServer.AUTOWRAP_OFF; nm.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS; nm.custom_minimum_size.x = 150
	var lvrow := Ui.hbox(info, 6)
	var lp := PanelContainer.new(); var ls := Ui.box(Color("#6c4fd6"), 10, Color("#fff7e6"), 2, 0); ls.content_margin_left = 8; ls.content_margin_right = 8; ls.content_margin_top = 1; ls.content_margin_bottom = 1
	lp.add_theme_stylebox_override("panel", ls); lvrow.add_child(lp)
	var ll := Label.new(); ll.text = "Lv.%d" % int(m.get("level", 1)); ll.add_theme_font_override("font", Ui.font_bold); ll.add_theme_font_size_override("font_size", 16); ll.add_theme_color_override("font_color", Color.WHITE); lp.add_child(ll)
	var e := int(m.get("exp", 0)); var need := 200; var lv := 1
	while e >= need and lv < 999:
		e -= need; lv += 1; need = 200 + lv * 120
	var xp := ProgressBar.new(); xp.custom_minimum_size = Vector2(120, 14); xp.show_percentage = false; xp.max_value = need; xp.value = e; xp.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var fg := StyleBoxFlat.new(); fg.bg_color = Color("#ffcf4a"); fg.set_corner_radius_all(7); var bgs := StyleBoxFlat.new(); bgs.bg_color = Color(0.1, 0.06, 0.25, 0.7); bgs.set_corner_radius_all(7); bgs.border_color = Color("#fff7e6"); bgs.set_border_width_all(1)
	xp.add_theme_stylebox_override("fill", fg); xp.add_theme_stylebox_override("background", bgs); lvrow.add_child(xp)
	var pwp := PanelContainer.new(); var ps := Ui.box(Color(0.62, 0.14, 0.18, 0.92), 14, Color("#ffb347"), 2, 3); ps.content_margin_left = 8; ps.content_margin_right = 12; ps.content_margin_top = 2; ps.content_margin_bottom = 2
	pwp.add_theme_stylebox_override("panel", ps); pwp.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN; info.add_child(pwp)
	var pw := Ui.hbox(pwp, 6); Ui.icon(pw, "res://assets/ui/icons/ic_power.png", 24)
	var pl := Ui.outlined(pw, "Chiến Lực", 14, Color("#ffe9c7")); pl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	var pv := Ui.outlined(pw, Game.fmt(m.get("best_team_power", 0)), 21, Color("#ffe27a")); pv.autowrap_mode = TextServer.AUTOWRAP_OFF
	# currencies (top right)
	var cur_box := Ui.vbox(row, 6); cur_box.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	for cur in [["BEAN", "ui_currency_mini_green_bean", "inventory"], ["STAR", "ui_currency_rainbow_star", "shop"]]:
		var c := PanelContainer.new(); var cs := Ui.box(Color(0.15, 0.1, 0.35, 0.85), 22, Color("#fff7e6"), 2, 3); cs.content_margin_top = 3; cs.content_margin_bottom = 3; cs.content_margin_left = 6; cs.content_margin_right = 4
		c.add_theme_stylebox_override("panel", cs); c.custom_minimum_size = Vector2(168, 0); cur_box.add_child(c)
		var h := Ui.hbox(c, 4); Ui.icon(h, "res://assets/ui/%s.webp" % cur[1], 30)
		var v := Ui.outlined(h, Game.fmt(Game.wallet.get(cur[0], 0)), 18); v.autowrap_mode = TextServer.AUTOWRAP_OFF; v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var plus := Button.new(); plus.text = "+"; plus.custom_minimum_size = Vector2(30, 30); plus.focus_mode = Control.FOCUS_NONE
		var pst := Ui.btn_style(Color("#78dd76"), Color("#3aa94b")); pst.set_corner_radius_all(15); pst.content_margin_top = 0; pst.content_margin_bottom = 2; pst.content_margin_left = 0; pst.content_margin_right = 0
		plus.add_theme_stylebox_override("normal", pst); plus.add_theme_stylebox_override("hover", pst); plus.add_theme_stylebox_override("pressed", pst)
		plus.add_theme_color_override("font_color", Color.WHITE); plus.add_theme_font_size_override("font_size", 20)
		plus.pressed.connect(func(): Game.main.goto(cur[2])); h.add_child(plus)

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

# ======================= life in the house (client only; nothing is sent to the server) =======================
const FLOOR := [Vector2(170, 985), Vector2(830, 965), Vector2(995, 1010), Vector2(1000, 1330), Vector2(120, 1330), Vector2(110, 1190)]   # walkable floor in loft-background coords
const BLOCKED := [Rect2(820, 860, 160, 150), Rect2(0, 740, 175, 270), Rect2(0, 1000, 95, 190)]   # side table, aquarium, plant (painted furniture)
const CELL := 22.0
var astar := AStarGrid2D.new()
var grid_origin := Vector2.ZERO
var trainer: TextureRect
var t_state := {"path": PackedVector2Array(), "dist": 0.0, "wait": 1.5, "pose": "", "dir": "f"}
var frames := {"f": [], "b": [], "idle": []}
var poses := {}
var idle_tex: Texture2D
var trail: Array[Vector2] = []
var followers: Array = []
var facing := Vector2(-1, 0)

func _build_nav(extra_blocks: Array) -> void:
	var a := bg_point(0, 900); var b := bg_point(1024, 1340)
	grid_origin = a
	astar.region = Rect2i(0, 0, int((b.x - a.x) / CELL) + 1, int((b.y - a.y) / CELL) + 1)
	astar.cell_size = Vector2(CELL, CELL); astar.offset = a; astar.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	astar.update()
	var poly := PackedVector2Array(); for p in FLOOR: poly.append(bg_point(p.x, p.y))
	var rects := []; for r in BLOCKED: rects.append(Rect2(bg_point(r.position.x, r.position.y), bg_point(r.end.x, r.end.y) - bg_point(r.position.x, r.position.y)))
	rects.append_array(extra_blocks)
	for x in astar.region.size.x:
		for y in astar.region.size.y:
			var c := a + Vector2(x + 0.5, y + 0.5) * CELL
			var ok := Geometry2D.is_point_in_polygon(c, poly)
			for r in rects: if (r as Rect2).grow(10).has_point(c): ok = false
			astar.set_point_solid(Vector2i(x, y), not ok)

func _cell(p: Vector2) -> Vector2i:
	return Vector2i(clampi(int((p.x - grid_origin.x) / CELL), 0, astar.region.size.x - 1), clampi(int((p.y - grid_origin.y) / CELL), 0, astar.region.size.y - 1))

func _random_free() -> Vector2i:
	for k in 60:
		var c := Vector2i(randi() % astar.region.size.x, randi() % astar.region.size.y)
		if not astar.is_point_solid(c): return c
	return _cell(trainer.position + Vector2(trainer.size.x / 2, trainer.size.y))

func _nearest_free(c: Vector2i) -> Vector2i:
	if not astar.is_point_solid(c): return c
	for r in range(1, 12):
		for dx in range(-r, r + 1):
			for dy in [-r, r]:
				var q := Vector2i(c.x + dx, c.y + dy)
				if astar.region.has_point(q) and not astar.is_point_solid(q): return q
	return c

func _feet(n: Control) -> Vector2:
	return n.position + Vector2(n.size.x / 2, n.size.y)

func _set_feet(n: Control, p: Vector2) -> void:
	n.position = p - Vector2(n.size.x / 2, n.size.y)

## Called after the outfit changes: swaps every walk/idle/pose frame set while the trainer keeps walking.
func refresh_look() -> void:
	frames = {"f": [], "b": [], "idle": []}; poses = {}
	_load_frames(); idle_tex = Game.tex(Game.trainer_path())
	if trainer and t_state.path.is_empty() and t_state.pose == "": trainer.texture = idle_tex

func _load_frames() -> void:
	var g := "girl" if str(Game.me.get("gender", "nam")) == "nu" else "boy"
	var o := str(Game.me.get("outfit", "thuong_ngay")); var look := "hd" if o == "thuong_ngay" else o
	for d in ["f", "b"]:
		for i in 8:
			var t := Game.tex("res://assets/ui/gen/walk%s_%s_%s_%d.webp" % [d, g, look, i])
			if t: frames[d].append(t)
	if frames.f.is_empty() and look == "hd":   # older 6-frame cycle
		for i in 6:
			var t := Game.tex("res://assets/ui/gen/walk_%s_%d.webp" % [g, i])
			if t: frames.f.append(t)
	if frames.b.is_empty(): frames.b = frames.f
	for i in 4:
		var t := Game.tex("res://assets/ui/gen/idle_%s_%d.webp" % [g, i])
		if t and look == "hd": frames.idle.append(t)
	for ps in ["sit", "sleep", "happy", "pet"]:
		var t := Game.tex("res://assets/ui/gen/pose_%s_%s_%s.webp" % [g, look, ps])
		if t == null and look == "hd": t = Game.tex("res://assets/ui/gen/pose_%s_%s.webp" % [g, ps])
		if t: poses[ps] = t

func _load_team_walkers() -> void:
	# purchased furniture placed in the real house (from the saved layout) + obstacles for pathfinding
	var blocks := []
	var h := await Api.call_api("GET", "/v1/home")
	var shop := await Api.call_api("GET", "/v1/home/shop")
	if h.ok and shop.ok:
		var cat := {}
		for f in shop.data.furniture: cat[f.id] = f
		var n := float(h.data.grid)
		var a := bg_point(300, 1010); var b := bg_point(960, 1320)
		for p in h.data.layout:
			var f: Dictionary = cat.get(p.id, {})
			if f.is_empty(): continue
			var cw := (b.x - a.x) / n; var ch := (b.y - a.y) / n
			var rect := Rect2(a + Vector2(float(p.x) * cw, float(p.y) * ch), Vector2(float(f.w) * cw, float(f.h) * ch))
			var t: Texture2D = Game.art(str(p.id))
			if t == null: continue
			var spr := TextureRect.new(); spr.texture = t; spr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; spr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
			var side := maxf(rect.size.x, rect.size.y) * 1.25
			spr.size = Vector2(side, side); spr.position = Vector2(rect.get_center().x - side / 2, rect.end.y - side); spr.mouse_filter = Control.MOUSE_FILTER_IGNORE
			room.add_child(spr); followers.append({"static": spr})
			blocks.append(rect)
	_build_nav(blocks)
	_load_frames()
	trainer = TextureRect.new(); idle_tex = Game.tex(Game.trainer_path()); trainer.texture = idle_tex
	trainer.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; trainer.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED; trainer.size = Vector2(210, 300); trainer.pivot_offset = Vector2(105, 300)
	trainer.mouse_filter = Control.MOUSE_FILTER_STOP
	trainer.gui_input.connect(func(e):
		if (e is InputEventMouseButton or e is InputEventScreenTouch) and e.pressed: _pose("happy", 1.2))
	room.add_child(trainer)
	_set_feet(trainer, astar.get_point_position(_nearest_free(_cell(bg_point(560, 1080)))) + Vector2(CELL / 2, CELL / 2))
	# only Pets in the battle team follow the trainer
	var t := await Api.call_api("GET", "/v1/teams/adventure")
	var pets := await Api.call_api("GET", "/v1/pets")
	if not (t.ok and pets.ok): return
	var by := {}
	for p in pets.data.pets: by[int(p.id)] = p
	var k := 0
	for id in t.data.slots:
		if int(id) == 0 or not by.has(int(id)): continue
		var pa := PetAnim.make(str(by[int(id)].formId), Vector2(130, 120))
		pa.mouse_filter = Control.MOUSE_FILTER_STOP
		pa.gui_input.connect(func(e):
			if (e is InputEventMouseButton or e is InputEventScreenTouch) and e.pressed: pa.play_happy(); Sound.play("click"))
		room.add_child(pa)
		_set_feet(pa, _feet(trainer) + Vector2(-60 - 40 * k, 20 + 12 * (k % 2)))
		followers.append({"pet": pa, "slot": k, "side": -1.0 if k % 2 == 0 else 1.0})
		k += 1

func _pose(name: String, dur: float) -> void:
	if not poses.has(name) or trainer == null: return
	t_state.pose = name; t_state.wait = dur; t_state.path = PackedVector2Array(); trainer.texture = poses[name]

func _process(delta: float) -> void:
	if trainer == null: return
	var fp := _feet(trainer)
	t_state.wait -= delta
	# ---- trainer: purposeful walks on the A* path, idle / poses in between
	if t_state.path.size() > 0:
		var target: Vector2 = t_state.path[0] + Vector2(CELL / 2, CELL / 2)
		var d := target - fp
		var step := 78.0 * delta
		if d.length() <= step:
			t_state.path.remove_at(0)
			_set_feet(trainer, target)
		else:
			_set_feet(trainer, fp + d.normalized() * step)
		t_state.dist += step
		if absf(d.x) > 2: trainer.flip_h = d.x > 0          # walk frames face left
		var dir := "b" if d.y < -absf(d.x) * 0.35 else "f"
		var fr: Array = frames[dir]
		if fr.size() > 0: trainer.texture = fr[int(t_state.dist / 15.0) % fr.size()]   # frame advances with distance → no foot sliding
		trail.push_front(_feet(trainer))
		if trail.size() > 400: trail.resize(400)
		if t_state.path.is_empty(): t_state.wait = 1.5 + randf() * 2.5
	else:
		if t_state.pose == "":
			if frames.idle.size() > 0: trainer.texture = frames.idle[int(Time.get_ticks_msec() / 350) % frames.idle.size()]
			else: trainer.texture = idle_tex
		if t_state.wait <= 0:
			if t_state.pose != "":
				t_state.pose = ""; t_state.wait = 0.6
			else:
				var r := randf()
				if r < 0.18: _pose("sit", 3.0 + randf() * 2.0)
				elif r < 0.26 and followers.size() > 0: _pose("pet", 2.5)
				elif r < 0.30: _pose("sleep", 5.0)
				else:
					var path := astar.get_point_path(_nearest_free(_cell(fp)), _random_free())
					if path.size() > 3: t_state.path = path
					else: t_state.wait = 0.5
	# ---- followers: walk to their spot behind the trainer along the trail, keep spacing, idle when close
	var pets_only := followers.filter(func(f): return f.has("pet"))
	# formation behind the trainer relative to where they are heading: two flanking slots, then a second row
	var head := facing
	if trail.size() > 8 and trail[0].distance_to(trail[8]) > 4: head = (trail[0] - trail[8]).normalized()
	facing = facing.lerp(head, minf(1.0, delta * 3.0)).normalized()
	var side_v := Vector2(-facing.y, facing.x)
	for f in pets_only:
		var pa: PetAnim = f.pet
		var slot := int(f.slot)
		var back := 95.0 + 85.0 * float(slot / 2)
		var lat: float = (80.0 if slot % 2 == 0 else -80.0) * (0.0 if slot == 2 else 1.0) + (40.0 if slot >= 3 else 0.0) * float(f.side)
		var goal: Vector2 = fp - facing * back + side_v * lat
		goal = astar.get_point_position(_nearest_free(_cell(goal))) + Vector2(CELL / 2, CELL / 2)
		var pp := _feet(pa)
		for o in pets_only:   # separation: never stack on another Pet
			if o != f:
				var away: Vector2 = pp - _feet(o.pet)
				if away.length() < 105 and away.length() > 0.1: goal += away.normalized() * (105 - away.length()) * 0.6
		var away_t := pp - fp   # never stand on / hide the trainer
		if away_t.length() < 90 and away_t.length() > 0.1: goal += away_t.normalized() * (90 - away_t.length())
		var dd := goal - pp
		var spd := 110.0 if dd.length() > 120 else 76.0
		if dd.length() > 8:
			_set_feet(pa, pp + dd.normalized() * minf(spd * delta, dd.length()))
			if absf(dd.x) > 3: pa.flip_h = dd.x < 0
			pa.set_move(1.0 if spd < 100 else 1.5)
		else:
			pa.set_move(0.0)
			if absf(fp.x - pp.x) > 10: pa.flip_h = fp.x < pp.x   # idle Pets look at their trainer
			if t_state.pose == "pet" and randf() < 0.01: pa.play_happy()
	# ---- depth sort by feet (y-sort): furniture, trainer and Pets overlap correctly
	var nodes := [trainer]
	for f in followers: nodes.append(f.pet if f.has("pet") else f.static)
	nodes.sort_custom(func(x, y): return _feet(x).y < _feet(y).y)
	for i in nodes.size(): room.move_child(nodes[i], i)
