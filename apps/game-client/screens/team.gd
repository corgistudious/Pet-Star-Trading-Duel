extends "res://screens/base.gd"
## 6-slot team: 3 front + 3 back, slots unlock at Lv 1/1/1/15/30/50 (server config). Each Pet once.
var slots := [0, 0, 0, 0, 0, 0]
var unlocked := 3
var unlock_levels := []
var pets := []
var selected := -1
var slot_box: GridContainer
var list: GridContainer
var mode := "adventure"

func build() -> void:
	mode = str(args.get("mode", "adventure"))
	page("Đội Hình Xuất Chiến")
	var modes := Ui.hbox(body, 8)
	var mode_list := [["adventure", "Mạo Hiểm"], ["tower", "Tháp Kì Ảo"], ["boss", "Boss"], ["arena_attack", "ĐT Công"], ["arena_defense", "ĐT Thủ"]]
	for m in mode_list:
		Ui.button(modes, m[1], func(): Game.main.goto("team", {"mode": m[0], "back": args.get("back", "")}), "gold" if mode == m[0] else "gray", 17, 60).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.outlined(body, "Hàng trước (1–3) · Hàng sau (4–6). Chạm ô rồi chạm Pet để xếp.", 20)
	slot_box = GridContainer.new(); slot_box.columns = 3; slot_box.add_theme_constant_override("h_separation", 12); slot_box.add_theme_constant_override("v_separation", 12); body.add_child(slot_box)
	var row := Ui.hbox(body, 10)
	Ui.button(row, "Đề Cử", func(): _recommend(), "purple", 24, 72).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(row, "Lưu đội hình", func(): _save(), "gold", 24, 72).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	list = GridContainer.new(); list.columns = 3; list.add_theme_constant_override("h_separation", 12); list.add_theme_constant_override("v_separation", 12); body.add_child(list)
	var t := await Api.call_api("GET", "/v1/teams/" + mode)
	if t.ok:
		slots = t.data.slots; unlocked = int(t.data.unlocked); unlock_levels = t.data.unlockLevels
	var p := await Api.call_api("GET", "/v1/pets?sort=power")
	if p.ok: pets = p.data.pets
	_draw()

func _draw() -> void:
	for c in slot_box.get_children(): c.queue_free()
	for c in list.get_children(): c.queue_free()
	for i in 6:
		var cell := PanelContainer.new(); cell.custom_minimum_size = Vector2(212, 212)
		var sel := i == selected
		cell.add_theme_stylebox_override("panel", Ui.box(Color("#fff3d6") if sel else Color(1, 1, 1, 0.9), 22, Ui.GOLD if sel else Color("#cfc6ef"), 6 if sel else 3))
		var v := VBoxContainer.new(); v.mouse_filter = Control.MOUSE_FILTER_IGNORE; cell.add_child(v)
		if i >= unlocked:
			Ui.icon(v, "res://assets/ui/icons/ic_lock.png", 64)
			Ui.label(v, "Mở ở Lv.%d" % int(unlock_levels[i].level if unlock_levels.size() > i else 0), 22, Color("#8a80b8"), true, HORIZONTAL_ALIGNMENT_CENTER)
		elif int(slots[i]) != 0:
			var p := _pet(int(slots[i]))
			if p.is_empty():
				Ui.label(v, "?", 40)
			else:
				Ui.icon(v, "res://assets/pets/%s.webp" % p.formId, 150)
				Ui.label(v, "%s Lv.%d" % [Game.quality(p.quality).name, int(p.level)], 18, Game.quality_color(p.quality).darkened(0.4), true, HORIZONTAL_ALIGNMENT_CENTER)
		else:
			Ui.label(v, "Ô %d\n+" % (i + 1), 30, Color("#b3a8e0"), true, HORIZONTAL_ALIGNMENT_CENTER)
		var b := Button.new(); b.flat = true; Ui.fill(b); b.focus_mode = Control.FOCUS_NONE; cell.add_child(b)
		b.pressed.connect(func():
			if i >= unlocked:
				Ui.toast("Ô này mở khi nhân vật đạt Lv.%d" % int(unlock_levels[i].level)); return
			if selected == i and int(slots[i]) != 0:
				slots[i] = 0
			selected = i; _draw())
		slot_box.add_child(cell)
	for p in pets:
		if slots.has(int(p.id)): continue
		Ui.pet_card(list, p, func():
			if selected < 0 or selected >= unlocked:
				Ui.toast("Chọn một ô xuất chiến trước"); return
			slots[selected] = int(p.id); selected = (selected + 1) % unlocked; _draw(), 200)

func _pet(id: int) -> Dictionary:
	for p in pets:
		if int(p.id) == id: return p
	return {}

func _recommend() -> void:
	# simple suggestion: strongest Pets, sturdy ones in front
	var top := pets.slice(0, unlocked)
	top.sort_custom(func(a, b): return float(a.stats.def) * a.stats.hp > float(b.stats.def) * b.stats.hp)
	slots = [0, 0, 0, 0, 0, 0]
	for i in top.size(): slots[i] = int(top[i].id)
	_draw()

func _save() -> void:
	var r := await Api.call_api("PUT", "/v1/teams/" + mode, {"slots": slots})
	if not r.ok:
		show_err(r); return
	Ui.toast("Đã lưu đội hình")
	if str(args.get("back", "")) != "":
		Game.main.goto(args.back)
