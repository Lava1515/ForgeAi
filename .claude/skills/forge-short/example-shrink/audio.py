"""Sound for the shrink short, made in code (numpy + scipy). Writes audio/mix.wav and prints the levels."""
import os, sys, json, math
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly, butter, sosfilt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import timeline as TL

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000
N = int(TL.DUR * SR)
rng = np.random.default_rng(9)
EV = TL.EV
events = []


def tone(freq, dur, kind="sine"):
    n = len(freq) if np.ndim(freq) else int(dur * SR)
    ph = 2 * np.pi * np.cumsum(np.broadcast_to(freq, (n,))) / SR
    return np.sin(ph) if kind == "sine" else 2 * ((ph / (2 * np.pi)) % 1.0) - 1


def env(n, a=0.005, r=0.2):
    e = np.ones(n)
    na, nr = min(n, max(1, int(a * SR))), min(n, max(1, int(r * SR)))
    e[:na] = np.linspace(0, 1, na)
    e[-nr:] *= np.linspace(1, 0, nr) ** 2
    return e


def lp(x, hz):
    return sosfilt(butter(2, hz, "low", fs=SR, output="sos"), x)


def hp(x, hz):
    return sosfilt(butter(2, hz, "high", fs=SR, output="sos"), x)


def put(buf, x, t, gain=1.0, pan=0.0):
    i = int(t * SR)
    if i >= N or i < 0:
        return
    x = x[: N - i]
    buf[i:i + len(x), 0] += x * gain * (1 - max(0, pan))
    buf[i:i + len(x), 1] += x * gain * (1 + min(0, pan))


def pop(f0=520.0, dur=0.11):
    n = int(dur * SR)
    return tone(f0 * np.exp(-np.arange(n) / SR * 16), dur) * np.exp(-np.arange(n) / SR * 34)


def ping(f=1320.0, dur=0.7):
    n = int(dur * SR)
    return (tone(f, dur) + 0.4 * tone(f * 2.01, dur)) * np.exp(-np.arange(n) / SR * 7) * env(n, 0.002, 0.05)


def whoosh(dur=0.42, down=True):
    n = int(dur * SR)
    x = rng.standard_normal(n)
    out = np.zeros(n)
    for k in range(8):
        a, b = int(n * k / 8), int(n * (k + 1) / 8)
        c = (3400 - 2800 * k / 8) if down else (600 + 2800 * k / 8)
        out[a:b] = sosfilt(butter(2, [c * 0.6, c * 1.5], "band", fs=SR, output="sos"), x)[a:b]
    return out * np.sin(np.pi * np.linspace(0, 1, n)) ** 2


def thud(dur=0.9, f0=70.0):
    n = int(dur * SR)
    return tone(f0 * np.exp(-np.arange(n) / SR * 3.0), dur) * np.exp(-np.arange(n) / SR * 5) * env(n, 0.004, 0.1)


def zip_down(dur=0.5, f0=1400.0, f1=180.0):
    """The shrink: a quick falling tone."""
    n = int(dur * SR)
    f = f0 * (f1 / f0) ** np.linspace(0, 1, n)
    return (tone(f, dur) + 0.3 * tone(f * 1.5, dur)) * np.sin(np.pi * np.linspace(0, 1, n)) ** 1.5


bed = np.zeros((N, 2))
sfx = np.zeros((N, 2))
tt = np.arange(N) / SR

# 1. bed: a low pulse that never stops and a drone that sinks one step with every shot
for s in TL.SHOTS:
    n = int((s["b"] - s["a"] + 0.4) * SR)
    f = 110.0 * 2 ** (-(s["i"] % 11) / 12.0)
    x = (tone(np.full(n, f), 0) + 0.5 * tone(np.full(n, f * 1.5), 0) + 0.3 * tone(np.full(n, f * 2.01), 0)) * env(n, 0.25, 0.4)
    put(bed, lp(x, 900), s["a"], 0.14, 0.0)
beat = 0.5
k = 0
while k * beat < TL.DUR:
    put(bed, thud(0.28, 58), k * beat, 0.35 if k % 2 == 0 else 0.2)
    put(bed, hp(rng.standard_normal(int(0.03 * SR)), 5000) * np.linspace(1, 0, int(0.03 * SR)), k * beat + beat / 2, 0.05, 0.3)
    k += 1
air = lp(hp(rng.standard_normal(N), 200), 1800) * 0.015
bed[:, 0] += air
bed[:, 1] += np.roll(air, 900)

# 2. every cut: you drop a size
for s in TL.SHOTS[1:]:
    put(sfx, zip_down(0.42, 1600 - 60 * s["i"], 200), s["a"] - 0.16, 0.42, rng.uniform(-0.3, 0.3))
    put(sfx, thud(0.5, 85), s["a"], 0.5)
    events.append((s["a"], "shrink zip + thud at cut: " + s["name"]))
put(sfx, zip_down(0.5, 1700, 240), 0.0, 0.5)
events.append((0.0, "shrink zip: the first frame"))
# a tick on every half second, higher with every shot (the counter running)
k = 1
while k * 0.5 < TL.DUR - 0.2:
    tk = k * 0.5
    put(sfx, pop(1500 + 140 * TL.shot_at(tk)["i"], 0.035), tk, 0.10, 0.5)
    k += 1
events.append((0.5, "counter tick every half second (%d ticks)" % (k - 1)))

A = {s["name"]: s["a"] for s in TL.SHOTS}
# mug: a ceramic ring
put(sfx, ping(820, 1.0), A["mug"] + 0.5, 0.26); events.append((A["mug"] + 0.5, "ceramic ring: mug tower"))
# crumbs: dull knocks
for j in range(4):
    put(sfx, thud(0.25, 140 + 20 * j), A["crumbs"] + 0.25 + j * 0.38, 0.4, rng.uniform(-0.5, 0.5))
events.append((A["crumbs"] + 0.25, "four knocks: boulders"))
# ant: six quick steps, then a low growl at "bigger"
for j in range(10):
    put(sfx, pop(260, 0.05), A["ant"] + 0.2 + j * 0.16, 0.38, 0.4 - j * 0.06)
events.append((A["ant"] + 0.2, "ant steps"))
n = int(0.9 * SR)
gr = lp(tone(52 + 8 * np.sin(2 * np.pi * 23 * np.arange(n) / SR), 0.9, "saw"), 420) * env(n, 0.05, 0.4)
put(sfx, gr, EV["bigger"], 0.55); events.append((EV["bigger"], "low growl: bigger than you"))
# fall: wind, then a soft float chime
n = int((A["drop"] - A["fall"]) * SR)
wind = lp(hp(rng.standard_normal(n), 300), 1800) * (0.6 + 0.4 * np.sin(np.linspace(0, 9, n))) * env(n, 0.3, 0.5)
put(sfx, wind, A["fall"], 0.32); events.append((A["fall"], "wind: falling"))
put(sfx, ping(1568, 1.2), EV["float"], 0.22); events.append((EV["float"], "chime: float like dust"))
# drop: bloop and a gulp
put(sfx, pop(300, 0.2), A["drop"] + 0.4, 0.5); events.append((A["drop"] + 0.4, "bloop: water"))
n = int(0.5 * SR)
gulp = tone(180 * np.exp(np.linspace(0, 1.4, n)), 0.5) * np.sin(np.pi * np.linspace(0, 1, n)) ** 2
put(sfx, lp(gulp, 900), EV["swallow"], 0.6); events.append((EV["swallow"], "gulp: swallowed"))
# hair: a wooden creak
n = int(0.8 * SR)
creak = lp(tone(90 + 30 * np.sin(np.linspace(0, 20, n)), 0.8, "saw"), 700) * env(n, 0.1, 0.3)
put(sfx, creak, A["hair"] + 0.5, 0.3); events.append((A["hair"] + 0.5, "creak: hair trunk"))
# bacteria: whale-like calls
for j, f in enumerate((220, 180)):
    n = int(1.1 * SR)
    call = tone(f * (1 + 0.35 * np.sin(np.linspace(0, math.pi, n))), 1.1) * np.sin(np.pi * np.linspace(0, 1, n)) ** 2
    put(sfx, lp(call, 1200), A["bacteria"] + 0.3 + j * 1.1, 0.34, -0.4 + 0.8 * j)
events.append((A["bacteria"] + 0.3, "two whale calls: bacteria"))
# lights out: a switch, the bed drops, then three rising tones for the waves
put(sfx, pop(2200, 0.03), EV["lights_out"], 0.6); put(sfx, thud(1.2, 48), EV["lights_out"], 0.7)
events.append((EV["lights_out"], "switch + deep thud: lights out"))
for j, f in enumerate((330, 440, 587)):
    put(sfx, ping(f, 1.4), EV["smaller_light"] + j * 0.14, 0.24, -0.5 + 0.5 * j)
events.append((EV["smaller_light"], "three tones: light waves"))
# DNA: a sparkle run
for j in range(8):
    put(sfx, ping(880 * 2 ** (j * 2 / 12), 0.5), A["dna"] + 0.2 + j * 0.11, 0.14, rng.uniform(-0.6, 0.6))
events.append((A["dna"] + 0.2, "sparkle run: DNA"))
put(sfx, ping(1175, 1.4), EV["dna"], 0.26); events.append((EV["dna"], "bell: your own DNA"))
# atom: a hum that swells, and a boom
n = int((A["loop"] - A["atom"]) * SR)
hum = lp(tone(np.linspace(70, 140, n), 0, "saw"), 600) * np.linspace(0.2, 1, n) * env(n, 0.2, 0.05)
put(sfx, hum, A["atom"], 0.3); events.append((A["atom"], "rising hum: atom"))
put(sfx, thud(1.4, 42), EV["atom"], 0.8); events.append((EV["atom"], "boom: smaller than an atom"))
# loop: a rewind sweep back up to the start
put(sfx, whoosh(0.9, down=False), A["loop"] - 0.1, 0.5); events.append((A["loop"], "rewind sweep: back to the start"))
bed *= np.interp(tt, [0, EV["lights_out"] - 0.05, EV["lights_out"], EV["smaller_light"], EV["smaller_light"] + 0.5, TL.DUR],
                 [1, 1, 0.15, 0.15, 1, 1])[:, None]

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
bed *= 10 ** ((vdb - 18.0 - rms_db(bed)) / 20)
sfx *= 10 ** ((vdb + 2.0 - 20 * math.log10(np.abs(sfx).max() + 1e-9)) / 20)
under = bed + sfx
mix = voice + under
mix = np.tanh(mix * 1.1) / 1.1
mix *= 0.89 / np.abs(mix).max()
os.makedirs(os.path.join(HERE, "audio"), exist_ok=True)
wavfile.write(os.path.join(HERE, "audio", "mix.wav"), SR, (mix * 32767).astype(np.int16))
rep = {"voice_db": round(vdb, 1), "bed_db": round(rms_db(bed), 1), "gap_bed_db": round(vdb - rms_db(bed), 1),
       "under_db_during_speech": round(rms_db(under, speech), 1), "gap_all_db": round(vdb - rms_db(under, speech), 1),
       "sfx_peak_vs_voice_db": round(20 * math.log10(np.abs(sfx).max() + 1e-9) - vdb, 1),
       "sound_events": len(events), "duration": TL.DUR}
json.dump({"levels": rep, "events": [(round(a, 2), b) for a, b in sorted(events)]},
          open(os.path.join(HERE, "audio", "report.json"), "w"), indent=1)
print(rep)
