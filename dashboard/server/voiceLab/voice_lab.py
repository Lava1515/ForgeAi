"""The Voices page's worker: makes a voice sample and speaks a test sentence in it. Runs INSIDE the forgeai-narrative container.

    docker exec forgeai-narrative python3 /forgeai/dashboard/server/voiceLab/voice_lab.py /forgeai/<folder>/request.json

request.json (the dashboard writes it; everything is read and written in the request's own folder):
    {
      "voice_description": "A natural ... never a named real person",   # designed voice: makes reference.wav
      "source_audio": "upload.bin",                                     # the owner's own recording: converted to reference.wav
      "reference_text": "The words spoken in reference.wav.",
      "test_text": "What the voice should say as a test.",              # optional: writes test.wav
      "seed": 7
    }
When reference.wav is already in the folder it is used as it is (a test of a kept voice, or a second test of a candidate).

Writes: reference.wav, test.wav (24 kHz mono) and result.json. On a refusal it writes result.json {"error": "..."} and exits 2.

The same two models and the same calls as the forge-short skill's tools/voice.py, which made the three voices the owner accepted:
Qwen3-TTS VoiceDesign makes the sample from the description, Qwen3-TTS Base speaks in the sample's voice. Both Apache-2.0.
"""
import json
import os
import re
import subprocess
import sys

MIN_OWN_S, MAX_OWN_S = 3.0, 40.0


def refuse(out_dir, message):
    json.dump({"error": message}, open(os.path.join(out_dir, "result.json"), "w", encoding="utf-8"))
    print("refused:", message)
    sys.exit(2)


def convert_own(out_dir, source, ref_wav):
    """The owner's recording, any format ffmpeg reads, to 24 kHz mono with the silence at both ends kept short."""
    tmp = os.path.join(out_dir, "reference.tmp.wav")
    done = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", os.path.join(out_dir, source), "-vn", "-ac", "1", "-ar", "24000",
                           "-c:a", "pcm_s16le", tmp], capture_output=True, text=True)
    if done.returncode != 0 or not os.path.isfile(tmp):
        refuse(out_dir, "This file could not be read as sound. Use a WAV, MP3 or M4A recording.")
    import soundfile as sf
    info = sf.info(tmp)
    seconds = info.frames / float(info.samplerate)
    if seconds < MIN_OWN_S or seconds > MAX_OWN_S:
        os.remove(tmp)
        refuse(out_dir, f"The recording is {seconds:.0f} seconds long. Use one between {MIN_OWN_S:.0f} and {MAX_OWN_S:.0f} seconds.")
    os.replace(tmp, ref_wav)


def main():
    req_path = os.path.abspath(sys.argv[1])
    out_dir = os.path.dirname(req_path)
    req = json.load(open(req_path, encoding="utf-8"))
    ref_wav = os.path.join(out_dir, "reference.wav")
    ref_text = str(req.get("reference_text") or "").strip()
    seed = int(req.get("seed", 7))
    if not ref_text:
        refuse(out_dir, "The words of the sample are missing.")
    result_path = os.path.join(out_dir, "result.json")
    if os.path.exists(result_path):
        os.remove(result_path)

    if not os.path.isfile(ref_wav) and req.get("source_audio"):
        convert_own(out_dir, os.path.basename(str(req["source_audio"])), ref_wav)

    sys.path.insert(0, req.get("tools_dir") or "/forgeai/.claude/skills/forge-short/tools")
    import numpy as np
    import soundfile as sf
    import torch
    from voice import BASE, DESIGN, cleanup, load, trim

    if not os.path.isfile(ref_wav):
        description = str(req.get("voice_description") or "").strip()
        if not description:
            refuse(out_dir, "The voice description is missing.")
        torch.manual_seed(seed)
        m = load(DESIGN)
        wavs, rate = m.generate_voice_design(text=ref_text, instruct=description, language="English")
        sf.write(ref_wav, wavs[0], rate)
        del m
        cleanup()

    result = {"reference_s": round(sf.info(ref_wav).frames / float(sf.info(ref_wav).samplerate), 2)}
    test_text = str(req.get("test_text") or "").strip()
    if test_text:
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", test_text) if s.strip()]
        m = load(BASE)
        prompt = m.create_voice_clone_prompt(ref_audio=ref_wav, ref_text=ref_text)
        parts, rate = [], 24000
        for i, s in enumerate(sentences):
            torch.manual_seed(seed + i)
            wavs, rate = m.generate_voice_clone(text=s, language="English", voice_clone_prompt=prompt)
            parts += [trim(np.asarray(wavs[0], dtype=np.float32), rate), np.zeros(int(0.24 * rate), dtype=np.float32)]
        del m, prompt
        cleanup()
        audio = np.concatenate(parts[:-1])
        audio = audio * (0.89 / (float(np.max(np.abs(audio))) or 1.0))
        sf.write(os.path.join(out_dir, "test.wav"), audio, rate, subtype="PCM_16")
        result["test_s"] = round(len(audio) / rate, 2)
    json.dump(result, open(result_path, "w", encoding="utf-8"))
    print("done", result)


if __name__ == "__main__":
    main()
