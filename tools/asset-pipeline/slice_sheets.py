"""Splits generated icon sheets into individual transparent PNGs (by connected alpha regions, ordered row by row)."""
import json, sys, pathlib
import numpy as np
from PIL import Image
from scipy import ndimage
ROOT = pathlib.Path(__file__).resolve().parents[2]
NAMES = {
 'sheet_items': ['item_gem', 'item_fire_shard', 'item_amethyst', 'item_coin', 'item_potion', 'item_key', 'item_sun_medal', 'item_crate', 'item_rune'],
 'sheet_chests': ['chest_blue', 'chest_gold', 'chest_purple'],
 'sheet_menu_icons': ['m_quest', 'm_checkin', 'm_event', 'm_offer', 'm_decor', 'm_mail', 'm_trophy', 'm_rank', 'm_welfare', 'm_visit', 'm_odds', 'm_list', 'm_exchange', 'm_stage_reward', 'm_idle', 'm_team'],
 'sheet_nav_icons': ['nav_home', 'nav_pet', 'nav_shop', 'nav_adventure', 'nav_tower', 'nav_more'],
 'sheet_elements': ['el_hoa', 'el_thuy', 'el_moc', 'el_tho', 'el_loi', 'el_quang', 'el_am'],
 'sheet_equipment': ['eq_vu_khi', 'eq_mu', 'eq_giap', 'eq_giay', 'eq_day_chuyen', 'eq_nhan'],
 'sheet_furniture_1': ['sofa_may', 'ban_tra', 'tham_sao', 'den_cay', 'giuong_meo', 'giuong_doi', 'cau_truot', 'bong_nhun'],
 'sheet_furniture_2': ['tu_trung_bay', 'be_vinh_danh', 'chau_cay', 'cay_dao', 'dong_ho', 'tranh_pet'],
 'sheet_ui_kit': ['ui_header', 'ui_tab_on', 'ui_tab_off', 'ui_row', 'ui_pill', 'ui_slot', 'ui_btn_gold', 'ui_help', 'ui_panel'],
 'sheet_nodes': ['node_disc', 'node_boss', 'node_stars', 'node_fight', 'node_chapter'],
 'sheet_concept_eggs': ['egg_c_thuong', 'egg_c_cao_cap', 'egg_c_than_bi'],
 'sheet_fx_battle': ['fx_slash', 'fx_hoa', 'fx_thuy', 'fx_moc', 'fx_tho', 'fx_loi', 'fx_quang', 'fx_am'],
 'sheet_fx_misc': ['fx_heal', 'fx_shield', 'fx_levelup', 'fx_hatch', 'fx_evolve', 'fx_crit'],
 'sheet_crops': ['crop_co_ba_la_0', 'crop_ca_rot_sao_0', 'crop_bi_ngo_trang_0', 'crop_dua_cau_vong_0', 'crop_co_ba_la_1', 'crop_ca_rot_sao_1', 'crop_bi_ngo_trang_1', 'crop_dua_cau_vong_1'],
 'sheet_badges': ['badge_bronze', 'badge_silver', 'badge_gold', 'badge_platinum', 'badge_diamond', 'badge_master', 'badge_boss', 'badge_legend'],
 'sheet_academy': ['ac_tan_cong', 'ac_phong_thu', 'ac_ho_tro', 'ac_khong_che', 'ac_toan_nang', 'ac_toc_do'],
 'sheet_expedition': ['exp_forest', 'exp_cave', 'exp_desert', 'exp_sky'],
}
def slice_sheet(src: pathlib.Path, names, out_dir: pathlib.Path, size=256, haze=0):
    im = Image.open(src).convert('RGBA')
    if haze:
        arr = np.array(im); arr[:, :, 3] = np.where(arr[:, :, 3] < haze, 0, arr[:, :, 3]); im = Image.fromarray(arr)
    a = np.array(im)[:, :, 3] > 24
    a = ndimage.binary_closing(a, iterations=6)   # keep sparkles/gaps attached to their icon
    lab, n = ndimage.label(a)
    boxes = [s for s in ndimage.find_objects(lab) if s and (s[0].stop - s[0].start) * (s[1].stop - s[1].start) > (im.width * im.height) / 400]
    if len(boxes) != len(names): return f'{src.name}: found {len(boxes)} regions, expected {len(names)} — not sliced'
    # row-major order: group by row using vertical centers
    boxes.sort(key=lambda s: (s[0].start + s[0].stop) / 2)
    rows, cur = [], [boxes[0]]
    for b in boxes[1:]:
        if abs((b[0].start + b[0].stop) / 2 - (cur[-1][0].start + cur[-1][0].stop) / 2) < im.height / 8: cur.append(b)
        else: rows.append(cur); cur = [b]
    rows.append(cur)
    ordered = [b for r in rows for b in sorted(r, key=lambda s: s[1].start)]
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, s in zip(names, ordered):
        crop = im.crop((s[1].start, s[0].start, s[1].stop, s[0].stop)); w, h = crop.size; side = int(max(w, h) * 1.08)
        if name.startswith('ui_') or name in ('node_chapter',):
            crop.save(out_dir / f'{name}.webp', 'WEBP', quality=92); continue
        sq = Image.new('RGBA', (side, side)); sq.alpha_composite(crop, ((side - w) // 2, (side - h) // 2))
        sq.resize((size, size), Image.LANCZOS).save(out_dir / f'{name}.png')
    return f'{src.name}: {len(names)} icons'
def _main():
    man = json.loads((ROOT / 'tools/asset-pipeline/manifest.json').read_text()) if (ROOT / 'tools/asset-pipeline/manifest.json').exists() else None
    for sheet, names in NAMES.items():
        files = sorted((ROOT / 'assets/ui/sheets').glob(f'{sheet}_v*.png'))
        if not files: print(sheet, 'missing'); continue
        out = ROOT / ('assets/ui/furniture' if 'furniture' in sheet else 'assets/ui/gen')
        GRID = {'sheet_menu_icons': (4, 4), 'sheet_fx_battle': (4, 2), 'sheet_fx_misc': (3, 2), 'sheet_academy': (6, 1), 'sheet_expedition': (4, 1)}
        print(slice_grid(files[-1], names, *GRID[sheet], out, haze=40 if 'fx' in sheet else 70) if sheet in GRID else slice_sheet(files[-1], names, out, haze=110 if sheet == 'sheet_ui_kit' else 0))

def slice_grid(src: pathlib.Path, names, cols: int, rows: int, out_dir: pathlib.Path, size=256, haze=70):
    """For sheets laid out on a regular grid whose background carries a faint glow: drop alpha below `haze`, crop each cell, trim."""
    im = Image.open(src).convert('RGBA'); a = np.array(im)
    a[:, :, 3] = np.where(a[:, :, 3] < haze, 0, a[:, :, 3]); im = Image.fromarray(a)
    cw, ch = im.width // cols, im.height // rows
    for i, name in enumerate(names):
        c, r = i % cols, i // cols
        cell = im.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)); bb = cell.getbbox()
        if bb: cell = cell.crop(bb)
        w, h = cell.size; side = int(max(w, h) * 1.08)
        sq = Image.new('RGBA', (side, side)); sq.alpha_composite(cell, ((side - w) // 2, (side - h) // 2))
        sq.resize((size, size), Image.LANCZOS).save(out_dir / f'{name}.webp', 'WEBP', quality=90)
    return f'{src.name}: {len(names)} icons (grid)'

if __name__ == '__main__':
    _main()

def slice_anim(src: pathlib.Path, prefix: str, names, out_dir: pathlib.Path, haze=70, height=512):
    """Animation frames: equal-width cells, one common vertical bounding box for all frames (stable baseline, no jitter)."""
    im = Image.open(src).convert('RGBA'); a = np.array(im)
    a[:, :, 3] = np.where(a[:, :, 3] < haze, 0, a[:, :, 3]); im = Image.fromarray(a)
    n = len(names); cw = im.width // n
    bb = im.getbbox(); top, bottom = bb[1], bb[3]
    for i, name in enumerate(names):
        cell = im.crop((i * cw, top, (i + 1) * cw, bottom))
        k = height / cell.height
        cell.resize((int(cell.width * k), height), Image.LANCZOS).save(out_dir / f'{prefix}_{name}.webp', 'WEBP', quality=90)
    return f'{src.name}: {n} frames'

def slice_all_anims():
    out = ROOT / 'assets/ui/gen'
    for g in ('boy', 'girl'):
        for kind, names in (('walk', ['0', '1', '2', '3', '4', '5']), ('poses', ['sit', 'sleep', 'happy', 'pet'])):
            files = sorted((ROOT / 'assets/ui/sheets').glob(f'anim_{g}_{kind}_v*.png'))
            if files: print(slice_anim(files[-1], f'{"walk" if kind == "walk" else "pose"}_{g}', names, out))
