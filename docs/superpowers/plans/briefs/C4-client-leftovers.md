# Lane C4: remove retired leftovers from the dashboard client

You are worker C4 in a cleanup of the ForgeAi repo. You are in your own git checkout (a worktree of the repo). Do the work yourself; start no subagents.

Read first, fully: `docs/superpowers/plans/2026-12-03-deprecated-cleanup-and-ui-refactor.md` (rules for every worker, they bind you) and `docs/superpowers/specs/2026-12-03-deprecated-cleanup-and-ui-refactor-design.md` (sections "Constraints", "1c", "1d", "Anti-goals").

You own `dashboard/client/**` only (never `dashboard/client/dist`, never `node_modules`). Touch nothing else. This is a removal lane, NOT a redesign: do not restyle, rename components, or change layout.

Remove, each only after you have read the code and confirmed it is a leftover:
1. `src/components/ChannelModal.jsx`: the "Psychology & Mind" genre preset; the `engine` state (defaults to 'classic') and its field in the save payload and any control that shows it.
2. `src/components/PublishYouTube.jsx` and `src/components/Scheduled.jsx`: the branches for `publish_mode === 'uploader'` ("Uploaded by the old uploader"). You cannot read `output/`, so a draft may still carry that mode: keep one short read-only fallback line of text for it rather than crashing.
3. `src/runProgress.js`: the old pipeline stage names (`stage1_research`, `stage2_creative`, `stage3_comfyui`, `stage4_packager`), and the sidebar progress bar in `src/components/Sidebar.jsx` (and `MobileNav.jsx` if it has one) built on them. First check, read-only, what the server's `/api/status` and `/api/events` stream still send for a running "Make a short" job (`dashboard/server/forgeShort/jobs.js`, `routes/runs.js`, `routes/control.js`). If the bar can never fill for a forge-short job, remove it; if it can, keep it and remove only the dead stage names.
4. `src/components/GlobalLoggerDrawer.jsx`: log-source filters for sources the server no longer emits (candidates `GEMINI`, `COMFYUI`, `PACKAGER`, `RESEARCH`; check which source names the server still emits before removing each); replace the empty-state text "Start a Studio video or a Shorts batch" with a true sentence about Make a short.
5. `src/services/api.js`: orphan comments ("Standalone Voiceover Studio", "Psychology Research", "Wan backend", "Story3D T11 / KAN-299") and any exported function that no file imports.
6. `public/story3d/` if nothing in `src`, `index.html` or `dashboard/server` references it.
7. `src/index.css`: classes nothing references (`.segmented-control`, `.segmented-control-option`, `.ui-field-label`, `.ui-field-help`) and CSS variables nothing uses. Grep before each removal.
8. Wording (spec 1d): in `src/components/AntigravityAccount.jsx` change user-visible "Gemini CLI" / "Gemini calls" wording to "agy"; in `src/components/PipelineControls.jsx` change wording that speaks of an "autonomous pipeline" or "worker processes" to plain words about video jobs. Keep the controls and their behaviour exactly.

Do not remove: the agy and Claude account widgets, Pause/Start/Stop, anything Make a short, Library, Publish, Schedule, Voices, Channels or Growth use.

Checks: `npm ci` in `dashboard/client`, then `node --test tests` and `npm run build` must both pass (the build writes `dist` in your checkout only; do not commit `dist` if it is ignored). Afterwards grep the client for `psychology`, `uploader`, `classic`, `stage1_`, `story3d`, `KAN-` and list what remains and why.

Commit on your branch in clear commits. Do not merge or push.

Report as the plan's rules say: each removal with file and what was removed, anything you kept because it is still live (with the evidence), check results with commands and numbers, your branch name and last commit id, and `Brain note:` signed with `agy` and your model name.
