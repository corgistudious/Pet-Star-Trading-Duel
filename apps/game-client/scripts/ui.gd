extends Node
## Shared UI kit: theme with Be Vietnam Pro, rounded panels, 3D-style buttons with press animation, Pet cards.

var theme: Theme
var font_bold: FontFile
var font_regular: FontFile
const INK := Color("#2b2350")
const GOLD := Color("#ffc94a")
const PURPLE := Color("#6c4fd6")
const PANEL := Color("#fff8f0")
const NIGHT := Color("#2a2152")

func _ready() -> void:
	font_regular = load("res://assets/fonts/BeVietnamPro-SemiBold.ttf")
	font_bold = load("res://assets/fonts/BeVietnamPro-ExtraBold.ttf")
	theme = Theme.new()
	theme.default_font = font_regular
	theme.default_font_size = 26
	var le := StyleBoxFlat.new()
	le.bg_color = Color.WHITE; le.set_corner_radius_all(18); le.set_content_margin_all(16); le.border_color = Color("#d9cff6"); le.set_border_width_all(3)
	theme.set_stylebox("normal", "LineEdit", le)
	theme.set_color("font_color", "LineEdit", INK)
	theme.set_color("font_placeholder_color", "LineEdit", Color("#a59fc2"))
	theme.set_color("font_color", "Label", INK)
	for st in ["normal", "hover", "pressed", "disabled"]: theme.set_stylebox(st, "Button", btn_style(Color("#ece6fb"), Color("#b4a9d8"), st))
	theme.set_stylebox("focus", "Button", StyleBoxEmpty.new())
	theme.set_font("font", "Button", font_bold); theme.set_color("font_color", "Button", Color("#4a3f7a"))

## 9-slice skin from the concept UI kit (assets/ui/gen/ui_*.webp); null when the texture is missing.
func skin(name: String, margin_k := 0.42, pad := Vector4(18, 10, 18, 10)) -> StyleBox:
	var t: Texture2D = Game.tex("res://assets/ui/gen/%s.webp" % name)
	if t == null: return null
	var s := StyleBoxTexture.new(); s.texture = t
	var m := minf(t.get_width(), t.get_height()) * margin_k
	s.texture_margin_left = m; s.texture_margin_right = m; s.texture_margin_top = m; s.texture_margin_bottom = m
	s.content_margin_left = pad.x; s.content_margin_top = pad.y; s.content_margin_right = pad.z; s.content_margin_bottom = pad.w
	return s

func dark_panel() -> StyleBox:
	var s := skin("ui_panel", 0.18, Vector4(16, 14, 16, 14))
	return s if s else box(Color(0.2, 0.14, 0.42, 0.92), 18, Color("#b9a6ff"), 3, 6)

func box(color: Color, radius := 24, border := Color(0, 0, 0, 0), bw := 0, shadow := 8) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = color; s.set_corner_radius_all(radius); s.border_color = border; s.set_border_width_all(bw)
	s.shadow_color = Color(0, 0, 0, 0.28); s.shadow_size = shadow; s.shadow_offset = Vector2(0, 4)
	s.set_content_margin_all(14)
	return s

func panel(parent: Node, color := PANEL, radius := 28) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", box(color, radius, Color("#ffffff"), 3))
	parent.add_child(p)
	return p

func label(parent: Node, text: String, size := 26, color := INK, bold := false, align := HORIZONTAL_ALIGNMENT_LEFT) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	if bold:
		l.add_theme_font_override("font", font_bold)
	l.horizontal_alignment = align
	# Wrapping only where a parent container gives the label its width; elsewhere a wrapping label collapses to 0 px.
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART if (parent is VBoxContainer or parent is PanelContainer) else TextServer.AUTOWRAP_OFF
	parent.add_child(l)
	return l

func outlined(parent: Node, text: String, size := 30, color := Color.WHITE) -> Label:
	var l := label(parent, text, size, color, true)
	l.add_theme_color_override("font_outline_color", Color("#3a2470"))
	l.add_theme_constant_override("outline_size", 8)
	return l

## Premium raised button (concept style): cream-white border, darker lower lip for depth, soft drop shadow, top highlight,
## press = sinks 4 px and darkens, release = springs back. All variants share one recipe (global UI theme).
const BTN_COLORS := {"gold": [Color("#ffd24d"), Color("#f2a51f"), Color("#6b3a00")], "purple": [Color("#9d82ff"), Color("#6a4fd6"), Color.WHITE],
	"blue": [Color("#6ec8ff"), Color("#3a8ee0"), Color.WHITE], "green": [Color("#78dd76"), Color("#3aa94b"), Color.WHITE],
	"gray": [Color("#ece6fb"), Color("#b4a9d8"), Color("#4a3f7a")], "red": [Color("#ff8b8b"), Color("#df4a5a"), Color.WHITE]}

func btn_style(top: Color, lip: Color, state := "normal") -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = top if state != "pressed" else top.darkened(0.08)
	if state == "hover": s.bg_color = top.lightened(0.07)
	if state == "disabled": s.bg_color = Color("#cfcadb")
	s.set_corner_radius_all(22)
	s.border_color = Color("#fff7e6") if state != "disabled" else Color("#eeeaf5")
	s.set_border_width_all(3)
	s.border_width_bottom = 3   # the lip is drawn by expand_margin + shadow below
	s.shadow_color = Color(lip.darkened(0.25), 0.55) if state != "pressed" else Color(lip.darkened(0.25), 0.35)
	s.shadow_size = 2; s.shadow_offset = Vector2(0, 6 if state != "pressed" else 2)
	s.content_margin_left = 20; s.content_margin_right = 20
	s.content_margin_top = 8 + (4 if state == "pressed" else 0); s.content_margin_bottom = 10 - (4 if state == "pressed" else 0)
	s.anti_aliasing = true
	return s

func button(parent: Node, text: String, cb: Callable, variant := "gold", size := 28, min_h := 84) -> Button:
	var c: Array = BTN_COLORS.get(variant, BTN_COLORS.gold)
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(0, min_h)
	b.add_theme_font_override("font", font_bold)
	b.add_theme_font_size_override("font_size", size)
	for st in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		b.add_theme_color_override(st, c[2])
	b.add_theme_color_override("font_disabled_color", Color("#8a83a8"))
	if c[2] == Color.WHITE:
		b.add_theme_color_override("font_outline_color", c[1].darkened(0.35)); b.add_theme_constant_override("outline_size", 5)
	for state in ["normal", "hover", "pressed", "disabled"]:
		b.add_theme_stylebox_override(state, btn_style(c[0], c[1], state))
	var f := btn_style(c[0], c[1], "hover"); f.border_color = Color("#ffffff"); f.set_border_width_all(4)
	b.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	b.set_meta("selected_style", f)
	# top highlight (glossy band), clipped to the rounded top
	var hl := Panel.new(); hl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var hs := StyleBoxFlat.new(); hs.bg_color = Color(1, 1, 1, 0.28); hs.corner_radius_top_left = 18; hs.corner_radius_top_right = 18; hs.corner_radius_bottom_left = 40; hs.corner_radius_bottom_right = 40
	hl.add_theme_stylebox_override("panel", hs); b.add_child(hl)
	b.resized.connect(func(): hl.position = Vector2(6, 5); hl.size = Vector2(maxf(0, b.size.x - 12), maxf(0, b.size.y * 0.38)))
	b.button_down.connect(func(): var tw := b.create_tween(); b.pivot_offset = b.size / 2; tw.tween_property(b, "scale", Vector2(0.96, 0.96), 0.05))
	b.button_up.connect(func(): var tw := b.create_tween(); tw.tween_property(b, "scale", Vector2(1.03, 1.03), 0.06); tw.tween_property(b, "scale", Vector2.ONE, 0.08))
	b.pressed.connect(func(): Sound.play("click"); cb.call())
	parent.add_child(b)
	return b

## Marks a tab-like button as selected (white outline) — used for active tabs/filters.
func set_selected(b: Button, on: bool) -> void:
	if on and b.has_meta("selected_style"): b.add_theme_stylebox_override("normal", b.get_meta("selected_style"))

func icon(parent: Node, path: String, size := 64) -> TextureRect:
	var t := TextureRect.new()
	t.texture = Game.tex(path)
	t.custom_minimum_size = Vector2(size, size)
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	t.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(t)
	return t

func hbox(parent: Node, sep := 12) -> HBoxContainer:
	var h := HBoxContainer.new(); h.add_theme_constant_override("separation", sep); parent.add_child(h); return h

func vbox(parent: Node, sep := 12) -> VBoxContainer:
	var v := VBoxContainer.new(); v.add_theme_constant_override("separation", sep); parent.add_child(v); return v

func margin(parent: Node, l := 24, t := 24, r := 24, b := 24) -> MarginContainer:
	var m := MarginContainer.new()
	m.add_theme_constant_override("margin_left", l); m.add_theme_constant_override("margin_top", t)
	m.add_theme_constant_override("margin_right", r); m.add_theme_constant_override("margin_bottom", b)
	parent.add_child(m)
	return m

func fill(c: Control) -> Control:
	c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	return c

func stars_text(n: int) -> String:
	return "%d sao" % n

## Row of star icons (up to 6 shown, then "+N").
func stars(parent: Node, n: int, size := 22) -> HBoxContainer:
	var h := hbox(parent, -4); h.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for i in mini(n, 6): icon(h, "res://assets/ui/icons/ic_star.png", size)
	if n > 6: outlined(h, "+%d" % (n - 6), int(size * 0.8), Color("#ffd75e"))
	return h

## Icon followed by text, e.g. power or charm values.
func icon_text(parent: Node, icon_name: String, text: String, size := 22, color := INK, bold := true) -> HBoxContainer:
	var h := hbox(parent, 6)
	icon(h, "res://assets/ui/icons/%s.png" % icon_name, int(size * 1.3))
	label(h, text, size, color, bold)
	return h

## Pet card like the concept: quality background, grade badge (SSS…E), element circle, level + stars strip, name ribbon.
func pet_card(parent: Node, p: Dictionary, cb: Callable, w := 200) -> Control:
	var EL := {"hoa": Color("#ff8a4c"), "thuy": Color("#5fa8ff"), "moc": Color("#7fd36a"), "tho": Color("#d8b070"), "loi": Color("#ffd24a"), "quang": Color("#ff9fd0"), "am": Color("#a28cff")}
	var q: Color = EL.get(str(p.element), Game.quality_color(p.quality))
	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(w, w * 1.18)
	var st := box(q, 18, Color("#ffe28a"), 4, 6)
	st.set_content_margin_all(0)
	card.add_theme_stylebox_override("panel", st)
	var stack := Control.new(); stack.custom_minimum_size = card.custom_minimum_size; card.add_child(stack)
	var glow := ColorRect.new(); glow.color = Color(1, 1, 1, 0.22); glow.position = Vector2(6, 6); glow.size = Vector2(w - 12, w * 0.55); glow.mouse_filter = Control.MOUSE_FILTER_IGNORE; stack.add_child(glow)
	var img := TextureRect.new(); img.texture = Game.pet_tex(p.formId); img.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; img.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	img.position = Vector2(8, 10); img.size = Vector2(w - 16, w * 0.78); img.mouse_filter = Control.MOUSE_FILTER_IGNORE; stack.add_child(img)
	var g := str(p.get("grade", ""))
	var grade := outlined(stack, g, int(w * 0.17) if g.length() < 3 else int(w * 0.14), {"SSS": Color("#ff5a5a"), "SS": Color("#ff9a3c"), "S": Color("#ffd23f"), "A": Color("#a46bff")}.get(g, Color("#9fd3ff")))
	grade.position = Vector2(8, 2); grade.add_theme_color_override("font_outline_color", Color.WHITE); grade.add_theme_constant_override("outline_size", 10)
	var strip := ColorRect.new(); strip.color = Color(0.12, 0.08, 0.3, 0.55); strip.position = Vector2(4, w * 0.78); strip.size = Vector2(w - 8, w * 0.17); strip.mouse_filter = Control.MOUSE_FILTER_IGNORE; stack.add_child(strip)
	var el := icon(stack, ico("el_" + str(p.element)), int(w * 0.2)); el.position = Vector2(6, w * 0.76)
	var lv := outlined(stack, "Lv.%d" % p.level, int(w * 0.1)); lv.position = Vector2(w * 0.52, w * 0.76)
	var srow := stars(stack, int(p.stars), int(w * 0.09)); srow.position = Vector2(w * 0.3, w * 0.86)
	var ribbon := ColorRect.new(); ribbon.color = Color(1, 0.98, 0.94, 0.95); ribbon.position = Vector2(4, w * 0.96); ribbon.size = Vector2(w - 8, w * 0.2); ribbon.mouse_filter = Control.MOUSE_FILTER_IGNORE; stack.add_child(ribbon)
	var nm := label(stack, Game.pet_name(p.formId), int(w * 0.095), Color("#3a2470"), true, HORIZONTAL_ALIGNMENT_CENTER)
	nm.position = Vector2(4, w * 0.96); nm.size = Vector2(w - 8, w * 0.2); nm.autowrap_mode = TextServer.AUTOWRAP_OFF; nm.clip_text = true
	nm.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	if int(p.get("level", 1)) < int(p.get("limits", {}).get("levelCap", 0)) and Game.wallet.get("BEAN", 0) > 50000:   # upgrade available
		var dot := Panel.new(); var ds := StyleBoxFlat.new(); ds.bg_color = Color("#ff3b4f"); ds.set_corner_radius_all(11); ds.border_color = Color.WHITE; ds.set_border_width_all(2)
		dot.add_theme_stylebox_override("panel", ds); dot.position = Vector2(w - 30, 6); dot.size = Vector2(22, 22); dot.mouse_filter = Control.MOUSE_FILTER_IGNORE; stack.add_child(dot)
	if p.get("inTeam", false):   # in the battle team (follows the trainer at home)
		var tag := PanelContainer.new(); var ts := StyleBoxFlat.new(); ts.bg_color = Color("#2fb36a"); ts.set_corner_radius_all(10); ts.border_color = Color.WHITE; ts.set_border_width_all(2)
		ts.content_margin_left = 8; ts.content_margin_right = 8; ts.content_margin_top = 1; ts.content_margin_bottom = 2
		tag.add_theme_stylebox_override("panel", ts); tag.mouse_filter = Control.MOUSE_FILTER_IGNORE; stack.add_child(tag)
		var tl := label(tag, "Xuất Chiến", maxi(12, int(w * 0.07)), Color.WHITE, true); tl.add_theme_color_override("font_outline_color", Color("#14603a")); tl.add_theme_constant_override("outline_size", 4)
		tl.autowrap_mode = TextServer.AUTOWRAP_OFF
		tag.position = Vector2(w * 0.36, 8)
	if p.get("locked", false):
		var lk := icon(stack, "res://assets/ui/icons/ic_lock.png", 30); lk.position = Vector2(w - 38, 8)
	var btn := Button.new(); btn.flat = true; fill(btn); btn.focus_mode = Control.FOCUS_NONE; stack.add_child(btn)
	btn.pressed.connect(cb)
	parent.add_child(card)
	return card

func toast(text: String) -> void:
	if Game.main:
		Game.main.toast(text)

## Item tile like the concept reward rows: rounded square, icon, count in the corner.
const ITEM_ICON := {"BEAN": "res://assets/ui/ui_currency_mini_green_bean.webp", "STAR": "res://assets/ui/ui_currency_rainbow_star.webp",
	"enhance_stone": "res://assets/ui/ui_mat_enhance_stone.webp", "pet_shard": "res://assets/ui/ui_mat_pet_shard.webp", "refine_stone": "res://assets/ui/gen/item_rune.webp",
	"academy_book": "res://assets/ui/ui_mat_training_scroll.webp", "arena_coin": "res://assets/ui/ui_mat_awakening_crystal.webp", "pet_food": "res://assets/ui/icons/nav_pet.png",
	"equip_cam": "res://assets/ui/gen/eq_giap.webp", "equip_shard_cam": "res://assets/ui/ui_mat_breakthrough_core.webp", "equip_shard_do": "res://assets/ui/ui_mat_engraving_dust.webp",
	"equip_do_chance": "res://assets/ui/gen/eq_vu_khi.webp", "equip_box_adv": "res://assets/ui/gen/chest_blue.webp", "chest_tower": "res://assets/ui/gen/chest_gold.webp",
	"ticket_trung_thuong": "res://assets/ui/final/egg_thuong.webp", "ticket_trung_cao_cap": "res://assets/ui/final/egg_cao_cap.webp", "ticket_trung_than_bi": "res://assets/ui/final/egg_than_bi.webp",
	"exp": "res://assets/ui/icons/ic_star.png"}
## Generated icon (assets/ui/gen/<name>.webp) when available, else the interim procedural one.
func ico(name: String) -> String:
	var g := "res://assets/ui/gen/%s.webp" % name
	return g if Game.tex(g) else "res://assets/ui/icons/%s.png" % name

func reward_tile(parent: Node, key: String, count, size := 92, frame := Color("#5b4aa8")) -> Control:
	var p := PanelContainer.new(); p.custom_minimum_size = Vector2(size, size)
	var st: StyleBox = skin("ui_slot", 0.3, Vector4(4, 4, 4, 4))
	if st == null:
		var f := box(frame.lerp(Color("#8f7be0"), 0.4), 16, Color("#c9bbff"), 3, 4); f.set_content_margin_all(4); st = f
	p.add_theme_stylebox_override("panel", st)
	var c := Control.new(); c.custom_minimum_size = Vector2(size - 8, size - 8); p.add_child(c)
	var ic := icon(c, ITEM_ICON.get(key, "res://assets/ui/icons/ic_star.png"), size - 22); ic.position = Vector2(7, 2)
	if ic.texture == null: ic.texture = Game.tex("res://assets/ui/icons/ic_star.png")
	var n := outlined(c, Game.fmt(count), int(size * 0.2)); n.position = Vector2(0, size - 34); n.size = Vector2(size - 12, 24); n.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	parent.add_child(p)
	return p

## Screen header like the concepts: slim glossy bar, round icon, outlined title, round "?" help.
func header(parent: Node, title: String, icon_path: String, help := "") -> HBoxContainer:
	var bar := PanelContainer.new()
	var st: StyleBox = skin("ui_header", 0.45, Vector4(10, 4, 10, 4))
	if st == null:
		var f := box(Color("#6b55c9"), 26, Color("#b9a6ff"), 2, 4); f.content_margin_left = 8; f.content_margin_right = 8; f.content_margin_top = 2; f.content_margin_bottom = 2; st = f
	bar.add_theme_stylebox_override("panel", st); parent.add_child(bar)
	var h := hbox(bar, 8)
	icon(h, icon_path, 46)
	var t := outlined(h, title, 28, Color("#fff4c2")); t.size_flags_horizontal = Control.SIZE_EXPAND_FILL; t.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	t.add_theme_constant_override("outline_size", 6)
	var hb := Button.new(); hb.flat = true; hb.custom_minimum_size = Vector2(46, 46); hb.focus_mode = Control.FOCUS_NONE
	var hbt: Texture2D = Game.tex("res://assets/ui/gen/ui_help.webp")
	if hbt:
		hb.icon = hbt; hb.expand_icon = true
		var q := outlined(hb, "?", 26, Color.WHITE); q.position = Vector2(14, 2); q.mouse_filter = Control.MOUSE_FILTER_IGNORE
	else:
		hb.icon = Game.tex("res://assets/ui/icons/ic_help.png"); hb.expand_icon = true
	hb.pressed.connect(func(): toast(help if help != "" else "Mọi kết quả do máy chủ quyết định. Tỷ lệ được công khai trong trò chơi."))
	h.add_child(hb)
	return h

## Compact side-menu button like the concept: icon with a small caption on a dark pill.
func side_button(parent: Node, caption: String, icon_path: String, cb: Callable, size := 64) -> Button:
	var b := Button.new(); b.flat = true; b.custom_minimum_size = Vector2(size + 22, size + 24); b.focus_mode = Control.FOCUS_NONE
	var ic := TextureRect.new(); ic.texture = Game.tex(icon_path); ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ic.position = Vector2(11, 0); ic.size = Vector2(size, size); ic.mouse_filter = Control.MOUSE_FILTER_IGNORE; b.add_child(ic)
	var l := Label.new(); l.text = caption; l.add_theme_font_override("font", font_bold); l.add_theme_font_size_override("font_size", 15); l.add_theme_color_override("font_color", Color.WHITE)
	l.add_theme_color_override("font_outline_color", Color("#3a2470")); l.add_theme_constant_override("outline_size", 6); l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; l.position = Vector2(-10, size - 8); l.size = Vector2(size + 42, 40); b.add_child(l)
	b.pressed.connect(func(): Sound.play("click"); cb.call())
	parent.add_child(b)
	return b

## Pill label (e.g. "Tầng 25" with a state icon).
func pill(parent: Node, text: String, state_icon := "", color := Color("#3b2d7a"), w := 230) -> PanelContainer:
	var p := PanelContainer.new(); p.custom_minimum_size = Vector2(w, 56)
	var st: StyleBox = skin("ui_pill", 0.45, Vector4(20, 4, 12, 4)) if color == Color("#3b2d7a") else (skin("ui_btn_gold", 0.45, Vector4(20, 4, 12, 4)) if color == GOLD else null)
	if st == null:
		var f := box(color, 28, Color("#d8c9ff") if color != GOLD else Color("#fff3b0"), 3, 4); f.content_margin_left = 18; f.content_margin_right = 10; st = f
	p.add_theme_stylebox_override("panel", st)
	var h := hbox(p, 6); parent.add_child(p)
	var l := outlined(h, text, 26, Color.WHITE if color != GOLD else Color("#7a3f00")); l.size_flags_horizontal = Control.SIZE_EXPAND_FILL; l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	if color == GOLD: l.add_theme_color_override("font_outline_color", Color("#fff3b0"))
	if state_icon != "": icon(h, state_icon, 40)
	return p
