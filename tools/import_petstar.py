#!/usr/bin/env python3
"""Imports reusable Pet Star assets + design data into Đại Chiến Thú Cưng (read-only on the Pet Star checkout).

usage: python3 tools/import_petstar.py /path/to/Pet-Star-Trading-Duel

- copies the 512px transparent Pet sprites (WebP) and selected UI art (trainers, currencies, materials)
- builds packages/game-config/data/species.json (7 elements, 6 specialties, base stats, skills, evolutions)
- writes assets/manifest.json with source path, sha256, size, licence/provenance and status
Pet Star files are never modified."""
import hashlib, json, shutil, sys
from pathlib import Path
from PIL import Image

SRC = Path(sys.argv[1]).resolve()
DST = Path(__file__).resolve().parents[1]
ELEMENT = {'fire': 'hoa', 'water': 'thuy', 'nature': 'moc', 'earth': 'tho', 'lightning': 'loi', 'light': 'quang', 'dark': 'am',
           'wind': None}    # Pet Star has 8 elements, this game 7: wind families are spread over the smallest elements (D-03)
WIND_TO = ['tho', 'quang', 'am', 'loi']
SPEC = {'striker': 'tan_cong', 'guardian': 'phong_thu', 'support': 'ho_tro', 'controller': 'khong_che', 'mage': 'toan_nang'}
UI_KEEP = ['trainer_boy', 'trainer_boy_blink', 'trainer_boy_happy', 'trainer_girl', 'trainer_girl_blink', 'trainer_girl_happy',
           'ui_currency_mini_green_bean', 'ui_currency_mini_green_bean_bag', 'ui_currency_mini_green_bean_chest', 'ui_currency_rainbow_star',
           'ui_currency_rainbow_star_bag', 'ui_currency_rainbow_star_chest', 'ui_mat_awakening_crystal', 'ui_mat_breakthrough_core',
           'ui_mat_enhance_stone', 'ui_mat_pet_shard', 'ui_mat_training_scroll', 'ui_mat_engraving_dust',
           # interim backgrounds until the new scene art is approved/generated (status: interim)
           'bg_lobby_portrait', 'bg_pack_opening', 'bg_duel_board_portrait', 'bg_duel_portrait', 'ui_podium']
INTERIM = {'bg_lobby_portrait', 'bg_pack_opening', 'bg_duel_board_portrait', 'bg_duel_portrait', 'ui_podium'}

pets = json.loads((SRC / 'database/seed/pets.json').read_text())
team = json.loads((SRC / 'database/seed/team_battle.json').read_text())
vi = json.loads((SRC / 'client-unity/Assets/Resources/Localization/vi.json').read_text())
manifest = {'version': 1, 'notes': 'Every shipped asset with its origin. Pet Star assets: generated for the Pet Star project by the same owner with OpenAI gpt-image-1.5 from project-written prompts (see Pet Star docs/licenses.md + asset-manifests). No third-party game assets.', 'assets': []}

def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def copy(src, rel, kind, status='ok'):
    dst = DST / rel; dst.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(src, dst)
    w, h = Image.open(dst).size
    manifest['assets'].append({'path': rel, 'kind': kind, 'source': f'pet-star:{src.relative_to(SRC)}', 'sha256': sha(dst), 'size': [w, h],
                               'licence': 'owner (Pet Star project, same owner)', 'costUsd': 0, 'status': status})

species, forms_out = [], {}
wind_i = 0
for fam in pets['families']:
    elem = ELEMENT[fam['element']]
    if elem is None: elem = WIND_TO[wind_i % len(WIND_TO)]; wind_i += 1
    stages = fam['forms']
    for i, f in enumerate(stages):
        art = SRC / f'web-client/public/art/pets/{f["id"]}.webp'
        if not art.exists(): continue
        copy(art, f'assets/pets/{f["id"]}.webp', 'pet_sprite')
        kit = team['kits'].get(f['id'], {})
        active = kit.get('ultimate') or kit.get('skill')
        forms_out[f['id']] = {
            'id': f['id'], 'family': fam['id'], 'stage': f['stage'], 'name': {'vi': vi.get(f'pet.{f["id"]}') or f['name'], 'en': f.get('names', {}).get('en', f['name'])},
            'element': elem, 'sourceElement': fam['element'], 'specialty': 'toc_do' if fam['element'] == 'wind' else SPEC[fam['role']],
            'base': {'hp': f['stats']['hp'], 'atk': f['stats']['atk'], 'def': f['stats']['def'], 'spd': f['stats']['spd'], 'critBp': round(f['stats']['crit'] * 10000)},
            'active': active, 'passive': (kit.get('passive') or {}).get('id') if isinstance(kit.get('passive'), dict) else None,
            'evolvesTo': stages[i + 1]['id'] if i + 1 < len(stages) else None, 'divine': f['id'].startswith('pet_dv_'),
            'lore': f.get('lore', {}), 'sprite': f'assets/pets/{f["id"]}.webp',
        }
# wind (air) families are the speed specialists (D-04)
skills = {k: v for k, v in team['skills'].items() if any(s['active'] == k for s in forms_out.values())}
cfg = DST / 'packages/game-config/data'; cfg.mkdir(parents=True, exist_ok=True)
(cfg / 'species.json').write_text(json.dumps({'version': 'species-1', 'source': 'Pet Star pets.json + team_battle.json (imported by tools/import_petstar.py)',
    'forms': list(forms_out.values())}, ensure_ascii=False, indent=1))
(cfg / 'skills.json').write_text(json.dumps({'version': 'skills-1', 'skills': skills}, ensure_ascii=False, indent=1))
for n in UI_KEEP:
    p = SRC / f'web-client/public/art/ui/{n}.webp'
    if p.exists(): copy(p, f'assets/ui/{n}.webp', 'ui', 'interim' if n in INTERIM else 'ok')
for w in ['Regular', 'SemiBold', 'Bold', 'ExtraBold']:
    f = SRC / f'client-unity/Assets/Fonts/BeVietnamPro-{w}.ttf'
    dst = DST / f'assets/fonts/BeVietnamPro-{w}.ttf'; dst.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(f, dst)
    manifest['assets'].append({'path': f'assets/fonts/BeVietnamPro-{w}.ttf', 'kind': 'font', 'source': 'Be Vietnam Pro', 'sha256': sha(dst), 'licence': 'SIL Open Font License 1.1 (assets/fonts/OFL.txt)', 'costUsd': 0, 'status': 'ok'})
shutil.copy2(SRC / 'client-unity/Assets/Fonts/OFL.txt', DST / 'assets/fonts/OFL.txt')
(DST / 'assets/manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1))
print(f'forms {len(forms_out)}  skills {len(skills)}  assets {len(manifest["assets"])}')
