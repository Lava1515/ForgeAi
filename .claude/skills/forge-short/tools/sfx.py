"""Real sounds for a short: CC0 effects (../sfx) and our own music beds (../music). Runs on the host python
(numpy, scipy, soundfile). Nothing is downloaded: the files are in the skill folder, each with its licence in a catalog.

    import sys; sys.path.insert(0, "C:/code/ForgeAi/.claude/skills/forge-short/tools"); import sfx
    sfx.kinds()                      -> {"whoosh": {"use": "a fast pass or a cut", "ids": ["whoosh_1", ...]}, ...}
    sfx.pick("whoosh", n)            -> an id of that kind; n (0, 1, 2 ...) walks through the alternatives
    sfx.load("whoosh_1", sr=48000)   -> mono float array, peak about 0.7
    sfx.beds()                       -> {"dark_pulse": {"what": "dark electronic pulse ...", "seconds": 40.0, "bpm": 120}, ...}
    sfx.bed("dark_pulse", 32.0, sr=48000) -> mono float array of that length, faded in and out
    sfx.used()                       -> the catalog entries loaded so far; write them into licence-notes.json

claude-pro · claude-fable-5-2, 2026-11-23.
"""
import json
import math
import os

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SFX_DIR = os.path.join(SKILL, "sfx")
MUSIC_DIR = os.path.join(SKILL, "music")
_used = {}


def _catalog(folder):
    with open(os.path.join(folder, "catalog.json"), encoding="utf-8") as f:
        return json.load(f)


def _read(path, sr):
    x, r = sf.read(path, dtype="float64", always_2d=True)
    x = x.mean(axis=1)
    if r != sr:
        g = math.gcd(r, sr)
        x = resample_poly(x, sr // g, r // g)
    return x


def kinds():
    out = {}
    for e in _catalog(SFX_DIR):
        k = out.setdefault(e["kind"], {"use": e["use"], "ids": []})
        k["ids"].append(e["id"])
    return out


def pick(kind, n=0):
    ids = kinds()[kind]["ids"]
    return ids[n % len(ids)]


def load(sound_id, sr=48000, seconds=None):
    """One effect. `seconds` cuts it short with a fade (for long ones such as wind or rumble)."""
    e = next(x for x in _catalog(SFX_DIR) if x["id"] == sound_id)
    x = _read(os.path.join(SFX_DIR, e["file"]), sr)
    if seconds is not None and len(x) > int(seconds * sr):
        x = x[: max(1, int(seconds * sr))].copy()
        n = min(len(x), int(0.15 * sr))
        if n > 0:
            x[-n:] *= np.linspace(1, 0, n)
    _used[sound_id] = e
    return x


def beds():
    return {e["id"]: {"what": e["what"], "seconds": e["seconds"], "bpm": e["bpm"]} for e in _catalog(MUSIC_DIR)}


def bed(bed_id, seconds, sr=48000, start=0.0):
    """A music bed of exactly `seconds`: looped with a crossfade when the bed is shorter, faded at both ends."""
    e = next(x for x in _catalog(MUSIC_DIR) if x["id"] == bed_id)
    x = _read(os.path.join(MUSIC_DIR, e["file"]), sr)
    if len(x) < sr:
        raise ValueError(f"music bed {bed_id} is shorter than one second")
    whole = x.copy()
    x = x[int((start % (len(x) / sr)) * sr):]      # a start past the end wraps around
    n = max(1, int(seconds * sr))
    ov = min(int(0.4 * sr), len(whole) // 4)       # at least a quarter second, since the bed is a second or longer
    ramp = np.linspace(0, 1, ov)
    while len(x) < n:
        if len(x) < ov:
            x = np.concatenate((x, whole))
        else:
            x = np.concatenate((x[:len(x) - ov], x[len(x) - ov:] * (1 - ramp) + whole[:ov] * ramp, whole[ov:]))
    x = x[:n].copy()
    a, r = min(n // 2, int(0.25 * sr)), min(n // 2, int(1.0 * sr))
    if a > 0:
        x[:a] *= np.linspace(0, 1, a)
    if r > 0:
        x[len(x) - r:] *= np.linspace(1, 0, r)
    _used["music:" + bed_id] = e
    return x


def used():
    return list(_used.values())


if __name__ == "__main__":
    for k, v in kinds().items():
        print(f"{k:15s} {len(v['ids'])}  {v['use']}")
    for k, v in beds().items():
        print(f"music {k:18s} {v['seconds']:5.1f} s  {v['what']}")
