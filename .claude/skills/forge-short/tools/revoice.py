"""Give a finished short another narrator without building the video again (owner, 2026-12-02).

    python .claude/skills/forge-short/tools/revoice.py output/agent-jobs/<job folder> --voice <voice id>

The picture is not touched. What happens, all inside the job folder:
  1. The first time, the files of the first version are copied to revoice/original/ (voice/, audio/mix.wav,
     audio/report.json, final.mp4). They are never changed after that.
  2. The same sentences are spoken in the new voice (tools/voice.py inside the forgeai-narrative container), into
     revoice/<voice id>/. A take that is already there is used again; --again records a new one.
  3. Every sentence of the new take is made exactly as long as the same sentence of the first take and put at the same
     start time, so the pictures, the burnt-in words and the subtitles still fit. timing.json keeps its times.
  4. The job's own sound script (src/audio.py) mixes the music and effects again under the new voice.
  5. final.mp4 gets the new sound; the picture stream is copied, not encoded again.
Asking for the voice of the first version puts the first files back exactly.

It prints one JSON line at the end: voice, how much each sentence was sped up or slowed down, and a warning when a
sentence had to change by more than 15% (it may sound rushed or dragged). It changes nothing in the drafts library:
the dashboard's "Redo the voice" button does that after this tool ends well. It never uploads.
Needs numpy and scipy (host python), ffmpeg, and the voice container. Author: claude-pro · claude-fable-5-2.
"""
import argparse, json, os, re, shutil, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile

FFMPEG = "C:/Users/Lava/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe"
CONTAINER = "forgeai-narrative"
KEEP = ["voice/voiceover.wav", "voice/timing.json", "voice/request.json", "voice/reference.wav", "audio/mix.wav", "audio/report.json", "final.mp4"]
NEED = ["final.mp4", "voice/voiceover.wav", "voice/timing.json", "voice/request.json", "audio/mix.wav", "src/audio.py"]
WARN_RATIO = 0.15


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
    r = subprocess.run([ffmpeg(), "-v", "error", "-f", "s16le", "-ar", str(rate), "-ac", "1", "-i", "pipe:0", "-af", f"atempo={factor:.5f}",
                        "-f", "s16le", "-ar", str(rate), "-ac", "1", "pipe:1"], input=x.astype(np.int16).tobytes(), capture_output=True)
    if r.returncode != 0 or not r.stdout:
        sys.exit("ffmpeg could not change the speed of a sentence: " + r.stderr.decode("utf-8", "replace")[:300])
    return np.frombuffer(r.stdout, dtype=np.int16)


def fit(new_wav, new_timing, old_timing, old_len, rate):
    """The new take with every sentence at the first take's start and length. -> (int16 samples, tempo factor per sentence)"""
    out = np.zeros(old_len, dtype=np.float64)
    factors = []
    fade = int(0.004 * rate)
    for new, old in zip(new_timing["sentences"], old_timing["sentences"]):
        seg = new_wav[int(new["start"] * rate):int(new["end"] * rate)]
        want = int(round((old["end"] - old["start"]) * rate))
        if len(seg) < rate // 10 or want < rate // 10:
            sys.exit("a sentence is shorter than a tenth of a second; the timing file is not usable")
        factor = len(seg) / want
        y = tempo(seg, rate, factor).astype(np.float64)
        y = y[:want] if len(y) >= want else np.concatenate([y, np.zeros(want - len(y))])
        y[:fade] *= np.linspace(0, 1, fade); y[-fade:] *= np.linspace(1, 0, fade)
        a = int(round(old["start"] * rate))
        y = y[:max(0, old_len - a)]
        out[a:a + len(y)] += y
        factors.append(round(factor, 3))
    peak = float(np.abs(out).max()) or 1.0
    out *= 0.89 * 32767 / peak
    return out.astype(np.int16), factors


def restore(job, orig):
    for rel in KEEP:
        if (orig / rel).is_file():
            shutil.copyfile(orig / rel, job / rel)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder"); ap.add_argument("--voice", required=True)
    ap.add_argument("--again", action="store_true", help="record a new take even when one is there")
    ap.add_argument("--seed", type=int, default=None)
    a = ap.parse_args()
    if not re.fullmatch(r"[a-z0-9-]{1,40}", a.voice):
        sys.exit("--voice must be a voice folder name")
    job = Path(a.folder).resolve()
    missing = [n for n in NEED if not (job / n).is_file()]
    if missing:
        sys.exit(f"this job folder cannot get a new voice, missing: {missing}")
    orig = job / "revoice" / "original"
    if not orig.is_dir():
        tmp = job / "revoice" / "original.tmp"
        if tmp.exists(): shutil.rmtree(tmp)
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
        restore(job, orig)
        say("put the first version back")
        print(json.dumps({"ok": True, "voice": a.voice, "restored": True, "factors": [], "warnings": []}))
        return

    take = job / "revoice" / a.voice
    if a.again or not ((take / "voiceover.wav").is_file() and (take / "timing.json").is_file()):
        take.mkdir(parents=True, exist_ok=True)
        req = {"voice": a.voice, "sentences": old_req["sentences"]}
        for k in ("pause_s",):
            if k in old_req: req[k] = old_req[k]
        if a.seed is not None: req["seed"] = a.seed
        elif "seed" in old_req: req["seed"] = old_req["seed"]
        (take / "request.json").write_text(json.dumps(req, indent=1, ensure_ascii=False), encoding="utf-8")
        for n in ("voiceover.wav", "timing.json"):
            if (take / n).exists(): (take / n).unlink()
        say(f"recording the sentences in the voice {a.voice} (about two minutes)")
        cp = container_path(job) + f"/revoice/{a.voice}/request.json"
        r = subprocess.run(["docker", "exec", CONTAINER, "python3", "/forgeai/.claude/skills/forge-short/tools/voice.py", cp],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", env={**os.environ, "MSYS_NO_PATHCONV": "1"})
        if r.returncode != 0 or not (take / "voiceover.wav").is_file():
            sys.exit("the voice take failed: " + (r.stderr or r.stdout or "").strip()[-600:])
        say((r.stdout or "").strip().splitlines()[-1] if (r.stdout or "").strip() else "take recorded")
    new_timing = json.loads((take / "timing.json").read_text(encoding="utf-8"))
    if len(new_timing["sentences"]) != len(old_timing["sentences"]):
        sys.exit("the new take has a different number of sentences than the first one")

    rate, new_wav = wavfile.read(str(take / "voiceover.wav"))
    old_rate, old_wav = wavfile.read(str(orig / "voice/voiceover.wav"))
    if new_wav.ndim > 1: new_wav = new_wav[:, 0]
    if rate != old_rate:
        sys.exit(f"the takes have different sample rates ({rate} and {old_rate})")
    fitted, factors = fit(new_wav, new_timing, old_timing, len(old_wav), rate)
    wavfile.write(str(take / "fitted.wav"), rate, fitted)
    say("sentence speed against the natural take: " + ", ".join(f"{f:.2f}" for f in factors))

    # From here the job folder changes; anything that fails puts the files back as they were before this run.
    before = {rel: (job / rel).read_bytes() for rel in KEEP if (job / rel).is_file()}
    try:
        shutil.copyfile(take / "fitted.wav", job / "voice/voiceover.wav")
        if (take / "reference.wav").is_file(): shutil.copyfile(take / "reference.wav", job / "voice/reference.wav")
        timing = dict(old_timing); timing["voice"] = a.voice
        timing["revoice"] = {"first_voice": first_voice, "sentence_speed": factors}
        (job / "voice/timing.json").write_text(json.dumps(timing, indent=1, ensure_ascii=False), encoding="utf-8")
        (job / "voice/request.json").write_text(json.dumps({**old_req, "voice": a.voice}, indent=1, ensure_ascii=False), encoding="utf-8")
        say("mixing the music and effects under the new voice")
        r = subprocess.run([sys.executable, str(job / "src/audio.py")], cwd=str(job), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=900)
        if r.returncode != 0:
            raise RuntimeError("the job's sound script failed: " + (r.stderr or r.stdout or "").strip()[-600:])
        say("putting the new sound on the video")
        new_mp4 = job / "revoice" / "final.new.mp4"
        r = subprocess.run([ffmpeg(), "-v", "error", "-y", "-i", str(orig / "final.mp4"), "-i", str(job / "audio/mix.wav"), "-map", "0:v:0", "-map", "1:a:0",
                            "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
                            "-shortest", str(new_mp4)], capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r.returncode != 0 or not new_mp4.is_file() or new_mp4.stat().st_size < 10000:
            raise RuntimeError("ffmpeg could not write the video: " + (r.stderr or "").strip()[-400:])
        os.replace(new_mp4, job / "final.mp4")
    except Exception as e:  # noqa: BLE001 - every failure ends the same way: files back, a plain message
        for rel, data in before.items():
            (job / rel).write_bytes(data)
        sys.exit(f"nothing was changed: {e}")
    warnings = [f"sentence {i + 1} was {'sped up' if f > 1 else 'slowed down'} by {abs(f - 1) * 100:.0f}%" for i, f in enumerate(factors) if abs(f - 1) > WARN_RATIO]
    print(json.dumps({"ok": True, "voice": a.voice, "restored": False, "factors": factors, "warnings": warnings}))


if __name__ == "__main__":
    main()
