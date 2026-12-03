extends "res://screens/base.gd"
## Plays back the server's battle log (the result is already decided and saved). Speed x1/x2/x3, skip.
var units := {}
var nodes := {}
var speed := 1.0
var skipping := false
var result := {}
var kind := "adventure"
var n := 1
var round_label: Label
var last_actor := 0

## One-shot effect sprite (generated FX sheet) over a unit: pop in, fade out.
func _fx(id: String, uid: int) -> void:
	if skipping or not nodes.has(uid): return
	var t: Texture2D = Game.art(id)
	if t == null: return
	var s := TextureRect.new(); s.texture = t; s.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; s.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	s.size = Vector2(170, 170); s.position = nodes[uid].holder.position + Vector2(0, -10); s.pivot_offset = Vector2(85, 85); s.scale = Vector2(0.4, 0.4); s.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(s)
	var tw := s.create_tween(); tw.tween_property(s, "scale", Vector2(1.1, 1.1), 0.12 / speed); tw.tween_property(s, "modulate:a", 0.0, 0.25 / speed); tw.tween_callback(s.queue_free)

func build() -> void:
	kind = str(args.kind); n = int(args.get("n", 0))
	background("res://assets/ui/final/bg_battle.webp", 0.05)
	round_label = Ui.outlined(self, "Đang vào trận…", 32); round_label.position = Vector2(40, 40)
	var bar := Ui.hbox(self, 8); bar.position = Vector2(300, 30)
	for s in [1.0, 2.0, 3.0]:
		Ui.button(bar, "x%d" % int(s), func(): speed = s, "gray", 22, 60)
	Ui.button(bar, "Bỏ qua", func(): skipping = true, "purple", 22, 60)
	var endpoint: String = str(args.get("endpoint", "/v1/%s/battle" % kind))
	var r := await Api.call_api("POST", endpoint, args.get("body", {"n": n}), true)
	if not r.ok:
		show_err(r); Game.main.goto(str(args.get("back", kind))); return
	result = r.data
	_layout(result.units)
	await _play(result.log)
	_end()

func _layout(us: Array) -> void:
	for u in us:
		units[int(u.uid)] = u.duplicate()
		var side := int(u.side); var slot := int(u.slot)
		var row := 0 if slot <= 3 else 1
		var col := (slot - 1) % 3
		var y := 820 + row * 190 if side == 0 else 420 - row * 190
		var pos := Vector2(80 + col * 210, y)
		var holder := Control.new(); holder.position = pos; holder.size = Vector2(170, 170); add_child(holder)
		var sp := PetAnim.make(str(u.formId), Vector2(170, 150)); sp.flip_h = side == 1; holder.add_child(sp)
		if sp.body_type == "winged": sp.position.y = -14   # flyers hover above the ground line
		var hpbg := ColorRect.new(); hpbg.color = Color(0, 0, 0, 0.5); hpbg.position = Vector2(15, 150); hpbg.size = Vector2(140, 12); holder.add_child(hpbg)
		var hp := ColorRect.new(); hp.color = Color("#5fe07a") if side == 0 else Color("#ff6b6b"); hp.position = Vector2(15, 150); hp.size = Vector2(140, 12); holder.add_child(hp)
		var en := ColorRect.new(); en.color = Color("#5ab4ff"); en.position = Vector2(15, 164); en.size = Vector2(0, 6); holder.add_child(en)
		var q := Ui.outlined(holder, Game.quality(u.quality).name, 16, Game.quality_color(u.quality)); q.position = Vector2(4, -6)
		nodes[int(u.uid)] = {"holder": holder, "sprite": sp, "hp": hp, "en": en}

func _wait(t: float) -> void:
	if skipping: return
	await get_tree().create_timer(t / speed).timeout

func _play(log: Array) -> void:
	for e in log:
		var kind_e: String = e[1]; var a: int = int(e[2]); var b: int = int(e[3]); var v: int = int(e[4]); var flag: int = int(e[5])
		match kind_e:
			"round": round_label.text = "Hiệp %d" % int(e[0])
			"basic", "skill":
				last_actor = a
				if nodes.has(a) and not skipping:
					var sp: PetAnim = nodes[a].sprite
					var dir := Vector2(0, -1) if int(units[a].side) == 0 else Vector2(0, 1)
					if kind_e == "skill": sp.skill(speed)
					else: sp.attack(dir, speed)
					if kind_e == "skill":
						_float(a, Game.display.skills.get(units[a].get("skill", ""), "Kỹ năng"), Color("#ffe27a")); Sound.play("skill")
				await _wait(0.18 if kind_e == "basic" else 0.35)
			"dmg", "counter", "burn", "poison", "thorns":
				_hit(b, v, flag)
				await _wait(0.12)
			"heal", "regen":
				units[b].hp = mini(int(units[b].maxHp), int(units[b].hp) + v); _bars(b); _float(b, "+%d" % v, Color("#7dff9a")); _fx("fx_heal", b)
				await _wait(0.1)
			"miss":
				_float(b, "Né!", Color.WHITE)
				if nodes.has(b) and not skipping: nodes[b].sprite.dodge(speed)
				await _wait(0.1)
			"down":
				if nodes.has(a) and not skipping: nodes[a].sprite.defeat(speed)
				elif nodes.has(a): nodes[a].holder.modulate.a = 0.25
			"skip": _float(a, "Choáng", Color("#c9b6ff")); await _wait(0.1)
			_:
				if kind_e.begins_with("status:"):
					_float(b, kind_e.substr(7), Color("#c9b6ff"))
					if kind_e == "status:shield":
						_fx("fx_shield", b)
						if nodes.has(b) and not skipping: nodes[b].sprite.defend(speed)
	# final state (also when skipped); winners celebrate
	for uid in nodes: _bars(uid)
	var win_side := 0 if bool(result.get("won", false)) else 1
	for uid in nodes:
		if int(units[uid].side) == win_side and int(units[uid].hp) > 0: nodes[uid].sprite.victory()

func _hit(b: int, v: int, flag: int) -> void:
	if not units.has(b): return
	var absorbed := mini(int(units[b].get("shield", 0)), v)
	units[b].shield = int(units[b].get("shield", 0)) - absorbed
	units[b].hp = maxi(0, int(units[b].hp) - (v - absorbed))
	units[b].energy = mini(100, int(units[b].get("energy", 0)) + 10)
	_bars(b)
	if skipping: return
	Sound.play("hit")
	var atk_el := str(units.get(last_actor, {}).get("element", ""))
	if nodes.has(b) and not skipping:
		var from := Vector2(0, 1) if int(units[b].side) == 0 else Vector2(0, -1)
		nodes[b].sprite.hit(from, bool(flag & 1), speed)
	_fx("fx_crit" if flag & 1 else ("fx_" + atk_el if atk_el != "" else "fx_slash"), b)
	_float(b, ("BẠO KÍCH -%d" if flag & 1 else "-%d") % v, Color("#ffcf4a") if flag & 1 else Color("#ff6060"))
	var sp: TextureRect = nodes[b].sprite
	var tw := sp.create_tween(); tw.tween_property(sp, "modulate", Color(1, 0.4, 0.4), 0.05); tw.tween_property(sp, "modulate", Color.WHITE, 0.15)

func _bars(uid: int) -> void:
	if not nodes.has(uid): return
	var w := 140.0 * float(units[uid].hp) / maxf(1.0, float(units[uid].maxHp))
	if skipping: nodes[uid].hp.size.x = w
	else: nodes[uid].hp.create_tween().tween_property(nodes[uid].hp, "size:x", w, 0.25 / speed)
	nodes[uid].en.size.x = 140.0 * float(units[uid].get("energy", 0)) / 100.0

func _float(uid: int, text: String, color: Color) -> void:
	if skipping or not nodes.has(uid): return
	var l := Ui.outlined(self, text, 30, color)
	l.position = nodes[uid].holder.position + Vector2(20, -10)
	var tw := l.create_tween(); tw.tween_property(l, "position:y", l.position.y - 60, 0.6 / speed); tw.parallel().tween_property(l, "modulate:a", 0.0, 0.6 / speed); tw.tween_callback(l.queue_free)

## Result screen (concept): victory hall, winged banner with the title on its plaque, subtitle pill, "Nhận Thưởng" tiles, Rời / Khiêu Chiến tiếp.
func _end() -> void:
	await Game.refresh_me()
	var won := bool(result.get("won", true))
	Sound.play("victory" if won else "defeat")
	var screen := Control.new(); Ui.fill(screen); add_child(screen)
	var bg := TextureRect.new(); bg.texture = Game.art("bg_victory", "res://assets/ui/bg_duel_portrait.webp"); bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED; Ui.fill(bg); screen.add_child(bg)
	if not won:
		var d := ColorRect.new(); d.color = Color(0.1, 0.08, 0.2, 0.55); Ui.fill(d); screen.add_child(d)
	var title := ("Vượt Tầng\nThành Công" if kind == "tower" else "Chiến\nThắng") if won else "Thất\nBại"
	if kind == "boss": title = "Hạ Gục\nBoss" if result.get("killed", false) else "Kết Thúc\nLượt Đánh"
	if kind == "arena": title = ("Chiến\nThắng" if won else "Thất\nBại")
	var banner := TextureRect.new(); banner.texture = Game.art("victory_banner"); banner.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; banner.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	banner.position = Vector2(10, 70); banner.size = Vector2(700, 466); banner.pivot_offset = Vector2(350, 233); screen.add_child(banner)
	if not won: banner.modulate = Color(0.6, 0.6, 0.7)
	banner.scale = Vector2(0.6, 0.6); var tw := banner.create_tween(); tw.tween_property(banner, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK)
	var tl := Ui.outlined(screen, title, 56, Color("#fff1b8") if won else Color("#e6e1f5")); tl.add_theme_color_override("font_outline_color", Color("#7a1f1f") if won else Color("#3a2a5a"))
	tl.add_theme_constant_override("outline_size", 12); tl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; tl.position = Vector2(160, 228); tl.size = Vector2(400, 160)
	var sub_t := "%s %d" % ["Tháp Kì Ảo - Tầng" if kind == "tower" else "Mạo Hiểm - Màn", n]
	if kind == "boss": sub_t = "Sát thương: %s" % Game.fmt(result.get("damage", 0))
	elif kind == "arena": sub_t = "Điểm xếp hạng: %d (%s%d)" % [int(result.rating), "+" if int(result.delta) >= 0 else "", int(result.delta)]
	var sp := Ui.pill(screen, sub_t, "", Color("#3b2d7a"), 440); sp.position = Vector2(140, 560)
	var panel := PanelContainer.new(); panel.position = Vector2(60, 650); panel.custom_minimum_size = Vector2(600, 260)
	panel.add_theme_stylebox_override("panel", Ui.box(Color(0.98, 0.94, 0.88, 0.95), 26, Color("#f3c873"), 4, 8)); screen.add_child(panel)
	var pv := Ui.vbox(panel, 10)
	var rewards: Dictionary = result.get("rewards", {}) if won or kind == "boss" or kind == "arena" else {}
	Ui.label(pv, ("Nhận Thưởng" + (" (lần đầu)" if result.get("firstClear", false) else "")) if not rewards.is_empty() else "Tiến độ không bị mất", 28, Color("#b5651d"), true, HORIZONTAL_ALIGNMENT_CENTER)
	if rewards.is_empty():
		Ui.label(pv, "Hãy nâng cấp Pet, trang bị hoặc đổi đội hình rồi thử lại.", 21, Ui.INK, false, HORIZONTAL_ALIGNMENT_CENTER)
	else:
		var row := Ui.hbox(pv, 10); row.alignment = BoxContainer.ALIGNMENT_CENTER
		for k in rewards:
			if row.get_child_count() < 5: Ui.reward_tile(row, k, rewards[k], 110)
	var btns := Ui.hbox(screen, 16); btns.position = Vector2(40, 960); btns.size = Vector2(640, 100); btns.alignment = BoxContainer.ALIGNMENT_CENTER
	var back: String = "tower" if kind == "tower" else kind
	var leave := Ui.button(btns, "Rời", func(): Game.main.goto(back), "gray", 28, 92)
	leave.custom_minimum_size.x = 200   # fixed width so the long "Khiêu Chiến …" label can never squeeze it
	if (kind == "tower" or kind == "adventure") and won:
		var go := Ui.button(btns, " Khiêu Chiến %s %d" % ["Tầng" if kind == "tower" else "Màn", n + 1], func(): Game.main.goto("tower_prep" if kind == "tower" else "battle", {} if kind == "tower" else {"kind": kind, "n": n + 1}), "gold", 24, 92)
		go.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	elif (kind == "tower" or kind == "adventure"):
		Ui.button(btns, "Đội Hình", func(): Game.main.goto("team", {"mode": kind, "back": kind}), "purple", 26, 92).size_flags_horizontal = Control.SIZE_EXPAND_FILL
