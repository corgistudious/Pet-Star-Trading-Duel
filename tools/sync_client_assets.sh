#!/usr/bin/env bash
# Copies the shared assets + client data into the Godot project (res://assets, res://data). Run before opening/building.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
C="$ROOT/apps/game-client"
mkdir -p "$C/assets" "$C/data"
cp -r "$ROOT/assets/pets" "$ROOT/assets/ui" "$ROOT/assets/fonts" "$ROOT/assets/audio" "$ROOT/assets/brand" "$C/assets/"   # overwrite in place: keeps Godot .import metadata
python3 - "$ROOT" "$C" <<'P'
import json, sys
root, c = sys.argv[1], sys.argv[2]
sp = json.load(open(f'{root}/packages/game-config/data/species.json'))
b = json.load(open(f'{root}/packages/game-config/data/balance.json'))
sk = json.load(open(f'{root}/packages/game-config/data/skills.json'))
# display data only: names, elements, sprites, skill names. Odds and rules come from the server (/v1/config).
out = {'forms': {f['id']: {'name': f['name']['vi'], 'element': f['element'], 'specialty': f['specialty'], 'stage': f['stage'], 'evolvesTo': f['evolvesTo'], 'skill': f['active'], 'bodyType': f.get('bodyType', 'quadruped')} for f in sp['forms']},
       'skills': {k: v['name']['vi'] for k, v in sk['skills'].items()},
       'elements': b['elementNames'], 'specialties': b['specialties'], 'qualities': {q['id']: {'name': q['name'], 'color': q['color'], 'order': q['order']} for q in b['qualities']}}
json.dump(out, open(f'{c}/data/display.json', 'w'), ensure_ascii=False)
P
rm -rf "$C/assets/ui"/{bg,sprites,sheets}   # raw generated sources stay in the repo; the game ships the WebP finals
echo "client assets synced"
