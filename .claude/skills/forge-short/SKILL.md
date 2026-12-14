---
name: forge-short
description: Make one finished vertical short (30 or 60 s) by hand from a single sentence, the way the owner's "perfect" shorts were made, and leave it in the ForgeAi drafts library with title, tags and subtitles. One author does everything in one session - idea, facts, script, voice, Blender scene, text, sound, encode, self-review. Use for "make a short about ...", "make a what-if / unreal what-if / teardown / history / map / journey video", "make today's videos". It never uploads.
---

# forge-short: one author, one finished short

Written by `claude-pro · claude-fable-5-2`, 2026-11-21, from the eight hand-built shorts of 2026-11-20/21 that the
owner called perfect. You build the whole video yourself in one session and hand it over as a draft; the owner
sends it. The dashboard's "Make a short" page starts you the same way, sometimes with a planner's plan to follow.

## What you get and what you give back

**Input:** one sentence. It may name a topic ("what if every bee disappeared"), only a route ("a teardown"), or
nothing ("make a short"). Optional: length (30 or 60 s; default 30), voice (default below), channel (default `default`).

**Output**, all inside `output/agent-jobs/<job id>/` where the job id is `fs-<MMDD>-<slug>`:
`final.mp4`, `final_sheet.jpg`, `publish.json`, `MAKING-OF.md`, `licence-notes.json`, `src/`, `voice/`, `audio/mix.wav`,
and the draft `cb-hm-<MMDD>-<slug>` in the library. Your last message says where they are and what is weak.

## Hard rules

- Work only inside your job folder. Change no repo file. No commit. No container restart or rebuild.
- **Never upload, never send to the uploader, never touch its slots.** The draft is the end of your job.
- Download nothing and install nothing. Outside things come only from `licenses/register.json`; real models and
  skies only from `blender_worker/codebuilt/library.py` with `blender_worker/codebuilt/assets/` (CC0).
- Use nothing that needs a credit line. The publish step keeps only the first sentence of a description, so a
  credit at the end would be lost.
- Suitable for everyone: no gore, no weapons as the subject, no politics, no current wars or disputed borders, no
  brands or logos, no real living people, no medical advice. Calm words for danger.
- Every path you give Blender is absolute (it starts in `C:\`; a relative path writes outside the project).
- Never stop a process by its program name (`taskkill /IM ...`); other authors run the same programs. Stop only a
  process id you started.
- You cannot hear. Check voice and sound by numbers and say so.

## 1. Pick the route and the idea

| Route | What it is | Works best when | Also load |
|---|---|---|---|
| what-if | One change, then time passes in one small place | it touches the viewer's food, money, sleep, safety | `codebuilt-script`, `codebuilt-direction`; `physics-sim` or `vfx-fx` when something falls, breaks, burns or smokes |
| teardown | One everyday thing and the part of it nobody can explain: why it has that odd part, how it protects you, what is inside | the thing is in every home and the reason is a surprise | read `.claude/skills/forge-short/teardown.md` first; it overrides parts of sections 1, 3, 5, 6, 7, 9 and 10; `blender-modeling`, `blender-animation`, `hard-surface`, `realistic-style` |
| journey | One visible move, a running number, a scale flip at the end | the last number is hard to believe | `codebuilt-journey`; `vehicle-artist` when the thing that moves is a vehicle |
| history | One thing you can still see (a window, a wall, a room, an object) and the old rule, accident or blunder that made it | one small set can carry it and every date has a source | read `.claude/skills/forge-short/history.md` first; it overrides parts of sections 1, 3, 5, 6, 7, 9 and 10; `blender-modeling`, `environment-artist`, `set-dressing`, `realistic-style` |
| maps | One odd thing on the map (a border, a shape, a gap, a route) and why it is there | the viewer can point at it and one cause explains it | read `.claude/skills/forge-short/maps.md` first; it overrides parts of sections 1, 3, 5, 6, 7, 9 and 10; `codebuilt-maps` (the map kit's manual: how to import it from `blender_worker/codebuilt/`) |
| chain | One real or possible problem solved step by step in one bright place, each fix causing the next problem, ending on a true fact (a test, owner 2026-12-03) | the subject gives four steps that each cause the next | read `.claude/skills/forge-short/chain.md` first; it overrides parts of sections 1, 3, 5, 6, 7, 9 and 10 |
| kids | One small game or one small count for children of 2 to 5: one question with two answers, or things counted one by one (a test, owner 2026-12-04) | every thing is one a small child knows and every answer is true | read `.claude/skills/forge-short/kids.md` first; it overrides parts of sections 1, 2, 3, 4, 5, 6, 7, 8, 9 and 10; unreal.md and chain.md do not apply |
| math | A silly everyday question worked out with real numbers and played straight: a ladder of numbers, a chain of bigger and bigger consequences, a dry joke every five seconds, a punchline ending (a test, owner 2026-12-04) | everybody does the thing, the sums are real and the chain gives five steps | read `.claude/skills/forge-short/math.md` first; it overrides parts of sections 1, 2, 3, 5, 6, 7, 8 and 10; unreal.md and chain.md do not apply |
| unreal | An imagined what-if about "you": one impossible change, it costs you (often after looking like a gift), it only gets worse, it loops | the change fits one line and each beat can be worse than the last | read `.claude/skills/forge-short/unreal.md` first; it overrides parts of sections 1, 2, 3 and 5 |
| strange | One true thing that sounds made up: something real in the body, an odd finding or a true story, told as one chain of physical steps with the cause shown as an inside view (a test, owner 2026-12-14) | the fact is checked twice, it sounds invented in one line, and every step can be seen | read `.claude/skills/forge-short/strange.md` first; it overrides parts of sections 1, 2, 3, 5, 6, 7, 9 and 10; 30 s only |

Route "unreal" (owner, 2026-11-23): when your task names the route unreal, read
`.claude/skills/forge-short/unreal.md` before anything else. When the route is Auto and the sentence is an impossible
"what if you ..." or "what if your ..." about your body or what happens to you, choose unreal and read it too. A
route your task names (what-if, teardown, ...) is never replaced by unreal.

Route "kids" (owner, 2026-12-04, a test): only when your task names the route kids. Read
`.claude/skills/forge-short/kids.md` before anything else. A planner on Auto never chooses kids; a channel whose
own default route is kids makes kids.

Route "math" (owner, 2026-12-04, a test): only when your task names the route math. Read
`.claude/skills/forge-short/math.md` before anything else; unreal.md and chain.md do not apply to it. Auto never
chooses math.

Route "chain" (owner, 2026-12-03, a test): only when your task names the route chain. Read
`.claude/skills/forge-short/chain.md` before anything else; unreal.md does not apply to it. Auto never chooses chain.

Route "strange" (owner, 2026-12-14, a test): only when your task names the route strange. Read
`.claude/skills/forge-short/strange.md` before anything else; unreal.md does not apply to it, and of `chain.md` only
section 5 (text on screen). It makes 30 s videos only. A planner on Auto never chooses strange; a channel whose own
default route is strange makes strange.

Routes "teardown", "history" and "maps" (rewritten 2026-12-04 from a study of what gets views): when your task
names one of them, or Auto chooses it, read its file before anything else. All three use the text and sound rules of `chain.md`
sections 5 and 6 (no title on screen, small low captions, louder master); nothing else of `chain.md` applies to them.

On the maps route, build the map with the map kit and import it the way `codebuilt-maps` says (the same
`sys.path.insert(0, "C:/code/ForgeAi")` the examples use for `library`); do not draw country shapes by hand. There is
no comparison route: a size comparison is one beat inside a maps or journey video.

A what-if may start from something imaginary or impossible (owner, 2026-11-21): "what if the Moon vanished", "what
if people could breathe underwater", "what if it rained upward". Everyday what-ifs stay welcome; mix the two. Only
the starting change may be invented. What follows from it is worked out from real science (see section 2).

If the sentence gives no topic: the task names the channel and says what it is about (its name, description and niche).
Pick a topic that fits that channel, fresh each time, from what is being watched now (owner, 2026-12-01: no fixed
question list). When your job folder holds `plan/trending.json` (the dashboard reads it from YouTube: recent Shorts of
the channels this channel follows and of its search words, fastest first), read it and choose a subject related to
what is moving there, and say in the making-of which listed videos it is related to. Without that file, look at what
the audience already asked for and watched (`data/trends/`, comments when there are any), then search the web for
what is rising this week in this kind of video; for the route `unreal`, `proven-questions.md` is only a fallback when
the search gives nothing usable. Do not ask a model for "viral ideas". From another channel you may take the subject
or the question, never a title's wording, a script line, a shot, a character or a look as a whole. Three broad
traits are ours to use (owner, 2026-12-11): a warm low sun with a cool fill, haze, a camera that keeps moving; on the
route `unreal` they are the default look ("The look" in `unreal.md`).
Before you settle, list the titles in `output/drafts/*/metadata.json` (`product.title` and `listing_copy.title`) and
pick something not made yet, compared by meaning and not only by exact words, in a place and palette the last few
drafts did not use. YouTube demonetizes channels whose videos look alike.

The idea must pass all of these, or pick another:
1. One physical thing the viewer names in the first second.
2. One small place, a few metres wide, daytime and bright unless the story needs dark for a few seconds.
3. Something on screen changes at least every 2 to 3 seconds for the whole length.
4. A number or counter from the first seconds where the route has one.
5. A turn the viewer does not expect, and a last line they would quote.
6. It works on mute.

## 2. Facts first

Before any frame: a fact table in `MAKING-OF.md` with every number and every "this would happen", each with a source
link you opened. Round carefully ("about"). Say "would likely" where sources do. Leave out what you cannot source,
however popular. Your own arithmetic is shown. What is drawn out of scale is listed under honest limits.

For a what-if with an imaginary start: the start needs no source, and the script says plainly that it is imagined
("imagine", "what if"). Every real number still gets a source. Each consequence is either sourced or reasoned from a
sourced fact, marked "reasoned" in the table, and said as "would" or "would likely", never as something that
happened. Do not present an invented thing as real.

The last line is a claim like the others (2026-12-11): when it states an amount, redo its sum from the video's own
numbers in the table. A number on screen is the same number the voice says.

## 3. Script

30 s: 70 to 85 words. 60 s: 130 to 150 words. The voice speaks about 2.6 words a second.
Hook that names the thing in 2 seconds; a small human or funny beat early; stakes rise; the turn; the quotable last
line. Short sentences; at least half have five words or fewer. No explanation block in the middle: that is where
viewers leave. Numbers as words in the voice text, digits on screen. No "subscribe", no "did you know".

## 4. Voice

The voices the owner accepted are the folders in `voices/` here; he adds and deletes them on the dashboard's Voices
page, so list the folder and read each `voice.json` (`who` says what the voice is like). Use the voice your task
names. On Auto: list `voices/`, read each `voice.json` `who`, and pick the voice that fits this video best. Do not rely
on a voice by name: the owner may have deleted it. When more than one voice fits, vary across a day's videos.
For the route `unreal`: `man-young` on every video when that folder exists (owner, 2026-12-09: "keep Leo for now";
`unreal.md` "Voice" has the numbers). The 2026-11-26 rule "another voice for about one video in three" is gone.
Write `voice/request.json` (`{"voice": "man-young", "sentences": [...]}`) and run:

```
MSYS_NO_PATHCONV=1 docker exec forgeai-narrative python3 /forgeai/.claude/skills/forge-short/tools/voice.py /forgeai/output/agent-jobs/<job id>/voice/request.json
```

(Git Bash: put `MSYS_NO_PATHCONV=1` in front of each docker command, as here. Do not `export` it: it then breaks
later host commands that use `/c/...` paths. Give host tools `C:/...` paths.)

It writes `voiceover.wav` and `timing.json` (exact sentence times, repaired word times). It needs about 5 GB of
card memory and a few minutes. When another video is on the card, the take waits its turn (section 9, "Two videos
take turns"). If the take is too long or short, change the words and take again; do not stretch
the audio or shift it afterwards without rewriting `timing.json` (the subtitles are built from it).

## 5. One timeline, then the picture

Start from the worked example in `example-bees/` (the bee what-if: `timeline.py`, `build_and_render.py`,
`overlay.py`, `audio.py`, its `final_sheet.jpg`). Copy its structure, not its set, look or story.

- `src/timeline.py` holds every time, read from `voice/timing.json`: shots, events on spoken words, the counter.
- `src/build_and_render.py`: Blender 5.2, EEVEE, everything built in code, `pose(t)` sets camera and objects per
  frame, saves screen positions of label points to `anchors.json`. Start with
  `bpy.ops.wm.read_factory_settings(use_empty=True)`. No text in 3D.
  `"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup -P <abs script> -- --out <abs dir> ...`
- **Look is the point.** Small set, close camera, shallow focus, a real sky or room from the library for light plus
  your own sun and fill, node materials with noise, ramps and bump on everything in view, blurred things behind
  the set for depth. Load the craft skills that fit (they are installed for the user, not in this repo; do not search for
  them): with the Skill tool when they are in your skill list; when your task message gives file paths for them, read those
  files with Read instead: `blender-materials`, `blender-lighting`, `cinematic-camera`,
  `3d-animation-director`, `lookdev`, `set-dressing`, `blender-modeling`, `blender-animation`. Say in the making-of which you loaded.
  Six more, each only when the scene has that thing: `realistic-style` (a real object or room: its tables of real sizes and
  surface values), `geometry-nodes` (many small things on a surface: stones, grass, debris; its scatter numbers),
  `procedural-modeling` (rocks, roads, pipes and cables built in code), `vehicle-artist` (a car, plane, ship or train),
  `physics-sim` (things that fall, collide or break), `vfx-fx` (smoke, fire, sparks, dust). They were written for game
  work in a live Blender: take the sizes, values and order of work; skip what is about game engines, LODs, UVs, export
  and MCP. Also skip: smoke and fire volume simulations (Mantaflow domains), soft-body and cloth simulations, Alembic,
  USD and other disk caches, the compositor, scan cleanup, sculpting and baked image textures. Build smoke, fire,
  sparks and dust from meshes, cards or geometry nodes that `pose(t)` moves. Rigid bodies only when every render
  process gets the same motion: simulate once, save each object's position and rotation per frame to a file in your
  job folder, and let `pose(t)` read it; `pose(t)` must not move those objects any other way. The time limits of this
  skill still hold.
- Camera: real travel in every shot, never a still with a zoom; a new shot or a new object state every 2 to 3 s.
  In vertical video the 36 mm sensor fits the frame height: frame width is distance x 20.25 / lens.
  Macro shots (10 to 20 cm from the thing) need f/16 to f/32 or almost nothing is sharp; f/2.8 to f/5.6 is for
  shots from half a metre and more. No shot longer than about 2.5 s without a cut, a new angle or a new object state.
- A mechanism that moves (teeth, pins, gears): make every part's pose a pure function of one driver value (the
  slider position, the key depth), so any frame can be rendered alone. To see inside, fade a cover by material
  alpha. If a glow is driven by object colour, set colour alpha 0 on every object that must not glow, or it
  renders as a white blob.
- **The picture tells the truth (2026-12-11).** What the voice says happens is on screen in that shot. Nobody
  passes through furniture, a wall, a car or another person. Water may be entered on purpose: then the body visibly
  breaks the surface (a ring, splash or foam where it meets the water), never sliced by a flat plane. A known real thing looks real (the Earth from
  the map kit, never made-up continents).
- **Steady light and clean effects (2026-12-11).** No large flat white area with no detail. Inside one shot nothing
  jumps from one frame to the next by accident: a light or a material changes inside a shot only as a planned
  function of the time (a fade, a reveal, a glow that grows), everything else changes at a cut. When you re-render
  part of a shot, compare the finished frames on both sides of each join; re-render the whole shot only when the
  change touches all of it or a join shows a seam. Breath, dust, smoke or sparks sit where they come from
  (breath at the mouth, never on an eye) and read as what they are: dust as a fine haze or many small specks, not
  a few flat grey discs.

Known traps: `book_encyclopedia_set_01` hides a 2 m sphere; `tea_set_01` has printed lettering; `alarm_clock_01`
has rig widgets that skew placement; `dandelion_01` is a 4 m patch, not one flower. The map kit's "relief" palette
washes pale under AgX; "continents" with a dark sea reads better, and "muted" with one bright highlight reads well on EEVEE with the
Standard view transform (`codebuilt-maps`).

## 6. Text, counter, labels

Drawn afterwards with Pillow on the frames (as `overlay.py` does): captions of 1 to 3 words on the spoken word,
Arial Black, white with a thick black outline, key words yellow, shrunk to fit one line; the counter in Bahnschrift
from the first seconds; labels that stick to the saved 3D points. Keep text out of the top 8% and bottom 20%.
Two texts never overlap. Copy `tools/overlay_text.py` beside your `src/overlay.py` (the examples import it): it
ends a caption at a cut when the caption would run on up to 0.4 s into the next shot, closes one- or two-frame
gaps between captions (give it your hard cuts), and draws the small title (owner, 2026-12-11): the title from `publish.json` without its emoji, at the size of the counter's
label, from frame 0 until just before 2.0 s, then gone (no fade), below the counter and clear of the captions;
`tools/overlay_text.py` draws it. So `publish.json` and its title are final before the final overlay.
The counter is drawn here in 2D on every frame, never in the 3D scene, and each value holds until the spoken word it
belongs to. A big number is written so a viewer reads it at a glance: thousands separators up to 99,999,
then words ("173 million", "2.4 billion"), never a bare "172984064" (fs-1123-years-per-second at 0:29). No fade in
and no fade out, in the picture or in the overlay: the first and the last frame
are at full brightness (a Short loops), and the last caption has left the screen before the last frame. Bahnschrift lacks some symbols (check marks, arrows): write words.
The `overlay.py` of `example-shrink` and `example-bees` draw the frames in several processes (one benchmark, video
fs-1209-auto-9 of 2026-12-09: 930 frames in 15 s with sixteen processes, 102 s with one, the same pictures byte for byte).
Keep that only when `draw(f)` gives the same picture whatever was drawn before it. It may read the source frame, the
anchors and the timing; it must not use anything an earlier frame left behind. If it does, run with `OVERLAY_PROCS=1`
(the plain loop). Every worker imports the script and what it imports again, so nothing may write a file at import
time, and the processes start under `if __name__ == "__main__":`. After you change `draw`, draw thirty frames once
with `OVERLAY_PROCS=1` and once without into two folders and compare the files.

## 7. Sound

Real sounds, not synthesized tones (owner, 2026-11-23: the made-in-code beds "do not sound good"). Use the kit in
this folder through `tools/sfx.py` (host python; read its top comment), the way `example-shrink/audio.py` does:
- **Music:** one bed from `music/` (`sfx.beds()` lists them with what they sound like; ours, made with ACE-Step).
  Pick the one that fits the video, not the one the last drafts used; start it at a different `start` second.
- **Effects:** recorded CC0 sounds from `sfx/` (`sfx.kinds()` lists each kind and what it is for). One on every cut
  and one or two on what each shot shows (30 s: 25 or more; 60 s: 45 or more). Use `sfx.pick(kind, n)` with a
  changing n so the same recording is not heard twice in a row.
- Synthesize a sound in code only when the kit has nothing for it, and keep it short. No sine-tone beds or drones.
- Nothing is downloaded: the kit is the only outside sound. Write `sfx.used()` into `licence-notes.json`.
- Measure: the bed sits 18 dB under the voice while the voice speaks (owner rule); the loudest effect about level
  with the voice average. Write the numbers in the making-of. You cannot hear: say so.

## 8. Look, judge, fix (do not skip)

1. At least two rounds of low-resolution frames with the text on, at least one per shot and story beat (10 to 20
   frames); make a sheet with `tools/sheet.py <folder of frames> <out.jpg> [columns] [thumb width]` and look at it. Fix what you see: flat or washed surfaces, a thing you cannot name in a
   second, clipped or overlapping text, too dark, a set floating in nothing, a body through a thing, a spoken action not
   shown, a blown-out white area, an effect in the wrong place. Look at two frames side by side where a shot moves
   fastest: a jump in exposure or a material between them is a fault.
2. Judge round: score your cut 1 to 10 on hook, look, sound plan, pace, ending next to
   `example-bees/final_sheet.jpg`. Name the second a viewer would swipe away and why. Fix that second. A 9 means you
   would watch it twice. Write both score rounds down.
3. Load `codebuilt-look-review` before the final render.

### Beats for the review (2026-12-12)

When a reviewer is set, the pipeline checks your scene itself before each review round
(`blender_worker/codebuilt/gates.py`, run by the dashboard, not by you). It loads `src/build_and_render.py` with
rendering switched off and calls your `pose(t)` every 10 frames, so keep the script's `--out`, `--frames` and `--scale`
arguments and `pose(t)` working, and keep `pose(t)` the only thing that moves the scene. It measures: a mesh
covering the lens, a body inside a solid thing or another body (deeper than 2 cm for a 1.75 m person), a body under
the floor, a hand or the hips that miss what they touch, and "goes black" that is not under 5% brightness for 0.3 s.
Then it cuts strips of three frames around every spoken action for a reviewer who never sees your notes.

Write `beats.json` in the job folder: one entry for every physical action the narration names, every "goes black"
and every fall.
```json
{"beats": [{"word": "pushes", "time": 12.4, "kind": "push", "actor": "you", "bone": "hand_r", "target": "door"}]}
```
- `word`: the spoken word, as in `voice/timing.json`. `time`: the second the action peaks on screen, between 0.5 s
  before that word and 1.5 s after it. A beat whose word is not spoken there is refused.
- `kind`: `push grab touch hit kick hold lean sit lie` (the touch is measured: `bone` and `target` are required), or
  `blackout fall react other`. Every spoken push, grab, sit, lie ... word needs a beat: when the word touches nothing
  ("it can't push blood"), give it `"kind": "other"`. A contact word without a beat is reported as NOT measured.
- `actor`: the person's root name (what `library.model(..., name=)` returned); may be left out with one person.
- `bone`: `hand_l hand_r foot_l foot_r pelvis head`, or a bone of the rig. Name the one that acts (a kick is a foot).
- `target`: the exact object name. An empty counts as all the meshes under it. When only part of the object is the
  place (the door handle, the seat of a bench), add `"point": "<an empty you put there>"` or
  `"vertex_group": "<a group on the target>"`. At `time` the skin around that bone must be within 12 cm of it. A beat
  whose actor, bone or target the scene does not have is not measured and is reported as a beats.json fault.
- "goes black" is checked from the narration itself, whatever kind you give its beat; your beat only moves its strip.

What counts as what: every visible mesh is solid, except one named with floor, ground, terrain, street, road,
pavement or sidewalk (a floor: nothing may go under the first floor surface below the person's hips; one above the hips, an upper storey or
a shelf, never counts as the floor), haze, fog, mist, volume,
backdrop, sky, smoke, dust, spark, glow, beam, rain, snow, particle or water (ignored), and volume-only materials
(ignored). Set the custom property `forge_gate` to `"floor"`, `"solid"` or `"ignore"` when the name does not say it,
and change it in `pose(t)` when it changes with the shot (a floor the person falls through on purpose). A mesh hidden
from the render never counts, whatever its tag. A blanket or a
duvet the body really lies under gets `"ignore"` (fs-1212-auto's duvet was flagged in every bed shot without it); a
mattress, seat or floor never does. A garment or prop that belongs to a person but is not parented under its root gets
`forge_owner = "<the person's root name>"`; so do POV hands, under a POV person whose head bone sits at the camera. Parked sets need nothing: only what the camera sees is checked. The
reviewer still decides whether a measured fault is visible or intended (a planned dive into water).

## 9. Render and encode

- Check the card first: `nvidia-smi --query-gpu=memory.used,utilization.gpu --format=csv,noheader`. Above about 7 GB
  used, wait a minute and check again.
- **Two videos take turns on the card (2026-12-10).** Another video may be in the making beside yours. A Blender
  command or a voice take then starts only while the other video has no Blender and no voice take running: your
  command waits in the card's line for up to about 100 s before it starts, and it may end with "the graphics card is
  busy with another video". Both are normal. Never put `&` after a Blender command or a voice take: its turn ends
  when the command returns, so the other video would use the card at the same time. For a long render use the Bash
  tool's own background option instead. After a refusal wait about a minute, or do work that needs no card (the
  script, the overlay, the sound), then give exactly the same command again, as often as it takes. Do not change the
  command to get around it, do not render on the processor instead, and never stop a process that is not yours. Keep
  each Blender command to what you need now: the other video waits for as long as yours runs.
- 1080x1920, 30 fps, 16 samples (64 when the scene has haze or fog: 16 draws a dot grid on the people). EEVEE ray tracing only when the card is free (it cost 2.3 s a frame alone and up to
  70 s a frame on a shared card; off is 0.5 to 1.5 s).
- Render each range as ONE animation, the way `example-bees/build_and_render.py` ends: `pose(t)` in a
  `frame_change_pre` handler, then `bpy.ops.render.render(animation=True)`, `use_overwrite = False` so a stopped
  range resumes when you run it again. Do not call `render(write_still=True)` once per frame for the final render:
  Blender then prepares the whole scene again for every frame. Measured 2026-11-21 on a 976-frame short: 14.5
  minutes instead of 27, the same picture. Stills are for loose test frames (`--frames`).
- Up to three Blender processes side by side, each with its own third of the frames (`--range a,b`, `b` not
  included) and its own frames folder, **but start one alone and measure it first (2026-12-09).**
  1. Read the card before you start: `nvidia-smi --query-gpu=memory.used,memory.total --format=csv,noheader`.
  2. Start only the first third. When it has saved ten frames, read your Blender process's memory (`tasklist //FI
     "IMAGENAME eq blender.exe"` in Git Bash, the Mem Usage column), the card again (what it rose by since step 1
     is this process's share) and the seconds a frame in its log.
  3. Start the other two thirds only when three fit with room to spare: the one process uses at most 6.5 GB of
     memory and 3.3 GB of the card (an ordinary short takes about 5 GB and 3 GB). Start just one more when it uses
     at most 10 GB and 5 GB. Otherwise stay with one and run the thirds one after another.
  4. Two minutes after starting more, count the frames all processes save in a minute. If that is not more than
     the first process managed alone, stop the extra ones by their process ids and go on with one; a stopped
     range picks up where it was when you run it again. Count again when the shots get heavier (more objects,
     lights or see-through layers).
  Why: a scene with a whole sea and a city took about 20 GB of memory and 7 GB of the card in one process. Three
  side by side paged so hard that frames took up to 350 s each, and after 3 hours 9 minutes 288 of 920 frames were
  still missing; one process at a time then rendered those 288 at about 4 s each. When another author is
  rendering, use one process fewer, but never none.
  A background shell job stops after 30 minutes while Blender keeps running: check your own process ids before
  starting again.
- `pose(t)` must give the same result in every process. Never use Python's `hash()` of a string for a delay or an
  order: it changes on every start, so the processes disagree. Use the item's index or `random.Random(seed)`.
- Encode in the voice container:
  `ffmpeg -y -framerate 30 -i <final_frames>/o_%04d.jpg -i <audio>/mix.wav -c:v libx264 -preset medium -crf 21 -maxrate 12M -bufsize 24M -pix_fmt yuv420p -af "loudnorm=I=-14:TP=-1.5:LRA=11" -ar 48000 -c:a aac -b:a 192k -movflags +faststart -shortest <job>/final.mp4`
- Check with ffprobe: both streams, the length within 5 s of the target. Make `final_sheet.jpg` (20 frames for 30 s,
  30 for 60 s; copy every Nth final frame into its own folder and run `tools/sheet.py` on that folder), look at it,
  fix what is wrong.

## 10. Title, tags, draft

Load `codebuilt-publish` for how to word a title and tags; where it differs from this skill (it says the draft
code writes the description), this skill wins. Write `publish.json`: `route` (the route you built, one word from the table in section 1; it is kept with the draft so results can be compared by kind), `title` (what the viewer gets, under 70 characters, no
clickbait the video does not pay off), `description` (two or three sentences plus the sources; the first sentence
must stand alone, because publishing keeps only that one), `tags` (8 to 12), `first_comment` (2026-11-26: one
question about the video that a viewer can answer in a few words, under 100 characters, like "Which sense would
you give up first?"; the channel posts it as its own comment when the video is public. No link, no hashtag, no
"subscribe" or "like", never the video's answer).
Then put it in the library:

```
python .claude/skills/forge-short/tools/to_draft.py output/agent-jobs/<job id> --id hm-<MMDD>-<slug> --by <your model id>
```

It builds the subtitle file from the sentence times, refuses if the voice in the mix does not match, creates the
draft and runs the library check. It also refuses a video whose frame at 0, 0.5 or
1 s is black or one flat colour: redo the opening shot and encode again. If it prints `check {"ok":true...}` you are done. Send nothing anywhere.
The `--id` must be new: the tool refuses a folder it did not stage from this same job folder.

The owner can later give the finished video another narrator with the Library's "Redo the voice" button
(`tools/revoice.py`): it records the same sentences in another voice, fits each one to your sentence times and runs
your sound script again; the picture is not rendered again. For that to work, keep the sound script as
`src/audio.py`, runnable alone with host python, reading `voice/voiceover.wav` and writing `audio/mix.wav`, and take
every time from `voice/timing.json` (never type a spoken time into the script by hand).

## 11. Making-of and last message

`MAKING-OF.md`: the sentence you were given; idea and why; fact table with links; script and word count; voice;
skills loaded and one thing each changed; test rounds and what you fixed; judge scores; sound numbers; honest limits;
start and end time from the shell. `licence-notes.json`: one entry per outside thing in the video.

Last message: the draft id, the path of `final.mp4`, its length, the title, your judge scores, the three weakest
things in your final sheet, and anything you did against these rules. Do not write to ForgeBrain unless your task
says you may; end with a `Brain note:` of up to 3 lines signed `<id> · <model>`.
