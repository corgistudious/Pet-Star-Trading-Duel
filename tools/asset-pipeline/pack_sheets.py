"""Versioned copy of each raw motion sheet as WebP (alpha kept), so the repo stays small and the sheets can be re-sliced."""
import pathlib
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parents[2]
for p in sorted((ROOT / 'assets/ui/sheets').glob('anim_*.png')):
    w = p.with_suffix('.webp')
    if not w.exists() or w.stat().st_mtime < p.stat().st_mtime:
        Image.open(p).save(w, 'WEBP', quality=88, method=5)
print('packed')
