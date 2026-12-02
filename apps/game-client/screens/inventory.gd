extends "res://screens/base.gd"
func build() -> void:
	page("Túi Đồ", "res://assets/ui/bg_lobby_portrait.webp", 0.3)
	var gc := Ui.panel(body); var gv := Ui.hbox(gc, 8)
	var code := LineEdit.new(); code.placeholder_text = "Nhập giftcode"; code.size_flags_horizontal = Control.SIZE_EXPAND_FILL; code.custom_minimum_size.y = 64; gv.add_child(code)
	Ui.button(gv, "Đổi quà", func():
		var r := await Api.call_api("POST", "/v1/giftcode", {"code": code.text.strip_edges()})
		if not r.ok: show_err(r); return
		Game.wallet = r.data.wallet; Sound.play("reward"); Ui.toast("Nhận: " + preload("res://screens/tower.gd")._items(r.data.rewards)); Game.main.goto("inventory"), "gold", 22, 64)
	var r := await Api.call_api("GET", "/v1/inventory")
	if not r.ok:
		show_err(r); return
	Ui.outlined(body, "Trang bị: %d món (xem ở mục Trang bị)" % int(r.data.equipment), 22)
	var names: Dictionary = {}
	for k in ["BEAN", "STAR"]: names[k] = {"BEAN": "Đậu Xanh Mini", "STAR": "Sao Ngũ Sắc"}[k]
	for it in r.data.items:
		var p := Ui.panel(body); var h := Ui.hbox(p, 10)
		var label: String = names.get(it.id, preload("res://screens/tower.gd")._items({it.id: 0}).split(" ×")[0])
		if str(it.id).begins_with("furn:"): label = "Nội thất: " + str(it.id).substr(5)
		if str(it.id).begins_with("outfit:"): label = "Trang phục: " + str(it.id).substr(7)
		var l := Ui.label(h, label, 22, Ui.INK, true); l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		Ui.label(h, Game.fmt(it.count), 22, Ui.PURPLE, true)
