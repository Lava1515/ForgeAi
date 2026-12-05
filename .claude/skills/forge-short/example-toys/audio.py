"""Mix 5 s of sound: the spoken count (when voice/ has it), one playful bed, kit effects on each landing. python audio.py <job dir>"""
import json, os, sys
import numpy as np, soundfile as sf
from scipy.signal import resample_poly
sys.path.insert(0, "C:/code/ForgeAi/.claude/skills/forge-short/tools"); import sfx
JOB = sys.argv[1]; SR, DUR = 48000, 5.0
LAND, PARTY = [0.85, 1.95, 3.05], 3.55
n = int(SR * DUR)
def rms_db(x): return 20 * np.log10(max(1e-9, float(np.sqrt(np.mean(x ** 2)))))
def gain(db): return 10 ** (db / 20)
def put(dst, x, at, g=1.0):
    i = int(at * SR)
    if i < 0: x, i = x[-i:], 0
    x = x[: max(0, n - i)]
    dst[i:i + len(x)] += x * g
voice = np.zeros(n); mask = np.zeros(n, bool)
vp, tp = os.path.join(JOB, "voice", "voiceover.wav"), os.path.join(JOB, "voice", "timing.json")
have_voice = os.path.exists(vp) and os.path.exists(tp)
if have_voice:
    v, r = sf.read(vp, dtype="float64"); v = resample_poly(v, SR, r) if r != SR else v
    T = json.load(open(tp))["sentences"]
    at = [LAND[0] - 0.02, LAND[1] - 0.02, LAND[2] - 0.02, PARTY + 0.25]
    for s, a in zip(T, at):
        seg = v[int(max(0, s["start"] - 0.03) * SR): int((s["end"] + 0.06) * SR)].copy()
        k = min(len(seg), int(0.01 * SR)); seg[:k] *= np.linspace(0, 1, k); seg[-k:] *= np.linspace(1, 0, k)
        put(voice, seg, a); mask[int(a * SR): int(a * SR) + len(seg)] = True
    voice *= gain(-18 - rms_db(voice[mask[:n]]))
fx = np.zeros(n)
for i, L in enumerate(LAND):
    put(fx, sfx.load(sfx.pick("pop", i), SR), L - 0.01, gain(-7))
    put(fx, sfx.load(sfx.pick("boing", i), SR)[: int(0.5 * SR)], L + 0.02, gain(-13))
    put(fx, sfx.load(sfx.pick("ding", i), SR), L + 0.04, gain(-11 + i * 1.5))
    put(fx, sfx.load(sfx.pick("whoosh", i), SR)[: int(0.4 * SR)], L - 0.42, gain(-20))
put(fx, sfx.load(sfx.pick("sparkle", 0), SR), PARTY - 0.02, gain(-8))
put(fx, sfx.load(sfx.pick("pop", 2), SR), PARTY, gain(-9))
put(fx, sfx.load(sfx.pick("boing", 1), SR)[: int(0.6 * SR)], PARTY + 0.1, gain(-12))
bed = sfx.bed("playful", DUR, SR, start=6.0)
ref = rms_db(voice[mask[:n]]) if have_voice else -18.0
bed *= gain(ref - 18 - rms_db(bed)) if have_voice else gain(-24 - rms_db(bed))
if not have_voice: bed *= gain(6)          # no voice to sit under: the music may carry more
mix = voice + fx + bed
peak = float(np.max(np.abs(mix)))
if peak > 0.9: mix *= 0.9 / peak
os.makedirs(os.path.join(JOB, "audio"), exist_ok=True)
sf.write(os.path.join(JOB, "audio", "mix.wav"), mix, SR)
json.dump(sfx.used(), open(os.path.join(JOB, "licence-notes.json"), "w"), indent=1)
print("voice", have_voice, "voice rms", round(ref, 1), "bed rms", round(rms_db(bed), 1), "fx peak", round(20 * np.log10(np.max(np.abs(fx)) + 1e-9), 1), "mix peak", round(peak, 2))
