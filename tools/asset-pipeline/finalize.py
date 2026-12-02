"""Game-ready exports: latest version of each generated asset → assets/ui/final/<id>.webp (alpha kept), sliced icons → .webp."""
import pathlib, re
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets/ui/final'; OUT.mkdir(parents=True, exist_ok=True)
latest = {}
for f in list((ROOT / 'assets/ui/bg').glob('*_v*.png')) + list((ROOT / 'assets/ui/sprites').glob('*_v*.png')) + list((ROOT / 'assets-source/generated/ui').glob('*_v*.png')):
    m = re.match(r'(.+)_v(\d+)\.png$', f.name)
    if m and int(m.group(2)) >= latest.get(m.group(1), (0, None))[0]: latest[m.group(1)] = (int(m.group(2)), f)
for name, (_, f) in sorted(latest.items()):
    im = Image.open(f); im = im.convert('RGBA') if im.mode in ('RGBA', 'LA', 'P') else im.convert('RGB')
    if name.startswith('bg_'): im = im.resize((1024, 1536), Image.LANCZOS)
    if name.startswith('trainer_') and im.mode == 'RGBA':   # drop the faint glow halo some character renders carry
        a = im.getchannel('A').point(lambda v: 0 if v < 40 else v); im.putalpha(a)
    im.save(OUT / f'{name}.webp', 'WEBP', quality=88, method=6)
for d in ('gen', 'furniture'):
    for f in (ROOT / 'assets/ui' / d).glob('*.png'):
        Image.open(f).convert('RGBA').save(f.with_suffix('.webp'), 'WEBP', quality=90, method=6); f.unlink()
print(sorted(p.name for p in OUT.iterdir()))
