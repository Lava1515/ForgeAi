# UI lanes U2 to U6: convert the pages to the shared parts

You are one worker of the UI refactor of the ForgeAi dashboard client (`dashboard/client`, React 19, Vite 6,
Tailwind 3.4). You are in your own git checkout. Your task message names your lane (U2, U3, U4, U5 or U6). Do the work
yourself; start no subagents.

Read first, fully:
1. `docs/superpowers/plans/2026-12-03-deprecated-cleanup-and-ui-refactor.md`: the rules for every worker bind you.
2. `docs/superpowers/specs/2026-12-03-deprecated-cleanup-and-ui-refactor-design.md`: "Part 2: UI refactor", "Non-goals",
   "Anti-goals".
3. `dashboard/client/src/ui/README.md` and the comment at the top of each file in `dashboard/client/src/ui/` and of
   `dashboard/client/src/hooks/usePolling.js`. Lane U1 built these; you use them.

## The owner's decision: same look, rebuilt cleanly

A person who used the dashboard yesterday must find everything in the same place, with the same words, colours and
order, and every action must do exactly what it did. You change how the pages are built, not what they show.
Allowed visible changes, and only these: a keyboard focus ring on controls, a label where a control had none, a
loading, empty or error state where the page showed nothing or only logged to the console, fixed widths that now fit a
phone screen, and one-pixel differences that come from using a shared part. Anything else visible is a fault.

No new dependency. No new feature. No renamed tab id, URL hash, storage key (except U2's one listed migration), server
URL, request body, button text or `data-cy` attribute. Do not edit files of another lane. Do not edit `src/ui/**`,
`tailwind.config.js` or `index.css` (if a shared part lacks something you need, build the page with what exists, and
say what was missing in your report; U2 alone may touch `index.css`, at the very end of its work, see below).

## What every lane does in its own files

1. **Split** each file over about 300 lines into parts by responsibility, in a folder next to it named after the
   component (for example `components/growth/GrowthReport.jsx`). Keep the default export and its props where it is,
   so importers in other lanes do not change. Move code; do not rewrite logic you do not have to. A helper that a
   test imports by name keeps its name and stays exported from the same file.
2. **Shared parts:** replace hand-written `<button>`, `<input>`, `<select>`, `<textarea>`, checkboxes and overlays with
   `Button`, `IconButton`, `Field` + `Input` / `Select` / `Textarea`, `Checkbox`, `Toggle`, `Tabs`, `Modal`, as the
   README's table says, choosing the size and variant that renders the same. Where no part renders the same (the
   README names the `chip` action buttons), keep the classes. Every control ends with a label (visible or
   `aria-label`) and keeps its `data-cy`, `title`, `disabled` rules and handlers.
3. **Tokens:** replace arbitrary values that have a named step (`text-[11px]` -> `text-caption`, `z-[...]`, radii) with
   the names in the README. Leave one-off layout numbers alone unless they break a 390 px wide screen.
4. **Data:** no `fetch(` in a component. Move a raw fetch into `src/services/<area>Api.js` built on the exported
   `request` from `src/services/api.js` (same URL, method, body; the call now also sends the channel header: check
   the server route does not mind, and say so). Replace hand-written `setInterval` polling with `usePolling`, keeping
   the same interval and the same skip-when-hidden behaviour as today. Timers for animation or progress bars stay,
   with their cleanup checked. A `setTimeout` (for "Copied" messages and the like) must be cleared on unmount.
5. **States:** each list or panel that loads data shows a loading state (`Spinner` or `Skeleton`), an empty state
   (`EmptyState`) and an error state the user can see (`ErrorState` or `Banner`, with Retry where a retry makes
   sense) instead of only `console.error`. Keep existing ones; add missing ones. No `window.alert`.
6. **Markup and small screens:** `nav`, `main`, `section`, `aside`, `header` where they fit; `alt` on images; fixed
   widths that overflow at 390 px become responsive (`w-full max-w-...`).

## Never

Never press or call anything that starts, stops, pauses, publishes, schedules, deletes, saves, renames, signs in or
sends, on the owner's running dashboard (http://127.0.0.1:3000): video jobs may be running there. You may load its
pages read-only with `tests/shots.mjs` (it blocks every request that is not a GET). Do not start a second server on a
port. Do not write into `dashboard/client/dist` of the main checkout (`C:/code/ForgeAi`).

## Checks before you report

- In `dashboard/client`: `npm ci`, then `node --test tests/makeShort.test.mjs tests/ui.test.mjs` passes and
  `npm run build` succeeds with no new warnings.
- For each file you converted, compare old and new by reading: list every `className` string you changed on an element
  that is not now a shared part, and why. List every request (URL, method, body) the file made before and after:
  they must be the same set.
- `grep -n "fetch(\|setInterval\|window.alert\|console.error" <your files>`: say what is left and why.
- Line counts of your files before and after.
- You cannot see your pages running (the owner's dashboard serves the old build). Say so. The supervisor takes the
  after-pictures when the lanes are merged; make its job easy by listing, per page, what could look different.

Commit in clear commits on your branch (end each message with a `Co-Authored-By:` line naming your model). Do not
merge or push. Report as the plan's rules say, with the lists above, your branch name and last commit id, and
`Brain note:`.

## The lanes and their files (nobody edits a file outside their list)

**U2, shell and data layer.** `src/App.jsx`, `src/main.jsx`, `src/nav.js`, `src/usePersisted.js`,
`src/services/api.js`, new files under `src/hooks/` (not `usePolling.js`) and `src/app/`,
`src/components/Sidebar.jsx`, `src/components/MobileNav.jsx`, `src/components/Library.jsx`,
`src/components/Insights.jsx`. Split `App.jsx` into a shell plus hooks: `useHashRoute` (the hash and sessionStorage
tab logic, same ids and aliases), `useStatus` (the 4 s status poll, skipped while the tab is hidden), `useChannels`,
`useEventStream` (the `/api/events` log and task reducer). `Sidebar` and `MobileNav` get what they need from the hooks
or one small context instead of a long prop list; their look does not change. One storage key for the active
channel: today `forgeai_active_channel_id` (in `api.js`) and `forgeai.channel.activeId` (in `App.jsx`) both exist;
keep `forgeai_active_channel_id` as the one key, read the other once on start and copy its value over if the first is
missing, then stop writing it. `isRunning` and `currentStage` stop being persisted across reloads (read their uses
first; if another lane's file reads them through props, keep passing them). `Library.jsx` `SectionHost` and
`Insights.jsx` move to `Tabs` + `TabPanel` only if the rendered look is the same. Other lanes' components keep
receiving exactly the props they receive today: do not change a prop name or drop a prop that
`ProductsCatalog`, `Scheduled`, `ChannelStats`, `Growth`, `Voices`, `VoiceLab`, `NewVideo`, `ChannelModal`,
`ChannelSwitcher`, `PipelineControls`, `GlobalLoggerDrawer`, `AntigravityAccount` or `ClaudeAccount` use; list the
props each one gets in your report. Do NOT remove the two rules in `index.css` marked "to remove when the pages are
converted": they are removed by the supervisor after all lanes are merged.

**U3, Library.** `src/components/ProductsCatalog.jsx`, `ProductModal.jsx`, `PublishYouTube.jsx`, `Scheduled.jsx`, new
files under `src/components/library/`, `src/services/libraryApi.js` if needed. `ProductModal` moves onto
`Modal layout="sheet"` (it holds a video player and the Redo the voice controls: the player must still be released
while a voice job runs, as today; read that code and its comments before touching it). The daily-limit box in
`PublishYouTube` becomes `Modal size="sm" role="alertdialog"`. Publish and Schedule must send the same requests in
the same order, with the same confirmation steps. Keep the read-only "old uploader" text.

**U4, Insights.** `src/components/Growth.jsx`, `ChannelStats.jsx`, new files under `src/components/growth/`,
`src/services/growthApi.js` if needed. `Growth.jsx` (about 1,030 lines) splits into the report, the strategy editor,
the ideas list and the A/B tests, each with its own loading, empty and error state; shared state stays in the parent.
Numbers use tabular figures where they are in columns.

**U5, Voices and New Video.** `src/components/Voices.jsx`, `VoiceLab.jsx`, `src/components/episode/NewVideo.jsx`,
`src/components/episode/MakeShort.jsx`, new files under `src/components/voices/` and `src/components/episode/`,
`src/services/voicesApi.js`, `src/services/forgeShortApi.js`. The three raw `fetch` calls (`VoiceLab.jsx`,
`Voices.jsx`, `MakeShort.jsx`) move into those service files. `MakeShort.jsx` exports that
`tests/makeShort.test.mjs` uses (`buildStartBody`, `stateLabel`, `channelFormDefaults`, `ROUTE_LABELS`,
`THINKER_LABELS` and any other it imports) stay exported from `MakeShort.jsx` with the same behaviour, and the test's
source checks (no uploader or YouTube calls on that page) must still pass: read the test first. The audio player and
its progress timer in `Voices.jsx` keep working and are cleaned up on unmount.

**U6, channel and chrome.** `src/components/ChannelModal.jsx`, `ChannelSwitcher.jsx`, `channelList.js`,
`PipelineControls.jsx`, `AntigravityAccount.jsx`, `ClaudeAccount.jsx`, `GlobalLoggerDrawer.jsx`, new files under
`src/components/channel/` and `src/components/chrome/`. `ChannelModal.jsx` (about 740 lines) splits into identity,
YouTube sign-in, schedule slots, Make a short defaults and delete, on `Modal layout="sheet"` with the `underline`
`Tabs` if it has a tab strip today; every one of its form controls gets a `Field` label; the save payload is
byte-for-byte the same object as today for the same input (write down its keys before and after). The fixed
`w-[330px]` popover in `AntigravityAccount.jsx` and `w-72` in `ChannelSwitcher.jsx` fit a 390 px screen. The log
drawer keeps its drag-resize, filters and copy.
