"""Applies Vietnamese names (packages/game-config/source/names_vi.txt) and engine-backed passive skills to species.json.
Idempotent. Passive kind is chosen from the form's specialty (varied per family), its strength tier from the evolution stage."""
import json, zlib, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
SP = ROOT / 'packages/game-config/data/species.json'
data = json.loads(SP.read_text(encoding='utf8'))
names = {}
for l in (ROOT / 'packages/game-config/source/names_vi.txt').read_text(encoding='utf8').splitlines():
    if l.startswith('#') or not l.strip(): continue
    k, v = l.split(':', 1); names['fam_' + k.strip()] = [x.strip() for x in v.split('|')]

STAT_VI = {'atk': 'Tấn Công', 'def': 'Phòng Thủ', 'hp': 'Sinh Lực', 'spd': 'Tốc Độ', 'crit': 'Bạo Kích'}
TIERS = {  # value per tier 1..4 (4 = Pet Thần)
    'stat': [6, 10, 15, 20], 'crit': [400, 700, 1000, 1300], 'berserk': [12, 20, 30, 40], 'regen': [3, 4, 6, 8], 'lifesteal': [8, 12, 18, 24],
    'thorns': [8, 12, 18, 24], 'shield': [10, 15, 22, 30], 'aura': [4, 6, 9, 12], 'execute': [15, 25, 35, 45]}
BY_SPEC = {
    'tan_cong': [('berserk', None), ('execute', None), ('stat', 'atk'), ('lifesteal', None)],
    'phong_thu': [('thorns', None), ('shield', None), ('stat', 'def'), ('stat', 'hp')],
    'ho_tro': [('regen', None), ('aura', None), ('stat', 'hp')],
    'khong_che': [('stat', 'spd'), ('execute', None), ('crit', None)],
    'toan_nang': [('stat', 'atk'), ('lifesteal', None), ('crit', None), ('aura', None)],
    'toc_do': [('stat', 'spd'), ('crit', None), ('berserk', None)]}
TITLE = {'berserk': 'Cuồng Nộ', 'execute': 'Kết Liễu', 'lifesteal': 'Hút Sinh Lực', 'thorns': 'Giáp Gai', 'shield': 'Lá Chắn Khởi Đầu',
         'regen': 'Hồi Phục', 'aura': 'Hào Quang Đồng Tộc', 'crit': 'Mắt Tinh'}
RANK = ['', ' II', ' III', ' Thần']

def desc(kind, stat, v):
    return {'stat': f'Tăng {v}% {STAT_VI.get(stat, "")}.', 'crit': f'Tăng {v / 100:g}% tỷ lệ bạo kích.',
            'berserk': f'Khi Sinh Lực dưới 50%, sát thương tăng {v}%.', 'regen': f'Cuối mỗi hiệp hồi {v}% Sinh Lực tối đa.',
            'lifesteal': f'Hồi lại {v}% sát thương gây ra.', 'thorns': f'Phản lại {v}% sát thương nhận vào cho kẻ tấn công.',
            'shield': f'Bắt đầu trận với lá chắn bằng {v}% Sinh Lực tối đa.', 'aura': f'Đồng đội cùng nguyên tố tăng {v}% Tấn Công.',
            'execute': f'Gây thêm {v}% sát thương lên mục tiêu dưới 30% Sinh Lực.'}[kind]

fam_forms = {}
for f in data['forms']: fam_forms.setdefault(f['family'], []).append(f)
for fam, forms in fam_forms.items():
    if fam in names:
        for f, n in zip(forms, names[fam], strict=True): f['name']['vi'] = n
    opts = BY_SPEC[forms[0]['specialty']]
    kind, stat = opts[zlib.crc32(fam.encode()) % len(opts)]
    for f in forms:
        tier = 4 if f['divine'] else (3 if len(forms) == 1 else min(3, f['stage']))
        key = 'stat' if kind == 'stat' else kind
        v = TIERS[key][tier - 1]
        title = f'{STAT_VI[stat]} Bẩm Sinh' if kind == 'stat' else TITLE[kind]
        p = {'id': f'{kind}{"_" + stat if stat else ""}_t{tier}', 'kind': kind, 'value': v, 'name': {'vi': title + RANK[tier - 1]}, 'desc': {'vi': desc(kind, stat, v)}}
        if stat: p['stat'] = stat
        f['passive'] = p
data['version'] = 'species-2'
data['source'] = 'Sprites + lore imported from the owner\'s earlier project (see assets/manifest.json); names_vi.txt + passives by tools/content/build_species_vi.py'
SP.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf8')
from collections import Counter
print(len(data['forms']), Counter(f['passive']['kind'] for f in data['forms']))
