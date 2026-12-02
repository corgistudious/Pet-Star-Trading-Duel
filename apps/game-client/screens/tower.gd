extends "res://screens/base.gd"
## Tháp Kì Ảo: endless floors; only the next floor can be challenged; defeat keeps progress.

func build() -> void:
	page("Tháp Kì Ảo", "res://assets/ui/bg_duel_board_portrait.webp", 0.15)
	var r := await Api.call_api("GET", "/v1/tower")
	if not r.ok:
		show_err(r); return
	var t: Dictionary = r.data
	var top := Ui.hbox(body, 12)
	var floors := Ui.vbox(top, 8); floors.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var nxt := int(t.next.n)
	for f in [nxt + 3, nxt + 2, nxt + 1, nxt, nxt - 1, nxt - 2]:
		if f < 1: continue
		var done: bool = f <= int(t.highest)
		var p := PanelContainer.new(); p.add_theme_stylebox_override("panel", Ui.box(Color("#ffd75e") if f == nxt else (Color("#efe9ff") if done else Color(0.2, 0.15, 0.4, 0.8)), 30, Color.WHITE, 3)); floors.add_child(p)
		Ui.label(p, "Tầng %d  %s" % [f, "Đã qua" if done else ("Khiêu chiến" if f == nxt else "Chưa mở")], 26, Ui.INK if f == nxt or done else Color.WHITE, true)
	var side := Ui.panel(top, Color(0.15, 0.1, 0.35, 0.88)); side.custom_minimum_size.x = 250
	var sv := Ui.vbox(side, 6)
	Ui.label(sv, "Tiến Độ", 24, Color("#ffe9a8"), true)
	Ui.label(sv, "Tầng cao nhất\n%d" % int(t.highest), 24, Color.WHITE, true)
	Ui.label(sv, "XH toàn server\n%s" % ("#%d" % int(t.rank) if t.rank != null else "—"), 22, Color.WHITE)
	var nxt_ms := {}
	for m in t.milestones:
		if not m.reached:
			nxt_ms = m; break
	if not nxt_ms.is_empty():
		Ui.label(sv, "Thưởng tầng %d:" % int(nxt_ms.floor), 20, Color("#ffd2e8"), true)
		Ui.label(sv, _items(nxt_ms.reward), 18, Color.WHITE)
	var prep := Ui.panel(body)
	var pv := Ui.vbox(prep, 8)
	Ui.label(pv, "Tầng %d%s · Chiến lực đề cử %s" % [nxt, " — BOSS" if t.next.boss else "", Game.fmt(t.next.recommendedPower)], 24, Ui.PURPLE, true)
	var els := {}
	for e in t.next.enemies: els[Game.element_name(e.element)] = true
	Ui.label(pv, "Thuộc tính địch: %s" % ", ".join(els.keys()), 22)
	var g := GridContainer.new(); g.columns = 6; pv.add_child(g)
	for e in t.next.enemies: Ui.icon(g, "res://assets/pets/%s.webp" % e.formId, 96)
	Ui.label(pv, "Thưởng lần đầu: " + _items(t.next.reward.items), 20)
	var row := Ui.hbox(body, 10)
	Ui.button(row, "Đội Hình", func(): Game.main.goto("team", {"mode": "tower", "back": "tower"}), "purple", 26, 84).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(row, "Khiêu Chiến", func(): Game.main.goto("battle", {"kind": "tower", "n": nxt}), "gold", 32, 96).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var ms := Ui.panel(body); var mv := Ui.vbox(ms, 4)
	Ui.label(mv, "Thưởng Theo Mốc", 26, Ui.PURPLE, true)
	for m in t.milestones:
		Ui.label(mv, "%s Tầng %d: %s" % ["Đã đạt ·" if m.reached else "•", int(m.floor), _items(m.reward)], 20)

static func _items(d: Dictionary) -> String:
	var names := {"BEAN": "Đậu Xanh", "STAR": "Sao Ngũ Sắc", "enhance_stone": "Đá cường hóa", "equip_shard_cam": "Mảnh TB Cam", "equip_cam": "Trang bị Cam", "equip_shard_do": "Mảnh TB Đỏ", "equip_do_chance": "Cơ hội TB Đỏ", "chest_tower": "Rương Tháp", "pet_shard": "Mảnh Pet", "egg_cao_cap": "Trứng Cao Cấp", "exp": "EXP", "refine_stone": "Đá Tinh Luyện", "arena_coin": "Xu Đấu Trường", "academy_book": "Sách Học Viện", "pet_food": "Thức ăn Pet", "ticket_trung_cao_cap": "Vé Trứng Cao Cấp", "ticket_trung_than_bi": "Vé Trứng Thần Bí", "ticket_trung_thuong": "Vé Trứng Thường", "equip_box_adv": "Hộp trang bị"}
	var out := []
	for k in d: out.append("%s ×%s" % [names.get(k, k), Game.fmt(d[k])])
	return ", ".join(out)
