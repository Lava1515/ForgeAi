"""The one place that holds every time of the bee short. Pure Python: imported by Blender, overlay and sound."""
import json, os, re

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = json.load(open(os.path.join(HERE, "voice", "timing.json"), encoding="utf-8"))
FPS = 30
VOICE_OFFSET = 0.35
DUR = round(T["duration"] + VOICE_OFFSET + 0.75, 2)
NFRAMES = int(DUR * FPS)
SENT = [(s["start"] + VOICE_OFFSET, s["end"] + VOICE_OFFSET, s["text"]) for s in T["sentences"]]
def _words():
    """Word times from the aligner; a sentence whose words drift outside it (or are squeezed) is spread by letters."""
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
    """Start time of the nth spoken `key` after `after` seconds."""
    n = 0
    for k, _, a, _ in WORDS:
        if k == key and a >= after:
            n += 1
            if n == nth:
                return a
    raise KeyError(key)


def S(i):
    return SENT[i][0]


# picture events (seconds)
EV = {
    "bee_gone": word("gone"),
    "three_of_four": word("three"),
    "almonds_go": word("almonds") + 0.25,
    "apples_go": word("apples") + 0.15,
    "blue_go": word("blueberries") + 0.2,
    "cherry_go": word("cherries") + 0.2,
    "bread_stay": word("bread"),
    "cereal_stay": word("cereal"),
    "choc": word("chocolate"),
    "flies": word("flies"),
    "colour_gone": word("colour"),
    "not_enough": word("not", after=S(10)),
    "last_one": word("last"),
    "ever": word("ever"),
    "swat": word("swat"),
}

# shots: (start, end, camera from, camera to, look-at from, look-at to, lens mm, f-stop, name)
A = {  # things on the table (x, y, z of their visual centre); filled the same way in the Blender script
    "flower": (-0.40, 0.24, 0.30), "honey": (0.40, 0.22, 0.06), "almonds": (-0.13, -0.04, 0.04),
    "apples": (0.20, 0.02, 0.04), "blue": (0.04, -0.27, 0.04), "cherry": (0.34, -0.22, 0.03),
    "bread": (-0.40, -0.20, 0.06), "cereal": (-0.10, 0.27, 0.04), "choc": (0.14, 0.33, 0.02),
    "centre": (0.0, 0.0, 0.03),
}


def _sh(a, b, c0, c1, l0, l1, lens, fstop, name):
    return dict(a=a, b=b, c0=c0, c1=c1, l0=l0, l1=l1, lens=lens, fstop=fstop, name=name)


F, H, AL, AP, BL, CH, BR, CE, CO, C = (A[k] for k in ("flower", "honey", "almonds", "apples", "blue", "cherry",
                                                      "bread", "cereal", "choc", "centre"))
SHOTS = [
    _sh(0.0, S(1), (-0.62, -0.10, 0.44), (-0.57, -0.05, 0.42), F, F, 100, 5.6, "bee macro"),
    _sh(S(1), S(2), (0.0, -1.25, 0.85), (0.0, -1.02, 0.72), C, C, 35, 5.6, "day one wide"),
    _sh(S(2), word("they"), (-0.70, -0.18, 0.40), (-0.58, -0.12, 0.38), F, F, 60, 2.8, "flower again"),
    _sh(word("they"), S(3), (0.70, -0.66, 0.36), (0.10, -0.84, 0.50), AP, C, 45, 4.0, "slide over fruit"),
    _sh(S(3), S(5), (-0.30, -0.50, 0.30), (-0.20, -0.36, 0.24), AL, AL, 55, 2.8, "almonds"),
    _sh(S(5), S(6), (0.62, -0.62, 0.34), (0.30, -0.70, 0.30), AP, (0.19, -0.14, 0.03), 50, 4.0, "fruit goes"),
    _sh(S(6), S(8), (-0.80, -0.62, 0.36), (-0.52, -0.66, 0.30), BR, (-0.28, 0.0, 0.05), 50, 4.0, "bread and cereal"),
    _sh(S(8), S(9), (0.40, 0.02, 0.26), (0.30, 0.08, 0.20), CO, CO, 60, 2.8, "chocolate"),
    _sh(S(9), S(11), (0.0, -1.05, 1.05), (0.34, -1.10, 0.78), C, C, 32, 5.6, "empty table"),
    _sh(S(11), S(12), (0.74, -0.20, 0.30), (0.64, -0.12, 0.24), H, H, 70, 2.8, "honey"),
    _sh(S(12), DUR, (-0.57, -0.05, 0.42), (-0.78, -0.30, 0.52), F, F, 70, 4.0, "flower, no bee"),
]

# the day counter: (seconds, day)
DAYS = [(0.0, 0), (S(1), 1), (S(2), 2), (S(3), 40), (S(4), 75), (S(5), 110), (S(6), 190), (S(8), 280),
        (S(9), 350), (EV["colour_gone"], 365), (DUR, 365)]


def day_at(t):
    for (t0, d0), (t1, d1) in zip(DAYS, DAYS[1:]):
        if t <= t1:
            u = (t - t0) / max(t1 - t0, 1e-6)
            u = u * u * (3 - 2 * u)
            return int(round(d0 + (d1 - d0) * u))
    return DAYS[-1][1]


def shot_at(t):
    for s in SHOTS:
        if s["a"] <= t < s["b"]:
            return s
    return SHOTS[-1]


if __name__ == "__main__":
    print("DUR", DUR, "frames", NFRAMES)
    for k, v in EV.items():
        print(f"{k:14s}{v:7.2f}")
    for s in SHOTS:
        print(f"{s['a']:6.2f} {s['b']:6.2f} {s['name']}")
