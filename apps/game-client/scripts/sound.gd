extends Node
## Music + SFX. Settings persist in user://settings.cfg. Missing files are silent (never crash).
var music_player: AudioStreamPlayer
var sfx_players: Array[AudioStreamPlayer] = []
var current := ""
var music_on := true
var sfx_on := true
var _cache := {}

func _ready() -> void:
	var cfg := ConfigFile.new()
	if cfg.load("user://settings.cfg") == OK:
		music_on = bool(cfg.get_value("audio", "music", true)); sfx_on = bool(cfg.get_value("audio", "sfx", true))
	music_player = AudioStreamPlayer.new(); music_player.volume_db = -8.0; add_child(music_player)
	for i in 6:
		var p := AudioStreamPlayer.new(); p.volume_db = -4.0; add_child(p); sfx_players.append(p)

func _load(path: String) -> AudioStream:
	if not _cache.has(path):
		_cache[path] = load(path) if ResourceLoader.exists(path) else null
	return _cache[path]

func play(name: String) -> void:
	if not sfx_on: return
	var s := _load("res://assets/audio/sfx/%s.ogg" % name)
	if s == null: return
	for p in sfx_players:
		if not p.playing:
			p.stream = s; p.play(); return
	sfx_players[0].stream = s; sfx_players[0].play()

func music(name: String) -> void:
	if name == current: return
	current = name
	if not music_on: music_player.stop(); return
	var s := _load("res://assets/audio/music/%s.ogg" % name)
	if s == null: return
	if s is AudioStreamOggVorbis: (s as AudioStreamOggVorbis).loop = true
	var tw := create_tween(); tw.tween_property(music_player, "volume_db", -40.0, 0.3)
	tw.tween_callback(func(): music_player.stream = s; music_player.play())
	tw.tween_property(music_player, "volume_db", -8.0, 0.6)

func set_options(m: bool, s: bool) -> void:
	music_on = m; sfx_on = s
	var cfg := ConfigFile.new(); cfg.set_value("audio", "music", m); cfg.set_value("audio", "sfx", s); cfg.save("user://settings.cfg")
	if not m: music_player.stop()
	else:
		var c := current; current = ""; music(c)
