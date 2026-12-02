"""Trainer animation sheets made by editing the base HD trainer sprite (same character): 6-frame walk cycle + 4 poses."""
import sys, argparse
sys.path.insert(0, '.')
from dctc_assets import cli, budget, openai_client
SP = 'gpt-image-2.5-flare'
SPECS = []
for g in ('boy', 'girl'):
    SPECS.append(dict(id=f'anim_{g}_walk', ref=f'trainer_{g}_hd', size='1536x1024', out=f'assets/ui/sheets/anim_{g}_walk_{{v}}.png', prompt=(
        "Create a game sprite sheet of EXACTLY this character (identical face, hair, outfit, colors, proportions and art style): a smooth 6-frame walking cycle "
        "in ONE horizontal row, 3/4 view facing bottom-left, frames evenly spaced with clear empty space between them, every frame the same size and the feet on the same baseline: "
        "contact, down, passing, up, contact (other leg), passing — arms swinging naturally opposite to legs. Full body in every frame. Fully transparent background. No text, no grid lines.")))
    SPECS.append(dict(id=f'anim_{g}_poses', ref=f'trainer_{g}_hd', size='1536x1024', out=f'assets/ui/sheets/anim_{g}_poses_{{v}}.png', prompt=(
        "Create a game sprite sheet of EXACTLY this character (identical face, hair, outfit, colors, proportions and art style) showing 4 separate poses in ONE row with wide empty space between them, "
        "same scale, full body: (1) sitting cross-legged on the floor smiling, (2) lying down asleep curled up with closed eyes, (3) jumping happily with both arms raised, "
        "(4) kneeling and gently petting an invisible small pet with one hand. Fully transparent background. No text.")))
if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--only', default=''); a = ap.parse_args()
    only = set(x for x in a.only.split(',') if x); cap = budget.load_config()['totalCap']
    for s in SPECS:
        if only and s['id'] not in only: continue
        sp = budget.summary()
        if sum(sp.settled.values()) + sum(sp.reserved.values()) + 0.4 > cap: print('STOP: budget'); break
        try: cli.run_job(s['id'], 'ui', s['prompt'], s['out'], None, SP, s['size'], 'high', 'transparent', False, False, reference=s['ref'])
        except openai_client.ApiError as x: print(f"  {s['id']}: API ERROR HTTP {x.status}: {str(x)[:300]}")
    sp = budget.summary(); print('TOTAL SPENT USD', round(sum(sp.settled.values()), 4))
