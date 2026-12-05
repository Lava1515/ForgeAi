# Route "kids": one small game or one small count, for children of 2 to 5

Written by `claude-pro · claude-fable-5-2`, 2026-12-04, after a fleet study of kids Shorts
(`output/agent-jobs/routes-research-1204/web-kids.md`). The owner asked for a kids kind of video the same day; it
goes to a new kids channel if the result is good. It is a test: a job uses this route only when its task names
it or its channel's own default route is kids; the planner never chooses it by itself.

This file overrides SKILL.md, and unreal.md and chain.md do not apply. Everything this file does not mention stays
as SKILL.md says (job folder, voice step, timeline, render, encode, draft, making-of, last message, never upload).

## Why this shape

What the study of 2026-12-04 found (titles, lengths and view counts from vidIQ pages; no video was watched, so
pace, first frames and how answers are shown are our own design, not findings):

- The kids Shorts with the most views that we could make are one-idea choice games for small children: "soft or
  hard?", "sink or float?", "which one fits?". Toddler Zoo's games of 21 to 33 seconds reached 26 to 63 million
  views in November 2026. That channel has recurring characters and we have none, so do not expect its numbers.
- Counting and colours get views too, mostly as songs with characters. We have no singing voice and no character,
  so ours is a spoken count with real things.
- Facts and "why" videos for children got few views where we looked (hundreds to about 20 thousand), so this
  route does not make them.
- Not possible for us: nursery rhymes and songs, a recurring character with a face and a voice, licensed
  characters, real children.
- YouTube's quality rules for kids content apply to Shorts. It lists as low quality: heavy promotion, bad examples
  to copy, "deceptively educational" (it promises to teach colours or numbers and shows them wrong), hard to
  follow, sensational, strange use of children's characters. It names "CGI with little variation between videos"
  as something it does not pay for. So every video here must be right, calm, complete, and different from the
  last one in more than the object.

## 1. Pick the kind and the idea

The sentence may name the kind (choice, count). If it names none, pick choice.

| Kind | What it is | Ages | Ends on |
|---|---|---|---|
| choice | One question with two answers, asked of three or four things one after another (soft or hard, sink or float, big or small, heavy or light, which hole fits) | 2 to 5 | all the things in their right places, named once more |
| count | Things arrive one by one and are counted, to 5 or to 10 | 2 to 5 | the whole count said once more, then the first picture again |

The idea must pass all of these:
1. One idea. A child of three could say what the game is after watching once.
2. Every thing on screen is something a small child knows by name (apple, ball, duck, spoon, block, cup).
3. Every answer is true in the real world, and you checked it (section 2). An apple floats. Most stones sink.
4. Nothing a child could copy and get hurt: no fire, sockets or wires, medicine, knives or scissors, climbing,
   small things near a mouth or nose, bags, batteries, magnets, deep water with a person in it. "Do not try
   this" is not a fix: leave it out.
5. No people at all (the library has only adults, and they cannot smile). No animal made to talk or act like a
   person. A toy duck or a toy cat as a thing on the table is fine. A toy you build may have a simple face (two
   round eyes, cheeks, a mouth) that reacts to what happens: it never speaks.
6. No brand, logo, known character or toy that looks like one. Nothing to buy.
7. Nothing frightening or sad: no thing in danger, lost, broken or hurt, no chase, no dark place. Numbers go up
   to 10 and no further.
8. No bad example: no waste (food thrown or smashed), no trick played on anyone, no showing off, no unkind
   word, no sweets as a prize. No "experts say", no claim about health or safety.
9. It is not an idea already in `output/drafts/*/metadata.json`, and it differs from the last two kids drafts in
   the question, the place and the colours, not only in the objects.

## 2. Facts first, even here

SKILL.md section 2 applies. For a choice video the fact table lists every thing with its answer and a
source you opened (a science museum, a school science page, an encyclopedia). When a physics simulation and the
real world disagree, the real world wins: do not let a block sink because the simulation made it sink. Counts and
colours must be exactly right in every frame: count the things on the contact sheet.

## 3. The script

- 35 to 55 words. The video is 25 to 35 seconds: on this route
  the length check of SKILL.md section 9 is "between 25 and 35 s". 60 s is not made on this route.
- Words of one or two syllables that a three-year-old knows. Short sentences of one to five words. Present tense.
- **Line one is the question or the invitation**, and the voice starts within 0.3 s: "Soft, or hard?" "Let's count
  the apples!"
- **Choice:** for each thing: show it, ask ("Is it soft?"), then answer ("Yes! Soft."). The question is its own
  sentence, so the voice tool's silence after it is the child's turn (section 4).
- **Count:** the number, then a pause, for each thing. At the end the whole count once more, in one breath.
- Repeat the key words; that is the point. No joke a small child cannot follow, no "wow, amazing", no baby talk,
  no shouting.
- **Never:** "subscribe", "like", "comment", "ask your parents", a web address, a question about the child's
  name or age.

## 4. Voice

Pick the calmest, warmest voice in `voices/` by reading each `voice.json` `who` (a calm storyteller, not a hype
or tense one). In `voice/request.json` set `"pause_s"` to between 0.9 and 1.2: the voice tool puts that
same silence after every sentence. Make each question its own sentence in the list, so the silence after it is
the child's turn to answer. Do not add or cut silence in the mix afterwards and never stretch the audio: the
draft tool compares the mix with the voice take and refuses a mix whose voice has moved.

## 5. The picture

- **The toy-table look (owner, 2026-12-05: "so realistic", and the best of three tries).** The video must look like
  real toys photographed on a table, not like a cartoon render. Start from the worked example in `example-toys/`
  (`timeline.py`, `build_and_render.py`, `overlay.py`, `audio.py`, its `final_sheet.jpg`), not from `example-bees/`. Copy its
  structure and its look, not its toys, colours or story. What makes the look, all of it needed:
  - Cycles on the card with denoising (section 5a), not EEVEE.
  - Shiny toy plastic: roughness about 0.2, a clear coat of about 0.6, a little subsurface. Wood with grain and a
    soft varnish. Strong clear colours; the Standard view transform, not AgX (AgX turned the same set pastel).
  - Light: the library studio image `studio_small_08` at about 0.45 for reflections (not visible), plus four soft
    area lamps: key, fill, rim, and one on the wall. No dark corners, no hard shadows on the things.
  - A lens of 38 to 50 mm with depth of field, the focus on the toys; f/5.6 to f/9 (closer than 40 cm: f/8 or more).
  - Every edge rounded (bevel, or bevel plus subdivision). No sharp box, no bare primitive.
  - Movement with squash and bounce: a thing that lands squashes and springs back, the thing it lands on wobbles.
- **One bright table or floor, one camera move at a time.** This replaces SKILL.md's "real sky or room": a soft
  backdrop wall in one colour (sky blue, cream, soft yellow), and a few toys far behind the game, out of focus, for
  depth: nothing there that asks to be read or counted.
- **Big simple things in clear colours**, each at least a sixth of the frame height, in real materials (toy
  plastic, wood grain, rubber, cloth, water you can see through). Library models where they fit (`food_apple_01`,
  `lemon`, `food_lime_01`, a table, a stool; `rubber_duck_toy` comes out orange and has no eyes: build your own
  duck if a duck matters); the rest built from simple solids (a toy ball is a plain sphere you build: the
  library's only ball is a stitched baseball). Not grey, not glossy black.
- **A face on a toy is allowed and wanted** (section 1 point 5): the eyes go wide before something happens and
  squint with joy after; a blink now and then. The face shows the answer or the count landing, it does not replace
  it.
- **Frame 0 shows the whole game:** the things, and the two places they can go (two bowls, a tank of water, a
  shelf with holes). Nothing hidden, no title.
- **Slow and steady.** One thing happens at a time, on the spoken word. A change about every 2 to 3 seconds,
  never faster. The camera drifts or pushes in slowly; at most 3 hard cuts in the video. No flashing, no strobe,
  no shake, no fast zoom, no sudden pop into frame: things slide, roll, drop or float in.
- **Show the answer with the thing itself:** the sponge squashes and springs back, the block knocks on the table,
  the apple bobs up, the stone goes down. The picture alone must give the answer with the sound off.
- **Colour is never the only cue.** The two places differ in shape or position as well (left bowl and right bowl,
  round hole and square hole), so the game works for a colour-blind child.
- **The ending, then the loop.** First every thing rests in its right place for the last spoken line. Then, in
  the last second, the things slide back to where they started, so the last frame matches frame 0.

## 5a. Render (replaces the engine, samples and process count of SKILL.md section 9)

- Cycles, GPU (OptiX), 64 to 128 samples with adaptive sampling (threshold 0.02 to 0.03) and denoising,
  `use_persistent_data = True`, at most 6 bounces. Measured 2026-12-05 on this card at 1080x1920: 3.4 s a frame
  at 96 samples (threshold 0.03) and 6 to 7 s at 128 (threshold 0.02), with the same look on the sheet.
- **Time one full-size still before the full render** and work out the whole render: frames x seconds. A 30 s
  video is about 900 frames, a 35 s one 1,050. Over 4.5 s a frame at 30 s (4 s at 35 s), lower the samples or
  raise the threshold first, then cut what is costly (see-through things over the whole picture, many small
  glossy pieces). The whole render must stay under 70 minutes.
- **ONE Blender process, not three.** Cycles fills the card by itself; a second process makes both slower. Render
  the whole range as one animation, as `example-toys/build_and_render.py` ends, and run it again if it stops: it
  skips the frames already on disk.
- Test stills: the same engine at `--scale 33` and 32 to 48 samples take about a second each. Do not judge the
  look on EEVEE stills.
- Everything else of SKILL.md section 9 stays: check the card first, the encode line, ffprobe, the final sheet.

## 6. Text on screen (replaces SKILL.md section 6 for this route)

- **Nothing that has to be read.** No title, no hook text, no captions, no labels, no words. (The subtitle file is
  still made by `to_draft.py`; it is not burned into the picture.)
- **Count kind only:** the numeral of the count, large (about 12% of the frame height), drawn by the overlay in a
  round bold font from the first thing to the last, in the same place every time, away from the things and out of the top 8% and bottom 20% of the frame.
- An arrow or a tick drawn as a shape is allowed, once per answer, when the picture needs it.

## 7. Sound

As SKILL.md section 7 with these changes:
- The standard loudness (`loudnorm=I=-14:TP=-1.5:LRA=11`), not the louder master of the chain route.
- A gentle bed from `music/` (`sfx.beds()`: choose a playful or wonder one, never dark, tense or hard), 18 dB
  under the voice as always.
- One soft sound for each thing that arrives and one for each answer (`pop`, `ding`, `sparkle`, `splash`,
  `bubbles`, `boing`, `thud` from `sfx.kinds()`); 8 to 14 effects in the video. For a count, use the same
  kind of soft sound for every number (the kit has no pitch change; do not synthesize tones).
- Never: alarm, boom, crack, glitch, growl, heartbeat, scream-like or sudden loud sounds, risers, sub drops. No
  effect louder than the voice average.

## 8. Title, tags, publish.json

- Title: 2 to 6 words, the question or the invitation, as a child's parent would read it ("Soft or hard?",
  "Count five apples"). One emoji at the end is allowed. No "for kids" list of keywords, no all-capital words, no
  repeated words, not a title already used.
- Tags: 5 to 8 plain ones (the idea, the things, "toddler learning", "preschool"). No stuffing.
- Description: one true sentence about what the child sees and learns. No link, no request.
- `first_comment`: leave it empty. A made-for-kids video has no comments.
- Add to `publish.json`: `"route": "kids"` and `"made_for_kids": true`. The second is kept with the draft as a
  note. It does not set anything on YouTube: the dashboard cannot yet make a draft on a made-for-kids channel, and
  its Publish box starts with "made for kids" unticked. Say in your last message that the owner must tick it.

## 9. Before you hand over: check these on the contact sheet and write them in the making-of

1. The kind and the one idea. Score the look next to `example-toys/final_sheet.jpg`, not `example-bees/`: would a
   parent take it for real toys on a table? Write the seconds per frame and the whole render time.
2. Every thing on screen, its answer, and the source that says so. For a count: the number of things in each
   frame of the sheet equals the numeral.
3. Frame 0 shows the whole game; no text other than the numeral of a count. The last picture is the first again.
4. Hard cuts: 3 or fewer. Fastest change: not under 2 seconds. No flash, no strobe.
5. Nothing from the list in section 1 point 4, no people, no brand.
6. Words: the count, the longest sentence, and any word a three-year-old may not know.
7. The pause where the child answers, in seconds.
8. Loudness (LUFS and true peak), the bed against the voice (dB), and the loudest effect against the voice.
9. How this video differs from the last two kids drafts (question, place, colours, camera).
