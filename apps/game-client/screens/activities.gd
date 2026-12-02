extends "res://screens/base.gd"
## Hoạt Động hub: every entry opens a real server-backed screen.
func build() -> void:
	page("Hoạt Động", "res://assets/ui/bg_lobby_portrait.webp", 0.2)
	var g := GridContainer.new(); g.columns = 2; g.add_theme_constant_override("h_separation", 14); g.add_theme_constant_override("v_separation", 14); body.add_child(g)
	for a in [["boss", "Boss Thế Giới", "nav_adventure", "Cộng dồn sát thương toàn máy chủ"], ["arena", "Đấu Trường", "eq_vu_khi", "Khiêu chiến đội hình phòng thủ"],
		["expedition", "Thám Hiểm Bí Cảnh", "nav_more", "Cử Pet đi 1–12 giờ"], ["garden", "Vườn Thú Cưng", "nav_pet", "Trồng cây, cho Pet ăn"],
		["academy", "Học Viện", "ic_star", "Nâng chuyên môn cả đội"], ["codex", "Kì Thú Bảo Điển", "nav_home", "Sưu tầm & danh hiệu"]]:
		var b := Button.new(); b.custom_minimum_size = Vector2(330, 200); b.focus_mode = Control.FOCUS_NONE
		b.add_theme_stylebox_override("normal", Ui.box(Color("#fff8ee"), 26, Color("#ffd98a"), 4, 6)); b.add_theme_stylebox_override("hover", Ui.box(Color("#fff1d6"), 26, Color("#ffc94a"), 4, 6))
		var v := VBoxContainer.new(); v.mouse_filter = Control.MOUSE_FILTER_IGNORE; Ui.fill(v); v.alignment = BoxContainer.ALIGNMENT_CENTER; b.add_child(v)
		Ui.icon(v, "res://assets/ui/icons/%s.png" % a[2], 72)
		Ui.label(v, a[1], 24, Ui.PURPLE, true, HORIZONTAL_ALIGNMENT_CENTER)
		Ui.label(v, a[3], 17, Color("#6a6290"), false, HORIZONTAL_ALIGNMENT_CENTER)
		b.pressed.connect(func(): Sound.play("click"); Game.main.goto(a[0]))
		g.add_child(b)
