# ForgeAi

ForgeAi makes YouTube Shorts from one sentence. You start a video on the dashboard's **Make a short** page, a job builds the script, voice, music, and 3D scene, and the draft lands in the **Library**. Nothing goes out until you press Publish or Schedule.

## How it works

- **Make a short:** The New Video page runs the `forge-short` skill in `.claude/skills/forge-short` as a local job, one job at a time.
- **Library:** Finished drafts land here. You preview them and publish or schedule them to YouTube from the dashboard.
- **Voices:** Build custom voices in the voice builder or pick from built-in speakers.
- **Channels & Growth:** Switch between YouTube channels, manage channel settings, and check channel stats and growth numbers.
- **Voice service:** Runs in the `narrative-factory` Docker container on `http://127.0.0.1:5050` (Qwen3-TTS and word timings).
- **AI tools:** All AI calls go through the Claude and agy command-line tools, with no paid API keys.

## Run it

Start everything at once: double-click `start.cmd` (or run `powershell -ExecutionPolicy Bypass -File scripts/start_forgeai.ps1`), then open http://127.0.0.1:3000. It is safe to run again.

Or start each part by hand:

1. Voice service: `docker compose up -d narrative-factory` (listens on `127.0.0.1:5050`).
2. Dashboard: `powershell -ExecutionPolicy Bypass -File scripts/start_dashboard.ps1` (runs `scripts/start_dashboard.mjs`), then open http://127.0.0.1:3000.
3. After editing the dashboard pages: run `npm run build` in `dashboard/client`.

## Folders

| Folder | What it holds |
|---|---|
| `dashboard/server` | The dashboard server (`app.js` lists the routes; `forgeShort/` runs and fences "Make a short" jobs). |
| `dashboard/client` | The dashboard pages: New Video ("Make a short"), Library (Videos, Scheduled), Insights (Channel, Growth), and Voices. |
| `.claude/skills/forge-short` | The skill that "Make a short" runs to build a short, plus helper skills under `.claude/skills/`. |
| `blender_worker/codebuilt` | Blender helpers, the map kit, and local assets used by `forge-short` jobs. |
| `narrative_factory` | The voice service (Qwen3-TTS and word timings) running in the `narrative-factory` Docker container. |
| `scripts/` | Start scripts (`start_forgeai.ps1`, `start_dashboard.ps1`, `start_dashboard.mjs`) and YouTube analytics helpers. |
| `tools/` | Helper scripts, including `tools/license_check.py` and `tools/asset_library.py`. |
| `licenses/` | `licenses/register.json`, listing every outside model, voice, font, asset, and library with its licence. |
| `docs/` | Project notes, job fence details (`docs/forge-short-fence.md`), playbooks, and `docs/BACKLOG.md`. |
| `data/` | Channel settings, YouTube logins, and voice model cache. Not in git. |
| `output/` | Job folders (`output/agent-jobs`) and finished drafts (`output/drafts`). Not in git. |
| `ForgeBrain/` | Shared agent notes in their own git repository, separate from this one. |

## Rules

- **Publishing:** A video goes out only when the owner presses Publish or Schedule in the dashboard. Agents never upload, publish, or schedule.
- **No paid API keys:** AI calls go through the Claude and agy command-line tools.
- **Licences:** Everything from outside must allow monetized videos, be recorded in `licenses/register.json`, and pass `python tools/license_check.py` before every commit.
- **Job fence:** A "Make a short" job may write only inside its own folder under `output/agent-jobs` (details in `docs/forge-short-fence.md`).
- **Tests:** Only for real damage (the job fence, music level, video length) and bugs that actually happened.
