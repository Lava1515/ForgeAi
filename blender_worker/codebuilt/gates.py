"""The two review gates of a forge-short job, run by the pipeline (jobs.js) before each review round, never by the AI.

    python gates.py <job dir> --round N [--mode preview|final] [--out <dir>]

Gate A, deterministic checks on the scene (gate_scene.py inside Blender, no render): camera obstruction, bodies inside
props or each other, bodies under their floor, skin-to-target contact at each physical beat; plus here, from frames: a
"goes black" beat must be under 5% brightness for at least 0.3 s.
Gate B input, for a blind reviewer: beat-anchored strips of three frames (peak - 0.25 s, peak, peak + 0.25 s) labelled
with the time and the narration line only, a strip at the worst frame of each Gate A fail, a 512x512 face tile on
close-ups and emotional lines, the opening, the loop pair, and (round 2 on) a re-check strip for every fixed second.
No builder text reaches the reviewer: labels come from the narration, names are neutral (S01, G01, R01, person 1).

Beats: every action word spoken in voice/timing.json is one beat (each occurrence on its own). <job>/beats.json, written
by the builder, says what each physical one touches:
  {"beats": [{"word": "pushes", "time": 12.4, "kind": "push", "actor": "you", "bone": "hand_r", "target": "door"}]}
  word + time: the spoken word, and the second the action peaks (0.5 s before to 1.5 s after the word is spoken).
  kind: push grab touch hit kick hold lean sit lie (measured: actor, bone and target are required), blackout fall react other.
  bone: hand_l hand_r foot_l foot_r pelvis head or a rig bone. target: the exact object name (an empty means the meshes
  under it). Optional "point" (an exact empty name) or "vertex_group" (on the target) when the whole object is ambiguous.
  Every spoken contact word (push, grab, sit, lie ...) needs a beat; kind "other" says the word touches nothing.
Writes <out> (default <job>/gates/r<N>, emptied first except recheck.json): gate_a.json, gates.json (summary for the
dashboard), strips/*.jpg and REVIEW-INPUT.md (the reviewer's input).
claude-max · claude-opus-5-5 · 2026-12-12.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys

BLENDER = os.environ.get("FORGE_BLENDER", "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe")
FPS = 30
STRIP_OFFSETS = (-0.25, 0.0, 0.25)
CONTACT = {"push", "grab", "touch", "hit", "kick", "hold", "lean", "sit", "lie"}
KINDS = CONTACT | {"blackout", "fall", "react", "other"}
# Action words that get a strip of their own when spoken (stem -> beat kind). Irregular forms are listed as words.
STEMS = {"push": "push", "shove": "push", "pull": "grab", "grab": "grab", "grip": "grab", "hold": "hold", "lift": "grab",
         "catch": "grab", "touch": "touch", "tap": "touch", "hit": "hit", "punch": "hit", "kick": "kick", "slap": "hit",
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
CHECK_WORDS = {"camera_obstruction": "something covers the lens", "overlap": "a body inside a solid thing or another body",
               "floor": "a body under the floor it stands on", "contact": "a touch that does not touch"}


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


def sentence_of(timing, t):
    """The sentence spoken at t; between sentences, the one within 0.25 s (the one that really holds t wins)."""
    near = [s for s in timing.get("sentences", []) if s["start"] - 0.25 <= t <= s["end"] + 0.25]
    return next((s for s in near if s["start"] <= t <= s["end"]), near[0] if near else None)


def blackout_window(b, timing, end):
    """The one window a blackout is sampled and scored in: from just before its cue to 1.5 s after its sentence."""
    s = sentence_of(timing, b["t"])
    z = (s["end"] + 1.5) if s else b["t"] + 2.5
    return [round(max(0.0, b["t"] - 0.3), 3), round(min(max(z, b["t"] + 0.5), end), 3)]


def window_frames(b, timing, end, rate):
    """The frames a blackout is sampled on (10 a second), never past the last frame of the clip."""
    a, z = blackout_window(b, timing, end)
    last = max(0, int(round(end * rate)) - 1)
    return sorted({min(last, i) for i in range(int(round(a * rate)), int(round(z * rate)) + 1, max(1, round(rate / 10)))})


def word_at(words, word, t):
    """Index of the spoken word a beat belongs to, or None."""
    for i, w in enumerate(words):
        if word and norm(w["text"]) == word and w["start"] - 0.5 <= t <= w["end"] + 1.5:
            return i
    return None


def load_beats(job):
    """-> (list of beat dicts or None when there is no file, problems)."""
    path = os.path.join(job, "beats.json")
    if not os.path.isfile(path):
        return None, []
    try:
        raw = json.load(open(path, encoding="utf-8"))
    except ValueError:
        return [], ["beats.json is not valid JSON: no beat was read"]
    if not isinstance(raw, dict) or not isinstance(raw.get("beats"), list):
        return [], ['beats.json must be {"beats": [...]}: no beat was read']
    return raw["beats"], []


def check_beats(timing, items):
    """The builder's beats, each checked against the spoken words. -> (valid beats with their word index, problems)."""
    words = timing.get("words") or []
    dur = float(timing.get("duration", 0))
    ok, bad = [], []
    for i, b in enumerate(items or [], 1):
        if not isinstance(b, dict):
            bad.append(f"beat {i}: not an object")
            continue
        kind = str(b.get("kind", "")).lower()
        try:
            t = float(b.get("time"))
        except (TypeError, ValueError):
            bad.append(f"beat {i}: no time")
            continue
        if kind not in KINDS:
            bad.append(f"beat {i} at {t:.2f} s: unknown kind")
            continue
        if not 0 <= t <= dur + 1.0:
            bad.append(f"beat {i} at {t:.2f} s: outside the video")
            continue
        wi = word_at(words, norm(b.get("word", "")), t)
        if wi is None:
            bad.append(f"beat {i} at {t:.2f} s: its word is not spoken between 1.5 s before and 0.5 s after it")
            continue
        if kind in CONTACT and not all(isinstance(b.get(x), str) and b.get(x) for x in ("bone", "target")):
            bad.append(f"beat {i} at {t:.2f} s: a {kind} needs a bone and an exact target name")
            continue
        ok.append({"t": round(t, 3), "kind": kind, "wi": wi, "actor": b.get("actor"), "bone": b.get("bone"), "target": b.get("target"),
                   "point": b.get("point"), "vertex_group": b.get("vertex_group"), "source": "builder"})
    return ok, bad


def spoken_beats(timing):
    """One beat per spoken action word (each occurrence), and one per "goes black" cue, keyed by the word's index."""
    words = timing.get("words") or []
    out = {}
    for i, w in enumerate(words):
        kind = action_kind(w["text"])
        if kind:
            out[i] = {"t": round((w["start"] + w["end"]) / 2, 3), "kind": kind, "wi": i, "source": "spoken"}
    for s in timing.get("sentences", []):
        if BLACKOUT.search(s["text"]):
            idx = [i for i, w in enumerate(words) if s["start"] - 0.1 <= w["start"] <= s["end"] + 0.1]
            hit = next((i for i in idx if norm(words[i]["text"]) in ("black", "blackout", "out") or norm(words[i]["text"]).startswith("faint")), idx[-1] if idx else None)
            if hit is not None:
                out[hit] = {"t": round(words[hit]["start"], 3), "kind": "blackout", "wi": hit, "source": "spoken"}
    return out


def plan_beats(timing, builder):
    """-> (strip beats, blackouts, problems).
    Strips: one per spoken word occurrence, at the builder's time for that word when it gave one (several builder beats on one
    word are still one strip; each is measured on its own in Gate A), plus one per other word a builder beat names.
    Blackouts: from the narration alone; no builder beat can switch the brightness check off.
    Problems: spoken contact words with no builder beat at all."""
    spoken = spoken_beats(timing)
    words = timing.get("words") or []
    first = {}
    for b in sorted(builder, key=lambda b: b["t"]):
        first.setdefault(b["wi"], b)
    beats = [{**s, "t": first[wi]["t"]} if wi in first else s for wi, s in spoken.items()] + [b for wi, b in first.items() if wi not in spoken]
    missing = [f"'{words[wi]['text']}' at {words[wi]['start']:.2f} s has no beat in beats.json: its contact was NOT measured"
               for wi, s in spoken.items() if s["kind"] in CONTACT and wi not in first]
    blackouts = [s for s in spoken.values() if s["kind"] == "blackout"]
    return sorted(beats, key=lambda b: b["t"]), blackouts, missing


def parse_seconds(text):
    """"18.2 to 19.7" / "9" / "0:11-0:12" -> (a, b) in seconds, or None."""
    s = str(text)
    nums = [int(m) * 60 + float(sec) for m, sec in re.findall(r"(\d+):(\d+(?:\.\d+)?)", s)]
    if not nums:
        nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", s)]
    if not nums:
        return None
    return min(nums[:2]), max(nums[:2])


FLOW_TIMES = (3.0, 4.5, 6.0, 7.5, 9.0)


def strip_plan(duration, beats, recheck=(), end=None):
    """Every strip the reviewer gets, in order: the opening, one per beat, the flow strips, the re-checks, the loop pair.
    -> (strips, problems). Each strip: {"name", "label", "times", "peak", "beat"}. Times are clamped into the video."""
    end = duration if end is None else end
    last = max(0.0, round(end - 1.0 / FPS, 3))
    clamp = lambda t: round(min(max(t, 0.0), last), 3)
    # The opening is shown with no narration line: the reviewer names what is strange in it from the picture alone (owner, 2026-12-12).
    out = [{"name": "S00", "label": "opening (no line given: say what is strange in it)", "times": [0.0, 0.5, 1.0], "peak": 0.0, "beat": None}]
    for i, b in enumerate(beats, 1):
        out.append({"name": f"S{i:02d}", "label": "spoken action", "times": [clamp(b["t"] + d) for d in STRIP_OFFSETS], "peak": clamp(b["t"]), "beat": b})
    # Flow strips through the seconds viewers leave in: what is new against the strip before, and is what the voice names in the picture.
    for i, t in enumerate((x for x in FLOW_TIMES if x < last), 1):
        out.append({"name": f"W{i:02d}", "label": "flow: what is new since the strip before", "times": [clamp(t + d) for d in STRIP_OFFSETS], "peak": clamp(t), "beat": None})
    problems = []
    for j, f in enumerate(recheck, 1):
        span = parse_seconds(f.get("second", "")) if isinstance(f, dict) else None
        if not span:
            problems.append(f"re-check of fix {j} is NOT POSSIBLE: its second {str(f.get('second') if isinstance(f, dict) else f)[:40]!r} names no time")
            continue
        a, b = span
        times = [clamp(a + d) for d in STRIP_OFFSETS] if b - a < 0.5 else [clamp(a), clamp((a + b) / 2), clamp(b)]
        out.append({"name": f"R{j:02d}", "label": f"re-check of fix {j}: {str(f.get('problem', ''))[:160]}", "times": times, "peak": times[1], "beat": None})
    out.append({"name": "L99", "label": "loop: the last frame, then the first", "times": [last, 0.0], "peak": last, "beat": None})
    return out, problems


def gate_strips(worst, end):
    """A strip at the worst frame of each Gate A fail, so the reviewer can see what was measured (no object names)."""
    last = max(0.0, round(end - 1.0 / FPS, 3))
    out = []
    for i, w in enumerate(worst, 1):
        times = [round(min(max(w["t"] + d, 0.0), last), 3) for d in STRIP_OFFSETS]
        size = f"{w['size']} m" if str(w["unit"]).endswith("_m") else f"{w['size']} of 9 rays"
        out.append({"name": f"G{i:02d}", "label": f"measured: {CHECK_WORDS[w['check']]} ({size})", "times": times, "peak": times[1], "beat": None})
    return out


def runs(fails):
    """Failing sample frames grouped into time ranges per (person, other thing): [(start, end, worst)]."""
    groups = {}
    for x in fails:
        groups.setdefault((x.get("actor"), x.get("with") or x.get("floor")), []).append(x)
    rows = []
    for xs in groups.values():
        xs.sort(key=lambda x: x["frame"])
        cur = [xs[0]]
        for x in xs[1:]:
            if x["frame"] - cur[-1]["frame"] > 11:  # samples are 10 frames apart: a gap means a new range
                rows.append(cur)
                cur = []
            cur.append(x)
        rows.append(cur)
    return sorted(rows, key=lambda r: r[0]["t"])


def probe(video):
    """(frame rate, frame count) of the video stream."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=r_frame_rate,nb_read_packets",
                        "-of", "json", video], capture_output=True, text=True, timeout=120, check=True)
    s = json.loads(r.stdout)["streams"][0]
    num, den = s["r_frame_rate"].split("/")
    return float(num) / float(den), int(s["nb_read_packets"])


def extract(video, frames, out_dir):
    """Frames by index from the encoded video, in one ffmpeg run, into a fresh folder. -> {frame: path}. Checked: one file per frame."""
    if os.path.isdir(out_dir):
        shutil.rmtree(out_dir)
    os.makedirs(out_dir)
    frames = sorted(set(frames))
    expr = "+".join(f"eq(n\\,{f})" for f in frames)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-vf", f"select='{expr}'", "-fps_mode", "passthrough", "-q:v", "3",
                    os.path.join(out_dir, "x_%04d.jpg")], check=True, timeout=600)
    got = sorted(f for f in os.listdir(out_dir) if f.startswith("x_"))
    if len(got) != len(frames):
        raise RuntimeError(f"ffmpeg gave {len(got)} frames for {len(frames)} asked")
    return {f: os.path.join(out_dir, g) for f, g in zip(frames, got)}


def luminance(path):
    from PIL import Image, ImageStat
    return ImageStat.Stat(Image.open(path).convert("L")).mean[0] / 255.0


def blackout_check(beats, frame_path, timing, end, rate):
    """Each blackout beat: the longest stretch under 5% mean brightness inside its window must last 0.3 s."""
    res = []
    step = max(1, round(rate / 10))
    for b in beats:
        if b["kind"] != "blackout":
            continue
        a, z = blackout_window(b, timing, end)
        idx = window_frames(b, timing, end, rate)
        samples = [luminance(frame_path[f]) for f in idx if f in frame_path]
        if len(samples) < len(idx):
            res.append({"t": b["t"], "status": "not_run", "why_not": "frames missing"})
            continue
        best = cur = 0
        for lum in samples:
            cur = cur + 1 if lum < 0.05 else 0
            best = max(best, cur)
        secs = round(best * step / rate, 2)
        res.append({"t": b["t"], "window": [a, z], "darkest": round(min(samples, default=1.0), 3), "dark_seconds": secs,
                    "status": "pass" if secs >= 0.3 - 1e-6 else "fail"})
    return res


def compose(strip, frame_path, fof, heads, sentence, out_dir):
    """One horizontal strip image (and its face tiles). -> (strip path, [face tile paths])."""
    from PIL import Image, ImageDraw, ImageFont
    font, small = ImageFont.load_default(size=24), ImageFont.load_default(size=20)
    ims = [Image.open(frame_path[fof(t)]).convert("RGB") for t in strip["times"]]
    w = 360
    h = round(w * ims[0].height / ims[0].width)
    head_h = 70
    sheet = Image.new("RGB", (len(ims) * w + (len(ims) - 1) * 8, h + head_h), (20, 20, 20))
    d = ImageDraw.Draw(sheet)
    d.text((8, 6), f"{strip['name']}  |  {strip['peak']:.2f} s  |  {strip['label']}"[:110], fill=(255, 220, 60), font=font)
    d.text((8, 38), f"\"{sentence}\""[:120] if sentence else "(no narration here)", fill=(230, 230, 230), font=small)
    for i, (im, t) in enumerate(zip(ims, strip["times"])):
        x = i * (w + 8)
        sheet.paste(im.resize((w, h)), (x, head_h))
        d.text((x + 6, head_h + 4), f"{t:.2f} s", fill=(255, 255, 0), font=small, stroke_width=2, stroke_fill=(0, 0, 0))
    path = os.path.join(out_dir, f"{strip['name']}.jpg")
    sheet.save(path, quality=88)
    tiles = []
    emotional = (strip.get("beat") or {}).get("kind") == "react" or bool(EMOTION.search(sentence or ""))
    peak = ims[len(ims) // 2]
    sx = peak.width / 1080.0
    for hd in heads:
        if not hd["in_view"] or abs(hd["t"] - strip["peak"]) > 0.02 or not (hd["size"] >= 0.06 * 1920 or emotional):
            continue
        if hd["size"] > 1920:  # taller than the frame: no face to judge, and the crop would be huge (fs-1213-you-woke-up-and-your-skin-2: 43,225,186 px ended review round 3)
            continue
        side = max(3 * hd["size"], 220) * sx
        cx, cy = hd["x"] * sx, hd["y"] * sx
        tile = peak.crop([int(cx - side / 2), int(cy - side / 2), int(cx + side / 2), int(cy + side / 2)]).resize((512, 512))
        tp = os.path.join(out_dir, f"{strip['name']}_face{hd['person']}.jpg")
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


def word(st):
    return {"pass": "PASS", "fail": "FAIL", "not_run": "NOT RUN"}[st]


def describe(gate_a, blackouts, beat_problems):
    """Gate A for the reviewer: every check PASS, FAIL or NOT RUN, with times and sizes, never a builder's name."""
    L = []
    if gate_a is None:
        L.append("- scene checks: NOT RUN (the scene could not be measured); judge bodies and contact from the strips alone")
    else:
        for key in ("camera_obstruction", "overlap", "floor", "contact"):
            c = gate_a["checks"][key]
            line = f"- {CHECK_WORDS[key]}: {word(c['status'])}" + (f" ({c['why_not']})" if c["status"] == "not_run" else "")
            if key == "contact":
                line += "".join(f"\n  - {x['t']:.2f} s: the skin is {x['distance_m']} m from what it should touch (limit {c['limit_m']} m)" for x in c["fails"])
            elif key == "camera_obstruction":
                line += "".join(f"\n  - {r[0]['t']:.2f} to {r[-1]['t']:.2f} s: {max(x['rays_blocked'] for x in r)} of 9 lens rays blocked closer than {c['limit_m']} m" for r in runs(c["fails"]))
            else:
                v = "depth_m" if key == "overlap" else "below_m"
                line += "".join(f"\n  - {r[0]['t']:.2f} to {r[-1]['t']:.2f} s: up to {max(x[v] for x in r)} m deep (limit {c['limit_m']} m)" for r in runs(c["fails"]))
            L.append(line)
    if not blackouts:
        L.append("- \"goes black\" (under 5% brightness for 0.3 s): no such line")
    for b in blackouts:
        L.append(f"- \"goes black\" at {b['t']:.2f} s: {word(b['status'])}" + (f" ({b['why_not']})" if b["status"] == "not_run" else
                 f": darkest frame {round(b['darkest'] * 100)}% brightness, under 5% for {b['dark_seconds']} s"))
    L.append("- beats.json (what each spoken touch touches): " + ("PASS" if not beat_problems else "FAIL") + "".join(f"\n  - {p}" for p in beat_problems))
    return "\n".join(L)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("job")
    ap.add_argument("--round", type=int, required=True)
    ap.add_argument("--mode", choices=("preview", "final"))
    ap.add_argument("--out")
    a = ap.parse_args(argv)
    job = os.path.abspath(a.job)
    out = os.path.abspath(a.out or os.path.join(job, "gates", f"r{a.round}"))
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):  # nothing from an earlier attempt may be read as this one's
        p = os.path.join(out, f)
        if f != "recheck.json":
            shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
    # The reviewer reads only this folder (and the narration, plan and title): the input file and the images it lists. The request,
    # the logs, the temp files and the raw frames stay one level up, where the reviewer's fence does not reach.
    strips_dir = os.path.join(out, "review")
    os.makedirs(strips_dir)
    video = os.path.join(job, "final.mp4")
    mode = a.mode or ("final" if os.path.isfile(video) and os.path.getsize(video) > 0 else "preview")
    errors = []
    timing = json.load(open(os.path.join(job, "voice", "timing.json"), encoding="utf-8"))
    duration = float(timing["duration"])
    rate, count = probe(video) if mode == "final" else (FPS, None)
    end = count / rate if count else duration + 0.5
    items, beat_problems = load_beats(job)
    if not timing.get("words"):
        beat_problems.append("timing.json has no word times: no beat could be placed or checked")
    builder, bad = check_beats(timing, items)
    beat_problems += bad
    beats, blackout_beats, missing = plan_beats(timing, builder)
    beat_problems += missing
    recheck = []
    if os.path.isfile(os.path.join(out, "recheck.json")):
        recheck = json.load(open(os.path.join(out, "recheck.json"), encoding="utf-8"))
    plan, recheck_problems = strip_plan(duration, beats, recheck, end)
    dark = [i / rate for b in blackout_beats for i in window_frames(b, timing, end, rate)]

    gate_a = None
    script = build_script(job)
    times = sorted({t for s in plan for t in s["times"]})
    req = {"script": script, "out": os.path.join(out, "gate_a.json"), "tmp": os.path.join(out, "tmp"), "duration": end, "every": 10,
           "beats": [b for b in builder if b["kind"] in CONTACT], "head_times": sorted({s["peak"] for s in plan}),
           "render": {"dir": os.path.join(out, "preview"), "times": times + dark, "scale": 50, "samples": 4} if mode == "preview" else None}
    if script:
        try:
            gate_a = run_gate_a(req, out)
        except Exception as e:  # noqa: BLE001 - kept in gates.json for the dashboard; the reviewer sees only NOT RUN
            errors.append(f"Gate A: {e}")
    else:
        errors.append("Gate A: no build script with pose(t) in src/")
    if gate_a and gate_a.get("worst"):
        plan[-1:-1] = gate_strips(gate_a["worst"], end)
    if mode == "preview" and gate_a:
        rate = gate_a["fps"]
    fof = lambda t: min(int(round(t * rate)), (count - 1) if count else 10 ** 9)

    frame_path = {}
    try:
        if mode == "final":
            frame_path = extract(video, [fof(t) for s in plan for t in s["times"]] + [fof(t) for t in dark], os.path.join(out, "frames"))
        elif gate_a:
            pv = req["render"]["dir"]
            frame_path = {f: os.path.join(pv, f"f_{f:04d}.jpg") for f in gate_a["rendered"] if os.path.isfile(os.path.join(pv, f"f_{f:04d}.jpg"))}
    except Exception as e:  # noqa: BLE001
        errors.append(f"frames: {e}")
    blackouts = blackout_check(blackout_beats, frame_path, timing, end, rate)
    heads = gate_a["heads"] if gate_a else []

    listed, lost = [], 0
    for s in plan:
        if not all(fof(t) in frame_path for t in s["times"]):
            lost += 1
            continue
        sen = sentence_of(timing, s["peak"]) if s["name"] not in ("L99", "S00") else None
        path, tiles = compose(s, frame_path, fof, heads, sen["text"] if sen else "", strips_dir)
        listed.append({**{k: s[k] for k in ("name", "label", "times", "peak")}, "file": path, "faces": tiles, "line": sen["text"] if sen else ""})
    if lost:
        errors.append(f"{lost} strips have no frames")
    if gate_a:
        beat_problems += [f"the {x['kind']} beat at {x['t']:.2f} s could not be measured: {x['why']}" for x in gate_a["checks"]["contact"].get("unmeasured", [])]
    # Complete: the scene was measured (Gate A ran) AND every planned strip is there. In final mode ffmpeg makes every strip even when Blender
    # failed, so the strips alone are not enough: a round without Gate A is a failed gate, tried again by the dashboard.
    complete = gate_a is not None and bool(listed) and not lost and all(os.path.isfile(f) for s in listed for f in [s["file"], *s["faces"]])

    rel = lambda p: os.path.relpath(p, job).replace("\\", "/")
    lines = [f"# Review input, round {a.round} ({mode})", "",
             "Made by the pipeline from the scene and the frames. Nothing here was written by the builder.",
             "Preview frames are fast renders without captions, counter or sound: judge bodies, contact and action, not the look."
             if mode == "preview" else "Frames are from final.mp4, as a viewer sees them.", "",
             "## Gate A: measured checks (a FAIL is a measured fact; say whether a viewer sees it. NOT RUN means nothing was measured: look harder)",
             describe(gate_a, blackouts, beat_problems)]
    if recheck_problems:
        lines += [f"- {p}" for p in recheck_problems]
    lines += ["", "## Strips: read every image, in this order (in your review use the strip names, S01, G01, R01 ...)", ""]
    for s in listed:
        lines.append(f"- {s['name']}: {rel(s['file'])}: {' / '.join(f'{t:.2f}' for t in s['times'])} s, {s['label']}." + (f" Line: \"{s['line']}\"" if s["line"] else ""))
        lines += [f"  - face tile: {rel(t)}" for t in s["faces"]]
    if lost or not gate_a:
        lines += ["", "## The pipeline could not make everything", *([f"- {lost} strips have no frames"] if lost else []),
                  *(["- the scene checks did not run"] if not gate_a else [])]
    with open(os.path.join(strips_dir, "REVIEW-INPUT.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    summary = {"round": a.round, "mode": mode, "complete": complete, "expected": [s["name"] for s in plan], "errors": errors, "beats": beats, "beat_problems": beat_problems, "recheck_problems": recheck_problems,
               "blackout": blackouts, "gate_a": {k: v["status"] for k, v in gate_a["checks"].items()} if gate_a else None,
               "strips": [{k: s[k] for k in ("name", "times", "file", "faces")} for s in listed]}
    with open(os.path.join(out, "gates.json"), "w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=1)
    print(json.dumps({"round": a.round, "mode": mode, "strips": len(listed), "gate_a": summary["gate_a"], "blackout": [b["status"] for b in blackouts], "errors": errors}))
    return 0 if complete else 2  # an incomplete round is a failed gate: the dashboard tries once more, then marks the round unreviewed


if __name__ == "__main__":
    sys.exit(main())
