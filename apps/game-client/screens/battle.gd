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

func build() -> void:
	kind = str(args.kind); n = int(args.get("n", 0))
	background("res://assets/ui/bg_duel_board_portrait.webp", 0.15)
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
		var sp := TextureRect.new(); sp.texture = Game.pet_tex(u.formId); sp.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; sp.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		sp.size = Vector2(170, 150); sp.flip_h = side == 1; sp.pivot_offset = Vector2(85, 150); holder.add_child(sp)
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
				if nodes.has(a) and not skipping:
					var sp: TextureRect = nodes[a].sprite
					var tw := sp.create_tween(); var dir := -30.0 if units[a].side == 0 else 30.0
					tw.tween_property(sp, "position:y", dir, 0.08 / speed); tw.tween_property(sp, "position:y", 0.0, 0.1 / speed)
					if kind_e == "skill":
						_float(a, Game.display.skills.get(units[a].get("skill", ""), "Kỹ năng"), Color("#ffe27a")); Sound.play("skill")
				await _wait(0.18 if kind_e == "basic" else 0.35)
			"dmg", "counter", "burn", "poison", "thorns":
				_hit(b, v, flag)
				await _wait(0.12)
			"heal", "regen":
				units[b].hp = mini(int(units[b].maxHp), int(units[b].hp) + v); _bars(b); _float(b, "+%d" % v, Color("#7dff9a"))
				await _wait(0.1)
			"miss": _float(b, "Trượt", Color.WHITE); await _wait(0.1)
			"down":
				if nodes.has(a) and not skipping:
					var tw2: Tween = (nodes[a].holder as Control).create_tween(); tw2.tween_property(nodes[a].holder, "modulate:a", 0.25, 0.3 / speed)
				elif nodes.has(a): nodes[a].holder.modulate.a = 0.25
			"skip": _float(a, "Choáng", Color("#c9b6ff")); await _wait(0.1)
			_:
				if kind_e.begins_with("status:"): _float(b, kind_e.substr(7), Color("#c9b6ff"))
	# final state (also when skipped)
	for uid in nodes: _bars(uid)

func _hit(b: int, v: int, flag: int) -> void:
	if not units.has(b): return
	var absorbed := mini(int(units[b].get("shield", 0)), v)
	units[b].shield = int(units[b].get("shield", 0)) - absorbed
	units[b].hp = maxi(0, int(units[b].hp) - (v - absorbed))
	units[b].energy = mini(100, int(units[b].get("energy", 0)) + 10)
	_bars(b)
	if skipping: return
	Sound.play("hit")
	_float(b, ("BẠO KÍCH -%d" if flag & 1 else "-%d") % v, Color("#ffcf4a") if flag & 1 else Color("#ff6060"))
	var sp: TextureRect = nodes[b].sprite
	var tw := sp.create_tween(); tw.tween_property(sp, "modulate", Color(1, 0.4, 0.4), 0.05); tw.tween_property(sp, "modulate", Color.WHITE, 0.15)

func _bars(uid: int) -> void:
	if not nodes.has(uid): return
	nodes[uid].hp.size.x = 140.0 * float(units[uid].hp) / maxf(1.0, float(units[uid].maxHp))
	nodes[uid].en.size.x = 140.0 * float(units[uid].get("energy", 0)) / 100.0

func _float(uid: int, text: String, color: Color) -> void:
	if skipping or not nodes.has(uid): return
	var l := Ui.outlined(self, text, 30, color)
	l.position = nodes[uid].holder.position + Vector2(20, -10)
	var tw := l.create_tween(); tw.tween_property(l, "position:y", l.position.y - 60, 0.6 / speed); tw.parallel().tween_property(l, "modulate:a", 0.0, 0.6 / speed); tw.tween_callback(l.queue_free)

func _end() -> void:
	await Game.refresh_me()
	var won := bool(result.get("won", true))
	Sound.play("victory" if won else "defeat")
	var dim := ColorRect.new(); dim.color = Color(0.05, 0.03, 0.15, 0.82); Ui.fill(dim); add_child(dim)
	var c := CenterContainer.new(); Ui.fill(c); dim.add_child(c)
	var p := Ui.panel(c, Color("#fff8ec")); p.custom_minimum_size = Vector2(620, 0)
	var v := Ui.vbox(p, 14)
	var title := ("Vượt Tầng Thành Công" if kind == "tower" else "Chiến Thắng!") if won else "Thất Bại"
	if kind == "boss": title = "Hạ Gục Boss!" if result.get("killed", false) else "Kết Thúc Lượt Đánh"
	Ui.label(v, title, 48, Color("#d98a00") if won else Color("#8a80b8"), true, HORIZONTAL_ALIGNMENT_CENTER)
	var sub_t := "%s %d" % ["Tháp Kì Ảo - Tầng" if kind == "tower" else "Màn", n]
	if kind == "boss": sub_t = "Sát thương gây ra: %s" % Game.fmt(result.get("damage", 0))
	elif kind == "arena": sub_t = "Điểm xếp hạng: %d (%s%d)" % [int(result.rating), "+" if int(result.delta) >= 0 else "", int(result.delta)]
	Ui.label(v, sub_t, 26, Ui.INK, true, HORIZONTAL_ALIGNMENT_CENTER)
	if kind == "boss" or kind == "arena":
		Ui.label(v, "Phần thưởng:", 24, Ui.PURPLE, true)
		Ui.label(v, preload("res://screens/tower.gd")._items(result.get("rewards", {})), 22)
		Ui.button(v, "Quay lại", func(): Game.main.goto(kind), "gold", 26, 84)
		return
	if won:
		Ui.label(v, "Nhận thưởng%s:" % (" (lần đầu)" if result.firstClear else ""), 24, Ui.PURPLE, true)
		Ui.label(v, preload("res://screens/tower.gd")._items(result.rewards) if not result.rewards.is_empty() else "—", 22)
	else:
		Ui.label(v, "Tiến độ không bị mất. Hãy thay đổi đội hình hoặc nâng cấp Pet rồi thử lại.", 22)
	var row := Ui.hbox(v, 12)
	Ui.button(row, "Rời", func(): Game.main.goto(kind), "gray", 26, 84).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if won:
		Ui.button(row, "Khiêu Chiến %s %d" % ["Tầng" if kind == "tower" else "Màn", n + 1], func(): Game.main.goto("battle", {"kind": kind, "n": n + 1}), "gold", 24, 84).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	else:
		Ui.button(row, "Đội Hình", func(): Game.main.goto("team", {"mode": kind, "back": kind}), "purple", 26, 84).size_flags_horizontal = Control.SIZE_EXPAND_FILL
