"""Original procedural audio for Đại Chiến Thú Cưng (no samples, no third-party material): 4 music loops + UI/battle SFX.
Output: assets/audio/{music,sfx}/*.ogg (Vorbis via ffmpeg). Deterministic (seeded). Usage: python3 tools/audio_gen/make_audio.py"""
import numpy as np, os, subprocess, tempfile, wave, pathlib
SR = 32000
OUT = pathlib.Path(__file__).resolve().parents[2] / 'assets' / 'audio'
NOTE = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}
def hz(name, octave): return 440.0 * 2 ** ((NOTE[name] + 12 * (octave - 4) - 9) / 12)
def midi_hz(m): return 440.0 * 2 ** ((m - 69) / 12)

def env(n, a=0.01, d=0.1, s=0.6, r=0.2):
    t = np.arange(n) / SR; L = n / SR
    e = np.where(t < a, t / max(a, 1e-4), np.where(t < a + d, 1 - (1 - s) * (t - a) / max(d, 1e-4), s))
    rel = np.clip((L - t) / max(r, 1e-4), 0, 1)
    return e * rel

def tone(f, dur, kind='bell', vol=0.3):
    n = int(dur * SR); t = np.arange(n) / SR
    if kind == 'bell':   w = np.sin(2*np.pi*f*t) + 0.35*np.sin(2*np.pi*2*f*t) + 0.12*np.sin(2*np.pi*3.01*f*t); e = env(n, 0.005, 0.25, 0.25, min(0.4, dur*0.6))
    elif kind == 'pluck': w = np.sin(2*np.pi*f*t) + 0.5*np.sin(2*np.pi*2*f*t)*np.exp(-t*8); e = np.exp(-t*5.5) * env(n, 0.003, 0.05, 1, 0.05)
    elif kind == 'pad':  w = sum(np.sin(2*np.pi*f*(1+dt)*t) for dt in (-0.003, 0, 0.004)) / 2.2; e = env(n, 0.25, 0.3, 0.8, 0.4)
    elif kind == 'bass': w = np.sin(2*np.pi*f*t) + 0.3*np.sin(2*np.pi*2*f*t); e = env(n, 0.01, 0.15, 0.6, 0.1)
    elif kind == 'square': w = np.sign(np.sin(2*np.pi*f*t)) * 0.5 + 0.5*np.sin(2*np.pi*f*t); e = env(n, 0.005, 0.08, 0.5, 0.06)
    else: raise ValueError(kind)
    return (w * e * vol).astype(np.float32)

def noise(dur, vol, decay, hp=True, seed=0):
    n = int(dur*SR); r = np.random.default_rng(seed).uniform(-1, 1, n)
    if hp: r = np.diff(r, prepend=0)
    return (r * np.exp(-np.arange(n)/SR*decay) * vol).astype(np.float32)

def kick(vol=0.6):
    n = int(0.25*SR); t = np.arange(n)/SR; f = 110*np.exp(-t*18)+45
    return (np.sin(2*np.pi*np.cumsum(f)/SR) * np.exp(-t*12) * vol).astype(np.float32)

def mix_into(buf, sig, at):
    i = int(at*SR); j = min(len(buf), i+len(sig)); buf[i:j] += sig[:j-i]

def reverb(x, amt=0.25):
    y = x.copy()
    for d, g in ((0.031, .5), (0.047, .4), (0.071, .3), (0.113, .22), (0.167, .15)):
        k = int(d*SR); y[k:] += x[:-k] * g * amt * 2
    return y

def save(name, x, sub):
    x = x / max(1e-6, np.max(np.abs(x))) * 0.89
    (OUT/sub).mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f: tmp = f.name
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype(np.int16).tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-c:a', 'libvorbis', '-q:a', '3', str(OUT/sub/f'{name}.ogg')], check=True)
    os.unlink(tmp)

# ---------------- music: chord progression + seeded pentatonic melody + bass + light drums, seamless loop
def song(name, key_root, progression, bpm, bars_per_chord, mel_kind, seed, drums=True, pad=True, bright=0):
    rng = np.random.default_rng(seed); beat = 60/bpm
    chords = progression * 4
    total = len(chords) * bars_per_chord * 4 * beat
    buf = np.zeros(int(total*SR) + SR, np.float32)
    scale = [0, 2, 4, 7, 9]   # major pentatonic: always consonant
    t = 0.0; prev = 2
    for ci, (deg, minor) in enumerate(chords):
        root = key_root + deg
        triad = [root, root + (3 if minor else 4), root + 7]
        dur = bars_per_chord*4*beat
        if pad:
            for m in triad: mix_into(buf, tone(midi_hz(m+48), dur+0.3, 'pad', 0.07), t)
        for b in range(bars_per_chord*4):
            mix_into(buf, tone(midi_hz(root+36), beat*0.9, 'bass', 0.22), t + b*beat)
            if drums:
                if b % 2 == 0: mix_into(buf, kick(0.35), t+b*beat)
                mix_into(buf, noise(0.06, 0.06, 60, seed=b), t+b*beat+beat/2)
                if b % 4 == 2: mix_into(buf, noise(0.15, 0.12, 25, seed=99+b), t+b*beat)
        # melody: eighth notes with rests, step-wise motion on the scale, resolves to chord tones on downbeats
        steps = bars_per_chord*8
        for k in range(steps):
            if rng.random() < 0.28: continue
            if k % 8 == 0: prev = rng.choice([0, 2, 3])
            else: prev = int(np.clip(prev + rng.choice([-1, 0, 1, 1, -2, 2]), 0, 7))
            m = key_root + 60 + 12*(prev//5) + scale[prev % 5] + 12*bright
            l = beat/2 * (2 if rng.random() < 0.2 else 1)
            mix_into(buf, tone(midi_hz(m), l*1.6, mel_kind, 0.16), t + k*beat/2)
        t += dur
    buf = reverb(buf[:int(total*SR)], 0.3)
    # seamless loop: crossfade the tail into the head
    fade = int(0.5*SR); buf[:fade] = buf[:fade]*np.linspace(0, 1, fade) + buf[-fade:]*np.linspace(1, 0, fade); buf = buf[:-fade]
    save(name, buf, 'music')

def sfx():
    s = lambda *parts: np.concatenate(parts)
    save('click', tone(hz('E', 6), 0.07, 'pluck', 0.5), 'sfx')
    save('equip', s(tone(hz('G', 5), 0.08, 'pluck', .4), tone(hz('D', 6), 0.18, 'bell', .4)), 'sfx')
    up = np.zeros(int(0.7*SR), np.float32)
    for i, n in enumerate(['C', 'E', 'G', 'C']): mix_into(up, tone(hz(n, 5 + (i == 3)), 0.35, 'bell', .35), i*0.08)
    save('upgrade', reverb(up), 'sfx')
    ok = np.zeros(int(1.6*SR), np.float32)
    for i, n in enumerate(['C', 'E', 'G', 'B', 'D']): mix_into(ok, tone(hz(n, 5 + (i > 3)), 0.9, 'bell', .3), i*0.07)
    mix_into(ok, noise(1.0, 0.05, 3, seed=7), 0.3); save('refine_ok', reverb(ok, .4), 'sfx')
    save('refine_fail', s(tone(hz('E', 4), 0.18, 'square', .25), tone(hz('C', 4), 0.35, 'square', .25)), 'sfx')
    crack = np.zeros(int(0.5*SR), np.float32)
    for i in range(4): mix_into(crack, noise(0.05, 0.4, 80, seed=i), i*0.09)
    save('egg_crack', crack, 'sfx')
    rv = np.zeros(int(1.4*SR), np.float32)
    for i, n in enumerate(['G', 'C', 'E', 'G', 'C']): mix_into(rv, tone(hz(n, 4 + (i > 0) + (i > 3)), 1.0, 'bell', .28), i*0.06)
    save('egg_reveal', reverb(rv, .45), 'sfx')
    rw = np.zeros(int(0.8*SR), np.float32)
    for i, n in enumerate(['E', 'A', 'C#', 'E']): mix_into(rw, tone(hz(n, 5 + (i > 1)), 0.4, 'pluck', .35), i*0.06)
    save('reward', reverb(rw), 'sfx')
    vic = np.zeros(int(2.4*SR), np.float32)
    for i, (n, o, d) in enumerate([('C', 5, .15), ('C', 5, .15), ('C', 5, .15), ('C', 5, .45), ('G#', 4, .45), ('A#', 4, .45), ('C', 5, .3), ('A#', 4, .15), ('C', 5, 1.0)]):
        mix_into(vic, tone(hz(n, o), d*1.3, 'square', .22), sum(x[2] for x in [('C', 5, .15)]*0) + [0, .17, .34, .51, .99, 1.47, 1.95, 2.0, 2.0][i] if i < 7 else 1.95 + (0.17 if i == 8 else 0))
    save('victory', reverb(vic, .3), 'sfx')
    df = np.zeros(int(1.6*SR), np.float32)
    for i, n in enumerate([('G', 4), ('F#', 4), ('F', 4), ('E', 4)]): mix_into(df, tone(hz(*n), 0.5 if i < 3 else 0.9, 'pad', .35), i*0.32)
    save('defeat', df, 'sfx')
    save('hit', s(noise(0.08, 0.5, 45, seed=3) + np.pad(kick(0.4)[:int(0.08*SR)], (0, 0))), 'sfx')
    sk = np.zeros(int(0.6*SR), np.float32); t = np.arange(int(0.5*SR))/SR
    mix_into(sk, (np.sin(2*np.pi*np.cumsum(300+1200*t)/SR)*np.exp(-t*5)*0.3).astype(np.float32), 0); mix_into(sk, noise(0.4, 0.15, 8, seed=5), 0.05)
    save('skill', reverb(sk), 'sfx')

if __name__ == '__main__':
    song('home', 60, [(0, False), (9, True), (5, False), (7, False)], 92, 1, 'bell', 11)            # C: I vi IV V — cozy
    song('shop', 65, [(0, False), (4, True), (5, False), (7, False)], 104, 1, 'pluck', 23, bright=0)   # F: playful
    song('adventure', 62, [(0, False), (5, False), (9, True), (7, False)], 120, 1, 'square', 37)     # D: upbeat march
    song('tower', 57, [(0, True), (8, False), (3, False), (10, False)], 100, 1, 'bell', 51, pad=True) # A minor: mysterious
    sfx()
    for p in sorted(OUT.rglob('*.ogg')): print(p.relative_to(OUT), p.stat().st_size // 1024, 'KB')
