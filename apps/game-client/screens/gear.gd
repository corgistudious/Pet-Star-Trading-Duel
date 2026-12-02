extends "res://screens/base.gd"
## Túi trang bị + Tinh luyện. Every result comes from the server; the screen shows the exact chance the server will use.
var slot := ""
var list: VBoxContainer

func build() -> void:
	page("Trang Bị", "res://assets/ui/bg_duel_portrait.webp", 0.3)
	var row := Ui.hbox(body, 6)
	for s in [""] + Game.EQ_SLOTS:
		Ui.button(row, "Tất cả" if s == "" else Game.EQ_SLOT_NAME[s], func(): slot = s; _load(), "purple" if slot == s else "gray", 17, 54).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var craft := Ui.hbox(body, 8)
	Ui.button(craft, "Ghép TB Cam (30 mảnh)", func(): _craft("equip_shard_cam"), "gold", 20, 64).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(craft, "Ghép TB Đỏ (30 mảnh)", func(): _craft("equip_shard_do"), "red", 20, 64).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var mats := Ui.hbox(body, 14)
	for m in [["ic_refine", "refine_stone", "Đá Tinh Luyện"], ["eq_giap", "equip_shard_cam", "Mảnh Cam"], ["eq_giap", "equip_shard_do", "Mảnh Đỏ"]]:
		Ui.icon_text(mats, m[0], "%s: %s" % [m[2], Game.fmt(Game.wallet.get(m[1], 0))], 20, Color.WHITE)
	list = Ui.vbox(body, 10)
	_load()

func _load() -> void:
	for c in list.get_children(): c.queue_free()
	var r := await Api.call_api("GET", "/v1/equipment" + ("?slot=" + slot if slot != "" else ""))
	if not r.ok:
		show_err(r); return
	Ui.outlined(list, "Túi: %d/%d" % [int(r.data.total), int(r.data.max)], 22)
	if r.data.items.is_empty():
		Ui.label(list, "Chưa có trang bị. Vượt Tháp Kì Ảo và các mốc Mạo Hiểm để nhận.", 22, Color.WHITE)
	for it in r.data.items:
		item_row(list, it, func(): detail(it))

static func item_row(parent: Node, it: Dictionary, cb: Callable) -> void:
	var q: Color = Game.eq_color(it.quality)
	var p := PanelContainer.new(); p.add_theme_stylebox_override("panel", Ui.box(q.lerp(Color.WHITE, 0.75), 22, q, 4, 4)); parent.add_child(p)
	var h := Ui.hbox(p, 12)
	Ui.icon(h, "res://assets/ui/icons/eq_%s.png" % it.slot, 72)
	var v := Ui.vbox(h, 2); v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.label(v, "%s %s%s" % [Game.EQ_SLOT_NAME[it.slot], Game.eq_quality_name(it.quality), "  (đang mặc)" if it.get("petId") != null else ""], 22, q.darkened(0.45), true)
	Ui.label(v, Game.stat_line(it.main), 20, Ui.INK, true)
	var subs := []
	for s in it.subs: subs.append(Game.stat_line(s))
	if not subs.is_empty(): Ui.label(v, " · ".join(subs), 18, Color("#5a5280"))
	Ui.button(h, "Xem", cb, "blue", 20, 60)

func detail(it: Dictionary) -> void:
	var v := modal("%s %s" % [Game.EQ_SLOT_NAME[it.slot], Game.eq_quality_name(it.quality)])
	Ui.label(v, Game.stat_line(it.main), 24, Ui.INK, true)
	for s in it.subs: Ui.label(v, "• " + Game.stat_line(s), 22)
	if it.refine != null:
		var rf: Dictionary = it.refine
		var box := Ui.panel(v, Color("#fff3d6")); var bv := Ui.vbox(box, 6)
		Ui.icon_text(bv, "ic_refine", "Tinh luyện lên %s" % ("Vàng" if it.quality == "do" else "Ngũ Sắc"), 24, Ui.PURPLE)
		Ui.label(bv, "Tỷ lệ thành công hiện tại: %.1f%%" % (float(rf.chancePpm) / 10000.0), 22, Ui.INK, true)
		Ui.label(bv, "Thất bại không mất trang bị và tăng may mắn. Bảo đảm thành công sau %d lần thất bại (đã thất bại %d)." % [int(rf.pityAt), int(it.refineFails)], 20)
		Ui.label(bv, "Chi phí: %d Đá Tinh Luyện, %s Đậu Xanh" % [int(rf.cost.get("refine_stone", 0)), Game.fmt(rf.cost.get("BEAN", 0))], 20)
		Ui.button(bv, "Tinh Luyện", func(): v.get_meta("close").call(); _refine(it), "gold", 26, 80)
	var row := Ui.hbox(v, 10)
	if it.get("petId") != null:
		Ui.button(row, "Tháo", func():
			var r := await Api.call_api("POST", "/v1/equipment/%d/unequip" % int(it.id))
			if r.ok: v.get_meta("close").call(); _load(), "gray", 22, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(row, "Mở khóa" if it.locked else "Khóa", func():
		var r := await Api.call_api("POST", "/v1/equipment/%d/lock" % int(it.id), {"locked": not it.locked})
		if r.ok: v.get_meta("close").call(); _load(), "gray", 22, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if it.get("petId") == null and not it.locked:
		Ui.button(row, "Phân giải", func():
			var r := await Api.call_api("POST", "/v1/equipment/decompose", {"ids": [int(it.id)]}, true)
			if not r.ok: show_err(r); return
			Game.wallet = r.data.wallet; Ui.toast("Đã phân giải"); v.get_meta("close").call(); _load(), "red", 22, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL

func _refine(it: Dictionary) -> void:
	var r := await Api.call_api("POST", "/v1/equipment/%d/refine" % int(it.id), {"expectedChancePpm": int(it.refine.chancePpm)}, true)
	if not r.ok:
		show_err(r); return
	Game.wallet = r.data.wallet
	# result animation: flash + text, colour of the new quality on success
	var flash := ColorRect.new(); flash.color = Game.eq_color(r.data.item.quality) if r.data.success else Color(0.3, 0.3, 0.45); flash.modulate.a = 0.0; Ui.fill(flash); flash.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(flash)
	var t := Ui.outlined(self, "TINH LUYỆN THÀNH CÔNG!" if r.data.success else "Thất bại · May mắn tăng", 40, Color("#fff3a0") if r.data.success else Color.WHITE)
	t.position = Vector2(80, 560)
	Sound.play("refine_ok" if r.data.success else "refine_fail")
	var tw := create_tween(); tw.tween_property(flash, "modulate:a", 0.6, 0.15); tw.tween_property(flash, "modulate:a", 0.0, 0.5)
	tw.parallel().tween_property(t, "position:y", 480.0, 1.2); tw.tween_property(t, "modulate:a", 0.0, 0.4); tw.tween_callback(func(): flash.queue_free(); t.queue_free())
	_load()

func _craft(shard: String) -> void:
	var r := await Api.call_api("POST", "/v1/equipment/craft", {"shard": shard}, true)
	if not r.ok:
		show_err(r); return
	Game.wallet = r.data.wallet
	Ui.toast("Nhận %s %s!" % [Game.EQ_SLOT_NAME[r.data.item.slot], Game.eq_quality_name(r.data.item.quality)])
	_load()
