extends "res://screens/base.gd"
## Kì Thú Bảo Điển: discovered forms stay discovered even after a Pet is decomposed.
func build() -> void:
	page("Kì Thú Bảo Điển", "res://assets/ui/bg_lobby_portrait.webp", 0.3)
	var m := await Api.call_api("GET", "/v1/codex/milestones")
	var c := await Api.call_api("GET", "/v1/codex")
	if not m.ok or not c.ok:
		show_err(m if not m.ok else c); return
	Ui.outlined(body, "Đã khám phá %d / %d hình thái" % [int(m.data.discovered), int(m.data.total)], 26)
	for ms in m.data.milestones:
		var p := Ui.panel(body); var h := Ui.hbox(p, 8)
		var l := Ui.label(h, "%d Pet · %s\n%s" % [int(ms.count), ms.title, preload("res://screens/tower.gd")._items(ms.items)], 19); l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var btn := Ui.button(h, "Đã nhận" if ms.claimed else "Nhận", func():
			var r := await Api.call_api("POST", "/v1/codex/claim", {"count": int(ms.count)})
			if not r.ok: show_err(r); return
			Game.wallet = r.data.wallet; Sound.play("reward"); Ui.toast("Danh hiệu mới: " + str(r.data.title)); Game.main.goto("codex"), "gold", 20, 64)
		btn.disabled = ms.claimed or not ms.reached
	var found := {}
	for f in c.data.discovered: found[str(f.form_id)] = true
	var g := GridContainer.new(); g.columns = 5; body.add_child(g)
	for fid in Game.display.forms.keys():
		var t := Ui.icon(g, "res://assets/pets/%s.webp" % fid, 120)
		t.tooltip_text = Game.pet_name(fid) if found.has(fid) else "???"
		if not found.has(fid): t.modulate = Color(0.1, 0.08, 0.2, 0.85)
