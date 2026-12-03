extends "res://screens/base.gd"
## Tiệm Kì Thú: odds come from the server config; the server rolls the Pets; this screen only animates results.
const EGG_COLORS := {"trung_thuong": [Color("#bfe6ff"), Color("#5aa8e6")], "trung_cao_cap": [Color("#ffe58a"), Color("#c98a1c")], "trung_than_bi": [Color("#ffc7f3"), Color("#7c5cff")]}

const EGG_ART := {"trung_thuong": "egg_c_thuong", "trung_cao_cap": "egg_c_cao_cap", "trung_than_bi": "egg_c_than_bi"}   # extracted from the concept
const PEDESTAL_X := [206.0, 514.0, 820.0]   # pedestal centres in the painted 1024×1536 shop background
const PEDESTAL_TOP := 772.0

var shopkeeper: TextureRect
var npc_faces: Array[Texture2D] = []

## Idle life for the shopkeeper: smile, blink every few seconds, wave now and then; cheer() after a purchase.
func _npc_loop() -> void:
	await get_tree().create_timer(1.6).timeout
	while is_instance_valid(shopkeeper) and is_inside_tree():
		shopkeeper.texture = npc_faces[0]
		await get_tree().create_timer(2.2 + randf() * 2.0).timeout
		if not is_instance_valid(shopkeeper): return
		shopkeeper.texture = npc_faces[1 if randf() < 0.8 else 2]
		await get_tree().create_timer(0.16 if shopkeeper.texture == npc_faces[1] else 1.4).timeout

func npc_cheer() -> void:
	if npc_faces.size() == 4 and is_instance_valid(shopkeeper): shopkeeper.texture = npc_faces[3]

func build() -> void:
	var root := fixed_page("Tiệm Kì Thú", "bg_egg_shop", "res://assets/ui/bg_pack_opening.webp")
	# shopkeeper + speech bubble
	var npc := TextureRect.new(); npc.texture = Game.art("npc_shopkeeper", "res://assets/ui/trainer_girl.webp"); npc.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	npc.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED; npc.position = Vector2(0, 96); npc.size = Vector2(250, 340); npc.mouse_filter = Control.MOUSE_FILTER_IGNORE; root.add_child(npc)
	var bob := npc.create_tween().set_loops(); bob.tween_property(npc, "position:y", 92.0, 1.4).set_trans(Tween.TRANS_SINE); bob.tween_property(npc, "position:y", 96.0, 1.4).set_trans(Tween.TRANS_SINE)
	shopkeeper = npc
	for i in 4:   # expressions: 0 smile, 1 blink, 2 wave, 3 cheer
		var t := Game.tex("res://assets/ui/gen/npc_shop_%d.webp" % i)
		if t: npc_faces.append(t)
	if npc_faces.size() == 4:
		npc.texture = npc_faces[2]; _npc_loop()
	var bubble := PanelContainer.new(); bubble.position = Vector2(236, 108); bubble.custom_minimum_size = Vector2(340, 0)
	bubble.add_theme_stylebox_override("panel", Ui.box(Color("#fffdf7"), 26, Color("#e6d9ff"), 3, 6)); root.add_child(bubble)
	Ui.label(bubble, "Chào mừng đến với Tiệm Kì Thú! Chọn loại trứng bạn muốn khám phá nhé!", 21, Ui.INK, true)
	# right side buttons
	var side := Ui.vbox(root, 0); side.position = Vector2(604, 100)
	Ui.side_button(side, "Tỷ Lệ", "res://assets/ui/gen/m_odds.webp", func(): _odds(Game.config.eggs[0]))
	Ui.side_button(side, "Danh Sách", "res://assets/ui/gen/m_list.webp", func(): Game.main.goto("codex"))
	Ui.side_button(side, "Đổi Mảnh", "res://assets/ui/gen/m_exchange.webp", func(): Game.main.goto("gear"))
	# eggs on the painted pedestals
	var eggs: Array = Game.config.get("eggs", [])
	var ranges := {"trung_thuong": ["Trắng", "Lam"], "trung_cao_cap": ["Lục", "Đỏ"], "trung_than_bi": ["Lam", "Ngũ Sắc"]}
	for i in mini(3, eggs.size()):
		var e: Dictionary = eggs[i]
		var top := bg_point(PEDESTAL_X[i], PEDESTAL_TOP)
		var egg := TextureRect.new(); egg.texture = Game.art(EGG_ART.get(e.id, ""), "res://assets/ui/icons/egg_thuong.png"); egg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		egg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED; egg.size = Vector2(190, 210); egg.position = top - Vector2(95, 200); egg.pivot_offset = Vector2(95, 205); root.add_child(egg)
		var tw := egg.create_tween().set_loops(); tw.tween_interval(0.4 * i)
		tw.tween_property(egg, "position:y", egg.position.y - 10, 1.1).set_trans(Tween.TRANS_SINE); tw.tween_property(egg, "position:y", egg.position.y, 1.1).set_trans(Tween.TRANS_SINE)
		# info card under the counter
		var card := PanelContainer.new(); card.position = Vector2(12 + i * 236, 676); card.custom_minimum_size = Vector2(224, 0)
		card.add_theme_stylebox_override("panel", Ui.box(Color("#fff6e8"), 22, Color("#f3c873"), 4, 8)); root.add_child(card)
		var cv := Ui.vbox(card, 6)
		var title := PanelContainer.new(); title.add_theme_stylebox_override("panel", Ui.box([Color("#f7b84a"), Color("#e58d3a"), Color("#c45ad8")][i], 14, Color.WHITE, 2, 0)); cv.add_child(title)
		Ui.label(title, e.name, 22, Color.WHITE, true, HORIZONTAL_ALIGNMENT_CENTER)
		var rg: Array = ranges.get(e.id, ["", ""])
		Ui.label(cv, "Có thể nhận Pet\nTừ %s ~ %s" % rg, 18, Ui.INK, false, HORIZONTAL_ALIGNMENT_CENTER)
		var tickets := int(Game.wallet.get("ticket_" + e.id, 0))
		var price := Ui.button(cv, ("Vé ×%d" % tickets) if tickets > 0 else Game.fmt(e.price), func(): _open(e, 1), "green", 24, 70)
		price.icon = Game.tex("res://assets/ui/ui_currency_mini_green_bean.webp" if e.currency == "BEAN" else "res://assets/ui/ui_currency_rainbow_star.webp"); price.expand_icon = false
		price.add_theme_constant_override("icon_max_width", 40)
		Ui.button(cv, "Mở ×10", func(): _open(e, 10), "purple", 16, 42)
	# accumulation banner (real pity progress of the Mystic Egg)
	var pity := await Api.call_api("GET", "/v1/eggs/pity")
	var banner := PanelContainer.new(); banner.position = Vector2(12, 994); banner.custom_minimum_size = Vector2(696, 132)
	banner.add_theme_stylebox_override("panel", Ui.box(Color(0.36, 0.22, 0.62, 0.95), 26, Color("#ffd98a"), 4, 8)); root.add_child(banner)
	var bh := Ui.hbox(banner, 10)
	Ui.icon(bh, "res://assets/pets/pet_emberkit.webp", 110)
	var bv := Ui.vbox(bh, 4); bv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.outlined(bv, "Tích lũy mở Trứng Thần Bí", 22, Color("#fff4c2"))
	Ui.outlined(bv, "Bảo đảm Pet Đỏ trở lên!", 20, Color.WHITE)
	var since := 0; var every := 50
	if pity.ok and pity.data.has("trung_than_bi"): since = int(pity.data.trung_than_bi.since); every = int(pity.data.trung_than_bi.every)
	var bar := ProgressBar.new(); bar.max_value = every; bar.value = since; bar.show_percentage = false; bar.custom_minimum_size = Vector2(0, 22)
	var fg := StyleBoxFlat.new(); fg.bg_color = Color("#ffcf4a"); fg.set_corner_radius_all(11); var bgs := StyleBoxFlat.new(); bgs.bg_color = Color(0, 0, 0, 0.4); bgs.set_corner_radius_all(11)
	bar.add_theme_stylebox_override("fill", fg); bar.add_theme_stylebox_override("background", bgs); bv.add_child(bar)
	Ui.outlined(bv, "%d/%d" % [since, every], 18)
	Ui.icon(bh, "res://assets/ui/gen/chest_gold.webp" if Game.tex("res://assets/ui/gen/chest_gold.webp") else "res://assets/ui/icons/chest_gold.png", 96)

func _egg(id: String, size: float) -> Control:
	var t := TextureRect.new(); t.texture = Game.art(EGG_ART.get(id, ""), "res://assets/ui/icons/egg_thuong.png")
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED; t.custom_minimum_size = Vector2(size, size * 1.1); t.size = t.custom_minimum_size
	return t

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
	npc_cheer()
	_reveal(e, r.data.results)

func _reveal(e: Dictionary, results: Array) -> void:
	var dim := ColorRect.new(); dim.color = Color(0.05, 0.03, 0.15, 0.9); Ui.fill(dim); add_child(dim)
	var egg := _egg(e.id, 260); egg.position = Vector2(230, 420); dim.add_child(egg)
	var skip := [false]
	var sk := Ui.button(dim, "Bỏ qua", func(): skip[0] = true, "gray", 20, 56); sk.position = Vector2(560, 120); sk.size = Vector2(130, 56)
	var best := 0; var divine := false
	for r in results:
		best = maxi(best, int(Game.quality(r.quality).order)); divine = divine or str(r.formId).begins_with("pet_dv_")
	var glow_col: Color = Game.quality_color(results[0].quality) if results.size() == 1 else Color("#ffe27a")
	egg.pivot_offset = Vector2(130, 280)
	# 1) shake, faster and stronger; 2) crack light; 3) burst
	var tw := egg.create_tween()
	Sound.play("egg_crack")
	for i in 8:
		tw.tween_property(egg, "rotation", (0.12 + i * 0.025) * (1 if i % 2 == 0 else -1), 0.07 - i * 0.004)
	tw.tween_property(egg, "rotation", 0.0, 0.05)
	tw.tween_property(egg, "modulate", Color(2.2, 2.0, 1.6), 0.12)
	tw.tween_property(egg, "scale", Vector2(1.5, 1.5), 0.12); tw.parallel().tween_property(egg, "modulate:a", 0.0, 0.12)
	if not skip[0]: await tw.finished
	if (best >= 5 or divine) and not skip[0]:   # Đỏ / Ngũ Sắc / Pet Thần: special entrance
		var sp := TextureRect.new(); sp.texture = Game.art("fx_evolve"); sp.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; sp.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		sp.size = Vector2(720, 720); sp.position = Vector2(0, 200); sp.pivot_offset = Vector2(360, 360); sp.mouse_filter = Control.MOUSE_FILTER_IGNORE; dim.add_child(sp)
		var st := sp.create_tween(); st.tween_property(sp, "rotation", 3.14, 1.0); st.parallel().tween_property(sp, "modulate:a", 0.0, 1.0)
		var title := Ui.outlined(dim, "PET THẦN!" if divine else ("NGŨ SẮC!" if best >= 6 else "PHẨM CHẤT ĐỎ!"), 54, glow_col); title.position = Vector2(150, 300)
		Sound.play("refine_ok")
		await get_tree().create_timer(0.9).timeout
	Sound.play("egg_reveal")
	var burst := TextureRect.new(); burst.texture = Game.art("fx_hatch"); burst.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; burst.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	burst.size = Vector2(700, 700); burst.position = Vector2(10, 200); burst.pivot_offset = Vector2(350, 350); burst.mouse_filter = Control.MOUSE_FILTER_IGNORE; dim.add_child(burst)
	var bt := burst.create_tween(); bt.tween_property(burst, "rotation", 0.6, 1.6); bt.parallel().tween_property(burst, "modulate:a", 0.35, 1.6)
	var g := GridContainer.new(); g.columns = 5 if results.size() > 1 else 1; g.add_theme_constant_override("h_separation", 8); g.add_theme_constant_override("v_separation", 8)
	g.position = Vector2(20 if results.size() > 1 else 240, 300); dim.add_child(g)
	for i in results.size():
		var p: Dictionary = results[i]
		var card := Ui.pet_card(g, p, func(): pass, 128 if results.size() > 1 else 240)
		card.modulate.a = 0; card.scale = Vector2(0.6, 0.6)
		var t2 := card.create_tween(); t2.tween_interval(0.08 * i); t2.tween_property(card, "modulate:a", 1.0, 0.15); t2.parallel().tween_property(card, "scale", Vector2.ONE, 0.2).set_trans(Tween.TRANS_BACK)
		if Game.quality(p.quality).order >= 4:
			var fx := Ui.outlined(dim, "%s %s!" % ["MỚI" if p.get("isNew", false) else "", Game.quality(p.quality).name.to_upper()], 40, Game.quality_color(p.quality)); fx.position = Vector2(200, 220)
	sk.visible = false   # animation finished: only "Nhận" remains
	var close := Ui.button(dim, "Nhận", func(): dim.queue_free(); Game.main.goto("shop"), "gold", 30, 90)
	close.position = Vector2(210, 1040); close.size = Vector2(300, 90)
