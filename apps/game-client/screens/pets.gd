extends "res://screens/base.gd"
var grid: GridContainer
var element := ""
var sort := "power"
var count_label: Label

func build() -> void:
	page("Pet")
	var tabs := Ui.hbox(body, 8)
	Ui.button(tabs, "Danh Sách", func(): pass, "gold", 24, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Ui.button(tabs, "Đội Hình", func(): Game.main.goto("team", {"mode": "adventure"}), "gray", 24, 70).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var filt := Ui.hbox(body, 6)
	for e in ["", "hoa", "thuy", "moc", "tho", "loi", "quang", "am"]:
		var b := Ui.button(filt, "Tất cả" if e == "" else Game.element_name(e), func(): element = e; _load(), "purple" if element == e else "gray", 18, 56)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var srow := Ui.hbox(body, 6)
	for s in [["power", "Chiến lực"], ["quality", "Phẩm chất"], ["aptitude", "Tư chất"], ["level", "Cấp"], ["newest", "Mới nhất"]]:
		var b := Ui.button(srow, s[1], func(): sort = s[0]; _load(), "blue" if sort == s[0] else "gray", 18, 56); b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	count_label = Ui.outlined(body, "", 22)
	grid = GridContainer.new(); grid.columns = 3; grid.add_theme_constant_override("h_separation", 14); grid.add_theme_constant_override("v_separation", 14); body.add_child(grid)
	_load()

func _load() -> void:
	for c in grid.get_children(): c.queue_free()
	var q := "/v1/pets?sort=%s%s" % [sort, ("&element=" + element) if element != "" else ""]
	var r := await Api.call_api("GET", q)
	if not r.ok:
		show_err(r); return
	count_label.text = "Sở hữu: %d Pet" % int(r.data.count)
	if r.data.pets.is_empty():
		Ui.label(grid, "Chưa có Pet. Hãy tới Tiệm Kì Thú mở trứng!", 24, Color.WHITE)
	for p in r.data.pets:
		Ui.pet_card(grid, p, func(): Game.main.goto("pet_detail", {"id": int(p.id)}), 210)
