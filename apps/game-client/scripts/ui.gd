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

## Raised button with a darker lip (3D depth) and a press squash animation.
func button(parent: Node, text: String, cb: Callable, variant := "gold", size := 28, min_h := 84) -> Button:
	var colors := {"gold": [Color("#ffd75e"), Color("#f0a623"), Color("#7a3f00")], "purple": [Color("#9b7bff"), Color("#6c4fd6"), Color.WHITE],
		"blue": [Color("#6fc3ff"), Color("#3b8de0"), Color.WHITE], "green": [Color("#7fe08a"), Color("#3fae55"), Color.WHITE], "gray": [Color("#ece8f6"), Color("#b9b1d6"), INK],
		"red": [Color("#ff8a8a"), Color("#e04b5a"), Color.WHITE]}
	var c: Array = colors.get(variant, colors.gold)
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(0, min_h)
	b.add_theme_font_override("font", font_bold)
	b.add_theme_font_size_override("font_size", size)
	for st in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		b.add_theme_color_override(st, c[2])
	b.add_theme_color_override("font_disabled_color", Color("#8a83a8"))
	var n := box(c[0], 26, c[1], 0, 6)
	n.border_width_bottom = 8
	var h := n.duplicate(); h.bg_color = c[0].lightened(0.08)
	var p := n.duplicate(); p.border_width_bottom = 2; p.content_margin_top = 20
	var d := n.duplicate(); d.bg_color = Color("#d8d4e6"); d.border_color = Color("#aaa3c4")
	b.add_theme_stylebox_override("normal", n); b.add_theme_stylebox_override("hover", h); b.add_theme_stylebox_override("pressed", p)
	b.add_theme_stylebox_override("disabled", d); b.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	b.pressed.connect(func():
		var tw := b.create_tween()
		b.pivot_offset = b.size / 2
		tw.tween_property(b, "scale", Vector2(0.95, 0.95), 0.06)
		tw.tween_property(b, "scale", Vector2.ONE, 0.1)
		Sound.play("click")
		cb.call())
	parent.add_child(b)
	return b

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

## Pet card in the grid: quality frame, aptitude grade, stars, level, element.
func pet_card(parent: Node, p: Dictionary, cb: Callable, w := 200) -> Control:
	var q: Color = Game.quality_color(p.quality)
	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(w, w * 1.22)
	var st := box(q.lerp(Color.WHITE, 0.55), 22, q.darkened(0.15), 5, 6)
	st.set_content_margin_all(6)
	card.add_theme_stylebox_override("panel", st)
	var stack := Control.new(); stack.custom_minimum_size = card.custom_minimum_size - Vector2(12, 12); card.add_child(stack)
	var img := TextureRect.new(); img.texture = Game.pet_tex(p.formId); img.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; img.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	img.position = Vector2(4, 22); img.size = Vector2(w - 20, w - 30); img.mouse_filter = Control.MOUSE_FILTER_IGNORE; stack.add_child(img)
	var grade := outlined(stack, str(p.get("grade", "")), 30, Color("#ffe27a")); grade.position = Vector2(6, -2)
	var el := icon(stack, "res://assets/ui/el_%s.webp" % p.element, 34); el.position = Vector2(w - 50, 2)
	if el.texture == null:
		el.queue_free()
		var et := outlined(stack, Game.element_name(p.element), 18); et.position = Vector2(w - 70, 4)
	var lv := outlined(stack, "Lv.%d" % p.level, 20); lv.position = Vector2(w - 78, w - 34)
	var st_row := stars(stack, int(p.stars), 20); st_row.position = Vector2(6, w - 30)
	var nm := label(stack, Game.pet_name(p.formId), 20, INK, true, HORIZONTAL_ALIGNMENT_CENTER)
	nm.position = Vector2(0, w - 6); nm.size = Vector2(w - 12, 30); nm.autowrap_mode = TextServer.AUTOWRAP_OFF; nm.clip_text = true
	nm.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	if p.get("locked", false):
		var lk := icon(stack, "res://assets/ui/icons/ic_lock.png", 32); lk.position = Vector2(w - 50, 40)
	var btn := Button.new(); btn.flat = true; fill(btn); btn.focus_mode = Control.FOCUS_NONE; stack.add_child(btn)
	btn.pressed.connect(cb)
	parent.add_child(card)
	return card

func toast(text: String) -> void:
	if Game.main:
		Game.main.toast(text)
