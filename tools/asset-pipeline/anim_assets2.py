"""Batch 4 — natural motion: 8-frame walk cycles toward camera (front) and away (back), 4-frame idle, for the base look
and every outfit (edits of each outfit sprite → same character), outfit poses, and frame animation for key Pets."""
import sys, json, argparse
sys.path.insert(0, '.')
from dctc_assets import cli, budget, openai_client
SP = 'gpt-image-2.5-flare'
SAME = "EXACTLY this character (identical face, hair, outfit, accessories, colors, proportions and art style)"
WALK_F = ("Create a game sprite sheet of " + SAME + ": a smooth natural 8-frame walking cycle in ONE horizontal row, 3/4 front view walking toward the bottom-left, "
          "legs alternating (contact, down, passing, up for each leg), arms swinging gently opposite to the legs, slight natural torso motion only, "
          "all frames the same size with feet on the same baseline and evenly spaced with clear empty gaps. Full body in every frame. Fully transparent background. No text, no grid.")
WALK_B = ("Create a game sprite sheet of " + SAME + " seen from BEHIND: a smooth natural 8-frame walking cycle in ONE horizontal row, 3/4 back view walking away toward the top-left, "
          "back of the head and outfit visible, legs alternating, arms swinging gently, all frames the same size, feet on the same baseline, evenly spaced with clear gaps. Full body. Fully transparent background. No text, no grid.")
IDLE = ("Create a game sprite sheet of " + SAME + ": a subtle 4-frame idle loop in ONE row (standing relaxed, gentle breathing, one frame blinking, slight hand movement), "
        "same pose and size in every frame, feet on the same baseline, evenly spaced with clear gaps. Fully transparent background. No text.")
POSES = ("Create a game sprite sheet of " + SAME + " showing 4 separate poses in ONE row with wide empty space, same scale, full body: (1) sitting cross-legged on the floor smiling, "
         "(2) lying down asleep curled up with closed eyes, (3) jumping happily with both arms raised, (4) kneeling and gently petting a small invisible pet. Fully transparent background. No text.")
SPECS = []
for g in ('boy', 'girl'):
    looks = [('hd', f'trainer_{g}_hd')] + [(o, f'trainer_{g}_{o}') for o in ('thuy_thu', 'phu_thuy', 'hiep_si', 'ao_dai')]
    for look, ref in looks:
        SPECS.append((f'anim_{g}_{look}_walkf', ref, WALK_F)); SPECS.append((f'anim_{g}_{look}_walkb', ref, WALK_B))
        if look == 'hd': SPECS.append((f'anim_{g}_hd_idle', ref, IDLE))
        else: SPECS.append((f'anim_{g}_{look}_poses', ref, POSES))
# key Pets: all Pet Thần + representative starters, register their sprites as references
sp = json.load(open('../../packages/game-config/data/species.json'))['forms']
KEY = [f for f in sp if f['divine']] + [f for f in sp if f['id'] in ('pet_emberkit', 'pet_puddlotl', 'pet_zipmunk')]
MOVE = {'quadruped': 'trotting on four legs with natural diagonal leg pairs', 'biped': 'walking on two legs with alternating steps and arm swing',
        'winged': 'flying with full wing flaps (up, mid, down strokes)', 'serpent': 'slithering with an S-shaped body wave', 'floating': 'floating and bobbing with soft squash and stretch'}
def pet_specs(forms=None):
    m = cli.load_manifest()
    for f in (forms or KEY):
        rid = f'ref_{f["id"]}'
        m['assets'][rid] = {'assetId': rid, 'status': 'approved', 'filePath': f['sprite'], 'category': 'reference', 'provenance': {'provider': 'existing pet sprite'}}
        mv = MOVE.get(f.get('bodyType', 'quadruped'))
        SPECS.append((f'anim_{f["id"]}_move', rid, f"Create a game sprite sheet of EXACTLY this creature (identical design, colors, markings and art style): a smooth 6-frame cycle in ONE row of it {mv}, side 3/4 view facing right, same size in every frame, evenly spaced with clear gaps, on the same baseline. Fully transparent background. No text."))
        SPECS.append((f'anim_{f["id"]}_attack', rid, "Create a game sprite sheet of EXACTLY this creature (identical design, colors and art style): a 4-frame attack in ONE row facing right — (1) wind-up crouch, (2) lunge forward, (3) strike with its signature element energy, (4) recover — same scale, evenly spaced with clear gaps. Fully transparent background. No text."))
    cli.save_manifest(m)
if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--only', default=''); ap.add_argument('--group', default='all'); a = ap.parse_args()
    if a.group in ('all', 'pets'): pet_specs()
    if a.group == 'npc':   # shopkeeper idle + expressions for Tiệm Kì Thú
        SPECS.append(('anim_npc_shop', 'npc_shopkeeper', "Create a game sprite sheet of EXACTLY this shopkeeper character (identical face, hair, outfit, colors, proportions and art style), "
            "upper body to knees, 4 separate poses in ONE row with wide gaps, same scale and baseline: (1) calm friendly smile, (2) eyes closed blinking smile, "
            "(3) waving hello with one hand raised, (4) excited surprised cheer with both hands clasped and sparkling eyes. Fully transparent background. No text."))
    if a.group == 'stage1':   # every first-stage Pet (what eggs hatch) gets its own drawn cycles
        keyids = {f['id'] for f in KEY}; pet_specs([f for f in sp if f['stage'] == 1 and f['id'] not in keyids])
    only = set(x for x in a.only.split(',') if x); cap = budget.load_config()['totalCap']
    for sid, ref, prompt in SPECS:
        if only and sid not in only: continue
        if a.group == 'trainers' and not sid.startswith(('anim_boy', 'anim_girl')): continue
        if a.group in ('pets', 'stage1', 'npc') and sid.startswith(('anim_boy', 'anim_girl')): continue
        s = budget.summary()
        if sum(s.settled.values()) + sum(s.reserved.values()) + 0.4 > cap: print('STOP: budget'); break
        try: cli.run_job(sid, 'ui', prompt, f'assets/ui/sheets/{sid}_{{v}}.png', None, SP, '1536x1024', 'high', 'transparent', False, False, reference=ref)
        except openai_client.ApiError as x: print(f'  {sid}: API ERROR HTTP {x.status}: {str(x)[:300]}')
        except SystemExit as x: print(f'  {sid}: skipped {x}')
    s = budget.summary(); print('TOTAL SPENT USD', round(sum(s.settled.values()), 4))
