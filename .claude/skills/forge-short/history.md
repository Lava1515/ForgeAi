# Route "history": one thing you can still see, and the old rule or accident that made it

Written by `claude-pro · claude-fable-5-2`, 2026-12-04, after a fleet study of history Shorts
(`output/agent-jobs/routes-research-1204/web-history.md`). It replaces the skill `codebuilt-history` for
hand-built shorts.

This file overrides SKILL.md where it says so. Everything it does not mention stays as SKILL.md says (job folder,
voice step, timeline, render, encode, draft, making-of, last message, never upload). unreal.md does not apply.

## Why this shape

No history short had been finished before this file. The one test (Tambora, 2026-11-21) told events in time order
across maps and a globe, and its own author named a stretch where a viewer would swipe away.

What the numbers of 2026-12-04 say (titles and view counts from vidIQ pages; the worker could not watch videos):

- Pastifact makes history Shorts in Blender only, 26 to 37 s long. It joined YouTube on 2026-01-08 and had 27
  thousand subscribers and 84 million views on 2026-12-04. 15 of its 37 Shorts passed 1 million.
- Its hits are about a house, a wall, a window, a room or a street thing shaped by a tax, a law or a habit ("the
  worst apartment in ancient Rome" 13.3 million, "the window tax" 8.4 million). Its Shorts about battles, siege
  machines, ships and ancient chores got 25 to 190 thousand. Battle Shorts on the big history channels mostly get
  5 to 50 thousand.
- So the hit is a question about one thing a viewer can see, answered with one cause in about 30 seconds. It is
  not a person's life in time order, and none of the hit titles is about a map.
- It is one channel and 37 listed videos. Its first video over a million came on 2026-10-02, after weeks of
  smaller ones. Expect most of ours to get a
  few thousand views and to find the strong kind by trying.

## 1. Pick the kind and the story

The sentence may name the kind (rule, accident, place, blunder). If it names none, pick the first kind your story
fits, in this order, and say which in the making-of.

| Kind | What it is | The thing on screen | The true fact it ends on |
|---|---|---|---|
| rule | A tax, a law or a habit left a mark people can still see | a house front, a window, a wall, a roof, a street, a room | when the rule ended, and what is still standing today |
| accident | An everyday object exists because something went wrong | the object on a work table | what the record says, next to the story people tell |
| place | What one room or one job was really like, with a number | one room, one work place, one plain figure | when it ended and who wrote it down |
| blunder | One wrong part or one wrong number undid something big | the thing whole, then the one part | what was changed afterwards |

The story must pass all of these:
1. One physical thing carries it, and a viewer names that thing in one second. Buildings and rooms first: that is
   where the evidence is.
2. The thing has a puzzle a viewer can see ("why is that window bricked up"). If you cannot say the puzzle in
   eight words, pick another story.
3. One cause and one result. If the story needs three dates and two countries to make sense, pick another.
4. It fits one small set. No battle, no crowd, no map as the main picture, no journey between places.
5. Every year, number, place and name has a source you opened, and at least one of them is not Wikipedia (a
   museum, an archive, a national library, a university page, a book). Write them in the fact table before any
   frame, as SKILL.md section 2 says.
6. Many famous history stories are retellings (the fire brigade that let houses burn, "daylight robbery" from the
   window tax, most "invented by accident" stories). Check what the record says. A retelling may be told only as
   a retelling ("the story goes", "he later said"), and the record's version is said too.
7. Suitable for everyone: no death count as the hook, no execution, no torture, no war as the subject, no
   politics, no religion as the point, no living people. Calm words.
8. Not a story or a thing already in `output/drafts/*/metadata.json`, and not the same country and century as the
   last two history drafts.

## 2. The script

- 80 to 100 words. The video may run 30 to 40 s: on this route the length check of SKILL.md section 9 is "between
  30 and 40 s". 60 s only when the task names it.
- **Line one is the puzzle about the thing, said as a statement, with the viewer in it when that is honest:**
  "This house has a window that was never a window." No "did you know", no year first, no greeting. The voice
  starts within 0.1 s.
- **Then four beats.**
  1. The cause, with its year and place in one sentence (sourced).
  2. What people did about it, step by step, each step changing the thing. Join the steps with "so" and "but":
     this is the middle, and it must move.
  3. The surprise, with one number (sourced): what it cost, how many, how long.
  4. The end of the rule or the story, and what is left to see today.
- **The last line pays off line one** and ends the video. No opinion, no moral, no open question.
- Past tense for what happened, present tense for what stands today. One hedge word per uncertain claim ("about",
  "by", "likely", "the record says"); never two stacked.
- At most one named person, with their role in a few words. Usually none: "a tenant", "a builder", "the tax man".
- No invented speech, thoughts or feelings.
- Write three different first lines, keep the one that shows the most in the fewest words, and say in the
  making-of which you dropped.

## 3. The picture

- **Frame 0 is the thing with its puzzle in plain view, close, and something already moving** (a hand bricks the
  window, a cart passes the wall, the camera is already travelling). The thing fills at least a third of the frame
  height. Never a title card, a year card, a map, a fade or a black frame. Look at frames 0, 15 and 30 alone
  before the final encode.
- **One place for the whole video**, a few metres wide: a house front on a street, one room, one work table. It
  may change with time (windows close, a floor is added, the light turns from old to modern). It does not jump to
  a map, a globe or a second country.
- **The thing changes on screen as the voice tells it**: each step of beat 2 is a visible change to the same
  object, so the story is readable with the sound off.
- **The camera travels** (push in, crane up the front, slide along the wall); at most 6 hard cuts in 30 s. Count
  them on the contact sheet. Something new to see every 2 to 3 seconds.
- **Bright daylight and real surfaces**: brick, plaster, timber, stone, glass, each with noise and bump, under a
  library sky. Old does not mean brown and dark. Vary the main colour and the country from the last drafts.
- **The building is built in code.** The library has no wall, window, door, roof or brick model and no brick or
  plaster material: make them from simple solids with node materials (a brick pattern with mortar lines and bump,
  plaster with noise). Read `blender-modeling` for openings and bevels and `environment-artist` for real sizes (a
  door about 2.1 m, a window sill about 0.9 m). Library props may dress the set when they fit the time.
- **People are plain figures, not portraits.** A library person in single-colour clothes may stand in for "a
  tenant" or "a builder", seen from behind, far, or cropped at the shoulders. The library has modern clothes only:
  do not show a face-on person as if in period dress, and never the face of a named person.
- **Honest staging.** The set is our model of a typical thing, not a real address, unless a source gives the real
  one. Say "a house like this" in the script when it is typical. Stage no scene that no source describes.
- **The year is part of the scene or a small caption**, once when the cause is named and once at the end. Numbers
  on screen equal the narration exactly.
- **The last picture is the thing as it stands today**, in clean modern light, from an angle not used before.

## 4. Text, sound, title

- **Text:** as `chain.md` section 5 (no title, no hook text, no counter box; small sentence-case captions low in
  the frame). A count that is true may run as part of the scene (windows closing one by one, a number chalked on
  the wall).
- **Sound:** as `chain.md` section 6 (the louder master, fewer and real sounds from the kit). The kit has no brick,
  hammer, cart, coin or bell recording: use the nearest kinds from `sfx.kinds()` (`thud`, `impact`, `creak`,
  `footstep`, `tick`, `ding`, `wind`) and do not synthesize the missing ones as tones.
- **Title:** `codebuilt-publish` applies, with these: 4 to 9 words, one emoji at the end, the puzzle about the
  thing without the answer ("Why old houses have bricked-up windows" is fine; "... because of a tax" is not). No
  hashtags, no all-capital words. Your own wording, never another channel's title.
- **Description:** publishing keeps only the first sentence, so the first sentence names the thing, says it is
  shown as a 3D model, and names the main source, in 150 characters or fewer ("A 3D model of a London house
  with bricked-up windows, after the window tax of 1696 (UK National Archives)."). The other sources follow and
  stay in the draft.

## 5. Before you hand over: count these on the contact sheet and write them in the making-of

1. The kind, and the puzzle in eight words or fewer.
2. Frame 0: the thing with its puzzle visible, something moving, no text other than a caption.
3. Hard cuts: 6 or fewer. Places: one. Maps on screen: none.
4. Each change the thing goes through, with the second it happens.
5. The fact table: every year, number, place and name with its link, and which source is not Wikipedia.
6. Each retelling in the script, and the words that mark it as one.
7. The line that pays off line one.
8. How this video differs from the last two history drafts (country, century, thing, colour).
9. Loudness (LUFS and true peak), and the bed against the voice (dB).
