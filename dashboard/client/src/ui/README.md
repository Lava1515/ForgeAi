# Shared parts (`src/ui`)

Written by claude-pro · Sonnet 5.5, lane U1, 2026-12-03. For the five workers who convert the pages (U2 to U6).

**The rule:** the look does not change. Colours (`ink`, `ember`), the Geist font, lucide icons, the left sidebar and every label stay.
These parts were made to look like the hand-written controls the pages use today, so replacing a hand-written control with a part should change nothing you can see, except the two things the owner asked for: a visible keyboard focus ring everywhere, and a label on every control.

Import like this: `import Button from '../ui/Button.jsx'` (default export; `StatusDot`, `SectionHost`-style helpers are named exports where noted).
If a part is missing something your page needs, add a prop to the part in a small commit and say so in your report. Do not copy the part into your page. Never remove or rename a prop.

## The parts

| Part | What it is | Props (all optional unless marked) | Example |
|---|---|---|---|
| `Button` | the one button | `variant` primary / **secondary** / ghost / danger; `size` sm / **md** (`lg` kept for old callers); `icon`, `iconRight` (lucide component or element); `loading` (spinner, disabled, keeps width); any button prop; `ref` | `<Button variant="primary" icon={Play} loading={busy} onClick={start}>Make a short</Button>` |
| `IconButton` | square icon-only button | `icon` (required), **`aria-label` (required)**, `variant` ghost / secondary / danger, `size` sm / md, `loading`; title defaults to the label | `<IconButton icon={RefreshCw} aria-label="Refresh library" onClick={load} />` |
| `Field` | label + help + error around one control; wires `htmlFor`, `id`, `aria-describedby`, `aria-invalid`, `aria-required` | `label`, `help`, `error`, `required`, `hideLabel`, `id`/`htmlFor` | `<Field label="Name" error={err} required><Input value={v} onChange={..} /></Field>` |
| `Input` | text, number, time, datetime-local, search … | `size` **md** (dialog forms) / sm (compact) / lg (the h-11 `.input`), `invalid`, `mono`, any input prop | `<Input size="sm" mono placeholder="UC..." />` |
| `Textarea` | multi-line | `size` md / sm, `invalid`, `mono`, `resizable` (false = no drag handle), `rows` | `<Textarea rows={4} resizable={false} />` |
| `Select` | native select, same look | `size`, `invalid`, `options` (`['a','b']` or `[{value,label,disabled}]`) or `<option>` children | `<Select value={v} onChange={..} options={routes} aria-label="Route" />` |
| `Checkbox` | native checkbox + clickable label | `label`, `description`, `tone` accent / success, any checkbox prop | `<Checkbox label="Auto-scroll" checked={on} onChange={..} />` |
| `Toggle` | on/off switch (`role="switch"`) | `checked`, `onChange(nextBoolean)`, `label`, `disabled`, `aria-label` if no label | `<Toggle checked={on} onChange={setOn} label="Debug logs" />` |
| `Tabs` + `TabPanel` | the section switch (Library, Insights, Voices); arrow keys, Home, End | `tabs` `[{id,label,icon?,count?}]`, `value`, `onChange(id)`, `label`, `variant` segmented / underline, `idPrefix` (give the same one to `Tabs` and every `TabPanel`, or they are not linked for screen readers); `TabPanel`: `idPrefix`, `id`, `active`, `keepMounted` | `<Tabs label="Library section" tabs={sections} value={s} onChange={setS} idPrefix="lib" />` |
| `Spinner` | turning ring | `size` sm / md / lg, `label` | `<Spinner label="Loading videos" />` |
| `Skeleton` | shimmering placeholder (uses `.skeleton`) | `className` (size), `lines` | `<Skeleton className="h-3.5 w-4/5" />` |
| `EmptyState` | "nothing here" box | `icon`, `title`, `description` (or children), `action` (a node, e.g. a Button), `className` | `<EmptyState title="No videos" action={<Button onClick={go}>New Video</Button>} />` |
| `ErrorState` | "this did not load" box | `title`, `message`, `onRetry` (adds Retry), `retrying`, `className` | `<ErrorState message={error} onRetry={load} />` |
| `Modal` | the one pop-up: focus trap, Escape, ARIA, returns focus; stacks (only the top one reacts to Escape) | see below | see below |
| `Badge`, `StatusDot`, `Banner`, `PageHeader`, `Panel`, `StatTile` | as before; unchanged apart from `Badge` using `text-caption` | unchanged | |

### Modal

* `layout="simple"` (default, what `PipelineControls` uses): padded panel, `title`, body, `footer` buttons at the right.
* `layout="sheet"` (for `ChannelModal` and `ProductModal`; `PublishYouTube` itself is a panel inside them, not a pop-up): header bar with `icon`, `title`, `description` and an X; the body scrolls inside the panel (`bodyClassName`, default `p-6`); the footer bar stays at the bottom (`footerAlign` between / end).
* `size` sm / md / lg / `wide` / xl = max width 24 / 28 / 42 / 48 / 56 rem. `ChannelModal` is `wide`, `ProductModal` is `xl`. The sheet is `max-h-[92vh]`; `ProductModal` was 90vh, pass `className="!max-h-[90vh]"` if you want it identical.
* `headerSize="sm"` is the `ProductModal` header (small icon box, text-sm title, `description` line under it).
* `onBeforeClose` is asked before Escape, a backdrop click and the X close it. Return `false` (or a promise of `false`) to keep it open, for "you have unsaved changes".
  It is not asked when you just set `open` to false yourself.
* `closeTestId` puts a `data-cy` on the X (ProductModal used `modal-x-close`). `data-autofocus` on an element decides what gets focus first.
* `role="alertdialog"` for the daily-limit confirmation in `PublishYouTube`: that one is the default (simple) layout with `size="sm"`, no header bar and no X, not a sheet.

```jsx
<Modal layout="sheet" size="wide" icon={Tv} title="Channel settings" description="Name, slots, sign-in."
  onClose={onClose} onBeforeClose={() => !dirty || window.confirm('Discard changes?')}
  footer={<><Button variant="danger" size="sm">Delete channel</Button><Button variant="primary" size="sm" loading={saving}>Save</Button></>}>
  ...fields...
</Modal>
```

## Tokens (in `tailwind.config.js`)

Colours `ink` and `ember` are unchanged. Everything below only adds names; nothing existing changed.

| Kind | Names | Replaces |
|---|---|---|
| Font size | `text-micro` 9.5px, `text-2xs` 10px, `text-caption` 11px, `text-compact` 13px (no line height, exactly like the arbitrary values) | `text-[9.5px]`, `text-[10px]`, `text-[11px]`, `text-[13px]` |
| Layers | `z-raised` 10, `z-header` 20, `z-drawer` 30, `z-handle` 40, `z-overlay` 50 | `z-10`…`z-50` |
| Radius | `rounded-control` 0.625rem, `rounded-panel` 1rem, `rounded-pip` 2px | `rounded-[var(--radius-control)]`, `rounded-[2px]` |
| Shadow | `shadow-panel`, `shadow-glow-ember`, `shadow-dot-ember`, `shadow-dot-success` | `shadow-[0_0_24px_-4px_rgba(255,90,31,0.6)]` and the two 8px dots |
| Control height | `min-h-control-sm` 32px, `min-h-control` 36px, `min-h-control-lg` 40px, `min-h-touch` 44px (also `h-`, `w-`, `min-w-`) | `min-h-[32px]`, `[36px]`, `[40px]`, `[44px]`, `min-w-[32px]`, `[36px]`, `[40px]`, `[44px]` |
| Status colours | `success` = emerald, `warning` = amber, `danger` = rose, `info` = ember (nothing blue is used anywhere); full scales, e.g. `text-danger-300`, `bg-success-500/15`, `border-warning-500/30` | `text-rose-300`, `bg-emerald-500/15` … when the meaning is a status |

Still arbitrary on purpose (each is a layout decision of one page, for the lane that owns that page): `w-[330px]`, `max-w-[calc(100vw-5rem)]`, `min-w-[820px]`, `max-w-[220px]`, `max-h-[60vh]`, `tracking-[0.12em]` (inside `.label`).
`w-[330px]` and `w-72` are on the spec's mobile list: make them responsive (for example `w-[min(20.625rem,calc(100vw-2rem))]`).

## Today's hand-written classes → use this part

| You see in a page | Use |
|---|---|
| `w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm … focus:border-ember-500/70 … shadow-inner` (`<input>`, ChannelModal, Growth) | `<Input>` (md) |
| same on a `<textarea>` / `resize-none` | `<Textarea resizable={false}>` |
| same on a `<select>` | `<Select>` |
| `w-full bg-ink-950 border border-ink-800 rounded-lg px-3 py-2 text-xs …` (Publish box, log drawer filter) | `<Input size="sm">` / `<Select size="sm">` |
| class `input` (+ `w-full`, `!h-10` …) on an `<input>` (sign-in boxes, pause reason) | `<Input size="lg">` (for `!h-10 !text-[13px]` pass `className="!h-10 !text-compact"`) |
| `rounded-lg bg-ink-900 border border-ink-700 px-3 py-2 text-sm` (`FIELD` in MakeShort) | `<Input>` / `<Select>` (md); it is a little taller and darker-bordered than FIELD: accept the small difference or pass `className` |
| `FIELD = 'input w-full text-sm'` (VoiceLab) | `<Input size="lg">` |
| `<label className="block text-xs font-medium text-ink-300 mb-1.5">` + control | `<Field label=…>` |
| `<input type="checkbox" className="accent-ember-500">` + `<label>` | `<Checkbox label=…>` (`tone="success"` for `accent-emerald-500`) |
| a button that flips a boolean and looks like a switch | `<Toggle>` |
| `<button className="btn btn-secondary …">` | `<Button>`; `btn-ember` / `btn-primary` → `variant="primary"`; `btn-danger` → `variant="danger"` |
| `<button className="chip …">` that is an action | keep the `chip` class (a `Button` is lighter, has another border and no mono font, so it would change the look); only make sure it has `type="button"` and a label |
| `<button className="p-1.5 … hover:bg-ink-800">` holding only an icon (close, copy, refresh) | `<IconButton aria-label=…>` |
| `<div role="radiogroup">` of `chip` buttons (`SectionHost`, Library/Insights/Voices) | `<Tabs>` + `<TabPanel>` |
| the tab strip with `border-b-2 border-ember-500` (ChannelModal) | `<Tabs variant="underline">` |
| `<RefreshCw className="animate-spin">` / `<Loader2 className="animate-spin">` | `<Spinner>` |
| `<div className="skeleton …">` | `<Skeleton>` |
| a bordered "nothing here" box written by hand | `<EmptyState>` |
| a `<Banner tone="error">` with a Retry button for a failed load | `<ErrorState>` (page-sized) or keep the Banner (small) |
| `fixed inset-0 z-50 … bg-ink-950/80 backdrop-blur-sm` + own panel (ChannelModal, ProductModal) | `<Modal layout="sheet">` |
| the daily-limit box in `PublishYouTube` (`max-w-sm`, `role="alertdialog"`) | `<Modal size="sm" role="alertdialog">` (simple layout) |
| `text-[11px]` etc. | `text-caption` etc. (table above) |

## To remove when the pages are converted

Not done in U1, because pages still depend on them. The first two are marked by a comment in `src/index.css`.

| What | Where | Remove when | Lane |
|---|---|---|---|
| Mobile rule that forces every `.grid[class*="grid-cols-2/3/4"]` to one column | end of `index.css`, inside `@media (max-width: 767px)` | every page sets its own mobile columns (`grid-cols-1 sm:grid-cols-2 …`) and has been looked at at 390 px | U2 (shell) removes it after U3 to U6 have merged; each of U3 to U6 must add the explicit mobile classes to its own grids first |
| `.text-ink-500` / `.text-ink-600` / `.placeholder-ink-5xx/6xx` override (both render as ink-400) | `index.css`, above `.ui-badge` | no file under `src/` uses `text-ink-500`, `text-ink-600` or `placeholder-ink-5xx/6xx` for text any more (use `text-ink-400`; the shared parts already do) | U2, last, after a grep over `src/` is empty |
| Duplicate CSS variables (`--color-*`, `--radius-*`, `--shadow-panel`, `--type-title`) | top of `index.css` | `.panel`, `.modal-panel`, `.page-title`, `.ui-*` rules are rewritten with the tokens above | U2 |
| `.btn*`, `.chip*`, `.input`, `.modal-panel` classes | `index.css` | no page uses them directly (the parts still do; keep them while the parts use them) | stays; not planned |
| `size="lg"` of `Button` | `Button.jsx` | nobody uses it today (checked); delete if still unused after conversion | any lane, optional |

## Notes for the next workers

* The mobile CSS makes every `button`, `.btn`, `.chip` and `.input` at least 44px tall below 768px. The parts rely on it (`Toggle` keeps its small switch inside a full-height button for that reason).
* `Button` with `loading` and no icon puts the spinner over the label and keeps the width. With an icon, the spinner replaces the icon (as before).
* `Field` finds its control through context, so the control may sit inside other markup (an icon wrapper, for example).
* Do not put a part in a loop of 100+ items without need; they are plain components, but `Tabs`/`Modal` are meant for one or a few instances.
* Checks: `node --test tests/makeShort.test.mjs tests/ui.test.mjs` and `npm run build` in `dashboard/client`. Before-pictures: `output/agent-jobs/ui-refactor-1203/before/` in the main checkout; take the same set with `node tests/shots.mjs <folder>` (read-only: only GET requests leave the browser).

## What changed on the pages when the parts were extended (lane U1)

Every existing `<Button>` now shows a ring on keyboard focus (rose on `danger`) in place of the plain outline, and a darker fill while pressed; a loading button says so to screen readers. `Badge` and `StatusDot` use the named 11px size (same size as before). The simple `Modal` (Pause and Stop dialogs) can scroll when it is taller than the screen. Nothing else on the pages changed.

## Data: one request wrapper, one polling hook

* `request(endpoint, options)` is exported from `src/services/api.js`. Every server call goes through it (it adds the channel header and turns a failed answer into an Error with the server's message). A page that still calls `fetch` directly moves that call into a small file `src/services/<area>Api.js` that imports `request`; only lane U2 edits `api.js` itself.
* `usePolling(fn, ms, { enabled, immediate, whenVisible })` in `src/hooks/usePolling.js` replaces a hand-written `setInterval` in an effect. See the comment at its top.
