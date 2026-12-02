extends Node
## HTTPS REST client. Only meaningful actions call the server (no polling, no per-frame or per-hit traffic).
## Access token refresh is automatic; idempotent writes carry an Idempotency-Key so retries never apply twice.

signal session_lost

var base_url := "http://127.0.0.1:8080"
var access := ""
var refresh := ""
const SESSION_FILE := "user://session.cfg"

func _ready() -> void:
	base_url = str(ProjectSettings.get_setting("dctc/api_base_url", base_url))
	var env := OS.get_environment("DCTC_API")
	if env != "":
		base_url = env
	var cfg := ConfigFile.new()
	if cfg.load(SESSION_FILE) == OK:
		access = str(cfg.get_value("s", "access", ""))
		refresh = str(cfg.get_value("s", "refresh", ""))

func save_tokens(a: String, r: String) -> void:
	access = a
	refresh = r
	var cfg := ConfigFile.new()
	cfg.set_value("s", "access", a)
	cfg.set_value("s", "refresh", r)
	cfg.save(SESSION_FILE)

func clear_tokens() -> void:
	save_tokens("", "")

func has_session() -> bool:
	return refresh != ""

func uuid() -> String:
	var b := PackedByteArray()
	for i in 16:
		b.append(randi() % 256)
	return b.hex_encode()

func call_api(method: String, path: String, body = null, idempotent := false, _retry := 0) -> Dictionary:
	var http := HTTPRequest.new()
	http.timeout = 15.0
	add_child(http)
	var headers := PackedStringArray(["Content-Type: application/json", "Accept: application/json"])
	if access != "":
		headers.append("Authorization: Bearer " + access)
	var key := ""
	if idempotent:
		key = str(body.get("_key", "")) if body is Dictionary and body.has("_key") else uuid()
		headers.append("Idempotency-Key: " + key)
	var m := HTTPClient.METHOD_GET
	match method:
		"POST": m = HTTPClient.METHOD_POST
		"PUT": m = HTTPClient.METHOD_PUT
		"DELETE": m = HTTPClient.METHOD_DELETE
	var payload := ""
	if body != null:
		var clean = body.duplicate() if body is Dictionary else body
		if clean is Dictionary:
			clean.erase("_key")
		payload = JSON.stringify(clean)
	elif m == HTTPClient.METHOD_POST or m == HTTPClient.METHOD_PUT:
		payload = "{}"
	var err := http.request(base_url + path, headers, m, payload)
	if err != OK:
		http.queue_free()
		return {"ok": false, "status": 0, "error": "network"}
	var res: Array = await http.request_completed
	http.queue_free()
	var status: int = res[1]
	var text: String = (res[3] as PackedByteArray).get_string_from_utf8()
	var data = JSON.parse_string(text) if text != "" else {}
	if data == null:
		data = {}
	# network failure: retry reads and idempotent writes with exponential backoff + jitter (bounded, never infinite)
	var in_progress: bool = status == 409 and data is Dictionary and str(data.get("error", "")) == "request_in_progress"
	if res[0] != HTTPRequest.RESULT_SUCCESS or status == 0 or status == 503 or in_progress:
		if _retry < 2 and (method == "GET" or idempotent):
			await get_tree().create_timer(0.4 * pow(2, _retry) + randf() * 0.3).timeout
			var again = {"_key": key} if idempotent and body == null else body
			if idempotent and body is Dictionary:
				again = body.duplicate()
				again["_key"] = key
			return await call_api(method, path, again, idempotent, _retry + 1)
		return {"ok": false, "status": status, "error": "server_busy" if status == 503 else "network"}
	if status == 401 and refresh != "" and not path.begins_with("/v1/auth/") and _retry == 0:
		if await _refresh():
			return await call_api(method, path, body, idempotent, 1)
		session_lost.emit()
	return {"ok": status >= 200 and status < 300, "status": status, "data": data, "error": str(data.get("error", "")) if data is Dictionary else ""}

func _refresh() -> bool:
	var r := await call_api("POST", "/v1/auth/refresh", {"refreshToken": refresh})
	if r.ok:
		save_tokens(r.data.accessToken, r.data.refreshToken)
		return true
	clear_tokens()
	return false
