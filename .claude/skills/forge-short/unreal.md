# Route "unreal": an imagined what-if that starts on the extreme and only grows

Written by `claude-pro · claude-fable-5-2`, 2026-11-23, from five test shorts made that day (one Fable, two Sonnet,
two Opus) on the owner's word: "Zack D. Films is not realistic, that is what makes it good. Something futuristic,
unrealistic, that people want, that starts strong and just goes on."

Why this shape: on a what-if channel we read, the best short had about 57 times the channel's median views. The
winners shared three things: "you" or the human body is the subject, one extreme act, and a number that runs on
screen. Far-away events with nobody in them, and sensible household advice, did worst. (2026-11-25: the running
number turned out to be optional; see rule 3.)

Read `.claude/skills/forge-short/example-shrink/` (`timeline.py`, `build_and_render.py`, `overlay.py`, `audio.py`,
`final_sheet.jpg`): "What if you shrank by half every second?". Copy how it builds, times and renders, not its sets,
look or story. Its narration is the old fragment style ("Every second, half."): do not copy that; write the script
as the section "The script" below says.

This file overrides SKILL.md where they differ. Everything it does not mention stays as SKILL.md says (job folder,
voice step, text rules, sound levels, render, encode, draft, making-of, last message, never upload).

What our own channel showed (audit 2026-11-24, `output/agent-jobs/viral-audit-1124/REPORT.md`; numbers corrected
2026-11-25): on ForgeIf the 30 s unreal shorts reached 1,160 to 1,825 views, the 56 to 60 s household and space
what-ifs 360 to 1,230, and none got past the first test audience. Zack D. Films' best Shorts are 29 to 41 s, about the
viewer's body, danger or a weird trick, and the title holds back the answer. The rules below marked (2026-11-24) come
from that.

Script study (2026-11-25, `output/agent-jobs/zack-scripts-1125/SCRIPT-RECIPE.md`, 18 of his scripts with 3.8M to 32M
views): his narration runs at the same speed as ours, but his sentences are 15 to 37 words long and carry reasons
("but", "so", "meaning"), while ours were 3 to 5 word fragments listing pictures. None of the 18 uses a running
counter. Our videos also never cost "you" anything ("Nothing breaks. Nothing hurts."). The rules marked (2026-11-25)
come from that.

## The idea must pass all of these
0. **It happens to "your" body, and frame 0 shows the change on the body (2026-11-24).** The impossible thing
   changes "your" body or senses, or puts "you" in danger, so a viewer would wince, gasp or laugh in the first two
   seconds. Good shapes: your body changes (see-through skin, a heart ten times faster, growing without stopping),
   you lose or gain a sense or a power, you touch or fall into something impossible. Out: eating or swallowing
   things, household advice, objects with no person, far-away events that only happen to the planet. Body topics
   stay clean: no blood, open wounds or organs spilling out (gore is still forbidden), and nothing a viewer could copy
   to hurt themselves.
   The library people are surface meshes with no inside and no face rig. Anything inside the body (a glowing heart,
   bones, veins) you build yourself from simple stylized shapes placed inside a semi-transparent or X-ray copy of
   the person; it reads as a cartoon diagram, not anatomy. If you cannot build the inside convincingly, pick a topic
   that shows on the outside (size, speed, glow, surface).
   **It costs "you" something (2026-11-25).** The change first looks like a gift, then it hurts, traps, breaks or
   ends you. A video where nothing bad happens ("Nothing breaks. Nothing hurts.", "You just drift, forever") is out.
   Say the cost plainly in words, show it with stylized pictures; still no blood or wounds on screen.
1. "You" (or the human body) is the subject, on screen in every shot.
2. One impossible change, said in one line, like the three example topics in "The script" below (those three are
   already made: pick a new one). A change that repeats every second ("what if you shrank by half every second") is
   allowed but is no longer the default: one change followed through to its cost works better.
3. A counter only where one fits (2026-11-25): when the idea has a quantity that climbs (your weight, the metal on you,
   your height), show it; otherwise leave it out. Never pick or bend an idea just to have a counter.
4. Every beat is worse, stranger or more dangerous than the one before, after the hopeful beat at the start. It never
   goes back down until the loop.
5. It works on mute.
6. Not a title already in `output/drafts/*/metadata.json`, and not another channel's title or script.

Still forbidden: gore, weapons as the subject, politics, real living people, brands, medical advice. SKILL.md's
"Calm words for danger" does not apply to the imagined harm to "you" in this route: the cost may be said plainly
("You wouldn't.", "you're blind"), as long as nothing is shown bloody and nothing could be copied.

## What changes against SKILL.md
- **Imagined is fine (replaces section 2).** The whole scenario may be impossible. The title and the hook text say
  "what if"; the voice does not repeat it (see "The script"). Never present an invented thing as real. No fact
  table. In the making-of, list every real-world number the video shows or says and whether you checked it; do not
  state a real number you are unsure of.
- **Frame 0 already shows the extreme thing.** Not the calm before it: not a person standing in a park, not a normal
  room. No title card, no fade-in. The voice starts within 0.15 s. Keep a bigger beat for the end: frame 0 is strange,
  the last beat is stranger.
- **Hook text from frame 0 (2026-11-24).** The what-if question, 3 to 7 words, big, in the upper middle, on screen for
  the first 2 to 2.5 s ("WHAT IF YOUR SKIN WENT CLEAR?"). On-screen text may be all caps; the title may not. It works
  on mute and tells a swiping viewer what this is.
- **Close on the body and the reaction (2026-11-24).** At least 3 shots are close: the hands, the skin, the part that
  changes, or the head and shoulders. The library faces cannot change expression, so the reaction is in the body and
  the camera. `library.pose_person` swings whole arms and legs forward or back (`arms`, `legs`, radians; no elbows),
  holds the arms out (`arms_down=0`) or down, and turns the head left or right (`head_yaw`): arms thrown forward or
  up, arms out for balance, head snapping round. Recoil, tilt and tumble come from rotating the pivot empty. The
  camera pushes in at the worst moments. A wide shot with a small figure may set the scale, at most twice.
  A point-of-view shot (2026-11-25), looking down at "your" own hands, arms or feet as they change, gets round the
  fixed faces and puts the viewer inside the body; use at least one when the change shows on the hands or skin.
- **Not one small place.** 8 to 12 sets for 30 s, a new set or scale every 2 to 3 seconds. The first two shots must
  not look alike (colour, framing or pose must change).
- **Dark and neon is allowed** for the unreal parts. Keep the person readable with a rim light.
- **The counter, when there is one,** is big, top left, always on. If it cannot honestly run in real time, make it a
  story clock that spins up at the cuts, and say so in the making-of. In the loop shot it counts back to frame 0's
  value. Without a counter, leave the top-left box out.
- **Length.** When 30 s is asked, this route makes 30 to 37 s (80 to 95 words); the 30 s unreal shorts did best on
  ForgeIf and Zack D. Films' best run 29 to 41 s. If 60 s is asked for: 150 to 170 words and 16 to 22 sets, the same
  rule of a new set or scale every 2 to 3 seconds, and say in the making-of that 30 s is the tested length.
- **Title (2026-11-24; overrides `codebuilt-publish` for this route).** A what-if question of 4 to 8 words with one
  emoji at the end that fits the feeling: "What If Your Skin Turned See-Through? 😳". Never the answer or a second
  clause after the question ("...? You Wouldn't Notice" is out), no hashtags, no all-caps words. Each title its own
  sentence. The video must pay off what the title promises.
- **The script** follows the section "The script" below; it replaces SKILL.md section 3 for this route.
- **The ending answers the question (owner, 2026-11-23: "in the end it says 'and...' and doesn't answer any
  question").** The last spoken line is the payoff: what it finally costs "you", grim or funny, 3 to 10 words, said
  as fact, a line a viewer would repeat ("Your bones would survive anything. You wouldn't.", "And every high five
  would feel like a punch in the eye."). Never end on a line that trails off unfinished ("And...", "All
  because..."); a full sentence that starts with "And" is fine. Never end on a question or on "nothing happens".
- **Loop with the picture, not the words.** After the payoff line, the last shot returns to frame 0's camera, pose
  and counter value (if there is one) in about one second, so the video restarts cleanly.
- **Voice:** on Auto pick by `who` in `voices/`; vary across a day's videos.
- **Sound:** as SKILL.md section 7 says: a real music bed and recorded effects from the kit, a hit on every cut.

## The script (2026-11-25; replaces SKILL.md section 3 for this route)
Write it in one of three shapes. Pick the one that fits the idea, and vary the shape across a day's videos.

1. **Twist chain.** "If <the change to you>, you'd think <the gift>." → the gift in one picture → "But <why it goes
   wrong, with one number you can picture>, so <what that does to you>." → "And there's a worse problem." → the worse
   cost → the payoff line. Example: "If your skeleton was swapped for solid steel, you'd think nothing could ever break
   you. [...] But steel is about four times heavier than bone, so you'd suddenly carry at least thirty extra kilos on
   the inside. [...] Your bones would survive anything. You wouldn't."
2. **How it would work.** Steps that build the change, each one a picture: "Put <x> in <your body part>. To <make it
   work>, <what else has to change>. Now you can <the gift>." → "But <the cost in daily life>", with two or three
   short, concrete examples → the payoff line. Example: "Put a working eye in the middle of each palm. [...] Now you
   can look around corners [...]. But your hands could never rest. Grab a cup, and that eye goes dark. [...] And every
   high five would feel like a punch in the eye."
3. **You wake up.** Present tense, second person: "You wake up, and <the first small strange thing>." → name the
   change → one fun beat ("It's kind of amazing.") → "Then <it reaches the world around you>" → it gets out of control
   → the payoff line. Example: "You wake up, and every fork in the kitchen is stuck to your arm. Your skin has turned
   into a magnet. [...] You're the middle of a ball of scrap metal."

Rules for every shape:
- The first spoken words are the premise ("If your...", "Put a...", "You wake up..."). The voice does not say "What
  if": the title and the hook text already ask it, and the voice saves those two seconds.
- The first sentence names the change and is said within about 4 s; the hopeful promise (the gift) follows by about
  8 s, before the first "but".
- The middle is a chain of consequences joined by "but", "so", "meaning", "because", "now"; each consequence is
  something the picture can show. Most sentences are 10 to 25 words; a few short ones for hits ("Make a fist, and
  you're blind.") are fine. A list of three-word scene captions ("Your couch rots. The roof caves in.") is out.
- At most one or two real numbers, each one a viewer can picture (thirty extra kilos, as heavy as a bowling ball),
  not a run of statistics. Numbers as words in the voice text, digits on screen.
- 80 to 95 words when 30 s is asked; the voice speaks about 2.6 to 2.8 words a second.
- The last line is the payoff, as "The ending answers the question" says.
- Write your own idea and lines. The three examples show the shapes only: do not reuse their topics or lines, and
  never reuse another channel's script or topic list.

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
- Does frame 0 show the change on "your" body? Is the hook text on screen from frame 0?
- Are at least 3 shots close on the hands, the head and shoulders, or the changing body part, and does the pose react?
- Does the title hold back the answer?
- Is the extreme thing visible in frame 0 (with the counter already moving, if there is one)?
- Which of the three shapes is the script? Is there a "but" where the gift turns into a cost?
- Does the voice start on the premise, not on "What if"? Are most sentences 10 to 25 words, not scene captions?
- Does it cost "you" something, said plainly by the last line?
- Would a viewer who saw only seconds 0 to 3 know what is happening to "you"?
- After the hopeful start, is every beat worse, stranger or more dangerous than the one before?
- Does the last spoken line say what finally happens? Would a viewer feel the question was answered?
- Does the last frame match frame 0?
