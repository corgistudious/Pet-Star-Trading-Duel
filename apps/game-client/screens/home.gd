extends "res://screens/base.gd"
## Home: the player's own house. Trainer + team Pets wander on the client only (nothing is sent to the server).

var walkers := []
var room: Control
const WALK := Rect2(80, 560, 560, 360)

func build() -> void:
	background("res://assets/ui/bg_lobby_portrait.webp")
	room = Control.new(); Ui.fill(room); room.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(room)
	var pod := TextureRect.new(); pod.texture = Game.tex("res://assets/ui/ui_podium.webp"); pod.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; pod.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	pod.position = Vector2(170, 780); pod.size = Vector2(380, 230); pod.mouse_filter = Control.MOUSE_FILTER_IGNORE; room.add_child(pod)
	_add_walker("res://assets/ui/trainer_%s.webp" % ("girl" if str(Game.me.get("gender")) == "nu" else "boy"), 300, true)
	top_bar(); nav(); side_menus()
	_load_team_walkers()
	if args.get("welcome", false):
		Ui.toast("Chào mừng! Hãy tới Tiệm Kì Thú mở 3 trứng khởi đầu.")

func side_menus() -> void:
	var left := Ui.vbox(self, 10); left.position = Vector2(16, 150)
	var right := Ui.vbox(self, 10); right.position = Vector2(590, 150)
	var idle: Dictionary = Game.me.get("idlePending", {})
	for it in [[left, "Nhiệm Vụ", "ui_icon_center", func(): Game.main.goto("missions")], [left, "Điểm Danh", "ui_icon_gifts", func(): Game.main.goto("checkin")],
			[left, "Treo Máy", "ui_currency_mini_green_bean_chest", func(): _claim_idle()], [right, "Hộp Thư", "ui_icon_mail", func(): Game.main.goto("mail")],
			[right, "BXH", "ui_icon_season", func(): Game.main.goto("more", {"tab": "board"})], [left, "Hoạt Động", "ui_icon_center", func(): Game.main.goto("activities")], [right, "Trang Trí", "ui_icon_friends", func(): Game.main.goto("decor")], [right, "Túi Đồ", "ui_icon_gifts", func(): Game.main.goto("inventory")], [right, "Tham Quan", "ui_icon_friends", func(): Game.main.goto("more", {"tab": "social"})]]:
		var b := Button.new(); b.flat = true; b.custom_minimum_size = Vector2(114, 116); b.focus_mode = Control.FOCUS_NONE
		var v := VBoxContainer.new(); v.mouse_filter = Control.MOUSE_FILTER_IGNORE; Ui.fill(v); b.add_child(v)
		var ic := Ui.icon(v, "res://assets/ui/%s.webp" % it[2], 72)
		if ic.texture == null: ic.queue_free()
		var l := Ui.outlined(v, it[1], 20); l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; l.autowrap_mode = TextServer.AUTOWRAP_OFF
		if it[1] == "Treo Máy" and int(idle.get("minutes", 0)) > 0:
			var badge := Ui.outlined(v, "+%s" % Game.fmt(idle.beans), 18, Color("#b8ff9a")); badge.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		b.pressed.connect(it[3]); it[0].add_child(b)
	var charm := PanelContainer.new(); charm.add_theme_stylebox_override("panel", Ui.box(Color(1, 0.95, 0.97, 0.92), 30, Color("#ff9cc4"), 3)); add_child(charm)
	charm.position = Vector2(220, 1040)
	Ui.icon_text(charm, "ic_charm", "Hấp Dẫn: %s" % Game.fmt(Game.me.get("charm", 0)), 26, Color("#d1477a"))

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

func _add_walker(path: String, h: float, trainer: bool) -> void:
	var s := TextureRect.new(); s.texture = Game.tex(path); s.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; s.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	s.size = Vector2(h * (0.66 if trainer else 1.0), h); s.pivot_offset = Vector2(s.size.x / 2, s.size.y)
	s.position = Vector2(WALK.position.x + randf() * WALK.size.x, WALK.position.y + randf() * WALK.size.y) - Vector2(s.size.x / 2, s.size.y)
	s.mouse_filter = Control.MOUSE_FILTER_STOP
	s.gui_input.connect(func(e):
		if e is InputEventScreenTouch and e.pressed or e is InputEventMouseButton and e.pressed:
			var tw := s.create_tween(); tw.tween_property(s, "scale", Vector2(1.1, 0.9), 0.08); tw.tween_property(s, "scale", Vector2(0.95, 1.08), 0.1); tw.tween_property(s, "scale", Vector2.ONE, 0.12))
	room.add_child(s)
	walkers.append({"node": s, "target": s.position, "wait": randf() * 2.0})

func _process(delta: float) -> void:
	# client-only wander inside the walkable floor, depth-sorted by feet position (y-sort)
	for w in walkers:
		var n: TextureRect = w.node
		if not is_instance_valid(n):
			continue
		w.wait -= delta
		if w.wait <= 0 and n.position.distance_to(w.target) < 4:
			w.target = Vector2(WALK.position.x + randf() * WALK.size.x, WALK.position.y + randf() * WALK.size.y) - Vector2(n.size.x / 2, n.size.y)
			w.wait = 1.5 + randf() * 3.0
		var d: Vector2 = w.target - n.position
		if d.length() > 4:
			n.position += d.normalized() * minf(70.0 * delta, d.length())
			n.flip_h = d.x < 0
			n.rotation = sin(Time.get_ticks_msec() / 90.0) * 0.04
		else:
			n.rotation = 0
			n.scale.y = 1.0 + sin(Time.get_ticks_msec() / 400.0) * 0.015
	walkers.sort_custom(func(a, b): return a.node.position.y + a.node.size.y < b.node.position.y + b.node.size.y)
	for i in walkers.size():
		if is_instance_valid(walkers[i].node):
			room.move_child(walkers[i].node, i + 1)
