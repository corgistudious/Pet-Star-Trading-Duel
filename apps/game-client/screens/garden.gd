extends "res://screens/base.gd"
## Vườn: plant / water / harvest; timers are server timestamps.
var labels := []
func build() -> void:
	page("Vườn Thú Cưng", "res://assets/ui/bg_lobby_portrait.webp", 0.1)
	var r := await Api.call_api("GET", "/v1/garden")
	if not r.ok:
		show_err(r); return
	Game.sync_clock(r.data.now)
	Ui.icon_text(body, "nav_pet", "Thức ăn Pet: %s" % Game.fmt(Game.wallet.get("pet_food", 0)), 22, Color.WHITE)
	var g := GridContainer.new(); g.columns = 2; g.add_theme_constant_override("h_separation", 12); g.add_theme_constant_override("v_separation", 12); body.add_child(g)
	var by := {}
	for p in r.data.plots: by[int(p.plot)] = p
	for i in range(1, int(r.data.unlockLevels.size()) + 1):
		var box := PanelContainer.new(); box.custom_minimum_size = Vector2(330, 220)
		var locked: bool = i > int(r.data.unlocked)
		box.add_theme_stylebox_override("panel", Ui.box(Color("#d9f2c4") if not locked else Color("#cfc9e6"), 24, Color("#8cc56a") if not locked else Color.WHITE, 4, 5)); g.add_child(box)
		var v := Ui.vbox(box, 6)
		if locked:
			Ui.icon(v, "res://assets/ui/icons/ic_lock.png", 56); Ui.label(v, "Mở ở Lv.%d" % int(r.data.unlockLevels[i - 1]), 20, Ui.INK, true, HORIZONTAL_ALIGNMENT_CENTER); continue
		var p = by.get(i)
		if p == null:
			Ui.label(v, "Ô đất %d · trống" % i, 22, Ui.INK, true, HORIZONTAL_ALIGNMENT_CENTER)
			Ui.button(v, "Gieo hạt", func(): _plant(i, r.data.crops), "green", 22, 64)
		else:
			var crop: Dictionary = {}
			for c in r.data.crops: if c.id == p.crop: crop = c
			var ct: Texture2D = Game.art("crop_%s_%d" % [p.crop, 1 if p.ready else 0])
			if ct: var ci := Ui.icon(v, "", 96); ci.texture = ct; ci.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
			Ui.label(v, str(crop.get("name", p.crop)), 22, Color("#2f7a2a"), true, HORIZONTAL_ALIGNMENT_CENTER)
			var t := Ui.label(v, "", 20, Ui.INK, true, HORIZONTAL_ALIGNMENT_CENTER); labels.append([t, str(p.readyAt)])
			var h := Ui.hbox(v, 6)
			if not p.watered: Ui.button(h, "Tưới", func():
				var w := await Api.call_api("POST", "/v1/garden/water", {"plot": i})
				if not w.ok: show_err(w); return
				Game.main.goto("garden"), "blue", 20, 60).size_flags_horizontal = Control.SIZE_EXPAND_FILL
			Ui.button(h, "Thu hoạch", func():
				var hv := await Api.call_api("POST", "/v1/garden/harvest", {"plot": i})
				if not hv.ok: show_err(hv); return
				Game.wallet = hv.data.wallet; Sound.play("reward"); Ui.toast("Thu hoạch: " + preload("res://screens/tower.gd")._items(hv.data.rewards)); Game.main.goto("garden"), "gold", 20, 60).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_tick()

func _plant(plot: int, crops: Array) -> void:
	var v := modal("Chọn hạt giống")
	for c in crops:
		Ui.button(v, "%s · %d phút · %s Đậu → %s" % [c.name, int(c.minutes), Game.fmt(c.cost.get("BEAN", 0)), preload("res://screens/tower.gd")._items(c.yield)], func():
			var r := await Api.call_api("POST", "/v1/garden/plant", {"plot": plot, "crop": c.id}, true)
			if not r.ok: show_err(r); return
			Game.wallet = r.data.wallet; v.get_meta("close").call(); Game.main.goto("garden"), "gray", 18, 64)

func _tick() -> void:
	while is_inside_tree():
		for l in labels: l[0].text = Game.dur_text(Game.secs_until(l[1]))
		await get_tree().create_timer(1.0).timeout
