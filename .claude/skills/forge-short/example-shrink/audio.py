"""Sound for the shrink short: a real music bed and real CC0 effects from the skill's kit (tools/sfx.py).
Writes audio/mix.wav, audio/report.json (levels, every sound event, every kit sound used) and prints the levels."""
import os, sys, json, math
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly, butter, sosfilt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, "C:/code/ForgeAi/.claude/skills/forge-short/tools")
import timeline as TL
import sfx

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000
N = int(TL.DUR * SR)
EV = TL.EV
events = []
bed = np.zeros((N, 2))
fx = np.zeros((N, 2))


def put(buf, x, t, gain=1.0, pan=0.0):
    i = int(t * SR)
    if i >= N or i < 0:
        return
    x = x[: N - i]
    buf[i:i + len(x), 0] += x * gain * (1 - max(0, pan))
    buf[i:i + len(x), 1] += x * gain * (1 + min(0, pan))


def hit(kind, t, gain=0.5, pan=0.0, n=0, seconds=None, note=""):
    """One kit sound of `kind` at time t. n picks among the alternatives so the same sound is not heard twice in a row."""
    sid = sfx.pick(kind, n)
    put(fx, sfx.load(sid, SR, seconds), t, gain, pan)
    events.append((t, f"{sid}: {note or kind}"))


# 1. music: one bed for the whole video, ducked to almost nothing when the lights go out
bed[:, 0] = bed[:, 1] = sfx.bed("dark_pulse", TL.DUR, SR)
tt = np.arange(N) / SR
bed *= np.interp(tt, [0, EV["lights_out"] - 0.05, EV["lights_out"] + 0.1, EV["smaller_light"], EV["smaller_light"] + 0.5, TL.DUR],
                 [1, 1, 0.12, 0.12, 1, 1])[:, None]

# 2. every cut: you drop a size
A = {s["name"]: s["a"] for s in TL.SHOTS}
hit("whoosh_deep", 0.0, 0.6, note="the first frame: already shrinking")
for s in TL.SHOTS[1:]:
    hit("whoosh", s["a"] - 0.12, 0.42, pan=0.3 if s["i"] % 2 else -0.3, n=s["i"], note="cut to " + s["name"])
    hit("bass_hit", s["a"], 0.5, n=1, note="hit on the cut")

# 3. one or two sounds for what each shot shows
hit("ding", A["mug"] + 0.5, 0.3, note="the mug rings")
for j in range(3):
    hit("thud", A["crumbs"] + 0.3 + j * 0.45, 0.45, pan=-0.4 + 0.4 * j, n=j, note="boulders")
for j in range(6):
    hit("footstep", A["ant"] + 0.2 + j * 0.2, 0.32, pan=0.5 - j * 0.12, n=1, note="ant steps")
hit("growl", EV["bigger"], 0.6, note="bigger than you")
hit("wind", A["fall"], 0.5, seconds=A["drop"] - A["fall"], note="falling")
hit("sparkle", EV["float"], 0.28, note="float like dust")
hit("drip", A["drop"] + 0.35, 0.5, note="the drop")
hit("gulp", EV["swallow"], 0.6, note="swallowed")
hit("splash", EV["swallow"] + 0.25, 0.4, n=1, note="into the drop")
hit("creak", A["hair"] + 0.45, 0.55, note="a hair like a tree trunk")
hit("bubbles", A["bacteria"] + 0.1, 0.42, seconds=A["light"] - A["bacteria"], note="bacteria drift past")
hit("click", EV["lights_out"], 0.6, note="the lights go out")
hit("sub_drop", EV["lights_out"], 0.7, note="the lights go out")
hit("scifi_hum", EV["smaller_light"], 0.4, seconds=A["dna"] - EV["smaller_light"], note="light waves")
hit("laser", EV["smaller_light"] + 0.1, 0.3, n=1, note="light waves")
hit("sparkle", A["dna"] + 0.2, 0.32, n=1, note="the DNA tower")
hit("ding", EV["dna"], 0.3, note="your own DNA")
hit("riser", A["atom"] - 0.3, 0.42, seconds=EV["atom"] - A["atom"] + 0.3, note="into the atom")
hit("impact", EV["atom"], 0.8, note="smaller than an atom")
hit("reverse", A["loop"] - 0.9, 0.45, n=1, note="pulled back to the start")

# 4. voice
vr, v = wavfile.read(os.path.join(HERE, "voice", "voiceover.wav"))
v = v.astype(np.float64) / 32768.0
v = resample_poly(v, SR, vr)
voice = np.zeros((N, 2))
put(voice, v, TL.VOICE_OFFSET, 1.0)
voice[:, 1] = voice[:, 0]


def rms_db(x, mask=None):
    m = x.mean(axis=1)
    if mask is not None:
        m = m[mask]
    return 20 * math.log10(max(1e-9, math.sqrt(float(np.mean(m ** 2)))))


speech = np.abs(voice[:, 0]) > 0.02
speech = np.convolve(speech, np.ones(2400), "same") > 0
vdb = rms_db(voice, speech)
# Music carries no words, so cut the band where speech lives a little, then set it 18 dB under the voice (owner rule).
bed -= 0.5 * sosfilt(butter(2, [900, 3500], "band", fs=SR, output="sos"), bed, axis=0)
bed *= 10 ** ((vdb - 18.0 - rms_db(bed, speech)) / 20)
fx *= 10 ** ((vdb + 2.0 - 20 * math.log10(np.abs(fx).max() + 1e-9)) / 20)   # loudest effect peak 2 dB over the voice average
under = bed + fx
mix = voice + under
mix = np.tanh(mix * 1.1) / 1.1
mix *= 0.89 / np.abs(mix).max()
os.makedirs(os.path.join(HERE, "audio"), exist_ok=True)
wavfile.write(os.path.join(HERE, "audio", "mix.wav"), SR, (mix * 32767).astype(np.int16))
rep = {"voice_db": round(vdb, 1), "bed_db_during_speech": round(rms_db(bed, speech), 1), "gap_bed_db": round(vdb - rms_db(bed, speech), 1),
       "under_db_during_speech": round(rms_db(under, speech), 1), "gap_all_db": round(vdb - rms_db(under, speech), 1),
       "sfx_peak_vs_voice_db": round(20 * math.log10(np.abs(fx).max() + 1e-9) - vdb, 1), "sound_events": len(events), "duration": TL.DUR}
json.dump({"levels": rep, "events": [(round(a, 2), b) for a, b in sorted(events)],
           "kit_sounds_used": [{k: e.get(k) for k in ("id", "title", "creator", "source_page", "licence", "what") if e.get(k)} for e in sfx.used()]},
          open(os.path.join(HERE, "audio", "report.json"), "w"), indent=1)
print(rep)
