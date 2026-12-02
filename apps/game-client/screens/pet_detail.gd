extends "res://screens/base.gd"
var pet := {}
var sprite: TextureRect

func build() -> void:
	page("Chi tiết Pet")
	_load()

func _load() -> void:
	for c in body.get_children(): c.queue_free()
	var r := await Api.call_api("GET", "/v1/pets/%d" % int(args.id))
	if not r.ok:
		show_err(r); return
	pet = r.data
	var q: Color = Game.quality_color(pet.quality)
	var hero := Ui.panel(body, q.lerp(Color.WHITE, 0.7))
	var hv := Ui.vbox(hero, 6)
	sprite = Ui.icon(hv, "res://assets/pets/%s.webp" % pet.formId, 360)
	var tw := sprite.create_tween().set_loops(); sprite.pivot_offset = Vector2(180, 360)
	tw.tween_property(sprite, "scale", Vector2(1.02, 0.98), 0.9).set_trans(Tween.TRANS_SINE); tw.tween_property(sprite, "scale", Vector2(0.98, 1.02), 0.9).set_trans(Tween.TRANS_SINE)
	Ui.label(hv, Game.pet_name(pet.formId), 38, Ui.INK, true, HORIZONTAL_ALIGNMENT_CENTER)
	Ui.label(hv, "%s · Tư chất %s (%d) · %s · %s" % [Game.quality(pet.quality).name, pet.grade, int(pet.aptitude), Game.element_name(pet.element), str(Game.display.specialties.get(pet.specialty, pet.specialty))], 22, q.darkened(0.45), true, HORIZONTAL_ALIGNMENT_CENTER)
	Ui.label(hv, "Lv.%d/%d   Sao %d/%d   Cường hóa +%d/%d" % [int(pet.level), int(pet.limits.levelCap), int(pet.stars), int(pet.limits.maxStars), int(pet.enhance), int(pet.limits.maxEnhance)], 22, Ui.INK, false, HORIZONTAL_ALIGNMENT_CENTER)
	var st := Ui.panel(body); var g := GridContainer.new(); g.columns = 2; st.add_child(g)
	var s: Dictionary = pet.stats
	for row in [["HP", s.hp], ["Tấn công", s.atk], ["Phòng thủ", s.def], ["Tốc độ", s.spd], ["Bạo kích", "%.1f%%" % (float(s.critBp) / 100.0)], ["ST bạo kích", "%d%%" % int(s.critDmgPct)], ["Chính xác", "%d" % int(s.acc)], ["Né tránh", "%d" % int(s.eva)], ["Kháng hiệu ứng", "%d" % int(s.res)], ["Chiến lực", Game.fmt(pet.power)]]:
		var l := Ui.label(g, "%s: %s" % [row[0], str(row[1])], 22); l.custom_minimum_size.x = 300
	var tal := Ui.panel(body); var tv := Ui.vbox(tal, 4)
	Ui.label(tv, "Thiên phú bẩm sinh (%d dòng)" % pet.talents.size(), 24, Ui.PURPLE, true)
	if pet.talents.is_empty():
		Ui.label(tv, "Không có", 20, Color("#888"))
	for t in pet.talents:
		Ui.label(tv, "• %s +%d%%" % [str(t.stat).replace("_pct", "").replace("_", " "), int(t.value)], 22)
	Ui.label(tv, "Kỹ năng: %s" % str(Game.display.skills.get(pet.skill, pet.skill)), 22, Ui.INK, true)
	if pet.get("passive") != null:
		Ui.label(tv, "Nội tại: %s — %s" % [pet.passive.name.vi, pet.passive.desc.vi], 21, Color("#7a4fd6"), true)
	if pet.get("lore") != null:
		Ui.label(tv, str(pet.lore.vi), 19, Color("#6a6290"))
	# 6 equipment slots
	var eqp := Ui.panel(body); var ev := Ui.vbox(eqp, 8)
	Ui.label(ev, "Trang bị", 24, Ui.PURPLE, true)
	var eg := GridContainer.new(); eg.columns = 3; eg.add_theme_constant_override("h_separation", 10); eg.add_theme_constant_override("v_separation", 10); ev.add_child(eg)
	var worn := {}
	for e in pet.get("equipment", []): worn[e.slot] = e
	for sl in Game.EQ_SLOTS:
		var e = worn.get(sl)
		var col: Color = Game.eq_color(e.quality) if e != null else Color("#d8d2ee")
		var b := Button.new(); b.custom_minimum_size = Vector2(196, 128); b.focus_mode = Control.FOCUS_NONE
		b.add_theme_stylebox_override("normal", Ui.box(col.lerp(Color.WHITE, 0.6), 20, col, 4, 3)); b.add_theme_stylebox_override("hover", Ui.box(col.lerp(Color.WHITE, 0.45), 20, col, 4, 3))
		var bv := VBoxContainer.new(); bv.mouse_filter = Control.MOUSE_FILTER_IGNORE; Ui.fill(bv); bv.alignment = BoxContainer.ALIGNMENT_CENTER; b.add_child(bv)
		var ic := Ui.icon(bv, "res://assets/ui/icons/eq_%s.png" % sl, 56); ic.modulate = Color.WHITE if e != null else Color(1, 1, 1, 0.45)
		var lb := Ui.label(bv, (Game.eq_quality_name(e.quality) + " · " + Game.stat_line(e.main)) if e != null else Game.EQ_SLOT_NAME[sl], 16, Ui.INK, true, HORIZONTAL_ALIGNMENT_CENTER); lb.autowrap_mode = TextServer.AUTOWRAP_OFF
		b.pressed.connect(func(): _pick(sl))
		eg.add_child(b)
	var acts := GridContainer.new(); acts.columns = 2; acts.add_theme_constant_override("h_separation", 12); acts.add_theme_constant_override("v_separation", 12); body.add_child(acts)
	for a in [["Tăng 1 cấp", "level-up", {"levels": 1}, "gold"], ["Tăng 10 cấp", "level-up", {"levels": 10}, "gold"], ["Nâng sao", "star-up", {}, "purple"], ["Cường hóa", "enhance", {}, "blue"], ["Tiến hóa", "evolve", {}, "green"], ["Thức tỉnh", "awaken", {}, "purple"]]:
		var b := Ui.button(acts, a[0], func(): _act(a[1], a[2]), a[3], 24, 80); b.custom_minimum_size.x = 320
	var feed := Ui.button(acts, "Cho ăn (Thân mật %d)" % int(pet.get("intimacy", 0)), func():
		var r2 := await Api.call_api("POST", "/v1/pets/%d/feed" % int(pet.id), {"food": 20}, true)
		if not r2.ok: show_err(r2); return
		Game.wallet = r2.data.wallet; Sound.play("reward"); _load(), "green", 22, 80); feed.custom_minimum_size.x = 320
	var lock := Ui.button(acts, "Mở khóa" if pet.locked else "Khóa Pet", func():
		var r2 := await Api.call_api("POST", "/v1/pets/%d/lock" % int(pet.id), {"locked": not pet.locked})
		if r2.ok: _load(), "gray", 24, 80); lock.custom_minimum_size.x = 320

func _pick(sl: String) -> void:
	var v := modal("Chọn %s" % Game.EQ_SLOT_NAME[sl])
	var r := await Api.call_api("GET", "/v1/equipment?slot=%s" % sl)
	if not r.ok:
		show_err(r); return
	var sc := ScrollContainer.new(); sc.custom_minimum_size = Vector2(600, 640); sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED; v.add_child(sc)
	var lv := Ui.vbox(sc, 8); lv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if r.data.items.is_empty():
		Ui.label(lv, "Chưa có trang bị loại này.", 22)
	for it in r.data.items:
		if it.get("petId") != null and int(it.petId) == int(pet.id):
			preload("res://screens/gear.gd").item_row(lv, it, func():
				await Api.call_api("POST", "/v1/equipment/%d/unequip" % int(it.id)); v.get_meta("close").call(); _load())
		else:
			preload("res://screens/gear.gd").item_row(lv, it, func():
				var r2 := await Api.call_api("POST", "/v1/equipment/%d/equip" % int(it.id), {"petId": int(pet.id)})
				if not r2.ok: show_err(r2); return
				Sound.play("equip"); v.get_meta("close").call(); _load())
	Ui.button(v, "Mở túi trang bị", func(): Game.main.goto("gear"), "purple", 22, 64)

func _act(route: String, b: Dictionary) -> void:
	var r := await Api.call_api("POST", "/v1/pets/%d/%s" % [int(pet.id), route], b, true)
	if not r.ok:
		show_err(r); return
	Game.wallet = r.data.wallet
	Sound.play("upgrade")
	var fxs := TextureRect.new(); fxs.texture = Game.art("fx_evolve" if route == "evolve" or route == "awaken" else "fx_levelup"); fxs.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	fxs.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED; fxs.size = Vector2(420, 420); fxs.position = Vector2(150, 160); fxs.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(fxs)
	var ft := fxs.create_tween(); ft.tween_property(fxs, "modulate:a", 0.0, 1.0); ft.tween_callback(fxs.queue_free)
	var fx := Ui.outlined(self, "Thành công!", 44, Color("#ffe27a")); fx.position = Vector2(220, 520)
	var tw := fx.create_tween(); tw.tween_property(fx, "position:y", 440.0, 0.8); tw.parallel().tween_property(fx, "modulate:a", 0.0, 0.8); tw.tween_callback(fx.queue_free)
	_load()
