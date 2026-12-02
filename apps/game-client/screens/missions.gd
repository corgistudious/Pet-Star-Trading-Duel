extends "res://screens/base.gd"
var tab := "daily"
func build() -> void:
	page("Nhiệm Vụ", "res://assets/ui/bg_lobby_portrait.webp", 0.3)
	tab = str(args.get("tab", "daily"))
	var row := Ui.hbox(body, 6)
	for t in [["daily", "Hằng ngày"], ["weekly", "Hằng tuần"], ["main", "Chính tuyến"], ["achievement", "Thành tựu"]]:
		Ui.button(row, t[1], func(): Game.main.goto("missions", {"tab": t[0]}), "gold" if tab == t[0] else "gray", 19, 60).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var r := await Api.call_api("GET", "/v1/missions")
	if not r.ok:
		show_err(r); return
	for m in r.data.missions:
		if m.type != tab: continue
		var p := Ui.panel(body); var h := Ui.hbox(p, 10)
		var v := Ui.vbox(h, 4); v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		Ui.label(v, str(m.name), 22, Ui.INK, true)
		var bar := ProgressBar.new(); bar.max_value = float(m.target); bar.value = float(m.progress); bar.custom_minimum_size.y = 18; bar.show_percentage = false; v.add_child(bar)
		Ui.label(v, "%d/%d · %s" % [int(m.progress), int(m.target), preload("res://screens/tower.gd")._items(m.items)], 18, Color("#6a6290"))
		var b := Ui.button(h, "Đã nhận" if m.claimed else "Nhận", func():
			var c := await Api.call_api("POST", "/v1/missions/claim", {"id": m.id})
			if not c.ok: show_err(c); return
			Game.wallet = c.data.wallet; Sound.play("reward"); Game.main.goto("missions", {"tab": tab}), "gold", 20, 64)
		b.disabled = not m.claimable
