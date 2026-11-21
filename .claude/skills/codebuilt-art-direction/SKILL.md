---
name: codebuilt-art-direction
description: Art direction rules for a code-built 3D explainer short that the other codebuilt skills do not yet state (what wins when rules clash, light before material, one loud colour, one light event per beat, reading time for text, how to check a frame and write a fix). Not loaded by the pipeline yet; a draft for review.
---

# Code-built art direction (draft, not wired)

Project-authored guidance. It adds to `codebuilt-direction`, `codebuilt-author` and `codebuilt-look-review`; it repeats nothing they already say (first frame, safe area, one timeline block, landmark holds, surface kit, render budget). The brief, the direction, the validator and the prompt always win over this text.

The numbers here are starting values taken from general practice in product films. None of them has been measured on our own videos yet. Treat a number as the default to try first, and say in `notes` when you moved off it and why.

## What wins when two rules clash

Decide in this order. A lower rank never costs a higher one.

1. The subject reads. Its outline, and any text on screen, can be understood on a phone in the time it is shown.
2. Light gives the subject its form.
3. Surfaces look like what they are.
4. Motion is clean: smooth, no jumps, nothing passing through anything.
5. Framing and variety between shots.
6. Effects and decoration (particles, glow, haze, extra props). Remove these first when a frame is slow, busy or unclear.

When a preview is over the render budget, cut from rank 6 upward. When a frame is confusing, the cause is almost always a lower rank drowning a higher one.

## One sentence for the whole video

Before any code, write one sentence that says how this video's world behaves, and keep it as a comment at the top of the timeline block. Examples: "everything is a toy on a table and the table never moves", "the map is paper and things grow out of it", "one object falls for the whole video and we fall with it". Every place, prop and move must agree with the sentence. A prop or move that does not fit it is removed, not explained.

## Every element has a job

For each thing in the frame (prop, light, label, particle system) you must be able to say in a few words what it does for the viewer: shows scale, points at the subject, marks the place, carries the number. If you cannot say it, delete it. A full frame is not a rich frame.

## Light first

- Set the light on plain grey shapes before writing any material. If the subject does not have a clear lit side, a shadow side and a separation from the background in grey, no surface will rescue it.
- Greyscale test for a look turn: imagine the tile without colour. The subject must still stand out from the background and show its form. If it only separates by hue, the light is wrong, not the colour.
- One light event per beat. In each shot, at most one thing happens to the light (a lamp comes on, a sweep crosses the surface, the sun comes out, a glow rises on the word). No light change is fine; two at once reads as noise.
- Judge a surface under the same plain light every time. A material that only looks right under one special lamp is wrong.

## One loud colour

- The palette of `codebuilt-direction` (3 to 5 colours plus neutrals) contains exactly one saturated colour that is allowed to shout. Everything else is calmer.
- Keep the loud colour small: a few percent of the frame at most, as a starting value about 2 percent. It marks the one thing the viewer must look at.
- Spend it as an event. It appears, or moves to a new thing, when the narration reaches the point. A loud colour that sits everywhere from the first frame has no job.
- Plan it across the video before building: list for each shot where the loud colour is and why.

## Text reading time

A label, big number or tag stays fully on screen for at least 0.8 seconds plus 0.2 seconds for each word in it. One word needs about 1.0 s, three words about 1.4 s. The one-second landmark hold of `codebuilt-author` is the floor for a one-word label, not for a longer one. If the shot has no room for that time, shorten the text.

## Object acts, camera stays calm

When the subject does something fast (breaks, launches, spins up, lands), the camera does little: a hold or a slow drift. When the camera does something strong (a crane, a whip, a long push), the subject does little. Both moving hard at once cannot be read on a phone. Start the subject's action a few frames (about 10 to 15 at 30 fps) before or after the camera's own start or stop, never on the same frame.

## Cuts and sound on one grid

- If the job gives a music tempo, the frames between beats are `fps * 60 / BPM`. Put cut times and the big events (an impact, a reveal, the payoff number) on those frames or halfway between them, and write them in the timeline block with the other times.
- The spoken word still wins: a label lands on its word even when the word is off the grid.
- A sound effect belongs to an event and starts on that event's frame or one frame after it, never before.

## Checking a frame

Add these to the questions of `codebuilt-look-review`:

- Thumbnail test: shrink the tile in your mind to a postage stamp. Can the subject still be named in half a second from its outline alone?
- Move ends: the frames just before and after a camera move starts or stops are where jumps, clipped subjects and cameras inside walls hide. When the preview contains such frames, look at them first.
- Mute test: with no narration and no captions, does the order of the pictures alone tell that something was asked and answered?

## Writing a fix

Write every finding in four parts, and keep them in `notes` for the next turn:

1. Symptom: what is visible, with the tile or frame number.
2. Cause: the number or line in the script that produces it.
3. Fix: the change to that number or line.
4. Proof: what the next preview must show for the fix to count.

A finding with no cause is not ready for an edit. A fix with no proof cannot be checked, and the same fault comes back in the next round.

## Away from the middle

A model left alone picks the safest version of everything: mid-grey light, a centred medium shot, a slow orbit, a blue-and-orange palette. Before settling a look, name three clearly different ways to show the topic (for example: one giant object in an empty dark room; a crowded bright toy town from above; a paper cut-out world lit from the side) and pick the one that fits the sentence above. Say in a comment which you picked and which you rejected.

<!-- Draft written 2026-11-20 14:20 +02:00 · claude-pro · claude-fable-5-2. Source of the ideas: the free public sample (Start Here and Cheat Sheet) of a third-party product-film method, read 2026-11-20; restated in our own words for narrated explainers. No text, code or asset from the paid pack was seen or used. Not wired into paths/codebuilt.json; needs one review by another model family and a test video before wiring. -->
