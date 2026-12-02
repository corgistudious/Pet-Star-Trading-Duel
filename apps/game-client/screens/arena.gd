extends "res://screens/base.gd"
## Đấu trường bất đồng bộ: attack a frozen snapshot of another player's defense team.
func build() -> void:
	page("Đấu Trường Thú Cưng", "res://assets/ui/bg_duel_board_portrait.webp", 0.3)
	var r := await Api.call_api("GET", "/v1/arena")
	if not r.ok:
		show_err(r); return
	var a: Dictionary = r.data
	var head := Ui.panel(body, Color(0.15, 0.1, 0.35, 0.88)); var hh := Ui.hbox(head, 10)
	var tier := "badge_bronze" if int(a.rating) < 1100 else ("badge_silver" if int(a.rating) < 1300 else ("badge_gold" if int(a.rating) < 1600 else ("badge_platinum" if int(a.rating) < 1900 else "badge_diamond")))
	var bt: Texture2D = Game.art(tier)
	if bt: var bi := Ui.icon(hh, "", 96); bi.texture = bt
	var hv := Ui.vbox(hh, 4); hv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.label(hv, "Điểm: %d · Mùa %d · Thắng %d / Thua %d" % [int(a.rating), int(a.season), int(a.wins), int(a.losses)], 24, Color.WHITE, true)
	Ui.label(hv, "Lượt khiêu chiến hôm nay: %d" % int(a.attacksLeft), 21, Color("#ffe9a8"))
	var row := Ui.hbox(body, 10)
	Ui.button(row, "Đội Tấn Công", func(): Game.main.goto("team", {"mode": "arena_attack", "back": "arena"}), "purple", 22, 72).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(row, "Đội Phòng Thủ", func(): Game.main.goto("team", {"mode": "arena_defense", "back": "arena"}), "purple", 22, 72).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(body, "Lưu đội phòng thủ hiện tại" if a.hasDefense else "Đăng ký phòng thủ (bắt buộc để được khiêu chiến)", func():
		var s := await Api.call_api("POST", "/v1/arena/defense")
		if not s.ok: show_err(s); return
		Ui.toast("Đã lưu đội phòng thủ · Chiến lực %s" % Game.fmt(s.data.power)); Game.main.goto("arena"), "blue", 22, 70)
	Ui.outlined(body, "Đối thủ", 28)
	if a.opponents.is_empty(): Ui.label(body, "Chưa có đối thủ phù hợp. Hãy quay lại sau.", 22, Color.WHITE)
	for o in a.opponents:
		var p := Ui.panel(body); var h := Ui.hbox(p, 10)
		var l := Ui.label(h, "%s\nĐiểm %d · Chiến lực %s" % [o.name, int(o.rating), Game.fmt(o.power)], 22); l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var btn := Ui.button(h, "Khiêu chiến", func(): Game.main.goto("battle", {"kind": "arena", "endpoint": "/v1/arena/attack", "body": {"uid": int(o.uid)}, "back": "arena"}), "gold", 22, 70)
		btn.disabled = int(a.attacksLeft) <= 0
	Ui.outlined(body, "Lịch sử", 26)
	for hst in a.history:
		Ui.label(body, "%s %s · %s%d điểm" % ["Tấn công" if hst.attacked else "Phòng thủ", "thắng" if hst.won else "thua", "+" if (int(hst.delta) >= 0) == hst.attacked else "-", absi(int(hst.delta)) if hst.attacked else absi(int(hst.delta)) / 2], 19, Color.WHITE)
