"""Sound for the toy-table demo: the voice take laid in whole, one playful bed, kit effects on each landing.
python audio.py [job dir]   (no argument: the folder above this file's folder, as the revoice tool runs it)
Writes audio/mix.wav and audio/report.json (levels, kit sounds used), adds the kit sounds to licence-notes.json."""
import json, os, sys
import numpy as np, soundfile as sf
from scipy.signal import resample_poly
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, "C:/code/ForgeAi/.claude/skills/forge-short/tools")
import timeline as TL
import sfx

JOB = sys.argv[1] if len(sys.argv) > 1 else TL.HERE
SR, DUR, LAND, PARTY = 48000, TL.DUR, TL.LAND, TL.PARTY
n = int(SR * DUR)
def rms_db(x): return 20 * np.log10(max(1e-9, float(np.sqrt(np.mean(x ** 2)))))
def gain(db): return 10 ** (db / 20)
def put(dst, x, at, g=1.0):
    i = int(at * SR)
    if i < 0: x, i = x[-i:], 0
    x = x[: max(0, n - i)]
    dst[i:i + len(x)] += x * g

# 1. voice: the whole take at one offset. Never cut the sentences apart: the pauses are part of the take.
voice = np.zeros(n)
vp = os.path.join(JOB, "voice", "voiceover.wav")
have_voice = os.path.exists(vp)
if have_voice:
    v, r = sf.read(vp, dtype="float64")
    put(voice, resample_poly(v, SR, r) if r != SR else v, TL.VOICE_OFFSET)
speech = np.convolve(np.abs(voice) > 0.02, np.ones(2400), "same") > 0
if have_voice:
    voice *= gain(-18 - rms_db(voice[speech]))
vdb = rms_db(voice[speech]) if have_voice else -18.0

# 2. effects: the same kinds of soft sound for every number, then the party
fx = np.zeros(n)
for i, L in enumerate(LAND):
    put(fx, sfx.load(sfx.pick("whoosh", i), SR)[: int(0.4 * SR)], L - 0.42, gain(-13))
    put(fx, sfx.load(sfx.pick("pop", i), SR), L - 0.01, gain(0))
    put(fx, sfx.load(sfx.pick("boing", i), SR)[: int(0.5 * SR)], L + 0.02, gain(-6))
    put(fx, sfx.load(sfx.pick("ding", i), SR), L + 0.04, gain(-4))
put(fx, sfx.load(sfx.pick("sparkle", 0), SR), PARTY - 0.02, gain(-1))
put(fx, sfx.load(sfx.pick("pop", 2), SR), PARTY, gain(-2))
put(fx, sfx.load(sfx.pick("boing", 1), SR)[: int(0.6 * SR)], PARTY + 0.1, gain(-5))
fx *= gain(vdb - 20 * np.log10(np.max(np.abs(fx)) + 1e-9))     # kids.md: no effect louder than the voice average

# 3. music: 18 dB under the voice while it speaks (owner rule)
bed = sfx.bed("playful", DUR, SR, start=6.0)
bed *= gain(vdb - 18 - rms_db(bed[speech] if have_voice else bed))

mix = voice + fx + bed
peak = float(np.max(np.abs(mix)))
if peak > 0.9: mix *= 0.9 / peak
os.makedirs(os.path.join(JOB, "audio"), exist_ok=True)
sf.write(os.path.join(JOB, "audio", "mix.wav"), mix, SR)
rep = {"voice": have_voice, "voice_db": round(vdb, 1), "bed_under_voice_db": round(vdb - rms_db(bed[speech] if have_voice else bed), 1),
       "sfx_peak_vs_voice_db": round(20 * np.log10(np.max(np.abs(fx)) + 1e-9) - vdb, 1), "mix_peak": round(min(peak, 0.9), 2)}
json.dump({"levels": rep, "kit_sounds_used": sfx.used()}, open(os.path.join(JOB, "audio", "report.json"), "w"), indent=1)
# licence-notes.json holds one entry per outside thing (library models and light images too): add, never overwrite.
lp = os.path.join(JOB, "licence-notes.json")
notes = json.load(open(lp)) if os.path.exists(lp) else []
have = {e.get("id") for e in notes if isinstance(e, dict)}
json.dump(notes + [e for e in sfx.used() if e.get("id") not in have], open(lp, "w"), indent=1)
print(rep)
