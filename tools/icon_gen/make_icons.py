"""Interim UI icon set, drawn procedurally (original art, no third-party sources).
Output: assets/ui/icons/*.png (128px, transparent). Will be superseded by the pipeline's final icons."""
import math, os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import pathlib
S = 4; N = 128 * S
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'ui', 'icons')
INK = (58, 36, 112, 255)

def canvas(): return Image.new('RGBA', (N, N), (0, 0, 0, 0))
def p(v): return v * S
def finish(im, name):
    # soft drop shadow + downsample
    a = im.split()[3]
    sh = Image.new('RGBA', im.size, (40, 20, 90, 0)); sh.putalpha(a.point(lambda x: int(x * 0.35)))
    sh = sh.filter(ImageFilter.GaussianBlur(p(3)))
    base = Image.new('RGBA', im.size, (0, 0, 0, 0)); base.alpha_composite(sh, (0, p(4))); base.alpha_composite(im)
    base.resize((128, 128), Image.LANCZOS).save(os.path.join(OUT, name + '.png'))

def poly(d, pts, fill, w=6): d.polygon([(p(x), p(y)) for x, y in pts], fill=fill, outline=INK, width=p(w) // 2 * 2 // 2 * 2 if False else p(w))
def ell(d, box, fill, w=6): d.ellipse([p(v) for v in box], fill=fill, outline=INK, width=p(w))
def rr(d, box, r, fill, w=6): d.rounded_rectangle([p(v) for v in box], radius=p(r), fill=fill, outline=INK, width=p(w))
def star_pts(cx, cy, R, r, n=5, rot=-90):
    return [(cx + (R if i % 2 == 0 else r) * math.cos(math.radians(rot + i * 180 / n)), cy + (R if i % 2 == 0 else r) * math.sin(math.radians(rot + i * 180 / n))) for i in range(2 * n)]

def home():
    im = canvas(); d = ImageDraw.Draw(im)
    rr(d, (26, 58, 102, 110), 10, (255, 236, 196, 255))
    poly(d, [(14, 64), (64, 18), (114, 64), (102, 72), (64, 36), (26, 72)], (255, 120, 120, 255))
    rr(d, (54, 78, 76, 110), 6, (140, 96, 230, 255))
    finish(im, 'nav_home')

def paw():
    im = canvas(); d = ImageDraw.Draw(im)
    ell(d, (34, 58, 94, 112), (255, 176, 92, 255))
    for x, y in [(22, 40), (44, 18), (72, 18), (94, 40)]: ell(d, (x, y, x + 26, y + 30), (255, 176, 92, 255))
    finish(im, 'nav_pet')

def egg(name='nav_shop', c1=(255, 246, 220, 255), c2=(255, 196, 92, 255)):
    im = canvas(); d = ImageDraw.Draw(im)
    ell(d, (26, 12, 102, 118), c1)
    for cx, cy, r in [(50, 50, 9), (78, 72, 12), (56, 92, 7)]: ell(d, (cx - r, cy - r, cx + r, cy + r), c2, 4)
    finish(im, name)

def swords():
    im = canvas(); d = ImageDraw.Draw(im)
    for flip in (1, -1):
        cx = 64
        blade = [(cx - 46 * flip, 12), (cx - 30 * flip, 14), (cx + 30 * flip, 72), (cx + 16 * flip, 86), (cx - 44 * flip, 28)]
        poly(d, blade, (214, 232, 255, 255))
        poly(d, [(cx + 10 * flip, 86), (cx + 32 * flip, 64), (cx + 38 * flip, 70), (cx + 16 * flip, 92)], (255, 200, 70, 255))
        poly(d, [(cx + 22 * flip, 82), (cx + 28 * flip, 76), (cx + 44 * flip, 102), (cx + 38 * flip, 108)], (140, 96, 230, 255))
    finish(im, 'nav_adventure')

def tower():
    im = canvas(); d = ImageDraw.Draw(im)
    rr(d, (38, 44, 90, 116), 6, (196, 182, 255, 255))
    poly(d, [(30, 48), (64, 10), (98, 48)], (140, 96, 230, 255))
    rr(d, (56, 88, 72, 116), 6, (255, 200, 70, 255))
    for y in (58, 72): rr(d, (48, y - 5, 58, y + 5), 3, (255, 246, 220, 255), 4); rr(d, (70, y - 5, 80, y + 5), 3, (255, 246, 220, 255), 4)
    finish(im, 'nav_tower')

def more():
    im = canvas(); d = ImageDraw.Draw(im)
    for i in range(4):
        x, y = 22 + (i % 2) * 46, 22 + (i // 2) * 46
        rr(d, (x, y, x + 38, y + 38), 10, [(255, 176, 92, 255), (120, 200, 255, 255), (150, 230, 140, 255), (196, 160, 255, 255)][i])
    finish(im, 'nav_more')

def star():
    im = canvas(); d = ImageDraw.Draw(im); poly(d, star_pts(64, 68, 56, 24), (255, 214, 72, 255), 7); finish(im, 'ic_star')
def heart():
    im = canvas(); d = ImageDraw.Draw(im)
    pts = [(64 + 16 * math.sin(t) ** 3 * 3.2, 62 - (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) * 3.2) for t in [i * math.pi / 60 for i in range(120)]]
    poly(d, pts, (255, 110, 150, 255), 7); finish(im, 'ic_charm')
def flame():
    im = canvas(); d = ImageDraw.Draw(im)
    outer = [(64, 8), (88, 40), (100, 72), (90, 104), (64, 118), (38, 104), (28, 72), (44, 50), (52, 66), (58, 36)]
    poly(d, outer, (255, 140, 60, 255), 7)
    poly(d, [(64, 56), (78, 80), (74, 102), (64, 108), (54, 102), (50, 84)], (255, 226, 110, 255), 5)
    finish(im, 'ic_power')
def lock():
    im = canvas(); d = ImageDraw.Draw(im)
    d.arc([p(36), p(14), p(92), p(78)], 180, 360, fill=INK, width=p(16)); d.arc([p(40), p(18), p(88), p(74)], 180, 360, fill=(196, 182, 255, 255), width=p(8))
    rr(d, (26, 50, 102, 114), 14, (255, 200, 70, 255)); ell(d, (56, 70, 72, 86), INK, 2); finish(im, 'ic_lock')
def check():
    im = canvas(); d = ImageDraw.Draw(im); ell(d, (12, 12, 116, 116), (110, 214, 120, 255))
    d.line([(p(38), p(66)), (p(56), p(84)), (p(92), p(44))], fill=(255, 255, 255, 255), width=p(14), joint='curve'); finish(im, 'ic_check')

def gear_icons():
    im = canvas(); d = ImageDraw.Draw(im)   # sword
    poly(d, [(60, 10), (68, 10), (72, 78), (56, 78)], (214, 232, 255, 255)); rr(d, (34, 76, 94, 88), 5, (255, 200, 70, 255)); rr(d, (56, 88, 72, 112), 5, (140, 96, 230, 255)); ell(d, (54, 108, 74, 124), (255, 200, 70, 255), 5)
    finish(im, 'eq_vu_khi')
    im = canvas(); d = ImageDraw.Draw(im)   # helmet
    d.chord([p(18), p(22), p(110), p(110)], 180, 360, fill=(196, 182, 255, 255), outline=INK, width=p(6)); rr(d, (12, 62, 116, 80), 8, (255, 200, 70, 255)); poly(d, [(58, 8), (70, 8), (66, 26), (62, 26)], (255, 120, 120, 255), 5)
    finish(im, 'eq_mu')
    im = canvas(); d = ImageDraw.Draw(im)   # armor
    poly(d, [(30, 20), (50, 14), (64, 24), (78, 14), (98, 20), (112, 46), (96, 54), (94, 112), (34, 112), (32, 54), (16, 46)], (150, 200, 255, 255)); poly(d, [(54, 40), (74, 40), (70, 80), (58, 80)], (255, 200, 70, 255), 5)
    finish(im, 'eq_giap')
    im = canvas(); d = ImageDraw.Draw(im)   # boot
    poly(d, [(40, 14), (78, 14), (78, 74), (112, 88), (112, 112), (30, 112), (30, 96), (40, 88)], (190, 130, 90, 255)); rr(d, (36, 14, 82, 30), 6, (255, 200, 70, 255))
    finish(im, 'eq_giay')
    im = canvas(); d = ImageDraw.Draw(im)   # necklace
    d.arc([p(20), p(6), p(108), p(90)], 20, 160, fill=INK, width=p(8)); d.arc([p(22), p(8), p(106), p(88)], 20, 160, fill=(255, 214, 72, 255), width=p(4))
    poly(d, [(64, 70), (90, 92), (64, 122), (38, 92)], (120, 220, 200, 255))
    finish(im, 'eq_day_chuyen')
    im = canvas(); d = ImageDraw.Draw(im)   # ring
    ell(d, (24, 40, 104, 120), (0, 0, 0, 0), 14); d.ellipse([p(30), p(46), p(98), p(114)], outline=(255, 214, 72, 255), width=p(6)); poly(d, [(64, 10), (88, 30), (64, 54), (40, 30)], (255, 120, 200, 255))
    finish(im, 'eq_nhan')
    im = canvas(); d = ImageDraw.Draw(im)   # refine: anvil + spark
    poly(d, [(14, 52), (100, 52), (114, 40), (114, 66), (88, 74), (80, 92), (98, 112), (30, 112), (48, 92), (40, 74), (14, 66)], (150, 150, 180, 255))
    poly(d, star_pts(70, 26, 22, 9), (255, 214, 72, 255), 5)
    finish(im, 'ic_refine')

def element_icons():
    spec = {'hoa': (255, 110, 60), 'thuy': (70, 160, 255), 'moc': (90, 200, 90), 'tho': (200, 150, 70), 'loi': (255, 205, 40), 'quang': (255, 170, 210), 'am': (120, 90, 220)}
    for el, col in spec.items():
        im = canvas(); d = ImageDraw.Draw(im)
        ell(d, (6, 6, 122, 122), col + (255,), 7)
        W = (255, 255, 255, 255)
        if el == 'hoa': poly(d, [(64, 22), (86, 56), (90, 80), (64, 104), (38, 80), (44, 56), (54, 70)], W, 4)
        elif el == 'thuy': poly(d, [(64, 20), (90, 66), (86, 90), (64, 104), (42, 90), (38, 66)], W, 4)
        elif el == 'moc': poly(d, [(30, 96), (40, 50), (90, 28), (86, 74), (50, 98)], W, 4); d.line([(p(34), p(96)), (p(80), p(42))], fill=col + (255,), width=p(5))
        elif el == 'tho': poly(d, [(18, 96), (50, 40), (64, 60), (80, 36), (110, 96)], W, 4)
        elif el == 'loi': poly(d, [(70, 16), (36, 70), (60, 70), (52, 112), (92, 52), (66, 52)], W, 4)
        elif el == 'quang': poly(d, star_pts(64, 66, 42, 18), W, 4)
        else: ell(d, (30, 26, 96, 100), W, 4); ell(d, (50, 18, 108, 86), col + (255,), 0)
        finish(im, f'el_{el}')

def chest_icons():
    for name, body, trim in [('chest_gold', (255, 190, 60), (180, 90, 20)), ('chest_blue', (110, 170, 255), (60, 80, 180)), ('chest_purple', (190, 120, 255), (110, 50, 170))]:
        im = canvas(); d = ImageDraw.Draw(im)
        rr(d, (14, 56, 114, 112), 10, body + (255,)); d.chord([p(14), p(22), p(114), p(90)], 180, 360, fill=body + (255,), outline=INK, width=p(6))
        rr(d, (14, 52, 114, 64), 4, trim + (255,), 5); rr(d, (54, 52, 74, 80), 5, (255, 236, 140, 255), 5)
        finish(im, name)
    im = canvas(); d = ImageDraw.Draw(im); ell(d, (10, 10, 118, 118), (255, 255, 255, 255), 7)
    d.text((p(64), p(66)), '?', fill=INK, anchor='mm', font=ImageFont.truetype(str(pathlib.Path(OUT).parents[2] / 'assets/fonts/BeVietnamPro-ExtraBold.ttf'), p(78)))
    finish(im, 'ic_help')

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for f in (home, paw, egg, swords, tower, more, star, heart, flame, lock, check, gear_icons, element_icons, chest_icons): f()
    egg('egg_thuong', (255, 250, 238, 255), (150, 210, 120, 255)); egg('egg_cao_cap', (214, 236, 255, 255), (110, 150, 255, 255)); egg('egg_than_bi', (236, 220, 255, 255), (255, 120, 200, 255))
    print('icons:', sorted(os.listdir(OUT)))
