"""Narration for one short, in an accepted voice or a newly described one. Runs INSIDE the forgeai-narrative container.

    export MSYS_NO_PATHCONV=1      # Git Bash only
    docker exec forgeai-narrative python3 /forgeai/.claude/skills/forge-short/tools/voice.py /forgeai/<job folder>/voice/request.json

request.json:
    {
      "voice": "woman",              # one of the folders in ../voices: woman, man-maker, man-young
      "sentences": ["First sentence.", "Second.", "..."],
      "pause_s": 0.24,               # silence between items (optional)
      "seed": 7                      # optional
    }
  A new voice instead of an accepted one (only when the owner asks for one):
      "voice_description": "A natural ... never a named real person", "reference_text": "One or two sentences."

Writes next to request.json: reference.wav (the voice sample), voiceover.wav (24 kHz mono) and timing.json:
duration, sentences (exact start and end), words (start and end). Word times come from the repo's own aligner;
where a sentence's words drift outside it or are squeezed together (this happens on the last sentences of a long
take), they are spread inside the sentence by letter count and the sentence is listed in `word_times_spread`.

How: Qwen3-TTS VoiceDesign makes a sample from a description; Qwen3-TTS Base speaks every sentence in the sample's
voice. Both Apache-2.0. One model on the card at a time; about 5 GB of card memory.
"""
import os
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
import gc, json, shutil, sys

import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

DESIGN = ("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "5ecdb67327fd37bb2e042aab12ff7391903235d3")
BASE = ("Qwen/Qwen3-TTS-12Hz-1.7B-Base", "fd4b254389122332181a7c3db7f27e918eec64e3")
SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICES = os.path.join(SKILL, "voices")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(SKILL)))


def load(spec):
    return Qwen3TTSModel.from_pretrained(spec[0], revision=spec[1], device_map="cuda:0", dtype=torch.bfloat16,
                                         attn_implementation="sdpa")


def cleanup():
    """Call after `del model` in the caller: only then is the card memory really given back."""
    gc.collect()
    torch.cuda.empty_cache()


def trim(x, rate, thr=0.01, pad=0.04):
    idx = np.where(np.abs(x) > thr)[0]
    if not len(idx):
        return x
    return x[max(0, idx[0] - int(pad * rate)):min(len(x), idx[-1] + int(pad * rate))]


def repair(words, marks):
    """Keep aligned word times where they sit inside their sentence; otherwise spread by letters."""
    out, spread, i = [], [], 0
    for k, sen in enumerate(marks):
        n = len(sen["text"].split())
        seg = words[i:i + n]
        i += n
        dur = sen["end"] - sen["start"]
        ok = len(seg) == n and seg[0]["start"] >= sen["start"] - 0.4 and seg[-1]["end"] <= sen["end"] + 0.5 \
            and (seg[-1]["end"] - seg[0]["start"]) >= 0.6 * dur
        if not ok:
            toks = sen["text"].split()
            total = sum(len(w) + 1 for w in toks)
            t = sen["start"] + 0.03
            seg = []
            for w in toks:
                d = (dur - 0.06) * (len(w) + 1) / total
                seg.append({"text": w, "start": round(t, 3), "end": round(t + d, 3)})
                t += d
            spread.append(k)
        out += [{"text": w["text"], "start": round(w["start"], 3), "end": round(w["end"], 3)} for w in seg]
    return out, spread


def main():
    req_path = sys.argv[1]
    out_dir = os.path.dirname(os.path.abspath(req_path))
    req = json.load(open(req_path, encoding="utf-8"))
    sentences = [s.strip() for s in req["sentences"] if s.strip()]
    pause, seed = float(req.get("pause_s", 0.24)), int(req.get("seed", 7))
    ref_wav = os.path.join(out_dir, "reference.wav")

    if req.get("voice"):
        src = os.path.join(VOICES, req["voice"])
        if not os.path.isdir(src):
            sys.exit(f"unknown voice {req['voice']!r}; have: {sorted(os.listdir(VOICES))}")
        shutil.copyfile(os.path.join(src, "reference.wav"), ref_wav)
        ref_text = json.load(open(os.path.join(src, "voice.json"), encoding="utf-8"))["reference_text"]
    else:
        ref_text = req["reference_text"]
        torch.manual_seed(seed)
        m = load(DESIGN)
        wavs, rate = m.generate_voice_design(text=ref_text, instruct=req["voice_description"], language="English")
        sf.write(ref_wav, wavs[0], rate)
        del m
        cleanup()

    m = load(BASE)
    prompt = m.create_voice_clone_prompt(ref_audio=ref_wav, ref_text=ref_text)
    parts, marks, t, rate = [], [], 0.0, 24000
    for i, s in enumerate(sentences):
        torch.manual_seed(seed + i)
        wavs, rate = m.generate_voice_clone(text=s, language="English", voice_clone_prompt=prompt)
        x = trim(np.asarray(wavs[0], dtype=np.float32), rate)
        marks.append({"text": s, "start": round(t, 3), "end": round(t + len(x) / rate, 3)})
        parts += [x, np.zeros(int(pause * rate), dtype=np.float32)]
        t += len(x) / rate + pause
    del m, prompt
    cleanup()
    audio = np.concatenate(parts[:-1])
    audio = audio * (0.89 / (float(np.max(np.abs(audio))) or 1.0))
    wav = os.path.join(out_dir, "voiceover.wav")
    sf.write(wav, audio, rate, subtype="PCM_16")

    # Word times: the voice service's own aligner, called in this process on the file in the job folder, so
    # nothing is written outside the job folder.
    words = []
    try:
        sys.path.insert(0, os.path.join(REPO, "narrative_factory"))
        from aligner import align_words
        words = align_words(wav, " ".join(sentences)) or []
    except Exception as e:
        print("align failed, word times spread by letters:", type(e).__name__, str(e)[:120])
    words, spread = repair(words, marks)
    json.dump({"duration": round(len(audio) / rate, 3), "rate": rate, "voice": req.get("voice") or "custom",
               "sentences": marks, "words": words, "word_times_spread": spread},
              open(os.path.join(out_dir, "timing.json"), "w", encoding="utf-8"), indent=1)
    n = sum(len(s.split()) for s in sentences)
    print(f"voiceover.wav {len(audio) / rate:.2f} s, {n} words, {n / (len(audio) / rate):.2f} words a second, "
          f"sentences with spread word times: {spread}")


if __name__ == "__main__":
    main()
