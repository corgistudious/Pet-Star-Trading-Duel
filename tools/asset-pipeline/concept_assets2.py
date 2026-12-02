"""Batch 2: HD trainers (+ outfits via image edits of the base sprite for a consistent face), backgrounds for the remaining
features, FX and feature sprite sheets. Same budget guard and ledger as concept_assets.py."""
import sys, argparse
sys.path.insert(0, '.')
from dctc_assets import cli, budget, openai_client
from concept_assets import STYLE, BG, SP

CHAR = (STYLE + " Character sprite for an isometric home and battles: full body from head to shoes, standing in a relaxed friendly idle pose, 3/4 view facing "
        "bottom-left, proportions 2.5 heads tall (chibi), big expressive anime eyes, clean silhouette, centered with empty margin, isolated on a fully transparent background.")
OUTFIT = {
 'thuy_thu': "a cute sailor outfit: white sailor top with navy collar and red neckerchief, navy shorts/skirt, white socks, sailor cap",
 'phu_thuy': "a starry wizard outfit: deep purple cloak with golden star embroidery, pointed wizard hat with a moon charm, holding a small star wand",
 'hiep_si': "a shining knight outfit: light silver-and-gold armor with a blue cape, a small sword at the hip, winged hair ornament",
 'ao_dai': "a festive Vietnamese ao dai: elegant long red-and-gold silk tunic with lotus patterns over white trousers, khăn vấn style headband",
}
SPECS = [
 dict(id='trainer_boy_hd', model=SP, size='1024x1536', quality='high', bg='transparent', out='assets/ui/sprites/trainer_boy_hd_{v}.png', prompt=CHAR + " Character: energetic boy pet trainer, spiky chestnut-brown hair, aviator goggles on his head, white-and-yellow zip jacket over a black t-shirt, dark jeans, orange-and-white sneakers, confident smile."),
 dict(id='trainer_girl_hd', model=SP, size='1024x1536', quality='high', bg='transparent', out='assets/ui/sprites/trainer_girl_hd_{v}.png', prompt=CHAR + " Character: cheerful girl pet trainer, long pastel-pink twin tails with star hair clips, mint-green cropped hoodie with a paw badge, white pleated skirt, brown ankle boots, sweet smile."),
]
for g in ('boy', 'girl'):
    for oid, desc in OUTFIT.items():
        SPECS.append(dict(id=f'trainer_{g}_{oid}', model=SP, size='1024x1536', quality='high', bg='transparent', ref=f'trainer_{g}_hd', out=f'assets/ui/sprites/trainer_{g}_{oid}_{{v}}.png',
            prompt=f"Edit the reference character: keep exactly the same face, hairstyle, body proportions, pose, art style and line quality; change only the clothing to {desc}. Full body visible, isolated on a fully transparent background, no text."))
BGS = {
 'bg_login': "Title screen: a magical sky island with a cozy pet academy town, cherry blossoms, rainbow, floating crystals and cute pets silhouettes on a hill at sunrise; calm empty sky area in the upper third for a game logo and calm lower third for buttons.",
 'bg_gear': "Interior of a cozy magical forge and armory: glowing anvil with magic runes, weapon racks with shining swords and shields, crystal furnace with violet fire, wooden beams, warm light; open center for UI panels.",
 'bg_academy': "Interior of a pet academy classroom-library: tall bookshelves, a big blackboard with magic diagrams, floating books, training dummies, sunlight through arched windows; open center area.",
 'bg_garden': "A lush pet garden seen from a high angle: tidy tilled soil plots arranged in a 2x3 grid in the middle, white picket fence, flowers, a small greenhouse and watering can, butterflies, sunny pastel sky at the top.",
 'bg_expedition': "A mystical expedition camp at the entrance of ancient ruins: a glowing portal arch, map table with compass, tents and lanterns, misty forest and floating ruins in the background.",
 'bg_arena': "A grand pet colosseum arena seen from above: circular sand-and-stone battle floor with glowing emblem, stands with colorful banners, golden trophies on pillars, evening sky.",
 'bg_boss': "A dramatic cosmic boss lair: a vast starry nebula sky with a giant glowing moon, a floating dark crystal platform with violet energy, meteors and auroras; dark but colorful.",
 'bg_codex': "A magical bestiary library: an enormous round hall with towering shelves of glowing pet books, star map dome ceiling, floating crystal orbs showing creature silhouettes; open center.",
 'bg_missions': "A cozy adventurer guild hall: a big wooden quest board with pinned parchments, treasure chests, potted plants, warm lanterns, wooden floor; open center for a list.",
 'bg_decor_room': "An empty isometric room interior for decorating: light wooden diamond-pattern floor occupying the lower two thirds, two back walls with soft cream wallpaper and big windows, no furniture, viewed from a high isometric angle.",
}
for k, d in BGS.items():
    SPECS.append(dict(id=k, model=BG, size='1024x1536', quality='high', bg='opaque', out=f'assets/ui/bg/{k}_{{v}}.png', prompt=STYLE + " Scene: " + d + (" Empty scene: no characters, no people, no creatures, no animals." if k in ('bg_gear', 'bg_expedition', 'bg_codex') else '')))
SHEETS = {
 'sheet_fx_battle': ('1536x1024', "A sprite sheet of 8 separate battle VFX in two rows of four with wide empty space between them: (1) white-orange slash arc, (2) fire burst explosion, (3) water splash ring, (4) green leaf whirlwind, (5) rock shards burst, (6) yellow lightning strike, (7) golden holy light star burst, (8) purple shadow smoke burst."),
 'sheet_fx_misc': ('1536x1024', "A sprite sheet of 6 separate effects in two rows of three with wide empty space: (1) green healing sparkles cross, (2) blue shield bubble, (3) golden level-up arrow burst, (4) rainbow egg-hatch light burst with confetti, (5) purple evolution swirl, (6) red critical-hit star burst."),
 'sheet_crops': ('1536x1024', "A sprite sheet of 8 separate garden crops in two rows of four with wide empty space: row 1 young sprouts: clover sprout, carrot sprout, pumpkin sprout, rainbow melon sprout; row 2 ripe: lucky clover bush, star-shaped carrot, moon-white pumpkin, rainbow striped melon."),
 'sheet_badges': ('1536x1024', "A sprite sheet of 8 separate rank badges/emblems in two rows of four with wide space: bronze shield, silver shield, gold shield, platinum crystal shield, diamond winged shield, master crown emblem, boss skull-free monster horn emblem, legendary rainbow star emblem."),
 'sheet_academy': ('1536x1024', "A sprite sheet of 6 separate academy skill icons in a single row with wide space: crossed swords (attack), large shield (defense), heart with plus (support), chains with stars (control), balanced yin-yang crystal (all-round), winged boot (speed). Glossy round gold frames."),
 'sheet_expedition': ('1536x1024', "A sprite sheet of 4 separate round destination emblems in a single row with wide space: a forest grove, a crystal cave, a desert ruin pyramid, a floating sky temple; each in a glossy golden circular frame."),
}
for k, (size, d) in SHEETS.items():
    SPECS.append(dict(id=k, model=SP, size=size, quality='high', bg='transparent', out=f'assets/ui/sheets/{k}_{{v}}.png', prompt=STYLE + " " + d + " Isolated on a fully transparent background."))

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--only', default=''); ap.add_argument('--dry-run', action='store_true'); a = ap.parse_args()
    only = set(x for x in a.only.split(',') if x); cap = budget.load_config()['totalCap']
    for s in SPECS:
        if only and s['id'] not in only: continue
        sp = budget.summary(); used = sum(sp.settled.values()) + sum(sp.reserved.values())
        est = budget.estimate(s['model'], s['size'], s['quality']) + (0.05 if s.get('ref') else 0)
        if used + est > cap: print('STOP: next call would exceed the 60 USD cap'); break
        try:
            cli.run_job(s['id'], 'ui', s['prompt'], s['out'], None, s['model'], s['size'], s['quality'], s['bg'], a.dry_run, False, reference=s.get('ref'))
        except openai_client.ApiError as x:
            print(f"  {s['id']}: API ERROR HTTP {x.status}: {str(x)[:300]}")
        except SystemExit as x:
            print(f"  {s['id']}: skipped ({x})")
    sp = budget.summary(); print('TOTAL SPENT USD', round(sum(sp.settled.values()), 4))
