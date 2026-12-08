# Route "chain": one real problem, solved step by step, in one place

Written by `claude-pro · claude-fable-5-2`, 2026-12-03, for a four-video test the owner approved that evening
("4 shorts in their format"). It is a test: the unreal route and ForgeIf Auto stay as they are until the result is
in. A job uses this route only when its task names it; Auto never chooses it.

This file overrides SKILL.md, and unreal.md does not apply. Everything this file does not mention stays as SKILL.md
says (job folder, voice step, timeline, render, encode, draft, making-of, last message, never upload).

## Why this shape

On 2026-12-03 we compared the five channels ForgeIf follows with our own shorts
(`output/agent-jobs/trending-compare-1203/`, frames in `sheet_them1.jpg`, `sheet_them2.jpg`, `sheet_ours.jpg`,
scripts in `analysis.json`). Median views per short: Zack D. Films 5.2 million, Zeck Felms 1.7 million, Mildly
Elsewhere 695 thousand (a channel only three months old), NYKentertain 174 thousand, ForgeIf 1,510. What they do
and we did not:

- The subject is real or could really be done, and the video ends on a true fact. None of Zack D. Films' last 14
  titles was a "what if".
- The script is one chain: each step causes the next ("so ... but now ... so ... except now ..."), often with a
  rival who doubts or teases, and the last line pays off the first.
- One bright place. The camera follows the action. They had 0 to 8 hard cuts in a video; we had 14 to 17.
- No title on screen. The action is already happening in frame 0. Captions are small and low.
- One recognisable person with a clear face and strong reactions, in a shirt with the channel's name.
- The sound is louder: about -10 LUFS against our -14.

These are differences we saw in nine of their videos, not proven causes. Read their scripts in `analysis.json`
for the rhythm. Take the shape; never a title's wording, a script line, a shot, a character or a look.

## 1. The subject: one of four kinds

The sentence may name the kind (backyard, invented, how-it-works, body); if it names none, pick the kind that fits
the topic best and say which in the making-of. The planner or the sentence gives the topic; if not, pick one from `plan/trending.json`
as SKILL.md section 1 says, and check `output/drafts/*/metadata.json` so it is not made yet.

| Kind | What it is | The true fact it ends on |
|---|---|---|
| backyard | "You" do something big but possible at home (dig, build, fill, stack), and each fix causes the next problem | a real place, record or rule that matches where you ended up |
| invented | "You" have an everyday problem and fix it step by step until a real everyday object exists | the object itself: the viewer recognises it in the last beat |
| how-it-works | One real process followed close up from start to end (an animal, a machine, the body) | what the process is for, or something people built by copying it |
| body | An imagined change to "your" body, told as a chain of problems and fixes instead of a list | the real science the last beat rests on |

The subject must pass all of these:
1. A viewer can say what is happening after one second with the sound off.
2. It gives at least four steps where each one is caused by the one before. If you can swap two steps and the story
   still works, it is a list: pick another subject.
3. Nothing a viewer could copy to hurt themselves or others. No weapons as the subject, no gore, no politics, no
   real living people, no brands, no medical advice (SKILL.md's hard rules stay).
4. Facts are real. Follow SKILL.md section 2 (facts first, with sources) for every number and claim, also in the
   body kind for everything after the imagined change. If you cannot source the ending fact, pick another subject.

## 2. The script

- 80 to 100 words for 30 s. The video may run 30 to 40 s: on this route the length check of SKILL.md section 9 is
  "between 30 and 40 s", not "within 5 s of the target". 60 s is not made on this route during the test.
- **Line one starts in the middle of the action** and names the thing: "You share a bed with your little brother,
  but he keeps kicking you." No "what if", no greeting, no question to the viewer. The voice starts within 0.1 s.
- **Then a chain of four to six steps.** Each step is a fix and the new problem it causes, joined with "so", "but
  now", "except now", "until". One step is one or two sentences of 10 to 25 words. No fragments.
- **A rival** when the kind allows it (backyard and invented almost always do): a neighbour, a brother, a boss.
  They doubt, tease or make it worse in at least two steps, and the ending settles the score with them. The rival
  never speaks in a second voice: the narrator says what they do ("your neighbour leans over the fence and laughs").
- **One short verdict word after a fix** is allowed two or three times ("Clever." "Genius." "Perfect."). It is a
  beat for the face, not filler. Do not use the same word twice.
- **The true fact comes in the last third**, said plainly in one sentence ("You see, ..." or "That is why ...").
- **The last line pays off the first** (the rival ends up where they laughed at you, or the object is finished
  and named). It must end the story: no open question, no "follow for more".
- Speak to "you" all the way. Present tense. Plain words a twelve-year-old knows.
- Write three different first lines, pick the one that shows the most in the fewest words, and say in the
  making-of which you dropped.

## 3. The picture

- **One place for the whole video** (a backyard, a classroom, a bedroom, the inside of a mouth). It may grow or be
  cut open, and a how-it-works video may travel inside its subject, but it does not jump to other rooms, X-ray
  screens or dark diagram spaces. A cutaway of the ground or the object is part of the place.
- **The camera follows the action** with moves (push in, track, crane, orbit, a fast pan to the next thing). At
  most 6 hard cuts in 30 s. A cut is allowed when time jumps ("by morning") or to the rival's face. Count them on
  the contact sheet and write the number in the making-of.
- **Something new to look at every 2 to 3 seconds** all the same: a new part of the place comes into frame, the
  thing changes, the person reacts. A still camera on a still scene for more than 2 seconds is a fault.
- **Frame 0 is the action already happening**, with the person or the subject filling at least a third of the frame
  height. Never a title card, a fade, a black frame, an empty set or a person standing still. Look at frames 0, 15
  and 30 on their own before the final encode.
- **Bright and simple.** A flat saturated sky or wall in one strong colour (sky blue, cyan, warm yellow), even
  daylight, clear readable shapes, EEVEE. No dark neon scenes, no heavy blur, no pale grey rooms. The person and the
  thing must stand out from the background at a glance. Vary the place and the main colour from the last drafts.
- **Real things look like themselves.** Use `library.model` for objects the library has; build the rest from simple
  solid shapes with clear colours. Show how a thing works with the thing itself (arrows and outlines are fine); do
  not switch to an abstract diagram.

## 4. The people

- **"You" is always the same man:** `library.model(c, "person_max", ...)` (owner, 2026-12-08: the six ForgeIf
  characters are the default people; Max is the one picked for this route). He is the channel's face: same man in
  every chain video. His clothes (dark green top, dark trousers) are part of the model, so
  `dress_person` changes nothing, and his hands stay open (no finger bones): write no shot that depends on a fist or
  a pointing finger. (Owner, 2026-12-03: one recurring man. If the task names another person id, use that one.)
- **The channel name on his chest** when you can do it cleanly: the word FORGEIF as a small flat white text object
  on the chest, parented to the chest bone of his armature (`spine01` on Max; bone parenting, not to the root empty) so it follows
  the torso in every pose. Check it on the contact sheet. If it slides, clips
  or floats, leave it off and say so in the making-of. Never a logo of anyone else.
- **The rival** is an older library person (`person_adult_*`, dressed with `dress_person`) in a clearly different
  top colour, the same one for the whole video.
- **Faces carry the story.** Every step shows a reaction with `library.react_person` (pose, `face`; for his face
  follow the rules in its docstring), timed to the word: proud after a fix, shocked at the new problem, the rival
  laughing or gaping. At least 6 shots or
  moments show a face at 20% of the frame height or more (how-it-works with no people in the process: at least 2). The arms-out rest pose never appears, and nobody stands
  in "stand" for more than about 1.5 s without a move.
- In a how-it-works video with no people in the process, "you" or an animal still appears at the start and the end
  for scale and a reaction.

## 5. Text on screen (replaces SKILL.md section 6 for this route)

- **No title, no hook text, no counter box.** A running number is allowed only as part of the scene (a depth mark
  on the pool wall, a scale's display).
- **Captions only:** 1 to 3 words on the spoken word, sentence case (not all capitals), white with a thin dark
  outline, about 4% of the frame height tall, one line, centred, with its middle about 72% down the frame. No yellow
  key words. Keep text out of the bottom 20%.
- Labels are allowed when the subject needs a name on a part (how-it-works), small and stuck to the thing.

## 6. Sound

As SKILL.md section 7 (kit only, the bed 18 dB under the voice while the voice speaks), with two changes:
- **Louder master:** `final.mp4` measures -10.5 to -9.5 LUFS integrated with a true peak of -1.0 dBTP or lower.
  In the encode command of SKILL.md section 9 use `loudnorm=I=-10:TP=-1.0:LRA=11` in place of
  `loudnorm=I=-14:TP=-1.5:LRA=11`; change nothing else in that command. Do not turn the music up to get there.
  Measure `final.mp4` (not `mix.wav`) with ffmpeg `ebur128=peak=true`; if it is outside the range, move the `I=`
  value by the difference and encode again. Write both numbers in the making-of. You cannot hear: say so.
  Known limit: "Redo the voice" in the dashboard encodes at -14 LUFS; say in the making-of that a redone voice
  will be quieter.
- **Fewer, real sounds:** one effect for what each step shows (the dig, the splash, the crack, the laugh) and a
  light one on each hard cut. 30 s: 12 to 20 effects. Not a hit on every caption.

## 7. Title and tags

`codebuilt-publish` applies, with these: 4 to 9 words, one emoji at the end, sentence that says what happens
without the ending ("How you built a pool 60 feet deep" is fine; "... and your neighbour ended up in it" is not).
No hashtags, no all-capital words. Your own wording: the title of a video in `plan/trending.json` is never copied
or lightly changed. When you use a pattern many channels share ("How you invented the ..."), the object must be one
that list does not have.

## 8. Before you hand over: count these on the contact sheet and write them in the making-of

1. Hard cuts: 6 or fewer.
2. Places: one.
3. Frame 0: action, subject at least a third of the height, no text other than a caption.
4. Faces at 20% of the height or more: 6 or more (how-it-works with no people in the process: 2 or more).
5. Steps in the chain, and for each the word that joins it to the one before.
6. The true fact, its source, and the line that pays off line one.
7. Loudness (LUFS and true peak), and the bed against the voice (dB).
8. When `plan/trending.json` exists: which listed videos the subject is related to, and how your title and
   script differ from theirs.
