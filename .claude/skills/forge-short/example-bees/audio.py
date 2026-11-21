"""Sound for the bee short, made in code (numpy + scipy). Writes audio/mix.wav and prints the levels."""
import os, sys, json, math
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly, butter, sosfilt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import timeline as TL

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000
N = int(TL.DUR * SR)
rng = np.random.default_rng(5)
EV = TL.EV
events = []  # (time, name) for the making-of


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
    f = f0 * np.exp(-np.arange(n) / SR * 16)
    return tone(f, dur) * np.exp(-np.arange(n) / SR * 34)


def ping(f=1320.0, dur=0.7):
    n = int(dur * SR)
    return (tone(f, dur) + 0.4 * tone(f * 2.01, dur)) * np.exp(-np.arange(n) / SR * 7) * env(n, 0.002, 0.05)


def whoosh(dur=0.42):
    n = int(dur * SR)
    x = rng.standard_normal(n)
    u = np.linspace(0, 1, n)
    out = np.zeros(n)
    for k in range(8):  # a moving band
        a, b = int(n * k / 8), int(n * (k + 1) / 8)
        c = 500 + 2600 * math.sin(math.pi * (k + 0.5) / 8)
        out[a:b] = sosfilt(butter(2, [c * 0.6, c * 1.5], "band", fs=SR, output="sos"), x)[a:b]
    return out * np.sin(np.pi * u) ** 2


def chirp():
    d = rng.uniform(0.05, 0.11)
    n = int(d * SR)
    f = rng.uniform(2600, 4200) * (1 + rng.uniform(-0.25, 0.35) * np.linspace(0, 1, n))
    return tone(f, d) * np.sin(np.pi * np.linspace(0, 1, n)) ** 2


def thud(dur=0.9, f0=70.0):
    n = int(dur * SR)
    return tone(f0 * np.exp(-np.arange(n) / SR * 3.0), dur) * np.exp(-np.arange(n) / SR * 5) * env(n, 0.004, 0.1)


bed = np.zeros((N, 2))
sfx = np.zeros((N, 2))
tt = np.arange(N) / SR

# 1. warm pad: two chords breathing, thinner after the colour goes, back for the honey
chords = [(196.0, 246.94, 293.66), (174.61, 220.0, 261.63), (164.81, 196.0, 246.94), (146.83, 220.0, 293.66)]
bar = 6.0
for ci in range(int(TL.DUR / bar) + 1):
    for f in chords[ci % 4]:
        n = int(min(bar + 1.0, TL.DUR - ci * bar) * SR)
        if n <= SR // 2:
            continue
        x = (tone(np.full(n, f), 0) + 0.5 * tone(np.full(n, f * 2.003), 0) + 0.25 * tone(np.full(n, f * 0.5), 0)) * env(n, 1.2, 1.4)
        put(bed, lp(x, 1400), ci * bar, 0.12, rng.uniform(-0.3, 0.3))
thin = np.interp(tt, [0, TL.S(9), EV["colour_gone"] + 0.5, TL.S(11), TL.S(11) + 1.0, TL.DUR], [1, 1, 0.35, 0.35, 1.0, 1.0])
bed *= thin[:, None]

# 2. garden air and birds (fewer birds as the year goes)
air = lp(hp(rng.standard_normal(N), 300), 2500) * 0.02
bed[:, 0] += air
bed[:, 1] += np.roll(air, 700)
t = 0.4
while t < TL.DUR - 1:
    density = np.interp(t, [0, TL.S(3), TL.S(9), TL.DUR], [1.0, 0.8, 0.25, 0.3])
    if rng.random() < density:
        for k in range(rng.integers(2, 5)):
            put(bed, chirp(), t + k * rng.uniform(0.07, 0.12), 0.05, rng.uniform(-0.8, 0.8))
    t += rng.uniform(0.6, 1.5)

# 3. the bee: a buzz that stops dead at "gone"
g = EV["bee_gone"]
n = int(g * SR)
buzz = lp(tone(232 + 9 * np.sin(2 * np.pi * 5.5 * np.arange(n) / SR), n / SR, "saw"), 1800)
buzz *= (0.75 + 0.25 * np.sin(2 * np.pi * 27 * np.arange(n) / SR)) * env(n, 0.3, 0.01)
put(sfx, buzz, 0.0, 0.16, -0.2)
events.append((0.0, "bee buzz (stops when the bee goes)"))
put(sfx, pop(700), g, 0.6)
put(sfx, thud(0.5, 90), g, 0.35)
events.append((g, "pop: bee gone"))

# 4. cuts
for s in TL.SHOTS[1:]:
    put(sfx, whoosh(), s["a"] - 0.2, 0.16, rng.uniform(-0.4, 0.4))
    events.append((s["a"], "whoosh at cut: " + s["name"]))

# 5. things going
for name, count, f0 in (("almonds_go", 14, 900), ("blue_go", 16, 1200), ("cherry_go", 8, 760)):
    for k in range(count):
        tk = EV[name] + 1.3 * k / count + rng.uniform(0, 0.04)
        put(sfx, pop(f0 * rng.uniform(0.85, 1.25), 0.07), tk, 0.30, rng.uniform(-0.6, 0.6))
    events.append((EV[name], f"{count} small pops: {name}"))
for k, d in enumerate((0.2 * 1.1, 0.7 * 1.1)):
    put(sfx, pop(380, 0.16), EV["apples_go"] + d, 0.55)
    events.append((EV["apples_go"] + d, "pop: apple"))

# 6. labels and turns
put(sfx, ping(990), EV["three_of_four"], 0.30)
events.append((EV["three_of_four"], "ping: 3 in 4"))
put(sfx, thud(1.1, 62), TL.S(6), 0.55)
events.append((TL.S(6), "low thud: the surprise"))
for key, f in (("bread_stay", 1175), ("cereal_stay", 1397), ("flies", 1568)):
    put(sfx, ping(f), EV[key], 0.28)
    events.append((EV[key], "ping: " + key))
put(sfx, thud(1.4, 55), EV["colour_gone"], 0.5)
events.append((EV["colour_gone"], "low thud: colour gone"))
put(sfx, ping(660, 1.6), EV["last_one"], 0.34)
events.append((EV["last_one"], "bell: the last jar"))
put(sfx, ping(495, 2.2), EV["swat"] + 0.3, 0.30)
events.append((EV["swat"] + 0.3, "closing bell"))
# day ticks: a soft tick each time the counter passes a month
last = -1
for i in range(N // 480):
    tm = i * 480 / SR
    m = TL.day_at(tm) // 30
    if m != last and tm > 1:
        put(sfx, pop(2400, 0.03), tm, 0.10, 0.5)
        events.append((tm, "tick: month"))
        last = m

# voice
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
bed *= 10 ** ((vdb - 18.0 - rms_db(bed)) / 20)          # owner rule: the bed sits 18 dB under the voice
sfx *= 10 ** ((vdb + 2.0 - 20 * math.log10(np.abs(sfx).max() + 1e-9)) / 20)  # loudest effect peak 2 dB over the voice average level
under = bed + sfx
mix = voice + under
mix = np.tanh(mix * 1.1) / 1.1
peak = np.abs(mix).max()
mix *= 0.89 / peak
os.makedirs(os.path.join(HERE, "audio"), exist_ok=True)
wavfile.write(os.path.join(HERE, "audio", "mix.wav"), SR, (mix * 32767).astype(np.int16))
rep = {"voice_db": round(vdb, 1), "bed_db": round(rms_db(bed), 1), "gap_bed_db": round(vdb - rms_db(bed), 1),
       "under_db_during_speech": round(rms_db(under, speech), 1), "gap_all_db": round(vdb - rms_db(under, speech), 1),
       "sound_events": len(events), "duration": TL.DUR}
json.dump({"levels": rep, "events": [(round(a, 2), b) for a, b in sorted(events)]},
          open(os.path.join(HERE, "audio", "report.json"), "w"), indent=1)
print(rep)
