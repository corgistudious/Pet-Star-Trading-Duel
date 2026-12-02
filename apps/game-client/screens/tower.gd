extends "res://screens/base.gd"
## Tháp Kì Ảo (concept layout): side menu left, floor list over the tower, progress panel right, Khiêu Chiến at the bottom.
## Endless floors; only the next floor can be challenged; defeat keeps progress. Tower art is drawn procedurally (interim).

func build() -> void:
	var root := fixed_page("Tháp Kì Ảo", "bg_tower", "res://assets/ui/bg_lobby_portrait.webp")
	var r := await Api.call_api("GET", "/v1/tower")
	if not r.ok:
		show_err(r); return
	var t: Dictionary = r.data
	var nxt := int(t.next.n); var top_cleared := int(t.highest)
	var stage := Control.new(); stage.position = Vector2(14, 104); stage.size = Vector2(692, 880); stage.mouse_filter = Control.MOUSE_FILTER_IGNORE; root.add_child(stage)
	# left side menu
	var side := Ui.vbox(stage, 2); side.position = Vector2(-6, 0)
	Ui.side_button(side, "Thưởng\nTheo Mốc", ("res://assets/ui/gen/chest_gold.webp" if Game.tex("res://assets/ui/gen/chest_gold.webp") else "res://assets/ui/icons/chest_gold.png"), func(): Game.main.goto("tower_rewards"), 84)
	Ui.side_button(side, "BXH", "res://assets/ui/ui_podium.webp", func(): Game.main.goto("more", {"tab": "board"}), 84)
	Ui.side_button(side, "Cửa Hàng\nTháp", "res://assets/ui/gen/m_offer.webp" if Game.tex("res://assets/ui/gen/m_offer.webp") else "res://assets/ui/icons/nav_shop.png", func(): Game.main.goto("gear"), 84)
	Ui.side_button(side, "Thành Tích", "res://assets/ui/gen/m_trophy.webp" if Game.tex("res://assets/ui/gen/m_trophy.webp") else "res://assets/ui/icons/ic_star.png", func(): Game.main.goto("missions", {"tab": "main"}), 84)
	# floor list: upcoming milestones (locked), the floor to challenge (gold), the last cleared floors (check)
	var floors := Ui.vbox(stage, 10); floors.position = Vector2(205, 0)
	var miles := []
	for m in t.milestones: if int(m.floor) > nxt: miles.append(int(m.floor))
	miles.reverse()
	for f in miles.slice(maxi(0, miles.size() - 5)): Ui.pill(floors, "Tầng %d" % f, "res://assets/ui/icons/ic_lock.png")
	Ui.pill(floors, "Tầng %d" % nxt, "res://assets/ui/icons/nav_adventure.png", Ui.GOLD, 250)
	for f in [nxt - 1, nxt - 2]:
		if f >= 1: Ui.pill(floors, "Tầng %d" % f, "res://assets/ui/icons/ic_check.png")
	# progress panel
	var pp := PanelContainer.new(); pp.position = Vector2(468, 0); pp.custom_minimum_size = Vector2(224, 0)
	pp.add_theme_stylebox_override("panel", Ui.box(Color(0.22, 0.16, 0.45, 0.92), 22, Color("#b9a6ff"), 3, 6)); stage.add_child(pp)
	var pv := Ui.vbox(pp, 4)
	Ui.label(pv, "Tiến Độ", 22, Color("#ffe9a8"), true, HORIZONTAL_ALIGNMENT_CENTER)
	Ui.label(pv, "Tầng cao nhất", 18, Color.WHITE, false, HORIZONTAL_ALIGNMENT_CENTER)
	Ui.label(pv, str(top_cleared), 30, Color("#ffd23f"), true, HORIZONTAL_ALIGNMENT_CENTER)
	Ui.label(pv, "XH toàn server", 18, Color.WHITE, false, HORIZONTAL_ALIGNMENT_CENTER)
	Ui.label(pv, ("#%d" % int(t.rank)) if t.rank != null else "—", 28, Color("#ffd23f"), true, HORIZONTAL_ALIGNMENT_CENTER)
	var nm := {}
	for m in t.milestones: if not m.reached and nm.is_empty(): nm = m
	if not nm.is_empty():
		var gi := Ui.icon(pv, ("res://assets/ui/gen/chest_gold.webp" if Game.tex("res://assets/ui/gen/chest_gold.webp") else "res://assets/ui/icons/chest_gold.png"), 72); gi.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		Ui.label(pv, "Thưởng\nTầng %d" % int(nm.floor), 18, Color.WHITE, true, HORIZONTAL_ALIGNMENT_CENTER)
		var g := GridContainer.new(); g.columns = 2; pv.add_child(g)
		var shown := 0
		for k in nm.reward:
			if shown < 4: Ui.reward_tile(g, k, nm.reward[k], 92); shown += 1
	var go := Ui.button(root, "  Khiêu Chiến", func(): Game.main.goto("tower_prep"), "gold", 38, 104); go.position = Vector2(150, 1010); go.size = Vector2(420, 104)
	go.icon = Game.tex("res://assets/ui/icons/nav_adventure.png"); go.expand_icon = false; go.add_theme_constant_override("icon_max_width", 60)


static func _items(d: Dictionary) -> String:
	var names := {"BEAN": "Đậu Xanh", "STAR": "Sao Ngũ Sắc", "enhance_stone": "Đá cường hóa", "equip_shard_cam": "Mảnh TB Cam", "equip_cam": "Trang bị Cam", "equip_shard_do": "Mảnh TB Đỏ",
		"equip_do_chance": "Cơ hội TB Đỏ", "chest_tower": "Rương Tháp", "pet_shard": "Mảnh Pet", "exp": "EXP", "refine_stone": "Đá Tinh Luyện", "arena_coin": "Xu Đấu Trường",
		"academy_book": "Sách Học Viện", "pet_food": "Thức ăn Pet", "ticket_trung_cao_cap": "Vé Trứng Cao Cấp", "ticket_trung_than_bi": "Vé Trứng Thần Bí",
		"ticket_trung_thuong": "Vé Trứng Thường", "equip_box_adv": "Hộp trang bị"}
	var out := []
	for k in d: out.append("%s ×%s" % [names.get(k, k), Game.fmt(d[k])])
	return ", ".join(out)
