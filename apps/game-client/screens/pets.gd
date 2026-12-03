extends "res://screens/base.gd"
var grid: GridContainer
var element := ""
var sort := "power"
var count_label: Label

func build() -> void:
	page("Pet", "res://assets/ui/bg_duel_portrait.webp", 0.4)
	var tabs := Ui.hbox(body, 6)
	for t in [["list", "Danh Sách"], ["team", "Đội Hình"], ["academy", "Bồi Dưỡng"], ["awaken", "Thức Tỉnh"]]:
		var on: bool = (t[0] == "awaken") == bool(args.get("awaken", false)) and t[0] in ["list", "awaken"]
		Ui.button(tabs, t[1], func(): _tab(t[0]), "gold" if on else "gray", 20, 64).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var filt := Ui.hbox(body, 4)
	var all_b := Ui.button(filt, "Tất Cả", func(): element = ""; _load(), "gold" if element == "" else "gray", 18, 56); all_b.custom_minimum_size.x = 110
	for e in ["hoa", "thuy", "moc", "tho", "loi", "quang", "am"]:
		var b := Button.new(); b.flat = true; b.custom_minimum_size = Vector2(70, 64); b.focus_mode = Control.FOCUS_NONE
		b.icon = Game.tex(Ui.ico("el_" + e)); b.expand_icon = true; b.tooltip_text = Game.element_name(e)
		b.pressed.connect(func(): element = e; Sound.play("click"); _load()); filt.add_child(b)
	var srow := Ui.hbox(body, 6)
	for s in [["power", "Chiến lực"], ["quality", "Phẩm chất"], ["aptitude", "Tư chất"], ["level", "Cấp"], ["newest", "Mới nhất"]]:
		var b := Ui.button(srow, s[1], func(): sort = s[0]; _load(), "blue" if sort == s[0] else "gray", 18, 56); b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	count_label = Ui.outlined(body, "", 22)
	grid = GridContainer.new(); grid.columns = 3; grid.add_theme_constant_override("h_separation", 14); grid.add_theme_constant_override("v_separation", 14); body.add_child(grid)
	_load()

func _tab(t: String) -> void:
	if t == "team": Game.main.goto("team", {"mode": "adventure", "back": "pets"})
	elif t == "academy": Game.main.goto("academy")
	elif t == "awaken": Game.main.goto("pets", {"awaken": true})
	else: Game.main.goto("pets")

func _load() -> void:
	for c in grid.get_children(): c.queue_free()
	var q := "/v1/pets?sort=%s%s" % [sort, ("&element=" + element) if element != "" else ""]
	var r := await Api.call_api("GET", q)
	if not r.ok:
		show_err(r); return
	count_label.text = "Sở hữu: %d Pet" % int(r.data.count)
	if args.get("awaken", false):
		count_label.text = "Thức Tỉnh: chọn Pet đã đạt sao tối đa (+%d%% chỉ số)" % 15
	if r.data.pets.is_empty():
		Ui.label(grid, "Chưa có Pet. Hãy tới Tiệm Kì Thú mở trứng!", 24, Color.WHITE)
	var team := await Api.call_api("GET", "/v1/teams/adventure")
	var in_team := {}
	if team.ok:
		for id in team.data.slots: if int(id) != 0: in_team[int(id)] = true
	for p in r.data.pets:
		p["inTeam"] = in_team.has(int(p.id))
		if args.get("awaken", false) and (p.awakened or int(p.stars) < int(p.limits.maxStars)): continue
		Ui.pet_card(grid, p, func(): Game.main.goto("pet_detail", {"id": int(p.id)}), 214)
