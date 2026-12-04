# Route "teardown": one everyday thing, and the part of it nobody can explain

First written by `claude-pro · claude-fable-5-2`, 2026-11-21, from the door-lock and zipper shorts. Rewritten
2026-12-04 by `claude-pro · claude-fable-5-2` after a fleet study of how-it-works Shorts
(`output/agent-jobs/routes-research-1204/web-teardown-how-it-works.md`).

This file overrides SKILL.md where it says so. Everything it does not mention stays as SKILL.md says (job folder,
facts first, voice step, timeline, render, encode, draft, making-of, last message, never upload). unreal.md does
not apply.

## Why this shape

Seven teardown shorts were made before this rewrite. They looked good and got few views (ballpoint pen 1,339, door
lock 66). They opened on a closed object standing still, explained the whole mechanism, and ended on a picture.

What the numbers of 2026-12-03 and 2026-12-04 say (titles and view counts; the workers could not watch the videos):

- On Zack D. Films (median 5.2 million views a Short) a plain "How microwaves work" got 3.2 million, in the lower
  quarter. "Why revolving doors have side doors" got 10.9 million and "How chainsaw protective pants work" got
  7.4 million. The question that wins is not "how does it work" but "why does it have that odd part" and "how
  does this thing protect you".
- The script of a hit has three steps: what happens, a second function nobody expects ("but each spine also ..."),
  and a real-world use or rule ("researchers built a brush with the same hooks").
- Frame 0 is the thing already moving, close. No title card. The voice starts within 0.1 s, inside the action.
  0 to 6 hard cuts in 30 s; the camera carries the change. Small captions, low in the frame.
- A person is not needed (the cat-tongue Short has none and got 5.0 million).
- Danger gets the biggest numbers on those channels. We do not make "what happens when it goes wrong" videos. The
  form we can use is "how the protective part works", told calmly, with no harm shown.

These are differences seen in a small sample, not proven causes.

## 1. Pick the kind and the thing

The sentence may name the kind (odd part, protective, inside). If it names none, pick the first kind your thing
fits, in this order, and say which in the making-of.

| Kind | The question | Examples of the sort of thing (pick your own, check it is true) | The true fact it ends on |
|---|---|---|---|
| odd part | Why does this everyday thing have a part that seems to do nothing? | a hole, a notch, a ridge, a second small door, a loop, a bump | the real reason, and the rule, test or year that put it there |
| protective | How does the small thing that keeps you safe work, at the moment it works? | a fuse, a seat belt lock, a smoke alarm, a pressure valve, a plug's third pin | how fast, how hot or how strong, from a standard or a maker's sheet |
| inside | What is inside a thing in every home, and which tiny part does all the work? | a lock, a zipper, a tap, a pen, a switch | the part everyone gets wrong, or what was built by copying it |

The thing must pass all of these:
1. It is in almost every home, street or pocket, and a viewer names it in one second.
2. There is one visible part or one moment the viewer has seen many times and never understood. If you cannot say
   the question in eight words, pick another thing.
3. The answer is true and you opened a source for it (a standard, a patent, a maker's page, a museum, an
   encyclopedia). Many "reasons" passed around online are myths: if good sources disagree, say so in the script
   or pick another thing.
4. It has a second fact for the turn (a second function, a rule, a number). One fact alone makes a 12 second
   video.
5. No brand, no logo, no model name. No weapon as the subject. Nothing a viewer could copy to hurt themselves.
   For the body or an animal: hard clean shapes, no tissue, no blood, no procedure, no advice.
6. It is not a thing or a question already in `output/drafts/*/metadata.json`, and not the same family of object
   as the last two teardown drafts (two kitchen things in a row look like a template).

## 2. The script

- 80 to 100 words. The video may run 30 to 40 s: on this route the length check of SKILL.md section 9 is "between
  30 and 40 s". 60 s only when the task names it (150 words at most, and then two turns, not one).
- **Line one is inside the action and holds the question**, as a statement: "This pen cap has a hole in it, and
  it is not for the ink." No "did you know", no "have you ever wondered", no greeting. The voice starts within
  0.1 s.
- **Then three steps.**
  1. What the part does, shown as it happens, in one or two sentences. For the protective kind: the calm normal
     state first, then the trigger.
  2. The turn, starting with "but": the second function, or the first guess everybody makes and why it is wrong.
  3. The real-world fact: the rule, the test, the year, the number, or what people built from the idea. Said
     plainly ("That is why ...").
- **The last line pays off line one** and ends the video. No open question, no "follow for more".
- Present tense. "You" where a hand or a person uses the thing. Words a twelve-year-old knows; part names a
  viewer would use ("pin", "spring"), never a trade name.
- Write three different first lines, keep the one that shows the most in the fewest words, and say in the
  making-of which you dropped.

## 3. The picture

- **Frame 0 is the thing in use and already moving, close:** the door turning, the cap coming off, the belt
  pulled. The thing fills at least a third of the frame height. Never the closed object standing on a table, a
  title card, a fade or a black frame. Look at frames 0, 15 and 30 alone before the final encode.
- **One place for the whole video**, the place the thing lives in (a desk, a hallway, a car seat, a kitchen wall),
  bright, with a flat strong colour behind it. A cutaway of the thing is part of the place: do not jump to a dark
  diagram space.
- **The camera travels into the thing.** Push in, orbit, slide along the part; at most 6 hard cuts in 30 s. Count
  them on the contact sheet. Something new to see every 2 to 3 seconds all the same: a cover fades, a part lights,
  the driver moves.
- **Every part's position is a function of one driver value** (the key depth, the slider position, the current,
  the speed), so any frame renders alone and nothing drifts. For the protective kind the trigger is slowed down
  on screen and the driver value is shown as part of the scene (a needle, a glow that grows), not as a counter
  box.
- **Seeing inside:** cut the shell with a clean lit cut face, or fade a cover by material alpha. Keep the inside
  brighter than the shell. A glow marks the part the voice is naming, one at a time.
- **Built in code.** The library has no pen, lock, plug, fuse or tap and no spring, gear or screw part: build the
  thing from simple solids (read `blender-modeling` for bevels and cuts, `blender-animation` for drivers). Library
  models dress the place around it.
- **Real proportions from a source.** Count the parts honestly; if you draw fewer or bigger than real, say so in
  the honest limits.
- **Look:** metals need a world to reflect (a library sky or room, a warm key and a cool rim). Mix materials
  (brass, steel, rubber, cloth, wood) and one accent colour so the frame is not all grey. Macro at 10 to 20 cm
  needs f/16 to f/32.
- **A hand or a person** when the thing is used by one: `library.pov_hands` or a library person, for scale and
  for the first and last beat. Not needed inside the mechanism.
- **The last picture is new:** the part alone in the light, or the thing back in use seen from where the answer
  is visible. Not the opening shot again.

### Lessons from the first short made with this file (escalator side brushes, 2026-12-04)

The question was a good one and the facts were right. The picture was not: a grey wall, grey steps, and a shoe
built from scratch that read as a loaf of bread. Its author scored the look 5 and the reviewer could not tell it
was an escalator in frame 0.

- **Pick a thing you can build well in one session.** Hard, hand-sized things made of simple solids come out best
  (a pen cap, a plug, a key, a ring-pull, a padlock, a zipper, a bottle cap). Soft or organic things (a shoe,
  cloth, a hand, food) built from scratch do not read. A whole installation (an escalator, a lift, a revolving
  door) is many times more work than a small thing and comes out grey and empty. Choose it only when the library
  already has its main parts.
- **A foot or a hand is a library person or `library.pov_hands`,** never a shape you model yourself.
- **Frame 0 must show the thing's known outline.** A close-up of the odd part alone is a riddle. Start where the
  viewer sees what the thing is and where the odd part sits on it, then go in within the first two seconds.
- **Colour.** One strong colour behind the thing and one accent on the odd part. If the sheet is mostly grey,
  it is not finished.
- **Two captions never share a moment.** Check the frames around every fast sentence.

## 4. Text, sound, title

- **Text:** as `chain.md` section 5 (no title, no hook text, no counter box; small sentence-case captions low in
  the frame). Labels are allowed here: plain names, one or two words, on the spoken word, stuck to the saved 3D
  point with a thin line, never covering the part, at most two on screen. A number that is true (5 pins, 13 amps)
  may be a label.
- **Sound:** as `chain.md` section 6 (the louder master, fewer and real sounds). Each move of the mechanism gets
  its own small sound from the kit. The kit has no latch, spring or slide recording: use `click`, `tick`, `pop`,
  `creak`, `thud` and `whoosh` from `sfx.kinds()`, and one bigger sound on the turn.
- **Title:** `codebuilt-publish` applies, with these: 4 to 8 words, "Why ..." or "How ...", one emoji at the end,
  it names the thing and the odd part and holds back the reason ("Why pen caps have a hole" is fine; "... so you
  can breathe" is not). No hashtags, no all-capital words. Your own wording, never another channel's title.

## 5. Before you hand over: count these on the contact sheet and write them in the making-of

1. The kind, and the question in eight words or fewer.
2. Frame 0: the thing in use and moving, at least a third of the height, no text other than a caption.
3. Hard cuts: 6 or fewer. Places: one.
4. The three steps, each with its sentence: what it does, the turn, the real-world fact with its source.
5. The line that pays off line one.
6. How this video differs from the last two teardown drafts (object family, kind, colour, camera plan).
7. Loudness (LUFS and true peak), and the bed against the voice (dB).
