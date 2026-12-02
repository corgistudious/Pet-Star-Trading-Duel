extends "res://screens/base.gd"
## Hộp thư: system and team messages only (no player-to-player messaging).
func build() -> void:
	page("Hộp Thư", "res://assets/ui/bg_lobby_portrait.webp", 0.3)
	var n := await Api.call_api("GET", "/v1/notices")
	if n.ok:
		for x in n.data.notices:
			var p := Ui.panel(body, Color("#fff3d6")); var v := Ui.vbox(p, 2)
			Ui.label(v, "Thông báo: " + str(x.title), 21, Color("#b5651d"), true); Ui.label(v, str(x.body), 18)
	var r := await Api.call_api("GET", "/v1/mail")
	if not r.ok:
		show_err(r); return
	if r.data.mail.is_empty(): Ui.label(body, "Hộp thư trống.", 22, Color.WHITE)
	for m in r.data.mail:
		var p := Ui.panel(body, Color("#fffaf3") if m.read else Color("#efe9ff")); var v := Ui.vbox(p, 4)
		Ui.label(v, str(m.title), 22, Ui.PURPLE, true)
		Ui.label(v, str(m.body), 19)
		if m.hasItems: Ui.label(v, "Quà: " + preload("res://screens/tower.gd")._items(m.items), 18, Color("#2f7a2a"), true)
		var h := Ui.hbox(v, 8)
		if m.hasItems and not m.claimed:
			Ui.button(h, "Nhận quà", func():
				var c := await Api.call_api("POST", "/v1/mail/%d/claim" % int(m.id))
				if not c.ok: show_err(c); return
				Game.wallet = c.data.wallet; Sound.play("reward"); Game.main.goto("mail"), "gold", 20, 60).size_flags_horizontal = Control.SIZE_EXPAND_FILL
		elif not m.read:
			Api.call_api("POST", "/v1/mail/%d/read" % int(m.id))
		if m.claimed or not m.hasItems:
			Ui.button(h, "Xóa", func():
				var c := await Api.call_api("POST", "/v1/mail/%d/delete" % int(m.id))
				if c.ok: Game.main.goto("mail"), "gray", 20, 60).size_flags_horizontal = Control.SIZE_EXPAND_FILL
