extends "res://screens/base.gd"
## Tham quan: renders the saved snapshot of another player's home (no live connection to that player).
func build() -> void:
	page("Tham Quan Nhà", "res://assets/ui/bg_lobby_portrait.webp", 0.2)
	var r := await Api.call_api("GET", "/v1/players/%d/home" % int(args.uid))
	var s := await Api.call_api("GET", "/v1/home/shop")
	if not r.ok or not s.ok:
		show_err(r if not r.ok else s); return
	var h: Dictionary = r.data
	Ui.outlined(body, "Nhà của %s · Lv.%d · Hấp dẫn %s%s" % [h.name, int(h.level), Game.fmt(h.charm), ("  · " + str(h.title)) if h.title != null else ""], 24)
	var c := Control.new(); c.custom_minimum_size = Vector2(680, 130 + 26.0 * float(h.grid) + 40); body.add_child(c)
	c.draw.connect(func(): preload("res://screens/decor.gd").draw_room(c, Vector2(340, 110), int(h.grid), h.layout, s.data.furniture))
	var tr := Ui.icon(c, "res://assets/ui/trainer_%s.webp" % ("girl" if h.gender == "nu" else "boy"), 120); tr.position = Vector2(280, 120)
	Ui.outlined(body, "Pet trưng bày", 24)
	var g := GridContainer.new(); g.columns = 3; body.add_child(g)
	for p in h.showcase: Ui.icon(g, "res://assets/pets/%s.webp" % p.formId, 150)
	var row := Ui.hbox(body, 10)
	Ui.button(row, "Thả tim", func():
		var l := await Api.call_api("POST", "/v1/likes/%d" % int(args.uid))
		if not l.ok: show_err(l); return
		Sound.play("reward"); Ui.toast("Đã thả tim!"), "red", 22, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(row, "Theo dõi", func():
		var f := await Api.call_api("POST", "/v1/follows/%d" % int(args.uid))
		if not f.ok: show_err(f); return
		Ui.toast("Đã theo dõi"), "purple", 22, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(row, "Chặn", func():
		var b := await Api.call_api("POST", "/v1/blocks/%d" % int(args.uid))
		if b.ok: Ui.toast("Đã chặn người chơi này"); Game.main.goto("more", {"tab": "social"}), "gray", 22, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL
