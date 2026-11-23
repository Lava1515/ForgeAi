# Route "unreal": an imagined what-if that starts on the extreme and only grows

Written by `claude-pro · claude-fable-5-2`, 2026-11-23, from five test shorts made that day (one Fable, two Sonnet,
two Opus) on the owner's word: "Zack D. Films is not realistic, that is what makes it good. Something futuristic,
unrealistic, that people want, that starts strong and just goes on."

Why this shape: on a what-if channel we read, the best short had about 57 times the channel's median views. The
winners shared three things: "you" or the human body is the subject, one extreme act, and a number that runs on
screen. Far-away events with nobody in them, and sensible household advice, did worst.

Read `.claude/skills/forge-short/example-shrink/` (`timeline.py`, `build_and_render.py`, `overlay.py`, `audio.py`,
`final_sheet.jpg`): "What if you shrank by half every second?". Copy its structure, not its sets, look or story.

This file overrides SKILL.md where they differ. Everything it does not mention stays as SKILL.md says (job folder,
voice step, text rules, sound levels, render, encode, draft, making-of, last message, never upload).

## The idea must pass all of these
1. "You" (or the human body) is the subject, on screen in every shot.
2. One impossible act, said in one line: "what if you shrank by half every second", "what if your speed doubled
   every second", "what if every jump took you twice as high".
3. A counter that can run from the first frame to the last (height, speed, depth, years).
4. Every beat is bigger, stranger or more dangerous than the one before. It never goes back down until the loop.
5. It works on mute.
6. Not a title already in `output/drafts/*/metadata.json`, and not another channel's title or script.

Still forbidden: gore, weapons as the subject, politics, real living people, brands, medical advice.

## What changes against SKILL.md
- **Imagined is fine (replaces section 2).** The whole scenario may be impossible. Say "what if" or "imagine" once and
  never present an invented thing as real. No fact table. In the making-of, list every real-world number the video
  shows or says and whether you checked it; do not state a real number you are unsure of.
- **Frame 0 already shows the extreme thing.** Not the calm before it: not a person standing in a park, not a normal
  room. No title card, no fade-in. The voice starts within 0.15 s.
- **Not one small place.** 8 to 12 sets for 30 s, a new set or scale every 2 to 3 seconds. The first two shots must
  not look alike (colour, framing or pose must change).
- **Dark and neon is allowed** for the unreal parts. Keep the person readable with a rim light.
- **The counter** is big, top left, always on. If it cannot honestly run in real time, make it a story clock that
  spins up at the cuts, and say so in the making-of. In the loop shot it counts back to frame 0's value.
- **Length.** This route is made for about 30 s. If 60 s is asked for: 150 to 170 words and 16 to 22 sets, the same
  rule of a new set or scale every 2 to 3 seconds.
- **No explaining voice.** 75 to 90 words for 28 to 34 s. Short lines, one picture each. No "because", no lesson.
- **The ending answers the question (owner, 2026-11-23: "in the end it says 'and...' and doesn't answer any
  question").** The last spoken line is the payoff: what finally happens to "you", in one short sentence a viewer
  would repeat ("You never reach zero. You just keep falling in."). Never end on an unfinished line ("And...",
  "All because..."), and do not end on a question.
- **Loop with the picture, not the words.** After the payoff line, the last shot returns to frame 0's camera, pose
  and counter value in about one second, so the video restarts cleanly.
- **Voice:** on Auto pick by `who` in `voices/`; vary across a day's videos.
- **Sound:** as SKILL.md section 7 says: a real music bed and recorded effects from the kit, a hit on every cut.

## How to build it (worked in all five)
- "You" is a library person: `library.model(col, "person_adult_f_01", height=1.0)` and `library.pose_person(...)`
  (ids `person_adult_f_01..03`, `person_adult_m_01..03`; CC0). Do not use the same person as the last few drafts.
  Parent it to a pivot empty at z = 0.5 so it can tumble around its middle.
- Keep the person 1 unit tall at the origin. Each set has a root that may scale or move around the person, and a rig
  (lights, a big emissive backdrop sphere) that does not. Park unused sets 30,000 units below. Then only transforms
  change per frame, and every frame renders alone in any process.
- Light each set with area lights in its rig, not a sun; the HDRI only at low strength for reflections. If the sets
  wash out under AgX, cut the example's light energies to about half.
- Show the person's face or the action from the side. A shot with the person's back to the camera was the weakest
  shot of the example.
- Something passes close to the lens in the unreal shots, for depth: move it straight toward the camera, within
  about 0.4 units of the camera line, or it is outside the frame.
- An object you rotate has its origin where it stands. A long thing rotated about its middle swings across the set.
- Tie picture events to the word time, not the sentence time: the aligner may put a pause before a one-word
  sentence, and may give the last words of a sentence zero length (spread them inside the sentence).
- In the overlay, end each caption chunk 0.045 s before the next one starts, or two captions overlap for a frame.

## Traps
- Emission washes to pastel under AgX: strength under about 1.5 on big surfaces, with a saturated base colour.
- Glossy floors under area lights blow out to white rectangles: roughness 0.55 or more, no coat. Water: rough 0.45
  or more and dark, or it reads as a bright teal pool.
- A rim-glow "atmosphere" shell around a huge planet seen from close washes the whole planet pale. Leave it out.
- Flat glowing rings do not read as an atom or a galaxy. Give unreal things layers and parallax.
- Planet rings drawn with a fine stripe texture read as striped ground and shimmer. Use a few wide bands.
- Windows on towers: Blender's Brick texture needs its vector mapped to (x + y, z), or it draws stripes; a checker
  gated by floored noise also works.
- Write JSON files with Python or the Write tool. PowerShell `Out-File` adds a BOM that breaks `to_draft.py`.
- One voice take on the card at a time: two together both stall for half an hour.

## Judge round, extra questions
- Is the extreme thing visible in frame 0, with the counter already moving?
- Would a viewer who saw only seconds 0 to 3 know what is happening to "you"?
- Is every beat bigger than the one before?
- Does the last spoken line say what finally happens? Would a viewer feel the question was answered?
- Does the last frame match frame 0?
