# Remove deprecated code and refactor the dashboard UI: design

Written 2026-12-03 by claude-pro · claude-fable-5-2 from the owner's request and answers of that evening.
Items marked **(owner)** are his decisions. Items marked **(my call)** are mine and he can overrule them.

## Intent

ForgeAi makes videos one way today: the "Make a short" page runs the `forge-short` skill as a job, the draft lands
in the Library, and the owner publishes or schedules it to YouTube. Around that sit Voices, Channels and Growth.
The repo still carries the earlier ways of working: the automatic code-built pipeline, the uploader, the classic
engine, psychology research, a Gemini API-key path, Codex fleet rules, and several hundred old branches. This
makes every change slower and riskier, and agents keep reading rules that are no longer true.

Two projects, in this order:

1. **Cleanup**: remove everything deprecated, so what is in the repo is what is used.
2. **UI refactor**: rebuild the inside of the dashboard client so it is consistent and easy to change, without
   changing how it looks or where things are.

Cleanup goes first because it removes server routes and fields the UI still touches.

## Goals

- After cleanup, every file on main is used by the live flow, is a test of it, or is a current document.
- No instruction anywhere in the repo tells an agent to use Codex, Sol or Luna. **(owner)**
- No code path calls a paid AI API with a key (project rule 4).
- The dashboard works exactly as before for: Make a short (manual, auto mode, trending scan, three openings,
  reviewer with fix round, redo voice), Library, Publish and Schedule with channel picker, Scheduled, Channel
  stats, Growth, Voices (voice builder and built-in speakers), channel switcher and channel form, Pause, Start
  and Stop, the Claude and agy account widgets, the log drawer.
- After the UI refactor, a page is built from shared parts, no component file is over about 300 lines, and all
  server calls go through one wrapper.

## Non-goals

- No new features, no new pages, no change of navigation, colours or font. **(owner: "same look, rebuilt cleanly")**
- No framework or styling-library change: React 19, Vite 6, Tailwind 3.4 stay. No new dependency unless it passes
  the install rule in `CLAUDE.md` (Fable approval, licence register). The plan should need none.
- No change to how videos are made, to the `forge-short` skill's behaviour (except the maps fix below), or to
  publishing rules.
- No rewriting of history in `licenses/register.json`: entries whose check was done by Codex stay as evidence.

## Anti-goals (would make this a failure even if it "works")

- A running video job breaks because a mounted file changed under it.
- A draft, voice, channel, token or schedule is lost or changed. Nothing under `data/channels.json`,
  `data/active_channel.json`, `data/tokens`, `data/youtube_token.json`, `data/trends`, `data/themes.json`,
  `data/claude`, `data/agy`, `output/`, or `.claude/skills/forge-short/voices|sfx|music` is touched.
- Anything is uploaded, published or scheduled, or a channel's slots or limits change (project rule 6).
- The owner opens the dashboard and has to relearn it.
- Unmerged work or unsaved changes disappear.

## Constraints

- **Fleet (owner):** Claude and agy only. Different-family review before each merge: agy reviews Claude's work,
  Claude reviews agy's. When only Claude can review, Fable reviews anything and Opus reviews Sonnet or Haiku work.
  Each worker has its own worktree, made with `git worktree add` from local main, and its own files.
- **Running jobs:** before any merge, check for unfinished runs (`output/drafts`, `output/agent-jobs`, the
  dashboard's active jobs) and for the Overwatch process. Merge only when nothing runs; restart the dashboard
  after; rebuild the client with `npm run build` in `dashboard/client` (dist is mounted).
- **Junctions:** never `rm -rf`, `rmdir /S` or `git worktree remove --force` a folder that may hold junctions.
  Unlink `node_modules` junctions first with `cmd.exe //d //c rmdir`.
- **Tests:** run the full server suite and the client test in the worktree before landing. Tests are deleted only
  together with the code they test.
- The licence check (`python tools/license_check.py`) must pass on every commit.

## Part 1: cleanup

### 1a. Remove the code-built pipeline **(owner: remove it all)**

Nothing in the client or in the forge-short skill starts it; only `POST /api/codebuilt/start` and
`/api/codebuilt/runs` do.

Remove:

- Server routes: `codebuilt.js`, `codebuiltRuns.js`, `videoResearch.js`, `jobProgress.js`, `jobArtifacts.js`,
  `services.js`, `middleware/auth.js`, and their mounts in `app.js`.
- `dashboard/server/episode/codebuilt/*` and `episode/engines/codebuilt/*`, `episode/facts.js`, `queue.js`,
  `channel.js`, `routes/autoChoices.js`, `askRole.js`, `stepTiers.js`, **except** the live pieces listed below.
- The server tests that test only those modules (about 60 files), and the two test entries in
  `dashboard/server/package.json`. Fix the `start` script, which points at a file that does not exist.
- `blender_worker/codebuilt/*` except `library.py`, `__init__.py`, `assets/`, and the map kit (1b).
- `narrative_factory/codebuilt/` (`post/*`, `qa/*`), `narrative_factory/tests/` for it,
  `narrative_factory/test_e1_voice_deliveries.py`, `tests/fixtures/overlay/`.
- `tools/codebuilt/` (images, probes, `dry-teardown-plan.mjs`), `tools/render_benchmark_*`.
- `paths/codebuilt.json`, `paths/author-caps.json`, `paths/schema.json`.
- Skills no live flow loads: `codebuilt-author`, `codebuilt-scene-generation`, `codebuilt-art-direction`,
  `codebuilt-growth`. Also `ForgeBrain/skills/CODEBUILT-SKILL-MAP.md` is marked superseded (not deleted; vault rule).
- Launcher settings only the pipeline reads: `FORGEAI_AUTHOR_SESSION`, `FORGE_HYPERFRAMES_*`,
  `FORGEAI_ACESTEP_MUSIC`.

Keep (live, proven by imports):

- `episode/codebuilt/draftAdapter.js`, `lengthCheck.js`, `bundle.js`, `lookCall.js`, `loopErrors.js`, and
  `routes/factoryClient.js`. **(my call)** Move these out of `episode/codebuilt/` into a folder whose name says
  what they are (for example `dashboard/server/drafts/` and `forgeShort/`), and update
  `.claude/skills/forge-short/tools/import_draft.mjs`. Keep `draftTags` test.
- `blender_worker/codebuilt/library.py`, `__init__.py`, `assets/`, `assets/catalog.json`.
- The voice service: `narrative_factory/server.py`, `voice.py`, `aligner.py`, `captions.py`, `tts_engine.py`,
  `config.py`, `logs.py`, `story_tone.py`, Dockerfile, requirements.
- `scripts/supervisor/start_codebuilt_dashboard.mjs` is the real dashboard launcher. **(my call)** Rename it to
  `scripts/start_dashboard.mjs` and update `start_dashboard.ps1`; the rest of `scripts/supervisor/` goes.
- Skills forge-short names: `codebuilt-direction`, `-script`, `-look-review`, `-publish`, `-journey`, `-history`,
  `-maps`, `-teardown`. **(my call)** Keep their names (forge-short refers to them by name); reword only the
  sentences that say "loaded by the pipeline at step X".

Method the builder must follow: the scouts' lists rest on import-graph greps. Before deleting each group, the
builder re-proves it with a fresh import trace from `app.js`, the launcher, `forgeShort/*` and the skill's tools,
and looks for path strings built at run time. `episode/voice.js` and `episode/artifacts.js` were not fully traced:
trace them, remove only if dead.

### 1b. Keep the map kit and make the maps route work **(owner)**

Keep `blender_worker/codebuilt/maps.py`, `sets/world_map.py`, `sets/globe.py`, `mapdata/`, whatever those import
from the kit (the builder traces this; expected: parts of `stage`, `materials`, `anchors`), and their tests.
Fix the `codebuilt-maps` skill and the maps route in `forge-short/SKILL.md` so the import path is the one a
forge-short job really has (today the skill says `/kit`, the old container path). Proof: a Blender script that
imports the map kit the way the skill says, builds one country highlight and renders one still frame, run inside
a job folder. No full video.

### 1c. Smaller leftovers

- **Gemini API-key path:** cut `callGemini`'s API tail and key handling from `routes/gemini.js`, the key errors in
  `trends.js` and `youtube.js`, `GEMINI_API_KEY`, `GEMINI_CLI_ONLY`, `GEMINI_MID_MODEL`. The agy and Claude CLI
  chain in the same file is live and stays. Callers that used the API path must keep working through the CLIs.
- **Uploader:** `UPLOADER_SHARE`, the "uploader inbox" warning in `forgeShort/jobs.js`, `publish_mode ===
  'uploader'` branches in `PublishYouTube.jsx` and `Scheduled.jsx`, `data/uploader/handover.key`.
  **(my call)** Keep the deny rules in `forgeShort/guard.js` and `cli.js` that stop a job from touching an
  uploader folder or uploading: they are fence rules, cheap, and the fence is one of the few tested things.
  First check `output/drafts` for drafts whose `publish_mode` is `uploader`; if any exist, keep the read-only
  display branch.
- **Psychology:** `routes/psychologyResearch.js`, `/api/channels/research-rules`, the `*_psychology_rules` fields
  written by `channelsManager.js`, the "Psychology & Mind" preset in `ChannelModal.jsx`. Existing fields in
  `data/channels.json` are left as they are and ignored.
- **Classic and other engines:** `ENGINES` in `channelsManager.js`, the `engine` field in `ChannelModal.jsx`,
  `routes/preschoolEnvironments.js` if nothing live needs it, content types `studio_video`, `director_video`,
  `cutaway3d_video` in `products.js` (first check no draft in the Library has those types; if one does, keep
  display support).
- **Old pipeline traces in the client:** stage names in `runProgress.js` and the sidebar progress bar built on
  them, log filters `GEMINI`, `COMFYUI`, `PACKAGER`, `RESEARCH`, the "Start a Studio video" text, orphan comments
  in `api.js`, `public/story3d/`, unused CSS classes.
- **Dead endpoints:** `/api/gemini/dismiss-fallback`, `/api/runs/active`, `COMFYUI_URL` and `N8N_URL` in
  `control.js` and `/api/status`.
- **Files tracked by git** (recoverable): `scripts/supervisor/fleet_baton.ps1`,
  `tools/asset_library_people_build.py` and `_merge.py`.
- **Files git does not hold** (a delete cannot be undone): `.superpowers/` (Codex and Sol ledgers),
  `data/narrative_shorts/runs` (185 MB, no reader found), `data/uploader/handover.key` (may already be gone),
  `data/trends/kids_kids.json` and `kids_preschool.json`. **(my call, after the builder check)** The builder
  does not delete these. It confirms nothing reads them and puts them on a list; the supervisor shows the owner
  the list with sizes and deletes only what he says yes to. The rest of `data/trends` is never touched.
- **Docs:** delete finished plans and research (`docs/plans/2026-11-14-*`, `2026-11-15-content-growth-lanes.md`,
  `2026-11-20-channels-and-publishing-guide.md`, `2026-11-21-channels-plan.md` if finished, the 2026-11-13 to
  11-15 research files, render benchmark docs, `C1-HYPERFRAMES.md`). Keep `forge-short-fence.md`,
  `forgeif-playbook.md`, `2026-11-13-teardown-model-sources.md`. Fix references to documents that do not exist.
- **`docs/BACKLOG.md`:** **(my call)** replace the 450-line file with a short current one: what is open now
  (nothing from F6 to F11, they belong to the removed pipeline) and a pointer to git history for the old log.
- **`.env.example`:** remove Gemini keys, `YOUTUBE_API_KEY` if no reader, `COMFYUI_URL`, `N8N_URL`, the comment
  about a script that does not exist. `.env` itself is never read or edited by an agent; the owner is told which
  lines he can delete.
- **`licenses/register.json`:** entries for things removed in this cleanup (`inter-bold-c1`, `hyperframes`,
  `music:synthesized`, and `naturalearth:*` only if the map kit did not need it, which it does) are marked
  not-in-use the way the register already does it, not deleted. Blocked entries stay as the block list.

### 1d. Kept on purpose **(my call)**

- **Auto release code** (`routes/autoRelease.js`, loop entry, tests): stays, switched off. The owner said on
  2026-11-14 he wants auto release eventually, and project rule 6 names it. Nobody switches it on.
- **Daily maker** (`forgeShort/dailyMaker.js`): stays, off, until the owner says how many and when.
- **agy account widget** in the sidebar: stays; its "Gemini CLI" wording becomes "agy".
- **Pause, Start, Stop:** stay; wording that speaks of an "autonomous pipeline" is updated.

### 1e. Rules and root files

- `CLAUDE.md` rule 2 and `AGENTS.md`: the fleet sentence becomes (owner approves this wording by approving
  this document): "Fleet (owner, 2026-12-03): Claude and agy only, no Codex. A Claude model supervises; at most
  4 Claude workers and 15 agy workers (5 each on the nintendo, clash and folk_guy accounts) at once; fewer is
  fine." The review sentences stay. `AGENTS.md` rule 6 is brought in line with `CLAUDE.md` rule 6 and gets the
  install paragraph.
- `README.md` is rewritten to describe Make a short and the real folders.
- Authorship comments like `// codex · gpt-6.1-sol · date` in files that stay are left alone: they say who wrote
  a line, they do not tell anyone to use Codex.

### 1f. Git **(owner: merged only)**

- Delete the 280 local branches merged into main and remove their worktrees when the worktree is clean
  (junctions unlinked first, no `--force`). Run `git worktree prune` for missing ones.
- Leave untouched: the 14 unmerged branches (list in the session note) and the worktrees `t3-0a8189d3` and
  `t3-6c078cb3` with unsaved changes.
- Before deleting, write the list of branch names and their commit ids to
  `output/agent-jobs/cleanup-1203/branches-before.txt`, so any of them can be brought back.
- Nothing is pushed or deleted on GitHub in this work. The owner decides that separately.

## Part 2: UI refactor **(owner: same look, rebuilt cleanly)**

Done after Part 1 is merged. Follows the `redesign-existing-projects` skill's rules: work with the existing
stack, improve what is there, small reviewable steps, test after each.

### What changes

1. **Shared parts in `src/ui/`.** Add `Input`, `Select`, `Textarea`, `Field` (label, help, error), `Checkbox` or
   `Toggle`, `IconButton`, `Tabs` (section switch), `Spinner` or skeleton, and extend `Button` (primary,
   secondary, ghost, danger; sizes; loading). Every page uses them; raw `<button>`, `<input>`, `<select>` with
   hand-written classes disappear (about 55 controls today). Every control has a label and a visible keyboard
   focus ring.
2. **One pop-up.** `ChannelModal`, `ProductModal` and `PublishYouTube` use `ui/Modal` (focus trap, Escape, ARIA)
   instead of their own overlays.
3. **One set of design tokens.** Colours, spacing and type sizes live in `tailwind.config.js`; the duplicate CSS
   variables, the `text-ink-500/600` override, the rule that forces every grid to one column on mobile, and
   arbitrary sizes like `text-[11px]` are replaced with named steps. The colours and Geist font do not change.
   Geist is served from the project instead of Google's CDN only if that needs no new licence entry beyond one
   register line (Geist is OFL); otherwise leave the CDN.
4. **Split the big files** by responsibility, each part under about 300 lines:
   - `App.jsx` → shell, plus hooks `useHashRoute`, `useStatus` (the 4 s poll), `useChannels`, `useEventStream`
     (the SSE log and task reducer). `Sidebar` gets its data from hooks or a small context, not 16 props.
   - `Growth.jsx` → report, strategy editor, ideas, A/B tests.
   - `ChannelModal.jsx` → identity, YouTube sign-in, schedule slots, Make a short defaults, delete.
   - `Voices.jsx`, `GlobalLoggerDrawer.jsx`, `ProductsCatalog.jsx`, `MakeShort.jsx` likewise.
5. **One data layer.** All calls go through `services/api.js` (the three raw `fetch` calls are moved in, so they
   get the channel header and error handling). One `usePolling` hook replaces the seven hand-written intervals
   and cleans up on unmount. One storage key for the active channel (read the old key once and migrate).
   `isRunning` and `currentStage` are no longer persisted across reloads.
6. **States.** Each page shows loading, empty and error states with the shared parts; failures the user can act
   on appear on screen, not only in the console. Copy timers are cleaned up.
7. **Mobile.** Fixed widths (`w-[330px]`, `w-72`) become responsive; layouts are checked at 390, 768 and 1440 px.
8. **Markup.** `nav`, `main`, `section`, `aside` where they apply; alt text on images.

### What does not change

Routes and tab ids (`nav.js` says never rename an id), sessionStorage and hash behaviour, every server URL, the
text of buttons the owner knows, the order of things on each page, icons (lucide stays), behaviour of every
action. `MakeShort`'s exported helpers that `tests/makeShort.test.mjs` checks keep their names.

### How it is proven

- `tests/makeShort.test.mjs` and the server suite pass.
- **(my call)** Before the refactor, screenshots of every page and pop-up at 1440 and 390 px are saved under
  `output/agent-jobs/ui-refactor-1203/before/`; after each lane the same shots are taken and compared by eye by
  the reviewer. Differences must be explainable as the listed changes.
- A click-through of each page against the running dashboard, without pressing Publish, Schedule, Start or
  anything that makes or sends a video. Make a short is checked up to the filled form, not started.
- `npm run build` succeeds with no new warnings.

### Lanes for the fleet (no two lanes edit the same file)

Lane order matters: U1 first, then the rest in parallel.

- U1 shared parts and tokens (`src/ui/*`, `index.css`, `tailwind.config.js`).
- U2 shell and data layer (`App.jsx`, hooks, `Sidebar`, `MobileNav`, `services/api.js`, `usePersisted.js`).
- U3 Library (`ProductsCatalog`, `ProductModal`, `PublishYouTube`, `Scheduled`, `Library`).
- U4 Insights (`Growth`, `ChannelStats`, `Insights`).
- U5 Voices and New Video (`Voices`, `VoiceLab`, `MakeShort`, `NewVideo`).
- U6 Channel and chrome (`ChannelModal`, `ChannelSwitcher`, `PipelineControls`, account widgets, log drawer).

Cleanup lanes, in parallel where files do not overlap: C1 server pipeline removal, C2 Python, tools, paths and
skills (with the map kit fix), C3 small server leftovers (Gemini key, psychology, engines, uploader), C4 client
leftovers, C5 docs, rules and root files, C6 git branches and worktrees (the supervisor does this one itself).
C1 and C3 both touch `app.js`: C3 starts after C1 merges.

## Left to the builder

Exact file names for the split components and hooks, the internal API of the shared parts, how the import trace
is run, how lanes are split between Claude models and agy accounts, the wording of the new README and BACKLOG.

## Order and checkpoints for the owner

1. Cleanup lanes build on branches, each reviewed by the other family, merged when no job runs. Owner is told
   what was merged and gets a one-screen list of what was removed and how many lines.
2. UI lanes the same way. Owner is asked to open the dashboard once at the end and say if anything feels off.
