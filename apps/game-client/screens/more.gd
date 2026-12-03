extends "res://screens/base.gd"
## Khác: leaderboards, player search, follow / like / view profile (asynchronous; no chat), account.
var content: VBoxContainer

func build() -> void:
	page("Khác")
	var tabs := Ui.hbox(body, 8)
	for t in [["board", "Xếp hạng"], ["social", "Theo dõi"], ["gear", "Trang bị"], ["act", "Hoạt động"], ["account", "Tài khoản"]]:
		var tb := Ui.button(tabs, t[1], func(): _tab(t[0]), "gold" if str(args.get("tab", "board")) == t[0] else "gray", 20, 66)
		tb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		tb.clip_text = true; tb.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS   # five equal tabs always fit the width
		for side in ["left", "right"]:
			for st in ["normal", "hover", "pressed", "disabled"]:
				var sb := tb.get_theme_stylebox(st).duplicate(); sb.set("content_margin_" + side, 6.0); tb.add_theme_stylebox_override(st, sb)
	content = Ui.vbox(body, 10)
	_tab(str(args.get("tab", "board")))

func _clear() -> void:
	for c in content.get_children(): c.queue_free()

func _tab(t: String) -> void:
	_clear()
	match t:
		"board": _board("tower")
		"social": _social()
		"gear": Game.main.goto("gear")
		"act": Game.main.goto("activities")
		_: _account()

func _board(b: String) -> void:
	_clear()
	var boards := [["stage", "Mạo Hiểm"], ["tower", "Tháp"], ["power", "Đội hình"], ["pet_power", "Pet"], ["charm", "Hấp dẫn"], ["collection", "Sưu tầm"], ["arena", "Đấu trường"], ["boss", "Boss"]]
	var row_b := Ui.hbox(content, 6)
	for i in boards.size():
		var x: Array = boards[i]
		if i == 4: row_b = Ui.hbox(content, 6)
		Ui.button(row_b, x[1], func(): _board(x[0]), "purple" if b == x[0] else "gray", 17, 54).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var r := await Api.call_api("GET", "/v1/leaderboards/" + b)
	if not r.ok:
		show_err(r); return
	if r.data.rows.is_empty():
		Ui.outlined(content, "Chưa có người chơi nào trên bảng này.", 24)
	for row2 in r.data.rows:
		var p := Ui.panel(content, Color("#fff3d6") if int(row2.rank) <= 3 else Color("#fffaf3"))
		var h := Ui.hbox(p)
		Ui.label(h, "#%d" % int(row2.rank), 26, Color("#d98a00"), true).custom_minimum_size.x = 80
		var nm := Ui.label(h, str(row2.name), 24, Ui.INK, true); nm.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		Ui.label(h, Game.fmt(row2.score), 24, Ui.PURPLE, true)
		Ui.button(h, "Xem", func(): _profile(int(row2.uid)), "blue", 20, 56)
		Ui.button(h, "Nhà", func(): Game.main.goto("visit", {"uid": int(row2.uid)}), "gold", 20, 56)
	if r.data.me != null:
		Ui.outlined(content, "Hạng của bạn: #%d (%s)" % [int(r.data.me.rank), Game.fmt(r.data.me.score)], 24)

func _social() -> void:
	var q := LineEdit.new(); q.placeholder_text = "Tìm theo UID hoặc tên"; q.custom_minimum_size.y = 76; content.add_child(q)
	var results := Ui.vbox(content, 8)
	Ui.button(content, "Tìm kiếm", func():
		for c in results.get_children(): c.queue_free()
		var r := await Api.call_api("GET", "/v1/players/search?q=" + q.text.strip_edges().uri_encode())
		if not r.ok:
			show_err(r); return
		for p in r.data.players:
			var pp := Ui.panel(results); var h := Ui.hbox(pp)
			var l := Ui.label(h, "%s · Lv.%d · UID %d" % [p.name, int(p.level), int(p.uid)], 22); l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			Ui.button(h, "Xem", func(): _profile(int(p.uid)), "blue", 20, 56), "gold", 24, 72)
	var f := await Api.call_api("GET", "/v1/follows")
	if f.ok:
		Ui.outlined(content, "Đang theo dõi (%d)" % f.data.players.size(), 24)
		for p in f.data.players:
			Ui.button(content, "%s · Lv.%d" % [p.name, int(p.level)], func(): _profile(int(p.uid)), "gray", 22, 64)

func _profile(uid: int) -> void:
	var r := await Api.call_api("GET", "/v1/players/%d" % uid)
	if not r.ok:
		show_err(r); return
	var p: Dictionary = r.data
	var v := modal(str(p.name))
	Ui.label(v, "UID %d · Lv.%d · Mạo hiểm %d · Tháp %d" % [int(p.uid), int(p.level), int(p.highestStage), int(p.highestFloor)], 22)
	Ui.label(v, "Hấp dẫn %s · Chiến lực %s · Người theo dõi %d" % [Game.fmt(p.charm), Game.fmt(p.teamPower), int(p.followers)], 22)
	var g := GridContainer.new(); g.columns = 3; v.add_child(g)
	for s in p.showcase: Ui.icon(g, "res://assets/pets/%s.webp" % s.formId, 140)
	if not p.isMe:
		var row := Ui.hbox(v, 10)
		Ui.button(row, "Bỏ theo dõi" if p.followed else "Theo dõi", func():
			var rr := await Api.call_api("DELETE" if p.followed else "POST", "/v1/follows/%d" % uid)
			if rr.ok: v.get_meta("close").call(); _profile(uid), "purple", 22, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL
		Ui.button(row, "Đã thả tim" if p.likedToday else "Thả tim", func():
			var rr := await Api.call_api("POST", "/v1/likes/%d" % uid)
			if not rr.ok: show_err(rr)
			else: Ui.toast("Đã thả tim!"); v.get_meta("close").call(); _profile(uid), "red", 22, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL

func _account() -> void:
	var a := Ui.hbox(content, 10)
	Ui.button(a, "Nhạc nền: %s" % ("Bật" if Sound.music_on else "Tắt"), func(): Sound.set_options(not Sound.music_on, Sound.sfx_on); _tab("account"), "blue", 22, 66).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(a, "Âm thanh: %s" % ("Bật" if Sound.sfx_on else "Tắt"), func(): Sound.set_options(Sound.music_on, not Sound.sfx_on); _tab("account"), "blue", 22, 66).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.label(content, "Phiên bản cấu hình: %s · Máy chủ: %s" % [str(Game.config.get("version", "")), Api.base_url], 20, Color.WHITE)
	Ui.button(content, "Đăng xuất", func():
		await Api.call_api("POST", "/v1/auth/logout")
		Api.clear_tokens(); Game.main.goto("login"), "red", 26, 80)
	Ui.button(content, "Đăng xuất mọi thiết bị", func():
		await Api.call_api("POST", "/v1/auth/logout-all")
		Api.clear_tokens(); Game.main.goto("login"), "gray", 24, 72)
