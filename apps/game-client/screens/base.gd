extends Control
## Common screen chrome: background, top status bar, page header and the 6-item bottom navigation.

const NAV := [["home", "Nhà", "nav_home"], ["pets", "Pet", "nav_pet"], ["shop", "Tiệm Kì Thú", "nav_shop"], ["adventure", "Mạo Hiểm", "nav_adventure"], ["tower", "Tháp Kì Ảo", "nav_tower"], ["more", "Khác", "nav_more"]]
var args := {}
var body: VBoxContainer

const MUSIC := {"home": "home", "shop": "shop", "adventure": "adventure", "tower": "tower", "battle": "", "gear": "home", "pets": "home", "pet_detail": "home", "team": "home", "more": "home", "boss": "tower", "arena": "adventure", "expedition": "home", "garden": "home", "academy": "home", "codex": "home", "activities": "home", "missions": "home", "checkin": "home", "mail": "home", "inventory": "home", "decor": "home", "visit": "home"}

func _ready() -> void:
	args = get_meta("args", {})
	var here: String = get_script().resource_path.get_file().get_basename()
	var m: String = MUSIC.get(here, "home")
	if here == "battle": m = "tower" if str(args.get("kind", "")) == "tower" else "adventure"
	Sound.music(m)
	build()

func build() -> void:
	pass

func background(path: String, dim := 0.0) -> void:
	var t := TextureRect.new(); t.texture = Game.tex(path); t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	Ui.fill(t); t.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(t)
	if t.texture == null:
		var g := GradientTexture2D.new(); var gr := Gradient.new(); gr.set_color(0, Color("#8fd3ff")); gr.set_color(1, Color("#b48cff")); g.gradient = gr; g.fill_to = Vector2(0, 1); t.texture = g
	if dim > 0:
		var d := ColorRect.new(); d.color = Color(0.08, 0.05, 0.2, dim); Ui.fill(d); d.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(d)

## Page with a header (title + help) and a scrollable body between the top bar and the nav.
const HEADER_ICON := {"tower": "nav_tower", "pets": "nav_pet", "pet_detail": "nav_pet", "team": "nav_pet", "shop": "nav_shop", "adventure": "nav_adventure", "more": "nav_more",
	"gear": "eq_vu_khi", "boss": "nav_adventure", "arena": "eq_vu_khi", "missions": "ic_check", "mail": "nav_more", "tower_rewards": "chest_gold", "tower_prep": "nav_adventure"}

## Fixed concept layout: painted background (cover), header, bottom nav; children are placed in 720×1280 design coordinates.
func fixed_page(title: String, bg_id: String, fallback := "res://assets/ui/bg_duel_portrait.webp") -> Control:
	var t := TextureRect.new(); t.texture = Game.art(bg_id, fallback); t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	Ui.fill(t); t.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(t)
	var root := Control.new(); Ui.fill(root); root.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(root)
	var hm := Ui.margin(root, 14, 14, 14, 0); hm.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	var here: String = get_script().resource_path.get_file().get_basename()
	Ui.header(hm, title, Ui.ico(HEADER_ICON.get(here, "ic_star")))
	nav()
	return root

## Map a point of a 1024×1536 painted background to screen coordinates (background drawn with "cover").
func bg_point(ix: float, iy: float) -> Vector2:
	var vs := get_viewport_rect().size
	var k := maxf(vs.x / 1024.0, vs.y / 1536.0)
	return Vector2((vs.x - 1024.0 * k) / 2.0 + ix * k, (vs.y - 1536.0 * k) / 2.0 + iy * k)

## Feature page like the concepts: header bar (icon · title · ?) on top, scrollable body, bottom navigation. No status bar.
const SCREEN_BG := {"gear": "bg_gear", "academy": "bg_academy", "garden": "bg_garden", "expedition": "bg_expedition", "arena": "bg_arena", "boss": "bg_boss", "codex": "bg_codex",
	"missions": "bg_missions", "checkin": "bg_missions", "mail": "bg_missions", "inventory": "bg_missions", "decor": "bg_decor_room", "activities": "bg_login", "more": "bg_missions",
	"pets": "bg_codex", "pet_detail": "bg_codex", "team": "bg_tower_floor", "login": "bg_login", "create": "bg_login", "visit": "bg_home_loft"}

func page(title: String, bg := "res://assets/ui/bg_duel_portrait.webp", dim := 0.35) -> VBoxContainer:
	var here0: String = get_script().resource_path.get_file().get_basename()
	if SCREEN_BG.has(here0) and Game.tex("res://assets/ui/final/%s.webp" % SCREEN_BG[here0]):
		bg = "res://assets/ui/final/%s.webp" % SCREEN_BG[here0]; dim = minf(dim, 0.25)
	background(bg, dim)
	var root := Ui.margin(self, 14, 14, 14, 150); Ui.fill(root)
	var col := Ui.vbox(root, 12)
	var here: String = get_script().resource_path.get_file().get_basename()
	Ui.header(col, title, Ui.ico(HEADER_ICON.get(here, "ic_star")))
	var sc := ScrollContainer.new(); sc.size_flags_vertical = Control.SIZE_EXPAND_FILL; sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	col.add_child(sc)
	body = Ui.vbox(sc, 14); body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	nav()
	return body

func top_bar() -> void:
	var m := Game.me
	var bar := Ui.margin(self, 14, 18, 14, 0); bar.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	var row := Ui.hbox(bar, 10)
	var av := PanelContainer.new(); av.add_theme_stylebox_override("panel", Ui.box(Color("#fff3d6"), 50, Ui.GOLD, 5, 4)); row.add_child(av)
	Ui.icon(av, Game.trainer_path(), 84)
	var info := PanelContainer.new(); info.add_theme_stylebox_override("panel", Ui.box(Color(0.15, 0.1, 0.35, 0.82), 20)); row.add_child(info)
	info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var iv := Ui.vbox(info, 2)
	var nm := Ui.label(iv, str(m.get("name", "")), 24, Color.WHITE, true); nm.autowrap_mode = TextServer.AUTOWRAP_OFF; nm.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var lvl := Ui.label(iv, "Lv.%d · UID %d" % [int(m.get("level", 1)), int(m.get("uid", 0))], 18, Color("#ffe9a8")); lvl.autowrap_mode = TextServer.AUTOWRAP_OFF
	var pr := Ui.hbox(iv, 14)
	Ui.icon_text(pr, "ic_power", Game.fmt(m.get("best_team_power", 0)), 18, Color("#ffd2e8"))
	Ui.icon_text(pr, "ic_charm", Game.fmt(m.get("charm", 0)), 18, Color("#ffd2e8"))
	for cur in [["BEAN", "ui_currency_mini_green_bean"], ["STAR", "ui_currency_rainbow_star"]]:
		var c := PanelContainer.new(); c.add_theme_stylebox_override("panel", Ui.box(Color(0.15, 0.1, 0.35, 0.82), 30)); row.add_child(c)
		var h := Ui.hbox(c, 4); Ui.icon(h, "res://assets/ui/%s.webp" % cur[1], 40)
		var v := Ui.label(h, Game.fmt(Game.wallet.get(cur[0], 0)), 22, Color.WHITE, true); v.autowrap_mode = TextServer.AUTOWRAP_OFF

func nav() -> void:
	var bar := PanelContainer.new(); bar.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE); bar.offset_top = -138
	var st := Ui.box(Color("#fff7ec"), 34, Color("#ffd98a"), 4, 10); st.corner_radius_bottom_left = 0; st.corner_radius_bottom_right = 0
	bar.add_theme_stylebox_override("panel", st); add_child(bar)
	var row := HBoxContainer.new(); row.alignment = BoxContainer.ALIGNMENT_CENTER; row.add_theme_constant_override("separation", 2); bar.add_child(row)
	var here: String = get_script().resource_path.get_file().get_basename()
	for n in NAV:
		var b := Button.new(); b.flat = true; b.custom_minimum_size = Vector2(112, 112); b.focus_mode = Control.FOCUS_NONE
		var v := VBoxContainer.new(); v.mouse_filter = Control.MOUSE_FILTER_IGNORE; Ui.fill(v); v.alignment = BoxContainer.ALIGNMENT_CENTER; b.add_child(v)
		Ui.icon(v, Ui.ico(n[2]), 62)
		var l := Ui.label(v, n[1], 18, Ui.PURPLE if n[0] == here else Ui.INK, true, HORIZONTAL_ALIGNMENT_CENTER); l.autowrap_mode = TextServer.AUTOWRAP_OFF
		if n[0] == here:
			b.add_theme_stylebox_override("normal", Ui.box(Color("#ffe3a3"), 24, Ui.GOLD, 3, 0))
		b.pressed.connect(func(): Game.main.goto(n[0]))
		row.add_child(b)

func show_err(r: Dictionary) -> void:
	Ui.toast(Game.err_text(str(r.get("error", "network"))))

func modal(title: String) -> VBoxContainer:
	var dim := ColorRect.new(); dim.color = Color(0, 0, 0, 0.55); Ui.fill(dim); add_child(dim)
	var c := CenterContainer.new(); Ui.fill(c); dim.add_child(c)
	var p := Ui.panel(c); p.custom_minimum_size = Vector2(640, 0)
	var v := Ui.vbox(p, 12)
	var h := Ui.hbox(v); var t := Ui.label(h, title, 32, Ui.PURPLE, true); t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(h, "×", func(): dim.queue_free(), "gray", 30, 60)
	v.set_meta("close", func(): dim.queue_free())
	return v
