extends Node
## Client-side state + display catalog. Game rules, odds and results always come from the server.

var display := {}
var me := {}
var wallet := {}
var config := {}
var _tex := {}
var main: Node

const ERR_VI := {
	"bad_credentials": "Sai email hoặc mật khẩu", "email_taken": "Email đã được sử dụng", "weak_password": "Mật khẩu cần ≥ 8 ký tự gồm chữ và số",
	"invalid_email": "Email không hợp lệ", "name_taken": "Tên đã có người dùng", "name_length": "Tên dài 2–16 ký tự", "name_characters": "Tên chỉ gồm chữ, số, khoảng trắng",
	"name_inappropriate": "Tên không phù hợp", "insufficient_bean": "Không đủ Đậu Xanh Mini", "insufficient_star": "Không đủ Sao Ngũ Sắc",
	"insufficient_pet_shard": "Không đủ mảnh Pet", "insufficient_enhance_stone": "Không đủ đá cường hóa", "level_cap_reached": "Đã đạt cấp tối đa (nâng sao để mở)",
	"star_cap_reached": "Đã đạt số sao tối đa của phẩm chất", "enhance_cap_reached": "Đã đạt cường hóa tối đa của phẩm chất", "no_evolution": "Pet không còn hình thái tiến hóa",
	"evolve_level_required": "Chưa đủ cấp để tiến hóa", "team_empty": "Hãy xếp đội hình trước", "team_invalid": "Đội hình có Pet không còn hợp lệ",
	"slot_locked": "Ô xuất chiến chưa mở", "duplicate_pet": "Mỗi Pet chỉ xuất hiện một lần", "stage_locked": "Màn chưa mở", "floor_locked": "Phải vượt tầng hiện tại trước",
	"rate_limited": "Thao tác quá nhanh, thử lại sau", "server_busy": "Máy chủ đang bận, thử lại sau", "network": "Không kết nối được máy chủ",
	"nothing_to_claim": "Chưa có thu nhập treo máy", "already_liked_today": "Hôm nay bạn đã thả tim người này", "daily_like_limit": "Đã hết lượt thả tim hôm nay",
	"equipment_not_found": "Không tìm thấy trang bị", "not_refinable": "Chỉ trang bị Đỏ hoặc Vàng mới tinh luyện được", "refine_chance_changed": "Tỷ lệ đã thay đổi, hãy xem lại",
	"insufficient_refine_stone": "Không đủ Đá Tinh Luyện", "insufficient_equip_shard_cam": "Không đủ mảnh trang bị Cam", "insufficient_equip_shard_do": "Không đủ mảnh trang bị Đỏ",
	"equipment_locked": "Trang bị đang khóa", "equipment_equipped": "Hãy tháo trang bị trước khi phân giải", "equipment_bag_full": "Túi trang bị đã đầy",
	"request_in_progress": "Yêu cầu đang được xử lý", "pet_not_found": "Không tìm thấy Pet",
	"pet_locked": "Pet đang khóa", "pet_in_team": "Pet đang xuất chiến", "confirm_rare_required": "Cần xác nhận khi phân giải Pet quý hiếm",
}

const EQ_SLOTS := ["vu_khi", "mu", "giap", "giay", "day_chuyen", "nhan"]
const EQ_SLOT_NAME := {"vu_khi": "Vũ khí", "mu": "Mũ", "giap": "Giáp", "giay": "Giày", "day_chuyen": "Dây chuyền", "nhan": "Nhẫn"}
const EQ_QUALITY := {"trang": ["Trắng", "#d9d9e3"], "luc": ["Lục", "#5fcf6b"], "lam": ["Lam", "#4aa3ff"], "tim": ["Tím", "#a46bff"], "cam": ["Cam", "#ff9a3c"],
	"do": ["Đỏ", "#ff5a5a"], "vang": ["Vàng", "#ffd23f"], "ngu_sac": ["Ngũ Sắc", "#ff7ad9"]}
const STAT_NAME := {"atk": "Tấn công", "hp": "Sinh lực", "def": "Phòng thủ", "spd": "Tốc độ", "critBp": "Bạo kích", "skillDmgPct": "ST kỹ năng", "res": "Kháng hiệu ứng", "acc": "Chính xác", "eva": "Né tránh"}

func eq_color(q: String) -> Color:
	return Color.html(str(EQ_QUALITY.get(q, ["", "#ffffff"])[1]))

func eq_quality_name(q: String) -> String:
	return str(EQ_QUALITY.get(q, [q])[0])

func stat_line(s: Dictionary) -> String:
	var k := str(s.stat); var v := int(s.value)
	if k == "critBp": return "%s +%.1f%%" % [STAT_NAME[k], v / 100.0]
	if k == "skillDmgPct": return "%s +%d%%" % [STAT_NAME[k], v]
	return "%s +%d" % [STAT_NAME.get(k, k), v]

func _ready() -> void:
	var f := FileAccess.open("res://data/display.json", FileAccess.READ)
	if f:
		display = JSON.parse_string(f.get_as_text())

func err_text(code: String) -> String:
	return ERR_VI.get(code, "Có lỗi: " + code)

func pet_name(form_id: String) -> String:
	return str(display.get("forms", {}).get(form_id, {}).get("name", form_id))

func element_name(e: String) -> String:
	return str(display.get("elements", {}).get(e, e))

func quality(q: String) -> Dictionary:
	return display.get("qualities", {}).get(q, {"name": q, "color": "#ffffff", "order": 0})

func quality_color(q: String) -> Color:
	return Color.html(str(quality(q).color))

func tex(path: String) -> Texture2D:
	if _tex.has(path):
		return _tex[path]
	var t: Texture2D = null
	if ResourceLoader.exists(path):
		t = load(path)
	_tex[path] = t
	return t

func pet_tex(form_id: String) -> Texture2D:
	return tex("res://assets/pets/%s.webp" % form_id)

func refresh_me() -> bool:
	var r := await Api.call_api("GET", "/v1/me")
	if r.ok:
		me = r.data.character
		wallet = r.data.wallet
		me["teamSlots"] = r.data.teamSlots
		me["idlePending"] = r.data.idlePending
	return r.ok

func load_config() -> void:
	var r := await Api.call_api("GET", "/v1/config")
	if r.ok:
		config = r.data

func fmt(n) -> String:
	var s := str(int(n))
	var out := ""
	var c := 0
	for i in range(s.length() - 1, -1, -1):
		out = s[i] + out
		c += 1
		if c % 3 == 0 and i > 0 and s[i - 1] != "-":
			out = "." + out
	return out
