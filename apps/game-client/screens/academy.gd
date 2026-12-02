extends "res://screens/base.gd"
func build() -> void:
	page("Học Viện Thú Cưng", "res://assets/ui/bg_lobby_portrait.webp", 0.3)
	var r := await Api.call_api("GET", "/v1/academy")
	if not r.ok:
		show_err(r); return
	Ui.label(body, "Mỗi cấp tăng %d%% Sinh lực, Tấn công, Phòng thủ cho mọi Pet thuộc chuyên môn đó khi chiến đấu." % int(r.data.pctPerLevel), 21, Color.WHITE)
	for b in r.data.branches:
		var p := Ui.panel(body); var h := Ui.hbox(p, 10)
		var at: Texture2D = Game.art("ac_" + str(b.id))
		if at: var ai := Ui.icon(h, "", 84); ai.texture = at
		var v := Ui.vbox(h, 2); v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		Ui.label(v, "%s · Cấp %d/%d" % [b.name, int(b.level), int(r.data.maxLevel)], 24, Ui.PURPLE, true)
		Ui.label(v, "Đang cộng +%d%%" % int(b.bonusPct), 20)
		if b.nextCost != null:
			Ui.label(v, "Chi phí: " + preload("res://screens/tower.gd")._items(b.nextCost), 19, Color("#6a6290"))
			Ui.button(h, "Huấn luyện", func():
				var t := await Api.call_api("POST", "/v1/academy/train", {"branch": b.id}, true)
				if not t.ok: show_err(t); return
				Game.wallet = t.data.wallet; Sound.play("upgrade"); Game.main.goto("academy"), "gold", 22, 72)
