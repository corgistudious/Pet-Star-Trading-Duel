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
	var acts := GridContainer.new(); acts.columns = 2; acts.add_theme_constant_override("h_separation", 12); acts.add_theme_constant_override("v_separation", 12); body.add_child(acts)
	for a in [["Tăng 1 cấp", "level-up", {"levels": 1}, "gold"], ["Tăng 10 cấp", "level-up", {"levels": 10}, "gold"], ["Nâng sao", "star-up", {}, "purple"], ["Cường hóa", "enhance", {}, "blue"], ["Tiến hóa", "evolve", {}, "green"]]:
		var b := Ui.button(acts, a[0], func(): _act(a[1], a[2]), a[3], 24, 80); b.custom_minimum_size.x = 320
	var lock := Ui.button(acts, "Mở khóa" if pet.locked else "Khóa Pet", func():
		var r2 := await Api.call_api("POST", "/v1/pets/%d/lock" % int(pet.id), {"locked": not pet.locked})
		if r2.ok: _load(), "gray", 24, 80); lock.custom_minimum_size.x = 320

func _act(route: String, b: Dictionary) -> void:
	var r := await Api.call_api("POST", "/v1/pets/%d/%s" % [int(pet.id), route], b, true)
	if not r.ok:
		show_err(r); return
	Game.wallet = r.data.wallet
	var fx := Ui.outlined(self, "Thành công!", 44, Color("#ffe27a")); fx.position = Vector2(220, 520)
	var tw := fx.create_tween(); tw.tween_property(fx, "position:y", 440.0, 0.8); tw.parallel().tween_property(fx, "modulate:a", 0.0, 0.8); tw.tween_callback(fx.queue_free)
	_load()
