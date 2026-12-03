# ForgeAi voice service

The `forgeai-narrative` container (`docker compose up -d narrative-factory`, port 5050 on 127.0.0.1). It speaks and times
text; it makes no video. The dashboard (Voices page, "Make a short", "Redo the voice") and the forge-short skill use it.
The repository is mounted read-only at `/forgeai`, so a code change here applies after `docker restart forgeai-narrative`.

| File | What it does |
|---|---|
| `server.py` | HTTP server. `GET /status` (health and model info), `GET /api/logs`, `GET /api/audio`, `POST /api/tts-timed` (sentence-paced voice-over with word timings), `POST /api/align` (word timings for given audio and text). Set `TTS_TOKEN` and the service insists on it. |
| `tts_engine.py` | Qwen3-TTS on the GPU: the nine built-in speakers, delivery tones, seeds, one voice-over at a time. |
| `story_tone.py` | The tone arc: which delivery each sentence gets. |
| `aligner.py`, `captions.py` | Word timings from Whisper (`stable-ts`), repaired from sentence times; subtitle text. |
| `config.py`, `config.json` | Model name, device, dtype, temperature. |
| `logs.py` | Ring buffer behind `/api/logs`. |

The forge-short skill's own `tools/voice.py` runs inside this container too (designed and cloned voices); weights download once
into `data/narrative_shorts/models/` (`HF_HOME`). Rebuild the image only when `requirements.txt` or the `Dockerfile` changes:
`docker compose build narrative-factory`.

Tests (host Python): `python -m pytest narrative_factory/test_e1_voice_deliveries.py narrative_factory/tests`.
