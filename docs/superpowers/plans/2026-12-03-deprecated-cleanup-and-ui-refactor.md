# Remove deprecated code and refactor the dashboard UI: plan

**Spec:** `docs/superpowers/specs/2026-12-03-deprecated-cleanup-and-ui-refactor-design.md` (owner approved 2026-12-03). Every worker reads it first; it wins over this file.

**Fleet (owner, 2026-12-03):** Claude and agy only. Supervisor: claude-pro · claude-fable-5-2. Work built by Claude is reviewed by agy (Gemini 4 Hydrogen High); work built by agy is reviewed by Fable.

## Rules for every worker
- Work only in your own checkout and only in the files your lane owns. Commit on your branch. Do not merge, push, or touch `main`.
- Never read or edit `.env`. Never touch `data/`, `output/`, `ForgeBrain/`, `.claude/skills/forge-short/voices|sfx|music`, or anything outside your checkout.
- Never start docker, a video job, the dashboard, or anything that uploads, publishes or schedules.
- Never create junctions. If you need `node_modules`, run `npm ci` in that folder of your checkout. Never `rm -rf` a folder that may hold junctions.
- Before deleting a group of files, prove nothing live uses it: trace imports from `dashboard/server/app.js`, the launcher, `dashboard/server/forgeShort/*`, `.claude/skills/forge-short/**` and `docker-compose.yml`, and grep for path strings built at run time. When unsure, keep the file and say so in your report.
- Files git does not track are never deleted by a worker: list them in your report.
- `python tools/license_check.py` must pass on every commit (the pre-commit hook runs it).
- End your report with: what you removed (files and line counts), what you kept and why, test results with the exact command and numbers, anything left open, and a section `Brain note:` of up to 3 lines.

## Cleanup lanes
| Lane | Owns | Builder | After |
|---|---|---|---|
| C1 server pipeline | `dashboard/server/**`, `scripts/supervisor/start_codebuilt_dashboard.mjs`, `scripts/start_dashboard.ps1`, `start.cmd` and other launchers, `.claude/skills/forge-short/tools/import_draft.mjs` | Claude Sonnet | - |
| C2 Python, tools, paths, skills | `blender_worker/**`, `narrative_factory/**`, `tools/**` (not `license_check.py`, `hooks/`, `asset_library.py`), `paths/**`, `tests/**`, `.claude/skills/codebuilt-*`, `.claude/skills/forge-short/SKILL.md` (maps route only), `licenses/register.json` | Claude Sonnet | - |
| C3 small server leftovers (spec 1c: Gemini key path, psychology, engines, uploader, dead endpoints) | `dashboard/server/**` | Claude Sonnet | C1 merged |
| C4 client leftovers (spec 1c "Old pipeline traces in the client", uploader branches, psychology preset, engine field, wording in 1d) | `dashboard/client/**` | agy | - |
| C5 docs, rules, root files (spec 1c Docs, BACKLOG, .env.example; 1e) | `README.md`, `AGENTS.md`, `CLAUDE.md`, `docs/**` (not `docs/superpowers/`), `.env.example`, `scripts/supervisor/fleet_baton.ps1` | agy | - |
| C6 git branches and worktrees (spec 1f) | git only | supervisor | - |

## UI lanes (after all cleanup lanes are merged)
U1 first, then U2 to U6 in parallel; file ownership as in the spec, "Lanes for the fleet".

## Merge gate (supervisor)
No video job running, Overwatch not running; merged tree passes `npm test` in `dashboard/server`, `node --test tests` and `npm run build` in `dashboard/client`, and the licence check; then restart the dashboard.
