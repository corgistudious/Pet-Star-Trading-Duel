extends "res://screens/base.gd"
func build() -> void:
	page("Điểm Danh", "res://assets/ui/bg_lobby_portrait.webp", 0.3)
	var r := await Api.call_api("GET", "/v1/checkin")
	if not r.ok:
		show_err(r); return
	Ui.outlined(body, "Tháng này đã điểm danh %d ngày" % int(r.data.count), 26)
	var g := GridContainer.new(); g.columns = 4; g.add_theme_constant_override("h_separation", 8); g.add_theme_constant_override("v_separation", 8); body.add_child(g)
	for i in r.data.rewards.size():
		var done: bool = i < int(r.data.count)
		var p := PanelContainer.new(); p.custom_minimum_size = Vector2(160, 120)
		p.add_theme_stylebox_override("panel", Ui.box(Color("#d9f2c4") if done else Color("#fff8ee"), 18, Color("#8cc56a") if done else Color("#ffd98a"), 3, 3)); g.add_child(p)
		var v := Ui.vbox(p, 2)
		Ui.label(v, "Ngày %d" % (i + 1), 18, Ui.PURPLE, true, HORIZONTAL_ALIGNMENT_CENTER)
		Ui.label(v, preload("res://screens/tower.gd")._items(r.data.rewards[i]), 15, Ui.INK, false, HORIZONTAL_ALIGNMENT_CENTER)
		if done: Ui.icon(v, "res://assets/ui/icons/ic_check.png", 28)
	var b := Ui.button(body, "Đã điểm danh hôm nay" if r.data.checkedToday else "Điểm danh", func():
		var c := await Api.call_api("POST", "/v1/checkin")
		if not c.ok: show_err(c); return
		Game.wallet = c.data.wallet; Sound.play("reward"); Ui.toast("Nhận: " + preload("res://screens/tower.gd")._items(c.data.rewards)); Game.main.goto("checkin"), "gold", 28, 90)
	b.disabled = r.data.checkedToday
