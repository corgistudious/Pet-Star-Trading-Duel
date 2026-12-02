extends "res://screens/base.gd"
## Trang trí nhà: isometric grid editor. Furniture blocks are drawn procedurally (interim art) from the server catalog.
## Movement/placement happens locally; one PUT saves the whole layout (server validates ownership, bounds, overlap, version).
const TW := 52.0
const TH := 26.0
var home := {}
var shop := {}
var layout := []
var selected := ""
var canvas: Control
var origin := Vector2(360, 120)

func build() -> void:
	page("Trang Trí Nhà", "res://assets/ui/bg_lobby_portrait.webp", 0.2)
	var a := await Api.call_api("GET", "/v1/home"); var b := await Api.call_api("GET", "/v1/home/shop")
	if not a.ok or not b.ok:
		show_err(a if not a.ok else b); return
	home = a.data; shop = b.data; layout = home.layout.duplicate(true)
	Ui.label(body, "Nhà cấp %d · Lưới %dx%d · Điểm hấp dẫn nội thất: %d" % [int(home.level), int(home.grid), int(home.grid), int(home.charmHome)], 20, Color.WHITE, true)
	canvas = Control.new(); canvas.custom_minimum_size = Vector2(680, 130 + TH * float(home.grid) + 40); body.add_child(canvas)
	origin = Vector2(340, 110)
	canvas.draw.connect(_draw_home)
	canvas.gui_input.connect(_on_input)
	var row := Ui.hbox(body, 8)
	Ui.button(row, "Lưu bố trí", _save, "gold", 22, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(row, "Nâng cấp nhà", func():
		var r := await Api.call_api("POST", "/v1/home/upgrade", null, true)
		if not r.ok: show_err(r); return
		Game.wallet = r.data.wallet; Game.main.goto("decor"), "purple", 22, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var g := GridContainer.new(); g.columns = 2; g.add_theme_constant_override("h_separation", 8); g.add_theme_constant_override("v_separation", 8); body.add_child(g)
	for f in shop.furniture:
		var owned := int(home.owned.get(f.id, 0)); var used := 0
		for p in layout: if p.id == f.id: used += 1
		var p := Ui.panel(g, Color("#fff8ee") if selected != f.id else Color("#ffe3a3")); p.custom_minimum_size.x = 330
		var h := Ui.hbox(p, 8)
		var pick := Button.new(); pick.flat = true; pick.custom_minimum_size = Vector2(88, 88); pick.focus_mode = Control.FOCUS_NONE; pick.icon = Game.art(str(f.id)); pick.expand_icon = true
		pick.pressed.connect(func(): selected = f.id; Sound.play("click"); Ui.toast("Đã chọn %s · chạm sàn để đặt" % f.name)); h.add_child(pick)
		var v := Ui.vbox(h, 2); v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		Ui.label(v, str(f.name), 18, Ui.PURPLE, true)
		Ui.label(v, "%d/%d · +%d hấp dẫn" % [used, owned, int(f.charm)], 15, Color("#6a6290"))
		var buy := Ui.button(v, Game.fmt(f.cost.values()[0]), func():
			var r := await Api.call_api("POST", "/v1/home/buy", {"itemId": f.id, "count": 1}, true)
			if not r.ok: show_err(r); return
			Game.wallet = r.data.wallet; Sound.play("reward"); Game.main.goto("decor"), "gold", 16, 44)
		buy.icon = Game.tex("res://assets/ui/ui_currency_mini_green_bean.webp" if f.cost.has("BEAN") else "res://assets/ui/ui_currency_rainbow_star.webp"); buy.add_theme_constant_override("icon_max_width", 26)
	Ui.outlined(body, "Thời trang nhân vật", 24)
	for o in shop.outfits:
		var p2 := Ui.panel(body); var h2 := Ui.hbox(p2, 8)
		var l := Ui.label(h2, "%s%s · +%d hấp dẫn" % [o.name, "  (đang mặc)" if home.outfit == o.id else "", int(o.charm)], 20); l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		if not o.cost.is_empty() and int(Game.wallet.get("outfit:" + o.id, 0)) < 1:
			Ui.button(h2, "Mua · " + preload("res://screens/tower.gd")._items(o.cost), func():
				var r := await Api.call_api("POST", "/v1/fashion/buy", {"outfit": o.id})
				if not r.ok: show_err(r); return
				Game.wallet = r.data.wallet; Game.main.goto("decor"), "gold", 16, 56)
		else:
			Ui.button(h2, "Mặc", func():
				var r := await Api.call_api("POST", "/v1/fashion/wear", {"outfit": o.id})
				if not r.ok: show_err(r); return
				Game.main.goto("decor"), "blue", 18, 56)

func iso(x: float, y: float) -> Vector2:
	return origin + Vector2((x - y) * TW / 2.0, (x + y) * TH / 2.0)

static func cat_color(c: String) -> Color:
	return {"phong_khach": Color("#ff9db8"), "phong_nghi": Color("#9fc4ff"), "khu_vui_choi": Color("#ffd166"), "trung_bay": Color("#c4a7ff"), "cay_canh": Color("#8fd694"), "trang_tri": Color("#f4b183")}.get(c, Color("#dddddd"))

func _fdef(id: String) -> Dictionary:
	for f in shop.furniture: if f.id == id: return f
	return {}

func _draw_home() -> void:
	draw_room(canvas, origin, int(home.grid), layout, shop.furniture)

static func draw_room(c: Control, o: Vector2, n: int, items: Array, catalog: Array) -> void:
	var isof := func(x: float, y: float) -> Vector2: return o + Vector2((x - y) * TW / 2.0, (x + y) * TH / 2.0)
	# floor grid only (the painted room is the background): soft translucent tiles for placement
	for x in n:
		for y in n:
			var col := Color(1, 0.95, 0.85, 0.28) if (x + y) % 2 == 0 else Color(0.95, 0.85, 0.7, 0.2)
			c.draw_colored_polygon(PackedVector2Array([isof.call(x, y), isof.call(x + 1, y), isof.call(x + 1, y + 1), isof.call(x, y + 1)]), col)
	c.draw_polyline(PackedVector2Array([isof.call(0, 0), isof.call(n, 0), isof.call(n, n), isof.call(0, n), isof.call(0, 0)]), Color(1, 1, 1, 0.6), 2.0)
	# furniture: back-to-front order (x + y), each an isometric block
	var sorted := items.duplicate(); sorted.sort_custom(func(a, b): return int(a.x) + int(a.y) < int(b.x) + int(b.y))
	var font: Font = Ui.font_bold
	for p in sorted:
		var f: Dictionary = {}
		for q in catalog: if q.id == p.id: f = q
		if f.is_empty(): continue
		var w := float(f.h if p.get("flip", false) else f.w); var h := float(f.w if p.get("flip", false) else f.h)
		var x := float(p.x); var y := float(p.y); var z := 34.0 if f.category != "cay_canh" else 46.0
		var spr: Texture2D = Game.art(str(p.id))
		if spr:   # generated isometric furniture sprite, feet on the footprint centre
			var foot: Vector2 = (isof.call(x, y + h) + isof.call(x + w, y)) / 2.0 + Vector2(0, TH * 0.25 * (w + h) / 2.0)
			var sw := TW * (w + h) * 0.62
			c.draw_texture_rect(spr, Rect2(foot - Vector2(sw / 2.0, sw * 0.95), Vector2(sw, sw)), false)
			continue
		var base := cat_color(f.category)
		var up := Vector2(0, -z)
		var a0: Vector2 = isof.call(x, y); var a1: Vector2 = isof.call(x + w, y); var a2: Vector2 = isof.call(x + w, y + h); var a3: Vector2 = isof.call(x, y + h)
		c.draw_colored_polygon(PackedVector2Array([a1, a2, a2 + up, a1 + up]), base.darkened(0.25))
		c.draw_colored_polygon(PackedVector2Array([a3, a2, a2 + up, a3 + up]), base.darkened(0.12))
		c.draw_colored_polygon(PackedVector2Array([a0 + up, a1 + up, a2 + up, a3 + up]), base.lightened(0.15))
		c.draw_polyline(PackedVector2Array([a0 + up, a1 + up, a2 + up, a3 + up, a0 + up]), Color(0.25, 0.15, 0.4, 0.6), 2.0)
		c.draw_string(font, (a0 + a2) / 2.0 + up + Vector2(-40, 4), str(f.name).substr(0, 12), HORIZONTAL_ALIGNMENT_CENTER, 80, 13, Color("#3a2470"))

func _cell(pos: Vector2) -> Vector2i:
	var d := pos - origin
	var fx := (d.x / (TW / 2.0) + d.y / (TH / 2.0)) / 2.0
	var fy := (d.y / (TH / 2.0) - d.x / (TW / 2.0)) / 2.0
	return Vector2i(int(floor(fx)), int(floor(fy)))

func _on_input(e: InputEvent) -> void:
	if not (e is InputEventMouseButton and e.pressed): return
	var c := _cell(e.position); var n := int(home.grid)
	if c.x < 0 or c.y < 0 or c.x >= n or c.y >= n: return
	for i in layout.size():   # tap placed furniture → remove
		var f := _fdef(layout[i].id)
		if c.x >= int(layout[i].x) and c.x < int(layout[i].x) + int(f.w) and c.y >= int(layout[i].y) and c.y < int(layout[i].y) + int(f.h):
			layout.remove_at(i); canvas.queue_redraw(); return
	if selected == "": return
	var used := 0
	for p in layout: if p.id == selected: used += 1
	if used >= int(home.owned.get(selected, 0)):
		Ui.toast("Hãy mua thêm món này"); return
	layout.append({"id": selected, "x": c.x, "y": c.y}); canvas.queue_redraw()

func _save() -> void:
	var r := await Api.call_api("PUT", "/v1/home", {"layout": layout, "showcase": home.showcase, "version": int(home.version)})
	if not r.ok:
		show_err(r); return
	Sound.play("reward"); Ui.toast("Đã lưu · Hấp dẫn nội thất: %d" % int(r.data.charmHome)); Game.main.goto("decor")
