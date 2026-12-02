extends "res://screens/base.gd"

func build() -> void:
	var lbg := "res://assets/ui/final/bg_login.webp"
	background(lbg if Game.tex(lbg) else "res://assets/ui/bg_lobby_portrait.webp", 0.1)
	var c := CenterContainer.new(); Ui.fill(c); add_child(c)
	var p := Ui.panel(c); p.custom_minimum_size = Vector2(600, 0)
	var v := Ui.vbox(p, 16)
	Ui.label(v, "ĐẠI CHIẾN THÚ CƯNG", 44, Ui.PURPLE, true, HORIZONTAL_ALIGNMENT_CENTER)
	Ui.label(v, "Pet Battle Adventure", 22, Color("#8a80b8"), false, HORIZONTAL_ALIGNMENT_CENTER)
	var email := LineEdit.new(); email.placeholder_text = "Email"; email.custom_minimum_size.y = 80; v.add_child(email)
	var pw := LineEdit.new(); pw.placeholder_text = "Mật khẩu (≥ 8 ký tự, có chữ và số)"; pw.secret = true; pw.custom_minimum_size.y = 80; v.add_child(pw)
	var go := func(path: String):
		var r := await Api.call_api("POST", path, {"email": email.text.strip_edges(), "password": pw.text, "device": OS.get_name()})
		if not r.ok:
			show_err(r); return
		Api.save_tokens(r.data.accessToken, r.data.refreshToken)
		if await Game.refresh_me():
			Game.main.goto("home")
		else:
			Game.main.goto("create")
	Ui.button(v, "Đăng nhập", func(): go.call("/v1/auth/login"), "gold")
	Ui.button(v, "Tạo tài khoản mới", func(): go.call("/v1/auth/register"), "purple")
	Ui.label(v, "Không có chat hay nhắn tin giữa người chơi. Thông tin đăng nhập không bao giờ hiển thị công khai.", 18, Color("#8a80b8"), false, HORIZONTAL_ALIGNMENT_CENTER)
