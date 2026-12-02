extends "res://screens/base.gd"
## Thưởng Theo Mốc (concept): tabs, milestone rows with state, floor pill, chest and reward tiles.
var tab := "progress"
func build() -> void:
	page("Thưởng Theo Mốc", "res://assets/ui/final/bg_tower_floor.webp", 0.45)
	tab = str(args.get("tab", "progress"))
	var row := Ui.hbox(body, 6)
	for t in [["progress", "Thưởng Tiến Độ"], ["daily", "Thưởng Ngày"], ["rank", "Thưởng XH"]]:
		Ui.button(row, t[1], func(): Game.main.goto("tower_rewards", {"tab": t[0]}), "gold" if tab == t[0] else "gray", 19, 60).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var list := PanelContainer.new(); list.add_theme_stylebox_override("panel", Ui.box(Color(0.2, 0.14, 0.42, 0.85), 22, Color("#b9a6ff"), 3, 6)); body.add_child(list)
	var lv := Ui.vbox(list, 10)
	if tab == "progress":
		var r := await Api.call_api("GET", "/v1/tower")
		if not r.ok: show_err(r); return
		var ms: Array = r.data.milestones.duplicate(); ms.reverse()
		var chests := ["chest_purple", "chest_gold", "chest_gold", "chest_blue", "chest_gold", "chest_blue"]
		for i in ms.size():
			var m: Dictionary = ms[i]
			var p := PanelContainer.new(); p.add_theme_stylebox_override("panel", Ui.box(Color(1, 1, 1, 0.1), 18, Color("#8f7be0"), 2, 0)); lv.add_child(p)
			var h := Ui.hbox(p, 8)
			Ui.icon(h, "res://assets/ui/icons/%s.png" % ("ic_check" if m.reached else "ic_star"), 44)
			Ui.pill(h, "Tầng %d" % int(m.floor), "", Color("#3b2d7a"), 150)
			Ui.icon(h, ("res://assets/ui/gen/%s.webp" if Game.tex("res://assets/ui/gen/%s.webp" % chests[i % chests.size()]) else "res://assets/ui/icons/%s.png") % chests[i % chests.size()], 76)
			var shown := 0
			for k in m.reward:
				if shown < 3: Ui.reward_tile(h, k, m.reward[k], 84); shown += 1
		Ui.label(body, "Phần thưởng mốc được trao ngay khi vượt tầng lần đầu (máy chủ ghi nhận, không nhận lặp).", 18, Color.WHITE)
	elif tab == "daily":
		var r := await Api.call_api("GET", "/v1/missions")
		if not r.ok: show_err(r); return
		for m in r.data.missions:
			if m.type == "daily" and (m.event if m.has("event") else "") == "" and not (str(m.id) in ["d_battle", "d_boss", "d_arena"]): continue
			var p := PanelContainer.new(); p.add_theme_stylebox_override("panel", Ui.box(Color(1, 1, 1, 0.1), 18, Color("#8f7be0"), 2, 0)); lv.add_child(p)
			var h := Ui.hbox(p, 8)
			Ui.icon(h, "res://assets/ui/icons/%s.png" % ("ic_check" if m.claimed else "ic_star"), 44)
			var l := Ui.label(h, "%s (%d/%d)" % [m.name, int(m.progress), int(m.target)], 19, Color.WHITE, true); l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			for k in m.items: Ui.reward_tile(h, k, m.items[k], 76)
		Ui.button(body, "Đến Nhiệm Vụ", func(): Game.main.goto("missions"), "gold", 24, 72)
	else:
		var r := await Api.call_api("GET", "/v1/leaderboards/tower")
		if not r.ok: show_err(r); return
		if r.data.rows.is_empty(): Ui.label(lv, "Chưa có người chơi trên bảng xếp hạng Tháp.", 20, Color.WHITE)
		for row2 in r.data.rows:
			var p := PanelContainer.new(); p.add_theme_stylebox_override("panel", Ui.box(Color(1, 1, 1, 0.1), 18, Color("#8f7be0"), 2, 0)); lv.add_child(p)
			var h := Ui.hbox(p, 8)
			Ui.pill(h, "#%d" % int(row2.rank), "", Ui.GOLD if int(row2.rank) <= 3 else Color("#3b2d7a"), 110)
			var l := Ui.label(h, str(row2.name), 22, Color.WHITE, true); l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			Ui.label(h, "Tầng %s" % Game.fmt(row2.score), 22, Color("#ffd23f"), true)
