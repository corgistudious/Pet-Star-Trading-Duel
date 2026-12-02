extends "res://screens/base.gd"
## Tiệm Kì Thú: odds come from the server config; the server rolls the Pets; this screen only animates results.
const EGG_COLORS := {"trung_thuong": [Color("#bfe6ff"), Color("#5aa8e6")], "trung_cao_cap": [Color("#ffe58a"), Color("#c98a1c")], "trung_than_bi": [Color("#ffc7f3"), Color("#7c5cff")]}

func build() -> void:
	page("Tiệm Kì Thú", "res://assets/ui/bg_pack_opening.webp", 0.15)
	var bubble := Ui.panel(body, Color("#fffdf7"))
	Ui.label(bubble, "Chào mừng đến với Tiệm Kì Thú! Chọn loại trứng bạn muốn khám phá nhé. Tỷ lệ được công khai đầy đủ.", 24, Ui.INK)
	var row := Ui.hbox(body, 12)
	for e in Game.config.get("eggs", []):
		var p := Ui.panel(row, Color("#fff7ec")); p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var v := Ui.vbox(p, 8)
		var egg := _egg(e.id, 150); v.add_child(egg)
		Ui.label(v, e.name, 24, Ui.PURPLE, true, HORIZONTAL_ALIGNMENT_CENTER)
		var tickets := int(Game.wallet.get("ticket_" + e.id, 0))
		if tickets > 0:
			Ui.label(v, "Vé: %d" % tickets, 20, Color("#2f9e44"), true, HORIZONTAL_ALIGNMENT_CENTER)
		Ui.label(v, "%s %s" % [Game.fmt(e.price), "Đậu" if e.currency == "BEAN" else "Sao"], 20, Ui.INK, true, HORIZONTAL_ALIGNMENT_CENTER)
		Ui.button(v, "Mở x1", func(): _open(e, 1), "green", 22, 64)
		Ui.button(v, "Mở x10", func(): _open(e, 10), "purple", 22, 64)
		Ui.button(v, "Tỷ lệ", func(): _odds(e), "gray", 20, 56)

func _egg(id: String, size: float) -> Control:
	var c := Control.new(); c.custom_minimum_size = Vector2(size, size * 1.1)
	c.draw.connect(func():
		var col: Array = EGG_COLORS.get(id, EGG_COLORS.trung_thuong)
		var pts := PackedVector2Array(); var cols := PackedColorArray()
		var cx := c.size.x / 2; var cy := c.size.y * 0.55
		for i in 48:
			var a := TAU * i / 48.0
			var ry := size * (0.5 if sin(a) > 0 else 0.62)
			pts.append(Vector2(cx + cos(a) * size * 0.4, cy + sin(a) * ry * 0.85))
			cols.append(col[0].lerp(col[1], 0.5 + 0.5 * sin(a)))
		c.draw_polygon(pts, cols)
		c.draw_circle(Vector2(cx - size * 0.14, cy - size * 0.2), size * 0.08, Color(1, 1, 1, 0.75)))
	var tw := c.create_tween().set_loops(); c.pivot_offset = Vector2(size / 2, size)
	tw.tween_property(c, "rotation", 0.05, 0.6).set_trans(Tween.TRANS_SINE); tw.tween_property(c, "rotation", -0.05, 0.6).set_trans(Tween.TRANS_SINE)
	return c

func _odds(e: Dictionary) -> void:
	var v := modal("Tỷ lệ " + str(e.name))
	for q in Game.config.get("qualities", []):
		var ppm := int(e.quality.get(q.id, 0))
		var l := Ui.label(v, "%s: %s%%" % [q.name, String.num(ppm / 10000.0, 4)], 24, Color.html(q.color).darkened(0.35), true)
		l.add_theme_color_override("font_outline_color", Color.WHITE); l.add_theme_constant_override("outline_size", 2)
	var pity: Dictionary = Game.config.get("eggPity", {}).get(e.id, {})
	if not pity.is_empty():
		Ui.label(v, "Bảo đảm: mỗi %d lần mở chắc chắn nhận từ phẩm chất %s." % [int(pity.every), Game.quality(pity.minQuality).name], 22)
	Ui.label(v, "Tư chất và thiên phú được quay riêng theo bảng công khai (phiên bản %s)." % str(Game.config.get("version", "")), 20, Color("#666"))

func _open(e: Dictionary, n: int) -> void:
	var r := await Api.call_api("POST", "/v1/eggs/open", {"eggId": e.id, "count": n}, true)
	if not r.ok:
		show_err(r); return
	Game.wallet = r.data.wallet
	_reveal(e, r.data.results)

func _reveal(e: Dictionary, results: Array) -> void:
	var dim := ColorRect.new(); dim.color = Color(0.05, 0.03, 0.15, 0.9); Ui.fill(dim); add_child(dim)
	var egg := _egg(e.id, 260); egg.position = Vector2(230, 420); dim.add_child(egg)
	var tw := egg.create_tween()
	Sound.play("egg_crack")
	for i in 6:
		tw.tween_property(egg, "rotation", 0.25 if i % 2 == 0 else -0.25, 0.08)
	tw.tween_property(egg, "scale", Vector2(1.4, 1.4), 0.15); tw.parallel().tween_property(egg, "modulate:a", 0.0, 0.15)
	await tw.finished
	Sound.play("egg_reveal")
	var g := GridContainer.new(); g.columns = 5 if results.size() > 1 else 1; g.add_theme_constant_override("h_separation", 8); g.add_theme_constant_override("v_separation", 8)
	g.position = Vector2(20 if results.size() > 1 else 240, 300); dim.add_child(g)
	for i in results.size():
		var p: Dictionary = results[i]
		var card := Ui.pet_card(g, p, func(): pass, 128 if results.size() > 1 else 240)
		card.modulate.a = 0; card.scale = Vector2(0.6, 0.6)
		var t2 := card.create_tween(); t2.tween_interval(0.08 * i); t2.tween_property(card, "modulate:a", 1.0, 0.15); t2.parallel().tween_property(card, "scale", Vector2.ONE, 0.2).set_trans(Tween.TRANS_BACK)
		if Game.quality(p.quality).order >= 4:
			var fx := Ui.outlined(dim, "%s %s!" % ["MỚI" if p.get("isNew", false) else "", Game.quality(p.quality).name.to_upper()], 40, Game.quality_color(p.quality)); fx.position = Vector2(200, 220)
	var close := Ui.button(dim, "Nhận", func(): dim.queue_free(); Game.main.goto("shop"), "gold", 30, 90)
	close.position = Vector2(210, 1040); close.size = Vector2(300, 90)
