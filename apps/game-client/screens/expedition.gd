extends "res://screens/base.gd"
## Thám hiểm: the server stores start/end timestamps; the countdown here is display only.
var labels := []
var picked := []
func build() -> void:
	page("Thám Hiểm Bí Cảnh", "res://assets/ui/bg_lobby_portrait.webp", 0.25)
	var r := await Api.call_api("GET", "/v1/expeditions")
	if not r.ok:
		show_err(r); return
	Game.sync_clock(r.data.now)
	Ui.outlined(body, "Đang thám hiểm (%d/%d)" % [r.data.active.size(), int(r.data.maxActive)], 26)
	for e in r.data.active:
		var p := Ui.panel(body); var h := Ui.hbox(p, 8)
		for pid in e.petIds: pass
		var v := Ui.vbox(h, 2); v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		Ui.label(v, "%d giờ · %d Pet" % [int(e.hours), e.petIds.size()], 22, Ui.PURPLE, true)
		Ui.label(v, preload("res://screens/tower.gd")._items(e.reward), 18)
		var t := Ui.label(v, "", 20, Ui.INK, true); labels.append([t, str(e.endsAt)])
		Ui.button(h, "Nhận", func():
			var c := await Api.call_api("POST", "/v1/expeditions/%d/claim" % int(e.id))
			if not c.ok: show_err(c); return
			Game.wallet = c.data.wallet; Sound.play("reward"); Ui.toast("Nhận: " + preload("res://screens/tower.gd")._items(c.data.rewards)); Game.main.goto("expedition"), "green", 22, 70)
	if r.data.active.size() < int(r.data.maxActive):
		Ui.outlined(body, "Cử Pet mới (tối đa %d)" % int(r.data.maxPets), 26)
		var pets := await Api.call_api("GET", "/v1/pets?sort=power")
		var g := GridContainer.new(); g.columns = 4; body.add_child(g)
		var busy := []
		for e in r.data.active: busy.append_array(e.petIds)
		for p in pets.data.pets.slice(0, 24):
			if busy.has(int(p.id)): continue
			var c := Ui.pet_card(g, p, func(): pass, 150)
			var btn: Button = c.get_child(0).get_child(c.get_child(0).get_child_count() - 1)
			btn.pressed.connect(func():
				if picked.has(int(p.id)): picked.erase(int(p.id)); c.modulate = Color.WHITE
				elif picked.size() < int(r.data.maxPets): picked.append(int(p.id)); c.modulate = Color(0.7, 1.0, 0.7))
		var row := Ui.hbox(body, 8)
		for hrs in r.data.durations:
			var eb := Ui.button(row, "%d giờ" % int(hrs), func():
				if picked.is_empty(): Ui.toast("Hãy chọn Pet"); return
				var s := await Api.call_api("POST", "/v1/expeditions", {"petIds": picked, "hours": int(hrs)}, true)
				if not s.ok: show_err(s); return
				Ui.toast("Đã xuất phát!"); Game.main.goto("expedition"), "gold", 20, 120)
			eb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			eb.icon = Game.art({1: "exp_forest", 4: "exp_cave", 8: "exp_desert", 12: "exp_sky"}.get(int(hrs), "exp_forest")); eb.expand_icon = false; eb.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
			eb.vertical_icon_alignment = VERTICAL_ALIGNMENT_TOP; eb.add_theme_constant_override("icon_max_width", 64)
	_tick()

func _tick() -> void:
	while is_inside_tree():
		for l in labels: l[0].text = "Còn lại: " + Game.dur_text(Game.secs_until(l[1]))
		await get_tree().create_timer(1.0).timeout
