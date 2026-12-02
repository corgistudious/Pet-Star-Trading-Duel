extends "res://screens/base.gd"
## Tháp Kì Ảo · chuẩn bị (concept): Thông Tin Ải panel, boss on a stage, 6-slot team, Đội Hình / Đề Cử / Sắp Xếp, Chiến Lực Đội, Khiêu Chiến.
func build() -> void:
	var r := await Api.call_api("GET", "/v1/tower")
	if not r.ok:
		page("Tháp Kì Ảo", "res://assets/ui/final/bg_tower_floor.webp", 0.1); show_err(r); return
	var t: Dictionary = r.data; var n := int(t.next.n)
	page("Tháp Kì Ảo - Tầng %d" % n, "res://assets/ui/final/bg_tower_floor.webp", 0.05)
	var top := Control.new(); top.custom_minimum_size = Vector2(692, 380); body.add_child(top)
	# info panel
	var info := PanelContainer.new(); info.position = Vector2(0, 0); info.custom_minimum_size = Vector2(250, 0)
	info.add_theme_stylebox_override("panel", Ui.box(Color(0.2, 0.14, 0.42, 0.92), 18, Color("#b9a6ff"), 3, 6)); top.add_child(info)
	var iv := Ui.vbox(info, 4)
	Ui.label(iv, "Thông Tin Ải", 20, Color("#ffe9a8"), true, HORIZONTAL_ALIGNMENT_CENTER)
	Ui.label(iv, "Lực Chiến Đề Cử", 17, Color.WHITE)
	Ui.icon_text(iv, "ic_power", Game.fmt(t.next.recommendedPower), 22, Color("#ffd23f"))
	Ui.label(iv, "Thuộc Tính Địch", 17, Color.WHITE)
	var els := Ui.hbox(iv, 4); var seen := {}
	for e in t.next.enemies:
		if not seen.has(e.element): seen[e.element] = true; Ui.icon(els, "res://assets/ui/icons/el_%s.png" % e.element, 40)
	var counter := []
	for el in seen:
		for k in Game.config.get("strongAgainst", {}):
			if el in Game.config.strongAgainst[k] and not counter.has(k): counter.append(k)
	Ui.label(iv, "Đặc Biệt Ải", 17, Color("#ffd2e8"), true)
	Ui.label(iv, ("Dùng Pet hệ %s để gây thêm 25%% sát thương" % ", ".join(counter.map(func(x): return Game.element_name(x)))) if not counter.is_empty() else "Không có khắc chế đặc biệt", 15, Color.WHITE)
	# boss on its stage
	var boss: Dictionary = t.next.enemies[0]
	var sprite := Ui.icon(top, "res://assets/pets/%s.webp" % boss.formId, 250); sprite.position = Vector2(300, 20)
	var tw := sprite.create_tween().set_loops(); tw.tween_property(sprite, "position:y", 8.0, 1.0).set_trans(Tween.TRANS_SINE); tw.tween_property(sprite, "position:y", 20.0, 1.0).set_trans(Tween.TRANS_SINE)
	if t.next.boss:
		var bb := Ui.pill(top, "BOSS", "", Color("#d6334f"), 110); bb.position = Vector2(580, 0)
	var name_p := Ui.pill(top, "%s Lv.%d" % [boss.name.vi, int(boss.level)], "res://assets/ui/icons/el_%s.png" % boss.element, Color("#3b2d7a"), 380); name_p.position = Vector2(270, 300)
	var det := Ui.side_button(top, "Chi Tiết", "res://assets/ui/icons/ic_help.png", func(): _details(t.next), 64); det.position = Vector2(600, 270)
	# team panel
	var tp := PanelContainer.new(); tp.add_theme_stylebox_override("panel", Ui.box(Color(0.2, 0.14, 0.42, 0.9), 22, Color("#b9a6ff"), 3, 6)); body.add_child(tp)
	var tv := Ui.vbox(tp, 8)
	var team := await Api.call_api("GET", "/v1/teams/tower"); var pets := await Api.call_api("GET", "/v1/pets")
	var by := {}
	if pets.ok: for p in pets.data.pets: by[int(p.id)] = p
	var used := 0; var power := 0
	if team.ok: for id in team.data.slots: if int(id) != 0: used += 1; power += int(by.get(int(id), {}).get("power", 0))
	Ui.label(tv, "Đội Hình Xuất Chiến (%d/6)" % used, 22, Color.WHITE, true, HORIZONTAL_ALIGNMENT_CENTER)
	var row := Ui.hbox(tv, 8)
	var g := GridContainer.new(); g.columns = 3; g.add_theme_constant_override("h_separation", 8); g.add_theme_constant_override("v_separation", 8); row.add_child(g)
	for i in 6:
		var id := int(team.data.slots[i]) if team.ok else 0
		if id != 0 and by.has(id): Ui.pet_card(g, by[id], func(): Game.main.goto("pet_detail", {"id": id}), 176)
		else:
			var e := PanelContainer.new(); e.custom_minimum_size = Vector2(176, 208); e.add_theme_stylebox_override("panel", Ui.box(Color(1, 1, 1, 0.12), 20, Color("#b9a6ff"), 2, 0)); g.add_child(e)
			var lock_open: bool = team.ok and i < int(team.data.unlocked)
			var l := Ui.label(e, "+" if lock_open else "Mở ở Lv.%d" % int(team.data.unlockLevels[i].level) if team.ok else "", 22, Color("#d8c9ff"), true, HORIZONTAL_ALIGNMENT_CENTER); l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	var sb := Ui.vbox(row, 6)
	Ui.side_button(sb, "Đội Hình", "res://assets/ui/icons/nav_pet.png", func(): Game.main.goto("team", {"mode": "tower", "back": "tower_prep"}), 64)
	Ui.side_button(sb, "Đề Cử", "res://assets/ui/icons/ic_star.png", func(): Game.main.goto("team", {"mode": "tower", "back": "tower_prep", "recommend": true}), 64)
	Ui.side_button(sb, "Sắp Xếp", "res://assets/ui/icons/nav_more.png", func(): Game.main.goto("team", {"mode": "tower", "back": "tower_prep"}), 64)
	var pw := Ui.icon_text(tv, "ic_power", "Chiến Lực Đội:  %s" % Game.fmt(power), 26, Color("#ffd23f")); pw.alignment = BoxContainer.ALIGNMENT_CENTER
	var go := Ui.button(body, "  Khiêu Chiến", func(): Game.main.goto("battle", {"kind": "tower", "n": n}), "gold", 38, 104)
	go.icon = Game.tex("res://assets/ui/icons/nav_adventure.png"); go.add_theme_constant_override("icon_max_width", 60)

func _details(nx: Dictionary) -> void:
	var v := modal("Đội hình địch")
	for e in nx.enemies:
		var h := Ui.hbox(v, 8)
		Ui.icon(h, "res://assets/pets/%s.webp" % e.formId, 80)
		Ui.label(h, "%s · %s · Lv.%d · %d sao" % [e.name.vi, Game.element_name(e.element), int(e.level), int(e.stars)], 20)
	Ui.label(v, "Thưởng lần đầu:", 20, Ui.PURPLE, true)
	var g := Ui.hbox(v, 6)
	for k in nx.get("reward", {}).get("items", {}): Ui.reward_tile(g, k, nx.reward.items[k], 84)
