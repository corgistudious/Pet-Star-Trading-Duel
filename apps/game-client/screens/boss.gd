extends "res://screens/base.gd"
## Boss thế giới: state is fetched when the screen opens and after each attack — never polled.
func build() -> void:
	page("Boss Thế Giới", "res://assets/ui/bg_duel_board_portrait.webp", 0.35)
	var r := await Api.call_api("GET", "/v1/boss")
	if not r.ok:
		show_err(r); return
	var b: Dictionary = r.data
	var hero := Ui.panel(body, Color(0.15, 0.08, 0.3, 0.85)); var hv := Ui.vbox(hero, 8)
	Ui.icon(hv, "res://assets/pets/%s.webp" % b.formId, 300)
	Ui.label(hv, str(b.name.vi), 34, Color("#ffd2e8"), true, HORIZONTAL_ALIGNMENT_CENTER)
	var bar := ProgressBar.new(); bar.max_value = float(b.maxHp); bar.value = float(b.hp); bar.custom_minimum_size.y = 34; bar.show_percentage = false
	var fg := StyleBoxFlat.new(); fg.bg_color = Color("#ff5a7a"); fg.set_corner_radius_all(14); var bgs := StyleBoxFlat.new(); bgs.bg_color = Color(0, 0, 0, 0.45); bgs.set_corner_radius_all(14)
	bar.add_theme_stylebox_override("fill", fg); bar.add_theme_stylebox_override("background", bgs); hv.add_child(bar)
	Ui.label(hv, "HP %s / %s%s" % [Game.fmt(b.hp), Game.fmt(b.maxHp), "  ·  ĐÃ BỊ HẠ GỤC" if b.killed else ""], 22, Color.WHITE, true, HORIZONTAL_ALIGNMENT_CENTER)
	Ui.label(hv, "Sát thương của bạn: %s · Hạng: %s · Lượt còn lại: %d" % [Game.fmt(b.myDamage), ("#%d" % int(b.rank)) if b.rank != null else "—", int(b.attemptsLeft)], 21, Color("#ffe9a8"), false, HORIZONTAL_ALIGNMENT_CENTER)
	var row := Ui.hbox(body, 10)
	Ui.button(row, "Đội Hình Boss", func(): Game.main.goto("team", {"mode": "boss", "back": "boss"}), "purple", 24, 84).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var go := Ui.button(row, "Khiêu Chiến", func(): Game.main.goto("battle", {"kind": "boss", "endpoint": "/v1/boss/attack", "body": {}, "back": "boss"}), "gold", 30, 96)
	go.size_flags_horizontal = Control.SIZE_EXPAND_FILL; go.disabled = b.killed or int(b.attemptsLeft) <= 0
	var top := Ui.panel(body); var tv := Ui.vbox(top, 4)
	Ui.label(tv, "Top sát thương hôm nay", 24, Ui.PURPLE, true)
	if b.top.is_empty(): Ui.label(tv, "Chưa có ai khiêu chiến.", 20)
	for i in b.top.size(): Ui.label(tv, "#%d  UID %d — %s" % [i + 1, int(b.top[i].uid), Game.fmt(b.top[i].damage)], 20)
	var rw := Ui.panel(body); var rv := Ui.vbox(rw, 4)
	Ui.label(rw if false else rv, "Thưởng xếp hạng (nhận vào ngày hôm sau)", 22, Ui.PURPLE, true)
	for t in b.rankRewards: Ui.label(rv, "Top %d: %s" % [int(t.top), preload("res://screens/tower.gd")._items(t.items)], 19)
