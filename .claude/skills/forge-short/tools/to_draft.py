"""Put one finished hand-built short into the ForgeAi drafts library, with its title, tags and subtitles.

    python .claude/skills/forge-short/tools/to_draft.py <job folder> --id hm-1121-door-lock --by claude-sonnet-5-5 [--channel default]

The job folder must hold: final.mp4, final_sheet.jpg, audio/mix.wav, voice/voiceover.wav, voice/timing.json,
src/build_and_render.py, publish.json (title, description, tags), MAKING-OF.md.
It refuses a video whose frame at 0, 0.5 or 1 s is black or one flat colour (the first-frame check).
It stages a copy as output/agent-jobs/<id>/ in the runner layout, then the pipeline's own adapter makes the draft
`cb-<id>` and the library check is run. It never uploads and never sends anything to the uploader.
Needs numpy and scipy (host `python`). Author: claude-pro · claude-fable-5-2, 2026-11-21.
"""
import argparse, datetime, hashlib, json, re, shutil, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parents[4]
JOBS = ROOT / "output/agent-jobs"
FFMPEG = "C:/Users/Lava/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe"
FFPROBE = "C:/Users/Lava/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffprobe.exe"


def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def mono(p, sr=8000):
    r, x = wavfile.read(str(p)); x = x.astype(np.float32)
    if x.ndim > 1: x = x.mean(axis=1)
    step = max(1, r // sr); return x[::step], r / step


def voice_offset(voice, mix):
    """Seconds the voice starts into the mix (0 to 3 s searched) and how well the two match (1.0 is perfect)."""
    v, r = mono(voice); m, _ = mono(mix)
    env = lambda x: np.convolve(np.abs(x), np.ones(80) / 80, "same")[::40]
    a, b = env(v), env(m); fs = r / 40
    a, b = a / (np.linalg.norm(a) + 1e-9), b / (np.linalg.norm(b) + 1e-9)
    best, lag = -1.0, 0
    for k in range(0, int(3 * fs)):
        n = min(len(a), len(b) - k)
        s = float(np.dot(a[:n], b[k:k + n]))
        if s > best: best, lag = s, k
    return lag / fs, best


def opening_problem(video, ffmpeg=None, times=(0.0, 0.5, 1.0)):
    """The first second decides whether a viewer stays (owner, 2026-12-01). Returns a sentence when the frame at 0, 0.5 or 1 s is black or one
    flat colour (a fade-in, an empty set, a title card on black), else None. It cannot tell whether the picture is good: the reviewer does that."""
    for t in times:
        raw = subprocess.run([ffmpeg or FFMPEG, "-v", "error", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1", "-vf", "scale=90:160,format=gray",
                              "-f", "rawvideo", "-"], capture_output=True).stdout
        if len(raw) < 90 * 160: return f"could not read the frame at {t:.1f} s of the video"
        g = np.frombuffer(raw[:90 * 160], dtype=np.uint8).astype(np.float32)
        if g.mean() < 14: return f"the frame at {t:.1f} s is black (average brightness {g.mean():.0f} of 255): the video must open on the picture, not on a fade or a dark frame"
        if g.std() < 6: return f"the frame at {t:.1f} s is one flat colour (contrast {g.std():.1f}): the video must open on the subject, not on an empty frame or a card"
    return None


def stamp(t):
    ms = int(round(t * 1000)); return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def srt(sentences, off, dur):
    cues = []
    for s in sentences:
        ws = s["text"].split(); chunks = [ws[i:i + 6] for i in range(0, len(ws), 6)]
        total = sum(len(" ".join(c)) for c in chunks); t = s["start"]
        for c in chunks:
            d = (s["end"] - s["start"]) * len(" ".join(c)) / total
            cues.append((t + off, min(t + d + off, dur), " ".join(c))); t += d
    return "\n".join(f"{i}\n{stamp(a)} --> {stamp(b)}\n{x}\n" for i, (a, b, x) in enumerate(cues, 1)), len(cues)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder"); ap.add_argument("--id", required=True); ap.add_argument("--by", required=True)
    ap.add_argument("--channel", default="default")
    a = ap.parse_args()
    if not re.fullmatch(r"hm-[a-z0-9-]{3,48}", a.id): sys.exit("--id must look like hm-1121-door-lock")
    src, job = Path(a.folder).resolve(), JOBS / a.id
    need = ["final.mp4", "final_sheet.jpg", "audio/mix.wav", "voice/voiceover.wav", "voice/timing.json", "src/build_and_render.py", "publish.json"]
    missing = [n for n in need if not (src / n).is_file()]
    if missing: sys.exit(f"missing in the job folder: {missing}")
    pub = json.loads((src / "publish.json").read_text(encoding="utf-8"))
    bad = opening_problem(src / "final.mp4")
    if bad: sys.exit(f"the opening fails the first-frame check: {bad}. Redo the opening shot, encode again, then run this again.")
    # Never stage onto the source or inside it, and never replace a folder this tool did not make from this source.
    if src == job or job in src.parents or src in job.parents:
        sys.exit("the job folder and the staging folder overlap; give an --id that is not the job folder's own name")
    if job.exists():
        mark = job / "import.json"
        prev = json.loads(mark.read_text(encoding="utf-8")) if mark.is_file() else {}
        if prev.get("source") != str(src):
            sys.exit(f"output/agent-jobs/{a.id} already exists and was not staged from this job folder; choose another --id")
        shutil.rmtree(job)
    (job / "final").mkdir(parents=True); (job / "build").mkdir()
    for s, d in (("final.mp4", "final/video.mp4"), ("audio/mix.wav", "final/audio.wav"), ("final_sheet.jpg", "final/contact_sheet.jpg"), ("src/build_and_render.py", "build/build.py")):
        shutil.copyfile(src / s, job / d)
    dur = float(subprocess.check_output([FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(job / "final/video.mp4")]).decode().strip())
    timing = json.loads((src / "voice/timing.json").read_text(encoding="utf-8"))
    off, score = voice_offset(src / "voice/voiceover.wav", src / "audio/mix.wav")
    if score < 0.9: sys.exit(f"the voice in voice/voiceover.wav does not match audio/mix.wav (match {score:.2f}); the subtitles would be wrong. Was the voice re-paced after timing.json was written?")
    text, cues = srt(timing["sentences"], off, dur)
    (job / "final/subtitles.srt").write_text(text, encoding="utf-8", newline="\n")
    made = datetime.date.today().isoformat()
    rel_src = src.relative_to(ROOT).as_posix() if ROOT in src.parents else str(src)
    report = {"version": 1, "kind": "handmade_import", "made_by_hand": True,
              "made_by_hand_note": "Made by one model working alone with the forge-short skill, outside the ForgeAi pipeline: no pipeline fact check, no job fence. Internal record only; this file is not published.",
              "author_model": a.by, "made_on": made, "source_folder": rel_src, "making_of": f"{rel_src}/MAKING-OF.md",
              "narrator_voice": timing.get("voice", ""), "title": pub["title"], "description_suggested": pub.get("description", ""),
              "duration_seconds": round(dur, 2), "subtitle_cues": cues, "voice_offset_seconds": round(off, 3), "voice_match_score": round(score, 3),
              "licence_cautions": [], "review": "Facts were checked by the author only (see the making-of). The owner has not watched it yet."}
    (job / "final/report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    rel = ["final/video.mp4", "build/build.py", "final/audio.wav", "final/subtitles.srt", "final/report.json", "final/contact_sheet.jpg"]
    (job / "job_result.json").write_text(json.dumps({"version": 1, "job_id": a.id, "topic": pub["title"], "sha256": {r: sha(job / r) for r in rel}}, indent=2) + "\n", encoding="utf-8", newline="\n")
    spec = job / "import.json"
    spec.write_text(json.dumps({"id": a.id, "title": pub["title"], "tags": pub["tags"], "made": made, "by": a.by, "channel": a.channel, "source": str(src), "description": pub.get("description", ""), "first_comment": pub.get("first_comment", ""), "route": pub.get("route", ""), "made_for_kids": pub.get("made_for_kids") is True}), encoding="utf-8")
    print(f"staged {a.id}: {dur:.2f} s, voice offset {off:.2f} s, match {score:.2f}, {cues} subtitle cues")
    r = subprocess.run(["node", str(Path(__file__).with_name("import_draft.mjs")), str(spec)], cwd=str(ROOT / "dashboard/server"))
    sys.exit(r.returncode)


if __name__ == "__main__":
    main()
