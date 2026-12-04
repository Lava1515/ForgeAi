# Route "maps": one odd thing on the map, and why it is there

Written by `claude-pro · claude-fable-5-2`, 2026-12-04, after a fleet study of map, comparison and journey Shorts
(`output/agent-jobs/routes-research-1204/web-maps-comparison-scale.md`). The skill `codebuilt-maps` is still the
manual of the map kit (how to import it, highlight, fly, anchor labels): load it too. This file says what video to
make with it, and where the two differ this file wins.

This file overrides SKILL.md where it says so. Everything it does not mention stays as SKILL.md says (job folder,
facts first, voice step, timeline, render, encode, draft, making-of, last message, never upload). unreal.md does
not apply.

## Why this shape

One maps short was made before this file (Greenland against Africa, never published). It was one flat map seen from
above for the whole video.

What the numbers of 2026-12-04 say (titles, lengths and view counts from vidIQ pages; the worker could not watch
videos, so nothing here is about what a first frame looks like):

- GeoGlobeTales (2.1 million subscribers, almost only Shorts) got 35.6 million on why Chile is long and thin, 35.6
  million on a belt of trees across the Great Plains, 31.9 million on a border that bends round a lighthouse, and
  15.5 million on the date line, and 12.8 million on the longest flight against the shortest. Its overview Shorts ("the regions of Asia") sit near 3 million, a tenth of that.
- Geo Motion (217 thousand subscribers, joined 2024-09-29, only Shorts) got 13 to 19 million on route questions
  with a number ("can you walk from ... to ...", a 275-day cruise). The
  same kind of question got 918 views another time: the shape alone does not carry a video.
- True size is a smaller winner (1 to 2.5 million). Size line-ups on their own did poorly as Shorts even on the
  biggest comparison channel (16 to 69 thousand), so there is no comparison route: a size comparison is one beat
  inside a map or journey video.
- So, as in history and teardown, the hit is one odd visible thing with a "why", not an overview.
- Two young map channels post near-identical Shorts several times a day. That is what YouTube's
  inauthentic-content rule describes. Ours must differ from each other in place, picture and question.

## 1. Pick the kind and the place

The sentence may name the kind (shape, gap, route, size). If it names none, pick the first kind your subject fits,
in this order, and say which in the making-of.

| Kind | The question | The true fact it ends on |
|---|---|---|
| shape | Why is this border, coast or country shaped so oddly? | who drew it, when, and the one number that shows how odd it is |
| gap | Why is this place empty, cut off or on the other side of a line (a date line, an exclave, a road that stops)? | the reason, and what it means for someone standing there today |
| route | Can you get from here to there, and what stops you? | the distance or the time, and the one thing in the way |
| size | How big is this place really, next to one the viewer knows? | the true figure, shown by moving one place onto the other |

The subject must pass all of these:
1. One odd thing a viewer can point at on the map. If you cannot say the question in eight words, pick another.
2. One cause. A story that needs three treaties to explain is not a short.
3. No current war, no disputed border or territory, no politics, no flag (flags are not in the licence register).
   Borders as they are agreed today; a past border only when a source gives it and the script says the year.
4. Every number, year and name has a source you opened (a national mapping or statistics office, a treaty text, an
   encyclopedia, a university page). Distances you worked out yourself are marked "computed" in the fact table,
   with the arithmetic.
5. It is not a place or a question already in `output/drafts/*/metadata.json`, and not the same continent as the
   last two map drafts.
6. You can build it. The kit draws country shapes only: no routes, roads, rivers, cities, date line, islands
   smaller than a few kilometres, or regions inside a country. Anything else you draw yourself (section 3); if
   the odd thing is too small or too fine to draw honestly, pick another subject.

## 2. The script

- 80 to 100 words. The video may run 30 to 40 s: on this route the length check of SKILL.md section 9 is "between
  30 and 40 s". 60 s only when the task names it.
- **Line one is the odd thing, as a statement or a short question, and names the place:** "The border between Sweden and Finland walks around one lighthouse." No "did you know", no greeting. The voice starts within 0.1 s.
- **Then four beats.**
  1. Where it is and one number (a size, a length, a year).
  2. What people wanted there: who, and what they tried. Joined with "so" and "but".
  3. The turn, in eight words or fewer: what stopped them or surprised them.
  4. The reason or the fix, with its year.
- **The last line answers line one, with the pay-off number when the kind has one** (the gap kind may end on
  what it means for someone standing there today). No open question, no "follow for more".
- Present tense for the map as it is, past tense for what was done. Words a twelve-year-old knows.
- Write three different first lines, keep the one that shows the most in the fewest words, and say in the
  making-of which you dropped.

## 3. The picture

- **Frame 0 is the odd thing itself, close and lit, with the camera already moving.** Not the whole world, not a
  title. The world view may appear for at most one second, later, to show where on Earth, and then `maps.fly`
  goes back down. (This replaces "use the world view for the first second" in `codebuilt-maps`. It is our design
  choice: the study could not see first frames.)
- **The map is a physical thing on a table, not a diagram.** How to get there with the kit as it is:
  - Build the region, not the world: `world_map.build(..., bbox=(lon0, lat0, lon1, lat1))`. The kit then clips the
    sea to that crop, so the map is a slab with edges. Without `bbox` the sea plane is about nine times the map's
    width and cuts through anything you put around it.
  - Choose the map's size with `scale=` in `world_map.build`. Do not scale the kit's objects after they are built.
  - Put a table top under the slab (wood or stone, a little larger than the crop) and something soft and blurred
    far behind it (a backdrop wall, a window shape, a shelf of library models) for depth. Leave the set open above:
    no ceiling and no wall between the kit's sun and the map, or the map goes dark.
  - Keep the kit's lights and add your own key light from the side and a rim from behind, because the kit's sun
    sits behind a low camera's shoulder and flattens the relief.
  - Low camera: `wm.view(..., tilt=20 to 45)`; tilt is degrees above the table (90 is straight down). Check that
    the top of the frame shows your backdrop and not empty world colour. A straight-down view is allowed for one
    shot of at most 2 seconds.
  - `sets/globe` is a space scene (a dark dome, stars, strong space lights), not a desk globe. Use it only for a
    one-second "where on Earth" view from space, with `h["lonlat"]` for markers; do not put it in a room.
- **Too small for the map.** At the default scale one kilometre is about 0.0006 units, so anything under a few
  tens of kilometres (a lighthouse island, a village split by a border) cannot be drawn on the map itself. Either
  pick a subject big enough, or build that thing as its own small model on the same table, with the border as a
  line drawn across it from the source's coordinates, and move between the map and the model. That model is the one
  second place this route allows; say so under honest limits.
- **One place** (plus the close-up model above when the subject needs it). The camera travels over the same map (push in, slide along the border, rise once, come back). At
  most 6 hard cuts in 30 s; count them on the contact sheet. Something new every 2 to 3 seconds: a country lifts
  or takes colour, a line is drawn, a marker lands, a model piece moves.
- **What the kit does not draw, you draw from real coordinates.** Take longitude and latitude points from your
  source, turn each into a 3D point with `wm.point(lon, lat, z)`, and build a curve, a ribbon or small solids on
  them (a route, a wall of trees, a lighthouse, a line of posts). Write the points and their source in the fact
  table. Draw nothing by eye.
- **Things on the map beat colours on the map.** A small lighthouse on the bent border, trees along the belt, a
  ship on the route: library models where they fit, simple solids where not, sized so they read on a phone and
  listed under honest limits as "not to scale".
- **Route kind:** one continuous move along the route with the distance running; the move stops at the turn. The
  running distance is computed from the same points the route is drawn on.
- **Size kind:** move one country onto the other with the kit's true-size move (`codebuilt-maps`), on the
  table, and leave it there long enough to read.
- **Look:** the notes in `codebuilt-maps` hold (never replace a country's material; land must read as land; keep
  the sea dark and the highlight clearly different from the land). Vary the land palette, the room and the
  highlight colour from the last map drafts.
- **The last picture** is the odd thing again from a new angle, with the pay-off number.

### Lessons from the first maps short (Samoa and the date line, 2026-12-04)

It followed this file and still looked like a board game: flat one-colour island slabs on a flat blue grid, a dark
brown room, and a first frame that was mostly empty sea. Its own author scored the hook 6. Do better on these:

- **Fill frame 0 with the subject.** The odd thing and the two places it concerns together cover at least half the
  frame height. If the places are far apart on the map, start closer and lower, or start on one of them with the
  line running through the frame.
- **Land must look like land.** A place you build yourself (an island too small for the kit) gets height, a
  pale beach rim, green and rock colour by height with noise and bump, not one flat colour. Give two places
  different shapes, not different paint.
- **The sea is a surface.** Deeper blue away from land, a lighter shelf near the coast, a fine wave bump; a grid
  only as faint lines, or none.
- **A bright place.** A light backdrop (a pale wall, a window glow), a light wooden table, warm key light. No dark
  brown or black behind the map: it fills a third of a low shot.
- **Never let the table edge or the backdrop fill more than a quarter of the frame.** If a low shot shows mostly
  wood, raise the camera or move in.
- **Show the idea in the picture, not in a label.** Two sides of a line that differ in light (a warm side and a
  cool side) say "two days" before any word does.

## 4. Text, sound, title

- **Text:** as `chain.md` section 5 (no title, no hook text; small sentence-case captions low in the frame), with
  two additions. Place names are small labels stuck to saved 3D points, as `codebuilt-maps` says, at most two on
  screen, each on the spoken word. The route kind may show its running distance as one small number with its
  unit, in the font and safe area SKILL.md section 6 gives the counter (the place on screen as in
  `example-bees/overlay.py`); the other kinds show a number only when it is spoken.
- **Sound:** as `chain.md` section 6 (the louder master, fewer and real sounds from the kit).
- **Title:** `codebuilt-publish` applies, with these: 4 to 9 words, one emoji at the end, the odd thing and the
  place without the reason ("Why this border bends around one lighthouse" is fine). No hashtags, no all-capital
  words. Your own wording, never another channel's title.
- **Description:** the first sentence names the place and the main source (publishing keeps only that sentence).

## 5. Before you hand over: count these on the contact sheet and write them in the making-of

1. The kind, and the question in eight words or fewer.
2. Frame 0: the odd thing, close, no world view, no text other than a caption.
3. Hard cuts: 6 or fewer. Seconds of straight-down view: 2 or fewer. Seconds of world view: 1 or fewer.
4. Everything drawn that the kit does not draw, with the coordinates' source.
5. The fact table, with "computed" numbers and their arithmetic.
6. The line that answers line one, and its number when the kind has one.
7. How this video differs from the last two map drafts (continent, kind, room, colours).
8. Loudness (LUFS and true peak), and the bed against the voice (dB).
