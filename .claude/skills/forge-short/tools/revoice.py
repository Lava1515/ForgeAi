"""Give a finished short another narrator without building the video again (owner, 2026-12-02).

    python .claude/skills/forge-short/tools/revoice.py output/agent-jobs/<job folder> --voice <voice id>

The picture is not touched. What happens, all inside the job folder:
  1. The first time, the files of the first version are copied to revoice/original/ (voice/, audio/mix.wav,
     audio/report.json, final.mp4). They are never changed after that.
  2. The same sentences are spoken in the new voice (tools/voice.py inside the forgeai-narrative container), into
     revoice/<voice id>/. A take that is already there is used again; --again records a new one.
  3. Every sentence of the new take starts where the same sentence of the first take started, so the pictures, the
     burnt-in words and the subtitles still fit; timing.json keeps its times. A sentence is slowed down by at most
     10% and sped up by at most 12% to match the first take's length. A faster voice then simply ends its sentence
     early (a short pause follows); a slower one may run into the pause before the next sentence, and is sped up
     further only when it would otherwise run into that sentence.
  4. The job's own sound script (src/audio.py) mixes the music and effects again under the new voice. It runs on a
     copy (revoice/<voice id>/stage/), so the job folder is not touched while it works.
  5. The new sound goes onto the picture of the first version; the picture stream is copied, not encoded again.
  6. Only then are the job folder's own files replaced, each in one step, final.mp4 first; if one cannot be replaced
     (the video is open in a player), the ones already replaced are put back and nothing has changed.
Asking for the voice of the first version puts the first files back exactly.

It prints one JSON line at the end: voice, how much each sentence was sped up or slowed down, and a warning when a
sentence had to be sped up by more than 15% (it may sound rushed) or ends more than 0.7 s before its words on screen. It changes nothing in the drafts library:
the dashboard's "Redo the voice" button does that after this tool ends well. It never uploads.
Needs numpy and scipy (host python), ffmpeg, and the voice container. Author: claude-pro · claude-fable-5-2.
"""
import argparse, ast, json, os, re, shutil, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile

FFMPEG = "C:/Users/Lava/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe"
CONTAINER = "forgeai-narrative"
KEEP = ["final.mp4", "voice/voiceover.wav", "voice/timing.json", "voice/request.json", "voice/reference.wav", "audio/mix.wav", "audio/report.json"]
NEED = ["final.mp4", "voice/voiceover.wav", "voice/timing.json", "voice/request.json", "audio/mix.wav", "src/audio.py"]
WARN_RATIO = 0.15
MAX_SLOW, MAX_FAST = 1.10, 1.12   # the most a sentence is stretched or squeezed just to match the first take's length
MIN_GAP = 0.06                    # seconds kept free before the next sentence starts
EARLY_WARN = 0.7                  # seconds a sentence may end before its last burnt-in word without a warning


def say(msg):
    print(msg, flush=True)


def ffmpeg():
    return FFMPEG if os.path.isfile(FFMPEG) else "ffmpeg"


def container_path(folder):
    """The job folder as the voice container sees it: the repo is mounted at /forgeai."""
    parts = folder.as_posix().split("/output/agent-jobs/")
    if len(parts) != 2 or "/" in parts[1].strip("/"):
        sys.exit("the job folder must be a folder directly under output/agent-jobs")
    return "/forgeai/output/agent-jobs/" + parts[1].strip("/")


def tempo(x, rate, factor):
    """x played `factor` times faster (under 1: slower) at the same pitch."""
    if abs(factor - 1.0) < 0.015:
        return x
    steps = []  # one atempo step takes 0.5 to 2: chain them for more
    while factor < 0.5:
        steps.append(0.5); factor /= 0.5
    while factor > 2.0:
        steps.append(2.0); factor /= 2.0
    chain = ",".join(f"atempo={f:.5f}" for f in steps + [factor])
    r = subprocess.run([ffmpeg(), "-v", "error", "-f", "s16le", "-ar", str(rate), "-ac", "1", "-i", "pipe:0", "-af", chain,
                        "-f", "s16le", "-ar", str(rate), "-ac", "1", "pipe:1"], input=x.astype(np.int16).tobytes(), capture_output=True)
    if r.returncode != 0 or not r.stdout:
        sys.exit("ffmpeg could not change the speed of a sentence: " + r.stderr.decode("utf-8", "replace")[:300])
    return np.frombuffer(r.stdout, dtype=np.int16)


def fit(new_wav, new_timing, old_timing, old_len, rate):
    """The new take with every sentence at the first take's start. -> (int16 samples, tempo factor per sentence, seconds each sentence ends early)"""
    out = np.zeros(old_len, dtype=np.float64)
    factors, early = [], []
    fade = int(0.004 * rate)
    olds = old_timing["sentences"]
    for i, (new, old) in enumerate(zip(new_timing["sentences"], olds)):
        seg = new_wav[int(new["start"] * rate):int(new["end"] * rate)]
        natural, first = len(seg) / rate, old["end"] - old["start"]
        if natural < 0.1 or first < 0.1:
            sys.exit("a sentence is shorter than a tenth of a second; the timing file is not usable")
        room = (olds[i + 1]["start"] - MIN_GAP if i + 1 < len(olds) else old_len / rate) - old["start"]
        if natural <= first:
            target = min(first, natural * MAX_SLOW)          # a faster voice: slowed a little at most, then it ends early
        elif natural / first <= MAX_FAST:
            target = first                                   # a little slower: squeezed to the first take's length
        else:
            target = max(first, min(natural / MAX_FAST, room))  # much slower: use the pause that follows, squeeze only to stay inside it
        want = int(round(target * rate))
        factor = len(seg) / want
        y = tempo(seg, rate, factor).astype(np.float64)
        y = y[:want] if len(y) >= want else np.concatenate([y, np.zeros(want - len(y))])
        y[:fade] *= np.linspace(0, 1, fade); y[-fade:] *= np.linspace(1, 0, fade)
        a = int(round(old["start"] * rate))
        y = y[:max(0, old_len - a)]
        out[a:a + len(y)] += y
        factors.append(round(factor, 3)); early.append(round(first - target, 2))
    peak = float(np.abs(out).max()) or 1.0
    out *= 0.89 * 32767 / peak
    return out.astype(np.int16), factors, early


def commit(job, files):
    """Replace files of the job folder, each in one step, final.mp4 first. files: {relative path: path of the new file}.
    If one cannot be replaced, the ones already replaced are put back and the tool ends saying nothing was changed."""
    order = sorted(files, key=lambda rel: rel != "final.mp4")
    before, done, rel = {}, [], ""
    try:
        for rel in order:
            if (job / rel).is_file():
                before[rel] = (job / rel).read_bytes()
        for rel in order:
            tmp = job / (rel + ".revoice.tmp")
            shutil.copyfile(files[rel], tmp)
            os.replace(tmp, job / rel)
            done.append(rel)
    except Exception as e:  # noqa: BLE001 - every failure ends the same way: files back, a plain message
        for d in done:
            if d in before:
                (job / d).write_bytes(before[d])
        for d in order:
            try:
                (job / (d + ".revoice.tmp")).unlink()
            except OSError:
                pass
        sys.exit(f"nothing was changed: could not replace {rel} ({type(e).__name__}: {str(e)[:200]}). If the video is open in a player, close it and try again.")


def voice_in_mix(voice_wav, mix_wav):
    """How well the loudness curve of the voice file is found in the mix (1.0 is perfect), searched over the first 3 s."""
    def env(path):
        r, x = wavfile.read(str(path)); x = x.astype(np.float32)
        if x.ndim > 1:
            x = x.mean(axis=1)
        step = max(1, r // 8000); x = x[::step]
        return np.convolve(np.abs(x), np.ones(80) / 80, "same")[::40], (r / step) / 40
    a, fs = env(voice_wav); b, _ = env(mix_wav)
    a, b = a / (np.linalg.norm(a) + 1e-9), b / (np.linalg.norm(b) + 1e-9)
    best = 0.0
    for k in range(0, int(3 * fs)):
        n = min(len(a), len(b) - k)
        if n > 0:
            best = max(best, float(np.dot(a[:n], b[k:k + n])))
    return best


def sound_scripts(src):
    """src/audio.py and every .py in src/ it imports, directly or through another of them."""
    found, todo = [], [src / "audio.py"]
    while todo:
        f = todo.pop()
        if f in found or not f.is_file():
            continue
        found.append(f)
        try:
            tree = ast.parse(f.read_text(encoding="utf-8", errors="replace"))
        except SyntaxError:
            return sorted(src.glob("*.py"))      # cannot tell what it imports: check them all, as before
        for node in ast.walk(tree):
            names = [n.name for n in node.names] if isinstance(node, ast.Import) else [node.module or ""] if isinstance(node, ast.ImportFrom) else []
            todo += [src / (n.split(".")[0] + ".py") for n in names if n]
    return found


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder"); ap.add_argument("--voice", required=True)
    ap.add_argument("--again", action="store_true", help="record a new take even when one is there")
    ap.add_argument("--seed", type=int, default=None)
    a = ap.parse_args()
    if not re.fullmatch(r"[a-z0-9-]{1,40}", a.voice) or a.voice == "original":
        sys.exit("--voice must be a voice folder name")
    job = Path(a.folder).resolve()
    missing = [n for n in NEED if not (job / n).is_file()]
    if missing:
        sys.exit(f"this job folder cannot get a new voice, missing: {missing}")
    orig = job / "revoice" / "original"
    if not orig.is_dir():
        tmp = job / "revoice" / "original.tmp"
        if tmp.exists():
            shutil.rmtree(tmp)
        for rel in KEEP:
            if (job / rel).is_file():
                (tmp / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(job / rel, tmp / rel)
        tmp.rename(orig)
        say("kept the first version in revoice/original")
    old_timing = json.loads((orig / "voice/timing.json").read_text(encoding="utf-8"))
    old_req = json.loads((orig / "voice/request.json").read_text(encoding="utf-8"))
    first_voice = old_timing.get("voice") or old_req.get("voice") or ""

    if a.voice == first_voice and not a.again:
        commit(job, {rel: orig / rel for rel in KEEP if (orig / rel).is_file()})
        say("put the first version back")
        print(json.dumps({"ok": True, "voice": a.voice, "restored": True, "factors": [], "warnings": []}))
        return

    take = job / "revoice" / a.voice
    if a.again or not ((take / "voiceover.wav").is_file() and (take / "timing.json").is_file()):
        take.mkdir(parents=True, exist_ok=True)
        req = {"voice": a.voice, "sentences": old_req["sentences"]}
        if "pause_s" in old_req:
            req["pause_s"] = old_req["pause_s"]
        if a.seed is not None:
            req["seed"] = a.seed
        elif "seed" in old_req:
            req["seed"] = old_req["seed"]
        (take / "request.json").write_text(json.dumps(req, indent=1, ensure_ascii=False), encoding="utf-8")
        for n in ("voiceover.wav", "timing.json"):
            if (take / n).exists():
                (take / n).unlink()
        say(f"recording the sentences in the voice {a.voice} (about two minutes)")
        cp = container_path(job) + f"/revoice/{a.voice}/request.json"
        r = subprocess.run(["docker", "exec", CONTAINER, "python3", "/forgeai/.claude/skills/forge-short/tools/voice.py", cp],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", env={**os.environ, "MSYS_NO_PATHCONV": "1"})
        if r.returncode != 0 or not (take / "voiceover.wav").is_file() or not (take / "timing.json").is_file():
            sys.exit("the voice take failed: " + (r.stderr or r.stdout or "").strip()[-600:])
        say((r.stdout or "").strip().splitlines()[-1] if (r.stdout or "").strip() else "take recorded")
    new_timing = json.loads((take / "timing.json").read_text(encoding="utf-8"))
    if len(new_timing["sentences"]) != len(old_timing["sentences"]):
        sys.exit("the new take has a different number of sentences than the first one")

    rate, new_wav = wavfile.read(str(take / "voiceover.wav"))
    old_rate, old_wav = wavfile.read(str(orig / "voice/voiceover.wav"))
    if new_wav.ndim > 1:
        new_wav = new_wav[:, 0]
    if rate != old_rate:
        sys.exit(f"the takes have different sample rates ({rate} and {old_rate})")
    fitted, factors, early = fit(new_wav, new_timing, old_timing, len(old_wav), rate)
    wavfile.write(str(take / "fitted.wav"), rate, fitted)
    say("sentence speed against the natural take: " + ", ".join(f"{f:.2f}" for f in factors))
    say("seconds each sentence ends before the first take did: " + ", ".join(f"{e:.2f}" for e in early))

    # The mix is made on a copy, so the job folder stays as it is until everything is ready.
    # Only the sound script and the job's own files it imports run on the copy; the author's leftover helper
    # scripts in src/ may name the job folder, they are never run here (the fs-1204-auto failure, 2026-12-05).
    for f in sound_scripts(job / "src"):
        if f"agent-jobs/{job.name}" in f.read_text(encoding="utf-8", errors="replace").replace("\\", "/"):
            sys.exit(f"nothing was changed: src/{f.name} names its own job folder by its full path, so the sound cannot be mixed on a copy")
    stage = take / "stage"
    if stage.exists():
        shutil.rmtree(stage)
    shutil.copytree(job / "src", stage / "src", ignore=shutil.ignore_patterns("__pycache__"))
    (stage / "voice").mkdir(); (stage / "audio").mkdir()
    shutil.copyfile(take / "fitted.wav", stage / "voice/voiceover.wav")
    if (take / "reference.wav").is_file():
        shutil.copyfile(take / "reference.wav", stage / "voice/reference.wav")
    timing = dict(old_timing); timing["voice"] = a.voice
    timing["revoice"] = {"first_voice": first_voice, "sentence_speed": factors, "sentence_ends_early_s": early}
    (stage / "voice/timing.json").write_text(json.dumps(timing, indent=1, ensure_ascii=False), encoding="utf-8")
    (stage / "voice/request.json").write_text(json.dumps({**old_req, "voice": a.voice}, indent=1, ensure_ascii=False), encoding="utf-8")
    say("mixing the music and effects under the new voice")
    r = subprocess.run([sys.executable, str(stage / "src/audio.py")], cwd=str(stage), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=900)
    if r.returncode != 0 or not (stage / "audio/mix.wav").is_file():
        sys.exit("nothing was changed: the job's sound script failed on the copy: " + (r.stderr or r.stdout or "no mix was written").strip()[-600:])
    score = voice_in_mix(stage / "voice/voiceover.wav", stage / "audio/mix.wav")
    if score < 0.9:
        sys.exit(f"nothing was changed: the new voice is not what the sound script mixed (match {score:.2f})")
    say("putting the new sound on the video")
    new_mp4 = stage / "final.mp4"
    r = subprocess.run([ffmpeg(), "-v", "error", "-y", "-i", str(orig / "final.mp4"), "-i", str(stage / "audio/mix.wav"), "-map", "0:v:0", "-map", "1:a:0",
                        "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
                        "-shortest", str(new_mp4)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0 or not new_mp4.is_file() or new_mp4.stat().st_size < 10000:
        sys.exit("nothing was changed: ffmpeg could not write the video: " + (r.stderr or "").strip()[-400:])
    commit(job, {rel: stage / rel for rel in KEEP if (stage / rel).is_file()})
    warnings = [f"sentence {i + 1} was sped up by {(f - 1) * 100:.0f}% and may sound rushed" for i, f in enumerate(factors) if f - 1 > WARN_RATIO]
    warnings += [f"sentence {i + 1} ends {e:.1f} s before its last words show on screen" for i, e in enumerate(early) if e > EARLY_WARN]
    print(json.dumps({"ok": True, "voice": a.voice, "restored": False, "factors": factors, "early": early, "warnings": warnings}))


if __name__ == "__main__":
    main()
