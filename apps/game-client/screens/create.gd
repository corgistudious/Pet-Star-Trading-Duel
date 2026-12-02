extends "res://screens/base.gd"
var gender := "nam"
var cards := {}

func build() -> void:
	var lbg := "res://assets/ui/final/bg_login.webp"
	background(lbg if Game.tex(lbg) else "res://assets/ui/bg_lobby_portrait.webp", 0.15)
	var c := CenterContainer.new(); Ui.fill(c); add_child(c)
	var p := Ui.panel(c); p.custom_minimum_size = Vector2(660, 0)
	var v := Ui.vbox(p, 14)
	Ui.label(v, "Chọn nhân vật", 38, Ui.PURPLE, true, HORIZONTAL_ALIGNMENT_CENTER)
	var row := Ui.hbox(v, 16); row.alignment = BoxContainer.ALIGNMENT_CENTER
	for g in [["nam", "Nam", "trainer_boy"], ["nu", "Nữ", "trainer_girl"]]:
		var b := Button.new(); b.custom_minimum_size = Vector2(280, 380); b.toggle_mode = true; b.focus_mode = Control.FOCUS_NONE
		var vv := VBoxContainer.new(); vv.mouse_filter = Control.MOUSE_FILTER_IGNORE; Ui.fill(vv); b.add_child(vv)
		Ui.icon(vv, Game.trainer_path(g[0], "thuong_ngay"), 320)
		Ui.label(vv, g[1], 28, Ui.INK, true, HORIZONTAL_ALIGNMENT_CENTER)
		b.pressed.connect(func(): gender = g[0]; _mark())
		cards[g[0]] = b; row.add_child(b)
	var name := LineEdit.new(); name.placeholder_text = "Tên nhân vật (2–16 ký tự)"; name.max_length = 16; name.custom_minimum_size.y = 80; v.add_child(name)
	Ui.button(v, "Bắt đầu phiêu lưu", func():
		var r := await Api.call_api("POST", "/v1/character", {"name": name.text, "gender": gender})
		if not r.ok:
			show_err(r); return
		await Game.refresh_me()
		Game.main.goto("home", {"welcome": true}), "gold")
	_mark()

func _mark() -> void:
	for k in cards:
		cards[k].add_theme_stylebox_override("normal", Ui.box(Color("#fff3d6") if k == gender else Color.WHITE, 24, Ui.GOLD if k == gender else Color("#ddd"), 6 if k == gender else 2))
