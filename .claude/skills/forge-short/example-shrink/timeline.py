"""Every time of the shrink short. Pure Python: imported by Blender, overlay and sound."""
import json, os, re, math

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = json.load(open(os.path.join(HERE, "voice", "timing.json"), encoding="utf-8"))
FPS = 30
VOICE_OFFSET = 0.12          # the voice starts almost at once: the picture is already moving
DUR = round(T["duration"] + VOICE_OFFSET + 0.55, 2)
NFRAMES = int(DUR * FPS)
SENT = [(s["start"] + VOICE_OFFSET, s["end"] + VOICE_OFFSET, s["text"]) for s in T["sentences"]]


def _words():
    out, i = [], 0
    for sen in T["sentences"]:
        n = len(sen["text"].split())
        seg = T["words"][i:i + n]
        i += n
        span = seg[-1]["end"] - seg[0]["start"]
        dur = sen["end"] - sen["start"]
        if seg[0]["start"] < sen["start"] - 0.4 or seg[-1]["end"] > sen["end"] + 0.5 or span < 0.6 * dur:
            total = sum(len(w["text"]) + 1 for w in seg)
            t = sen["start"] + 0.05
            fixed = []
            for w in seg:
                d = (dur - 0.1) * (len(w["text"]) + 1) / total
                fixed.append({"text": w["text"], "start": t, "end": t + d})
                t += d
            seg = fixed
        out += [(re.sub(r"[^\w']", "", w["text"]).lower(), w["text"], w["start"] + VOICE_OFFSET, w["end"] + VOICE_OFFSET)
                for w in seg]
    return out


WORDS = _words()


def word(key, nth=1, after=0.0):
    n = 0
    for k, _, a, _ in WORDS:
        if k == key and a >= after:
            n += 1
            if n == nth:
                return a
    raise KeyError(key)


def S(i):
    return SENT[i][0] if i < len(SENT) else DUR


# shots: one per narration item. The first starts at 0, each next one a breath before its sentence.
NAMES = ["counter", "mug", "crumbs", "ant", "fall", "drop", "hair", "bacteria", "light", "dna", "atom", "loop"]
CUT = [0.0] + [S(i) - 0.10 for i in range(1, 12)] + [DUR]
SHOTS = [dict(i=i, name=NAMES[i], a=CUT[i], b=CUT[i + 1]) for i in range(12)]

EV = {
    "bigger": word("bigger"),
    "float": word("float"),
    "swallow": word("swallow"),
    "lights_out": word("out"),
    "smaller_light": word("smaller", after=S(8)),
    "dna": word("dna"),
    "atom": word("atom"),
}

# your height in metres at the start of each shot (log-interpolated in between); the last shot is the loop
HKEY = [0.20, 0.05, 0.006, 0.002, 0.001, 0.0005, 5e-5, 3e-7, 1e-7, 2e-9, 2e-10, 0.36]
HEND = [0.06, 0.008, 0.0025, 0.001, 0.0006, 8e-5, 5e-7, 1.2e-7, 3e-9, 3e-10, 3e-11, 0.20]


def shot_at(t):
    for s in SHOTS:
        if s["a"] <= t < s["b"]:
            return s
    return SHOTS[-1]


def height_at(t):
    s = shot_at(t)
    u = (t - s["a"]) / max(s["b"] - s["a"], 1e-6)
    a, b = math.log(HKEY[s["i"]]), math.log(HEND[s["i"]])
    return math.exp(a + (b - a) * u)


def height_text(h):
    if h >= 0.0995:
        return f"{h * 100:.0f} cm"
    if h >= 0.00995:
        return f"{h * 100:.1f} cm"
    if h >= 0.000995:
        return f"{h * 1000:.1f} mm"
    if h >= 9.95e-7:
        v = h * 1e6
        return (f"{v:.0f}" if v >= 10 else f"{v:.1f}") + " µm"
    if h >= 9.95e-10:
        v = h * 1e9
        return (f"{v:.0f}" if v >= 10 else f"{v:.1f}") + " nm"
    v = h * 1e12
    return (f"{v:.0f}" if v >= 10 else f"{v:.1f}") + " pm"


if __name__ == "__main__":
    print("DUR", DUR, "frames", NFRAMES)
    for s in SHOTS:
        print(f"{s['a']:6.2f} {s['b']:6.2f} {s['name']:9s} {height_text(height_at(s['a'] + 0.01)):>9s} -> {height_text(height_at(s['b'] - 0.01))}")
    for k, v in EV.items():
        print(f"{k:14s}{v:7.2f}")
