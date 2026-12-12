"""The two review gates of a forge-short job, run by the pipeline (jobs.js) before each review round, never by the AI.

    python gates.py <job dir> [--round N] [--mode preview|final] [--out <dir>]

Gate A, deterministic checks on the scene (gate_scene.py inside Blender, no render): camera obstruction, bodies through
props or each other, bodies under the floor, hand/pelvis contact at the peak of each physical beat; plus here, from
frames: a "goes black" beat must be under 5% brightness for at least 0.3 s.
Gate B input, for a blind reviewer: beat-anchored strips of three frames (peak - 0.25 s, peak, peak + 0.25 s), labelled with
the time and the narration line, a 512x512 face tile on close-ups and emotional beats, the opening frames, the loop pair,
and (round 2 on) a re-check strip for every second the last review asked to fix. Builder claims are never part of it.
Beats come from the action words in voice/timing.json and from <job>/beats.json, which the builder writes:
  {"beats": [{"word": "pushes", "time": 12.4, "kind": "push", "actor": "person_adam", "bone": "hand_r", "target": "door"}]}
  kind: push grab touch hit hold lean sit lie (contact-checked), blackout, fall, react, other.
  time: the peak of the action, within 0.5 s before to 1.5 s after the spoken word (checked against timing.json).
  actor: the person's root name or asset id (may be left out when there is one person); bone: hand_l hand_r foot_l
  foot_r pelvis head or a rig bone (default hand_r, pelvis for sit and lie); target: the object's name.
Mode: preview (no final.mp4 yet) renders the strip frames fast from the build script; final reads them from final.mp4.
Writes <job>/gates/: gate_a.json, gates.json (summary), strips/*.jpg and REVIEW-INPUT.md (what the reviewer reads).
claude-max · claude-opus-5-5 · 2026-12-12.
"""
import argparse
import json
import os
import re
import subprocess
import sys

BLENDER = os.environ.get("FORGE_BLENDER", "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe")
FPS = 30
STRIP_OFFSETS = (-0.25, 0.0, 0.25)
CONTACT = {"push", "grab", "touch", "hit", "hold", "lean", "sit", "lie"}
KINDS = CONTACT | {"blackout", "fall", "react", "other"}
# Action words that get a strip of their own when spoken (stem -> beat kind). Irregular forms are listed as words.
STEMS = {"push": "push", "shove": "push", "pull": "grab", "grab": "grab", "grip": "grab", "hold": "hold", "lift": "grab",
         "catch": "grab", "touch": "touch", "tap": "touch", "hit": "hit", "punch": "hit", "kick": "hit", "slap": "hit",
         "smash": "hit", "slam": "hit", "sit": "sit", "lie": "lie", "lay": "lie", "lean": "lean", "fall": "fall",
         "drop": "fall", "slip": "fall", "slide": "fall", "trip": "fall", "collapse": "fall", "crash": "fall", "sink": "fall",
         "jump": "other", "run": "other", "walk": "other", "climb": "other", "stand": "other", "wake": "other",
         "throw": "other", "wave": "other", "open": "other", "close": "other", "shut": "other", "break": "other",
         "snap": "other", "crack": "other", "shatter": "other", "burst": "other", "explode": "other", "spill": "other",
         "pour": "other", "melt": "other", "freeze": "other", "burn": "other", "float": "other", "fly": "other",
         "swim": "other", "roll": "other", "spin": "other", "shake": "other", "tear": "other", "rip": "other",
         "bend": "other", "scream": "react", "cry": "react", "laugh": "react", "gasp": "react", "faint": "blackout"}
IRREGULAR = {"fell": "fall", "sat": "sit", "lying": "lie", "laid": "lie", "stood": "other", "ran": "other", "woke": "other",
             "threw": "other", "broke": "other", "froze": "other", "flew": "other", "swam": "other", "tore": "other",
             "sank": "fall", "slid": "fall", "caught": "grab", "held": "hold", "stuck": "other", "bent": "other"}
EMOTION = re.compile(r"\b(scream|cry|cries|crying|laugh|smile|afraid|scared|panic|shock|pain|hurt|worried|gasp|terrified|horror|happy|sad|angry|wince)", re.I)
BLACKOUT = re.compile(r"\b(?:goes|go|went|going|turns?|fades?)\s+(?:to\s+)?black\b|\bblacks?\s+out\b|\bblackout\b|\bpass(?:es|ed)?\s+out\b|\bfaint", re.I)


def norm(w):
    return re.sub(r"[^a-z']", "", str(w).lower()).strip("'")


def action_kind(word):
    w = norm(word)
    if w in IRREGULAR:
        return IRREGULAR[w]
    for stem, kind in STEMS.items():
        forms = {stem, stem + "s", stem + "es", stem + "ed", stem + "d", stem + "ing", stem + stem[-1] + "ing", stem + stem[-1] + "ed"}
        if stem.endswith("e"):
            forms.add(stem[:-1] + "ing")
        if w in forms:
            return kind
    return None


def sentence_at(timing, t):
    for s in timing.get("sentences", []):
        if s["start"] - 0.25 <= t <= s["end"] + 0.25:
            return s["text"]
    return ""


def check_beats(timing, raw):
    """The builder's beats, each checked against the spoken words. -> (valid beats, problems)."""
    words = timing.get("words", [])
    dur = float(timing.get("duration", 0))
    ok, bad = [], []
    items = raw.get("beats") if isinstance(raw, dict) else raw
    for i, b in enumerate(items if isinstance(items, list) else []):
        if not isinstance(b, dict):
            bad.append(f"beat {i + 1}: not an object")
            continue
        kind, word = str(b.get("kind", "")).lower(), norm(b.get("word", ""))
        try:
            t = float(b.get("time"))
        except (TypeError, ValueError):
            bad.append(f"beat {i + 1}: no time")
            continue
        if kind not in KINDS:
            bad.append(f"beat {i + 1}: unknown kind {kind!r}")
            continue
        if not 0 <= t <= dur + 1.0:
            bad.append(f"beat {i + 1}: time {t} is outside the video")
            continue
        spoken = [w for w in words if word and norm(w["text"]) == word and w["start"] - 0.5 <= t <= w["end"] + 1.5]
        if not spoken:
            bad.append(f"beat {i + 1} ({kind} at {t:.2f} s): the word {b.get('word')!r} is not spoken between 1.5 s before and 0.5 s after it")
            continue
        if kind in CONTACT and not b.get("target"):
            bad.append(f"beat {i + 1} ({kind} at {t:.2f} s): no target object")
            continue
        ok.append({"t": round(t, 3), "kind": kind, "word": b.get("word"), "actor": b.get("actor"), "bone": b.get("bone"),
                   "target": b.get("target"), "source": "beats.json"})
    return ok, bad


def auto_beats(timing):
    """Beats from the spoken words alone: every action word, and the word that says the screen goes black."""
    out = []
    for w in timing.get("words", []):
        kind = action_kind(w["text"])
        if kind:
            out.append({"t": round((w["start"] + w["end"]) / 2, 3), "kind": kind, "word": w["text"], "source": "timing.json"})
    for s in timing.get("sentences", []):
        if BLACKOUT.search(s["text"]):
            ws = [w for w in timing.get("words", []) if s["start"] - 0.1 <= w["start"] <= s["end"] + 0.1]
            hit = next((w for w in ws if norm(w["text"]) in ("black", "blackout", "out") or norm(w["text"]).startswith("faint")), ws[-1] if ws else None)
            t = hit["start"] if hit else s["start"]
            out.append({"t": round(t, 3), "kind": "blackout", "word": hit["text"] if hit else "", "source": "timing.json",
                        "window": [round(max(0.0, t - 0.3), 3), round(s["end"] + 1.5, 3)]})
    return out


def merge_beats(builder, auto, duration, cap):
    """Builder beats first; an auto beat closer than `gap` to a kept one is dropped. Blackouts are always kept."""
    gap = max(0.6, duration / max(cap, 1))
    kept = []
    for b in sorted(builder, key=lambda b: b["t"]) + sorted(auto, key=lambda b: (b["kind"] != "blackout", b["t"])):
        if b["kind"] == "blackout" or all(abs(b["t"] - k["t"]) >= gap for k in kept):
            kept.append(b)
    return sorted(kept, key=lambda b: b["t"])


def parse_seconds(text):
    """"18.2 to 19.7" / "9" / "0:11-0:12" -> (a, b) in seconds, or None."""
    s = str(text)
    nums = [int(m) * 60 + float(sec) for m, sec in re.findall(r"(\d+):(\d+(?:\.\d+)?)", s)]
    if not nums:
        nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", s)]
    if not nums:
        return None
    return min(nums[:2]), max(nums[:2])


def strip_plan(duration, beats, recheck=(), end=None):
    """Every strip the reviewer gets, in order: the opening, one per beat, the re-checks, the loop pair.
    Each: {"name", "label", "times": [...], "peak", "beat"}. Times are clamped into the video."""
    end = duration if end is None else end
    last = max(0.0, round(end - 1.0 / FPS, 3))
    clamp = lambda t: round(min(max(t, 0.0), last), 3)
    out = [{"name": "s00_opening", "label": "opening: 0, 0.5 and 1 s", "times": [0.0, 0.5, 1.0], "peak": 0.0, "beat": None}]
    for i, b in enumerate(beats, 1):
        out.append({"name": f"s{i:02d}_{b['t']:06.2f}s", "label": f"{b['kind']} on '{b.get('word', '')}' ({b['source']})",
                    "times": [clamp(b["t"] + d) for d in STRIP_OFFSETS], "peak": clamp(b["t"]), "beat": b})
    for j, f in enumerate(recheck, 1):
        span = parse_seconds(f.get("second", ""))
        if not span:
            continue
        a, b = span
        times = [clamp(a + d) for d in STRIP_OFFSETS] if b - a < 0.5 else [clamp(a), clamp((a + b) / 2), clamp(b)]
        out.append({"name": f"r{j:02d}_{a:06.2f}s", "label": f"re-check of fix {j} at {f.get('second')}: {str(f.get('problem', ''))[:160]}",
                    "times": times, "peak": times[1], "beat": None, "recheck": True})
    out.append({"name": "s99_loop", "label": "loop: last frame, then the first frame", "times": [last, 0.0], "peak": last, "beat": None})
    return out


def gate_strips(worst, end):
    """A strip at the worst frame of each Gate A fail, so the reviewer can see what was measured."""
    last = max(0.0, round(end - 1.0 / FPS, 3))
    out = []
    for i, w in enumerate(worst, 1):
        times = [round(min(max(w["t"] + d, 0.0), last), 3) for d in STRIP_OFFSETS]
        size = f"{w['size']} m" if w["unit"].endswith("_m") else f"{w['size']} of 9 rays"
        out.append({"name": f"g{i:02d}_{w['t']:06.2f}s", "label": f"Gate A {w['check']} fail: {w['what']} ({size})",
                    "times": times, "peak": times[1], "beat": None})
    return out


def frame_of(t):
    return int(round(t * FPS))


def runs(fails, key):
    """Group failing sample frames into time ranges per (actor, other)."""
    out = {}
    for x in fails:
        out.setdefault(tuple(x.get(k) for k in key), []).append(x)
    rows = []
    for k, xs in out.items():
        xs.sort(key=lambda x: x["frame"])
        cur = [xs[0]]
        for x in xs[1:]:
            if x["frame"] - cur[-1]["frame"] > 11:  # samples are 10 frames apart: a gap means a new range
                rows.append((k, cur[0]["t"], cur[-1]["t"], cur))
                cur = []
            cur.append(x)
        rows.append((k, cur[0]["t"], cur[-1]["t"], cur))
    return sorted(rows, key=lambda r: r[1])


def extract(video, frames, out_dir):
    """Frames by index from the encoded video, in one ffmpeg run. -> {frame: path}."""
    os.makedirs(out_dir, exist_ok=True)
    frames = sorted(set(frames))
    expr = "+".join(f"eq(n\\,{f})" for f in frames)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-vf", f"select='{expr}'", "-fps_mode", "passthrough", "-q:v", "3",
                    os.path.join(out_dir, "x_%04d.jpg")], check=True, timeout=600)
    got = sorted(f for f in os.listdir(out_dir) if f.startswith("x_"))
    return {f: os.path.join(out_dir, g) for f, g in zip(frames, got)}


def video_length(video):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video], capture_output=True, text=True, timeout=60)
    return float(r.stdout.strip())


def luminance(path):
    from PIL import Image, ImageStat
    return ImageStat.Stat(Image.open(path).convert("L")).mean[0] / 255.0


def blackout_check(beats, frame_path):
    """Each blackout beat: the longest stretch under 5% mean brightness inside its window must last 0.3 s."""
    res = []
    for b in beats:
        if b["kind"] != "blackout":
            continue
        a, z = b.get("window") or [b["t"] - 0.3, b["t"] + 2.5]
        samples = [(f, luminance(frame_path[f])) for f in range(frame_of(a), frame_of(z) + 1, 3) if f in frame_path]
        best = cur = 0
        for _, lum in samples:
            cur = cur + 1 if lum < 0.05 else 0
            best = max(best, cur)
        res.append({"t": b["t"], "word": b.get("word"), "window": [a, z], "darkest": round(min((l for _, l in samples), default=1.0), 3),
                    "dark_seconds": round(best * 0.1, 2), "pass": best * 0.1 >= 0.3 - 1e-6, "samples": len(samples)})
    return res


def compose(strip, frame_path, heads, sentence, out_dir):
    """One horizontal strip image (and its face tiles). -> (strip path, [face tile paths])."""
    from PIL import Image, ImageDraw, ImageFont
    font, small = ImageFont.load_default(size=24), ImageFont.load_default(size=20)
    ims = [Image.open(frame_path[frame_of(t)]).convert("RGB") for t in strip["times"]]
    w = 360
    h = round(w * ims[0].height / ims[0].width)
    head_h = 70
    sheet = Image.new("RGB", (len(ims) * w + (len(ims) - 1) * 8, h + head_h), (20, 20, 20))
    d = ImageDraw.Draw(sheet)
    d.text((8, 6), f"{strip['peak']:.2f} s  |  {strip['label']}"[:110], fill=(255, 220, 60), font=font)
    d.text((8, 38), f"\"{sentence}\""[:120] if sentence else "(no narration here)", fill=(230, 230, 230), font=small)
    for i, (im, t) in enumerate(zip(ims, strip["times"])):
        x = i * (w + 8)
        sheet.paste(im.resize((w, h)), (x, head_h))
        d.text((x + 6, head_h + 4), f"{t:.2f} s", fill=(255, 255, 0), font=small, stroke_width=2, stroke_fill=(0, 0, 0))
    path = os.path.join(out_dir, f"{strip['name']}.jpg")
    sheet.save(path, quality=88)
    tiles = []
    b = strip.get("beat") or {}
    emotional = b.get("kind") == "react" or bool(EMOTION.search(sentence or ""))
    peak = ims[len(ims) // 2]
    sx = peak.width / 1080.0
    for hd in heads:
        if not hd["in_view"] or abs(hd["t"] - strip["peak"]) > 0.02 or not (hd["size"] >= 0.06 * 1920 or emotional):
            continue
        side = max(3 * hd["size"], 220) * sx
        cx, cy = hd["x"] * sx, hd["y"] * sx
        box = [int(cx - side / 2), int(cy - side / 2), int(cx + side / 2), int(cy + side / 2)]
        tile = peak.crop(box).resize((512, 512))
        tp = os.path.join(out_dir, f"{strip['name']}_face_{hd['actor']}.jpg")
        tile.save(tp, quality=90)
        tiles.append(tp)
    return path, tiles


def build_script(job):
    p = os.path.join(job, "src", "build_and_render.py")
    if os.path.isfile(p):
        return p
    src = os.path.join(job, "src")
    for f in sorted(os.listdir(src)) if os.path.isdir(src) else []:
        if f.endswith(".py"):
            text = open(os.path.join(src, f), encoding="utf-8", errors="replace").read()
            if "def pose(" in text and "import bpy" in text:
                return os.path.join(src, f)
    return None


def run_gate_a(req, out_dir):
    path = os.path.join(out_dir, "request.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(req, fh, indent=1)
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "gate_scene.py")
    r = subprocess.run([BLENDER, "-b", "--factory-startup", "-P", here, "--", path], capture_output=True, text=True,
                       encoding="utf-8", errors="replace", timeout=40 * 60)
    with open(os.path.join(out_dir, "gate_a.log"), "w", encoding="utf-8") as fh:
        fh.write(r.stdout[-200000:] + "\n--- stderr ---\n" + r.stderr[-50000:])
    if r.returncode != 0 or not os.path.isfile(req["out"]):
        tail = [l for l in (r.stdout + r.stderr).splitlines() if l.strip()][-3:]
        raise RuntimeError(f"Blender exited {r.returncode}: {' | '.join(tail)[:400]}")
    return json.load(open(req["out"], encoding="utf-8"))


def describe(gate_a, blackouts, beat_problems, need_beats):
    """Gate A as lines for the reviewer: every check, PASS or FAIL with times and numbers."""
    L = []
    if gate_a is None:
        L.append("- scene checks: NOT RUN (see errors in gates.json); judge bodies and contact from the strips alone")
    else:
        c = gate_a["checks"]
        ob = c["camera_obstruction"]
        L.append(f"- camera_obstruction: {'PASS' if ob['pass'] else 'FAIL'}" + "".join(
            f"\n  - {a:.2f} to {z:.2f} s: {max(x['rays_blocked'] for x in xs)} of 9 lens rays hit {', '.join(sorted({o for x in xs for o in x['objects']}))} closer than {ob['limit_m']} m"
            for _k, a, z, xs in runs(ob["fails"], ())))
        ov = c["overlap"]
        L.append(f"- overlap (a body inside a solid thing or another body): {'PASS' if ov['pass'] else 'FAIL'}" + "".join(
            f"\n  - {a:.2f} to {z:.2f} s: {k[0]} is inside {k[1]} by up to {max(x['depth_m'] for x in xs)} m (limit {ov['limit_m']} m)"
            for k, a, z, xs in runs(ov["fails"], ("actor", "with"))))
        fl = c["floor"]
        L.append(f"- floor (a body under the floor): {'PASS' if fl['pass'] else 'FAIL'}" + "".join(
            f"\n  - {a:.2f} to {z:.2f} s: {k[0]} goes up to {max(x['below_m'] for x in xs)} m under {k[1]} (limit {fl['limit_m']} m)"
            for k, a, z, xs in runs(fl["fails"], ("actor", "floor"))))
        ct = c["contact"]
        L.append(f"- contact at physical beats: {'PASS' if ct['pass'] else 'FAIL'}" + (" (no physical beats in beats.json)" if not ct.get("checked") else "") + "".join(
            f"\n  - {x['t']:.2f} s {x['kind']} on '{x.get('word')}': " + (x["why"] if "why" in x else f"{x['actor']} {x['bone']} is {x['distance_m']} m from {x['target']} (limit {ct['limit_m']} m)")
            for x in ct["fails"]))
    L.append("- blackout (\"goes black\" means under 5% brightness for 0.3 s): " + ("no blackout line" if not blackouts else
             ("PASS" if all(b["pass"] for b in blackouts) else "FAIL") + "".join(
                 f"\n  - {b['t']:.2f} s on '{b['word']}': darkest frame {round(b['darkest'] * 100)}% brightness, under 5% for {b['dark_seconds']} s"
                 for b in blackouts if not b["pass"])))
    L.append("- beats.json: " + ("PASS" if not beat_problems and not need_beats else "FAIL") + "".join(f"\n  - {p}" for p in beat_problems)
             + ("\n  - missing, but the narration has physical actions: their contact was not checked" if need_beats else ""))
    return "\n".join(L)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("job")
    ap.add_argument("--round", type=int, default=1)
    ap.add_argument("--mode", choices=("preview", "final"))
    ap.add_argument("--out")
    a = ap.parse_args(argv)
    job = os.path.abspath(a.job)
    out = os.path.abspath(a.out or os.path.join(job, "gates"))
    strips_dir = os.path.join(out, "strips")
    os.makedirs(strips_dir, exist_ok=True)
    for f in os.listdir(strips_dir):  # nothing from an earlier round may be read as this round's
        os.remove(os.path.join(strips_dir, f))
    for f in ("REVIEW-INPUT.md", "gates.json", "gate_a.json"):
        if os.path.isfile(os.path.join(out, f)):
            os.remove(os.path.join(out, f))
    video = os.path.join(job, "final.mp4")
    mode = a.mode or ("final" if os.path.isfile(video) and os.path.getsize(video) > 0 else "preview")
    errors = []
    timing = json.load(open(os.path.join(job, "voice", "timing.json"), encoding="utf-8"))
    duration = float(timing["duration"])
    end = video_length(video) if mode == "final" else duration + 0.5
    raw = None
    if os.path.isfile(os.path.join(job, "beats.json")):
        try:
            raw = json.load(open(os.path.join(job, "beats.json"), encoding="utf-8"))
        except ValueError as e:
            errors.append(f"beats.json is not valid JSON: {e}")
    builder, beat_problems = check_beats(timing, raw) if raw is not None else ([], [])
    autos = auto_beats(timing)
    need_beats = raw is None and any(b["kind"] in CONTACT for b in autos)
    cap = 14 if duration <= 40 else 24
    beats = merge_beats(builder, autos, duration, cap)
    recheck = []
    if os.path.isfile(os.path.join(out, "recheck.json")):
        recheck = json.load(open(os.path.join(out, "recheck.json"), encoding="utf-8"))
    plan = strip_plan(duration, beats, recheck, end)
    times = sorted({t for s in plan for t in s["times"]})
    dark = sorted({f / FPS for b in beats if b["kind"] == "blackout" for f in range(frame_of(b["window"][0]), frame_of(min(b["window"][1], end)) + 1, 3)})

    gate_a = None
    script = build_script(job)
    req = {"script": script, "out": os.path.join(out, "gate_a.json"), "tmp": os.path.join(out, "tmp"), "duration": end, "every": 10,
           "beats": [b for b in builder], "head_times": sorted({s["peak"] for s in plan}),
           "render": {"dir": os.path.join(out, "preview"), "times": times + dark, "scale": 50, "samples": 4} if mode == "preview" else None}
    if script:
        try:
            gate_a = run_gate_a(req, out)
        except Exception as e:  # noqa: BLE001 - reported to the reviewer and to the job
            errors.append(f"Gate A: {e}")
    else:
        errors.append("Gate A: no build script with pose(t) in src/")

    if gate_a and gate_a.get("worst"):
        plan[-1:-1] = gate_strips(gate_a["worst"], end)
        times = sorted({t for s in plan for t in s["times"]})
    frame_path = {}
    try:
        if mode == "final":
            frame_path = extract(video, [frame_of(t) for t in times + dark], os.path.join(out, "final"))
        elif gate_a:
            pv = req["render"]["dir"]
            frame_path = {f: os.path.join(pv, f"f_{f:04d}.jpg") for f in gate_a["rendered"]}
    except Exception as e:  # noqa: BLE001
        errors.append(f"frames: {e}")
    blackouts = blackout_check(beats, frame_path) if frame_path else []
    heads = gate_a["heads"] if gate_a else []

    listed = []
    for s in plan:
        if not all(frame_of(t) in frame_path for t in s["times"]):
            errors.append(f"strip {s['name']}: frames missing")
            continue
        sentence = sentence_at(timing, s["peak"]) if s["name"] != "s99_loop" else ""
        path, tiles = compose(s, frame_path, heads, sentence, strips_dir)
        listed.append({**{k: s[k] for k in ("name", "label", "times", "peak")}, "file": path, "faces": tiles, "line": sentence})

    rel = lambda p: os.path.relpath(p, job).replace("\\", "/")
    lines = [f"# Review input, round {a.round} ({mode})", "",
             "Made by the pipeline from the scene and the frames, not by the builder.",
             "Preview frames are fast renders without captions, counter or sound; judge bodies, contact and action there, not the look."
             if mode == "preview" else "Frames are from final.mp4, as a viewer sees them.", "",
             "## Gate A: measured checks (a FAIL is a measured fact; say in your review whether the strips show it)",
             describe(gate_a, blackouts, beat_problems, need_beats), "",
             "## Strips: read every image, in this order", ""]
    for i, s in enumerate(listed, 1):
        lines.append(f"{i}. {rel(s['file'])}: {' / '.join(f'{t:.2f}' for t in s['times'])} s. {s['label']}." + (f" Line: \"{s['line']}\"" if s["line"] else ""))
        lines += [f"   - face tile: {rel(t)}" for t in s["faces"]]
    if errors:
        lines += ["", "## Gate errors", *[f"- {e}" for e in errors]]
    with open(os.path.join(out, "REVIEW-INPUT.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    summary = {"round": a.round, "mode": mode, "errors": errors, "beats": beats, "beat_problems": beat_problems, "need_beats": need_beats,
               "blackout": blackouts, "gate_a": {k: v["pass"] for k, v in gate_a["checks"].items()} if gate_a else None,
               "strips": [{k: s[k] for k in ("name", "times", "file", "faces")} for s in listed]}
    with open(os.path.join(out, "gates.json"), "w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=1)
    print(json.dumps({"mode": mode, "strips": len(listed), "gate_a": summary["gate_a"], "blackout_pass": [b["pass"] for b in blackouts], "errors": errors}))
    return 0 if listed else 2


if __name__ == "__main__":
    sys.exit(main())
