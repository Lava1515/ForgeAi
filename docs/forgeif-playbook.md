# ForgeIf playbook: how we chose the script, the theme and the voice

Written 2026-11-26 by `claude-pro · claude-sonnet-5-5`, for the owner and for future agents.
ForgeIf is the owner's what-if channel (channel id `ch_1795269868461_8zg68` in `data/channels.json`).
Every number below is copied from the note named next to it. Where two notes disagree, the later one wins and
the text says so. All view counts are small samples from a channel with 9 subscribers.

## Update 2026-12-09: what the numbers say now

Added by `claude-max · claude-fable-5-2`. Numbers from `data/trends/channel_ch_1795269868461_8zg68.json`, the scan
of 2026-12-08: 33 public Shorts with more than 10 views (the 10-view gravity video is left out of every number
here), 109,366 views, median 1,782; 28 of them have Analytics. Small samples:
strong hints, not proof. The parts below are as written on 2026-11-26, except the three lines marked 2026-12-09.

- **How much of the video is watched sorts the winners.** Average part watched 76% or more: 8 videos, median 6,804
  views, 2,348 to 21,521. Under 76%: 20 videos, none above 2,655. Stayed past the first second 52% or more: 5 videos,
  median 5,752; under 45%: 12 videos, none above 2,141.
- **Voice.** All 8 of those videos were spoken by `man-young` (Leo): 20 videos, median 2,244. The 12 videos with
  another voice never passed 2,201 (`woman-forties-calm-storyteller`: 8 videos, median 1,317, 55% watched). The
  paper-fold video (1,428 views) is in neither group: it used the designed sample that later became `man-young`.
- **Theme.** With that voice at 30 s, the six changes that keep going (every breath, every touch, every five
  seconds, a metre every minute) were all watched 76% or more; of the nine one-time changes, two were (lost every
  bone, eyes in your palms). The grouping is a judgment. Keeps going: hair, taller with every breath, touch turns
  to stone, a sense every five seconds, half the size every second, time racing past. One-time: lost every bone,
  eyes in palms, magnet skin, steel bones, continents joined, everyone's pain, air vanished, snake skin, machine
  hand.
- **Script.** The 8 have 8 to 13 sentences of about 7 to 12 words on average, 79 to 99 words in all.
- **Length.** About 60 s: 7 videos, none above 2,005.
- **Title.** Statement titles: 11 videos, median 2,045; "What If" titles: 22 videos, median 1,510. Too close to call.

**Owner, 2026-12-09** (after the first video made with the six characters, `output/agent-jobs/fs-1208-auto`, which
used the voice `man-intense-close`): the voice bothered him, both the choice and how it read. He keeps Leo for now
and wants new voices to try; the big "WHAT IF" text goes; captions become small, low and sentence case. He did not
ask for fewer cuts. Changed in `.claude/skills/forge-short/unreal.md` the same day: Leo on every video, no
`pause_s`, 8 to 12 sentences, no title or hook text, small captions, and the change that keeps going is preferred.
Next check: six test videos with the six characters, each judged at 72 hours by the average part watched against 76%.

## Timeline

| Date | What happened | Source |
|---|---|---|
| 2026-11-20/21 | The owner calls three hand-built what-if shorts (bees, power out, internet off) "perfect". | decisions/2026-11-21-owner-liked-three-whatif-shorts |
| 2026-11-21 | He allows what-if videos about imaginary things. He accepts three designed voices. | decisions/2026-11-21-owner-whatif-may-be-imaginary, memory/owner-liked-designed-female-voice |
| 2026-11-23 | Results disappoint (about 1,000 views, then nothing). He asks for the Zack D. Films style: unreal, "you" as subject. Five test shorts. Route "unreal" is built into Make a short. | sessions/2026-11-23-claude-pro-why-1k-views-and-viral-direction, decisions/2026-11-23-owner-unreal-whatif-direction |
| 2026-11-23 | Ending rule (the last line answers the question) and a real sound kit. | same decision note, 22:50 entry |
| 2026-11-24 | Channel audit. New rules: body and danger topics, 30 s, titles that hold back the answer. He removes the voices "woman" and "man-maker" and loves "man-young". | sessions/2026-11-24-claude-pro-viral-audit, memory/owner-liked-designed-female-voice |
| 2026-11-25 | Review of what we do wrong. Zack's script structure studied. Three script shapes become rules. | sessions/2026-11-25-claude-pro-forgeif-review, output/agent-jobs/zack-scripts-1125/SCRIPT-RECIPE.md |
| 2026-11-26 | Second look at the numbers. Research fleet. Proven questions list and person reactions merged (7749615). | sessions/2026-11-26-claude-pro-forgeif-review-2, decisions/2026-11-26-owner-proven-questions-and-person-reacts |
| 2026-11-26 | Auto reads the channel (this document's Part 2 to 4). First videos with the new rules queued. | this branch |

Where the notes live: `C:/code/ForgeAi/ForgeBrain/` for decisions, sessions and memory. Research reports are in
`C:/code/ForgeAi/output/agent-jobs/whatif-research-1126/` (lanes A-topics, B-visuals, C-growth, D-person).
The skill files are in `.claude/skills/forge-short/` (`SKILL.md`, `unreal.md`, `proven-questions.md`).

## The numbers we have to read everything against

- ForgeIf on 2026-11-26 about 20:04: 9 subscribers (was 3 on 11-25) and about 12,000 views in total.
  Views per video: years per second 2,655; shrink by half 2,168; senses 1,651 (out 5 h); moon vanished 1,236;
  paper fold 1,213; fridge 1,084; sinking 1,058; sun vanished 538; trash 362; gravity re-upload 4.
  Source: sessions/2026-11-26-claude-pro-forgeif-review-2.
- Averages from the same note: 30 s unreal 1,883 (4 videos); 30 s fact 1,150 (2); about 57 s 535 (4).
  The note says these are small samples.
- Likes were 1.1 to 1.9% (same note). Zack D. Films likes were 1.9 to 3.4% (the 11-24 audit).
- Earlier readings were wrong. The 11-24 audit said the channel collapsed after the gravity re-upload. The 11-25
  review corrected it: the others were "slow, not dead". The 11-25 review then said every video stops at a ceiling of
  about 400 to 1,800. The 11-26 review corrected that too: years doubled and shrink still grew on day 3, so judge a
  video at 72 hours. When these notes disagree, the 11-26 note is the latest.
- Context from research lane C (vidIQ study, July 2026, 367,243 Shorts channels): the median first Short has 1,362
  views at 30 days. ForgeIf, about 1,200 average per video, sits near that median for a new channel, not below it.
  Source: `whatif-research-1126/C-growth/REPORT.md` (observational, survivor-biased).

## 1. Theme (what the videos are about)

### What we do now
- ForgeIf makes what-if shorts. The route is "unreal": the starting change may be imagined, and the owner wants it
  "unrealistic, futuristic" (decisions 11-21 and 11-23).
- "You" is the subject. The topic is about your body or a danger, and it must cost you something.
- On Auto, with no sentence, the author takes a question from `.claude/skills/forge-short/proven-questions.md`
  (15 questions) that is not yet in `output/drafts`. It never copies another channel's title wording, script, shots,
  character or look.
- The length is 30 s. The title is 4 to 8 words with one emoji and holds back the answer.

### Steps, in date order
1. 2026-11-20/21: three what-if shorts (bees, power out, internet off), each about 60 s, one small set, a counter,
   a designed voice. The owner: "btw they are perfect". At that time the rules said: one small place, daytime,
   a sourced fact table. Source: decision 2026-11-21-owner-liked-three-whatif-shorts.
2. 2026-11-21 about 21:15: he allows imaginary things ("i allow the waht if video to be on imaginery stuff too").
   Only the starting change may be invented; the rest was still to be worked out from real science.
3. 2026-11-23: November had 38 shorts on the main channel, median 1,055 views, max 1,489. Every shown video stopped
   between about 1,000 and 1,500 views. At first this looked like "topic does not matter". The same evening the
   what-if channels were measured: What If median 58,000, best 3.3M ("What If You Grew 1cm Every Second?"), weakest
   8,700 to 14,000; Zack D. Films median 8.35M, best what-if 31M. Inside one what-if channel topic moved views about
   300 times, and the note corrected its own first reading. The winners: "you" or the human body, one extreme act,
   a number that runs. Source: sessions/2026-11-23-claude-pro-why-1k-views-and-viral-direction.
4. 2026-11-23 evening: the owner chose the Zack D. Films direction ("not realistic, that's what makes it good").
   The sourced fact table was dropped for ForgeIf. Route "unreal" was merged as 5a65ab9.
5. 2026-11-24: new topic rules: a body and danger topic, with the change on the body in frame 0. Eating and
   swallowing topics are out. Source: sessions/2026-11-24-claude-pro-viral-audit, 20:59 entry.
6. 2026-11-26: the owner proposed taking trending scripts and changing them. The advice was to take the QUESTION only
   (YouTube's reused-content rule; the gap was the picture, not the words). He agreed and said to implement what we
   think is best. Four research workers listed what worked on other channels. Result: 15 reworded questions in
   `proven-questions.md`, each with a line of evidence and a line on what it costs "you". Sources:
   decisions/2026-11-26-owner-proven-questions-and-person-reacts and `whatif-research-1126/A-topics/REPORT.md`.

### Evidence
- `whatif-research-1126/A-topics/REPORT.md`: 600 Zack D. Films Shorts listed, median 10.0M; What If channel 620 Shorts,
  median 70k, but its newest 30 Shorts do 1k to 190k, so the format "has cooled there". The report says "proven" means
  proven for the idea, not for this month; most What If hits are 2021 to 2023.
- Lane C on policy: YouTube's rules name "generic, repetitive, mass-produced" and "looks like it's made with a template"
  as the risk. Using the same question as another channel is not mentioned in any policy it found. The mitigation it
  gives is visible variety in set, structure and ending. This is why the skill now says: vary across a day.

### Still unproven
- The first three videos from proven questions (quicksand, never blinking, a hole through the Earth) were queued on
  2026-11-26 as 60 s drafts and have no view numbers yet. The list is a bet that a question that drew attention elsewhere
  draws it here.
- Our samples are 2 to 4 videos per group. A topic effect on this channel is not measured.
- Lane C found no data on title forms (question only against question plus answer). The earlier note that question-only
  titles average about 1,580 views and answer-in-title about 815 mixes in format and length; the note calls it weak.

## 2. Script (what the voice says)

### What we do now
- One of four shapes: a twist chain, "how it would work", a second-person "you wake up" story, or a ladder of
  steps (2026-12-13). The script says
  its premise in the first words and does not say "What if" aloud. (2026-12-09: there is no hook text on screen
  any more; 8 to 12 sentences for 30 s.)
- Sentences carry reasons ("but", "so", "because"); about 80 to 95 words for 30 s. A running counter is optional.
- The last line is the payoff: what finally happens to you, grim or funny, 3 to 10 words. Never an unfinished line,
  never a question.
- Our own idea each time. The examples in `unreal.md` show shapes only.
- Before the voice is recorded the planner or the builder names, for every sentence, each thing the picture must
  show and what in the library or the builder's hands shows it; a beat nothing can show is changed then. A change
  that grows step by step opens on the first step that reads (2026-12-13, after three test videos whose reviews
  repeatedly flagged a mismatch between the words and the picture).

### Steps, in date order
1. 2026-11-23: first unreal rule set: short lines, one picture each, no "because", a mandatory counter.
2. 2026-11-23 22:50: the owner watched the test shorts: "in the end it says 'and...' and doesn't answer any question".
   Rule added: the ending answers the question.
3. 2026-11-25: the 11-25 review found three of four published unreal videos ended on an unfinished line, and the
   scripts were "a tour of places with a counter". Then 18 Zack D. Films scripts were measured from captions. Same
   speed (2.4 to 2.9 words a second), but his sentences are 15 to 37 words against our 3.4 to 5.5, with 1 to 5
   uses of "but / so / because / meaning" per script against our 0 to 2, and none of his 18 uses a running counter.
   Ours did, every one. Our own `unreal.md` caused the fragment style. Source: `zack-scripts-1125/SCRIPT-RECIPE.md`.
4. 2026-11-25 22:58: the owner said "about the rules, yes, change them as you see fit". The three shapes became rules
   (merged 14b40cc). Three original scripts (steel bones, eyes in your palms, magnetic skin) were made at 30 s.
5. 2026-11-26: the three new-script drafts are scheduled for 11-27 19:00 UTC (magnet skin), 11-28 13:00 (palm eyes) and
   11-28 19:00 (steel bones), back to back with two old-rule videos, so the two styles can be compared at 72 hours.

### Evidence
- Recipe and word counts: `output/agent-jobs/zack-scripts-1125/SCRIPT-RECIPE.md` (study of structure only; his
  scripts are not copied, per the 2026-10-21 rule in memory/viral-cutting-over-models).
- Weak points the authors named for the three new videos (session 11-25 23:49): marrow shots with no person; blocky
  fingers; many similar mid-shots; man-young spoke 3.25 words a second, so 86 to 90 words gave 26 to 30 s, not the
  32 to 37 s expected.

### Still unproven
- The new shapes have no view numbers yet. They go out on 2026-11-27 and 2026-11-28; judge each at 72 hours.
- 18 scripts from one channel is a small study. Two of his weakest (3.8M and 5.1M) lacked a cost to the body or logic.
- Lane C found no evidence that a pinned comment, an end line or a "next question" card raises subscribers. We did
  not add them.

## 3. Voice (who speaks)

### What we do now
- The accepted voices are the folders in `.claude/skills/forge-short/voices/`. The owner adds and deletes them on
  the dashboard's Voices page, so the skill lists the folder and reads each `voice.json` `who`. No voice is named in
  code.
- On route unreal the author uses `man-young` on every video (owner, 2026-12-09: "keep Leo for now"). The rule
  "another voice for about one video in three" is gone.
- On 2026-11-26 the folder holds `man-young` and `woman-forties-calm-storyteller` (main checkout, not committed).

### Steps, in date order
1. 2026-11-20: he disliked all nine built-in Qwen speakers.
2. 2026-11-21: "I liked the first female voice that Fable used" (the bee video). Later the same night he liked the
   door-lock man and the paper-fold man best. Three designed voices were accepted: woman (early thirties),
   man-maker (about thirty) and man-young (about twenty-five, energetic). All are invented voices on Qwen3-TTS
   VoiceDesign plus Base (Apache-2.0). Source: memory/owner-liked-designed-female-voice.
3. 2026-11-21 18:00: the Voices page lets him add and delete voices. The skill must list the folder, not assume.
4. 2026-11-23: the test wave used man-young twice, man-maker, woman and woman-forties-calm-storyteller.
5. 2026-11-24 evening: he disliked "woman" (weightless short) and "man-maker" (glass short) and had both removed
   (they sit in `output/agent-jobs/voice-lab/removed/`). About man-young in the senses short: "insane, I liked it".
   Preference recorded: man-young for ForgeIf.
6. 2026-11-24 22:31: four candidate voices were made for him to audition (hype storyteller man and woman, deadpan fast
   man, intense close man). They are not kept. By the numbers man-young is still the liveliest; the note says he has
   to listen to judge. Source: `output/agent-jobs/voice-research-1124/FINDINGS.md`.
7. 2026-11-26: the skill's Auto sentence still named the two deleted voices. Fixed in this work (Part 4).

### Evidence
- The owner's own words above are the only evidence. No view data separates voices: each video had a different
  topic, so a voice effect cannot be measured from these numbers.
- A speaking-rate fact for scripts: man-young speaks about 2.9 to 3.25 words a second (session 11-25 23:49).

### Still unproven
- Whether man-young helps views is untested; it is the owner's taste. "About one in three" is our choice to avoid
  a template, based on lane C's policy reading, not on a measured effect.
- Nobody on the team can hear: voice and sound are checked by numbers, and only the owner judges the sound.

## 4. The picture (how "you" is shown)

### What we do now
- Frame 0 shows the extreme result or a face already reacting. At least 60% of shots are waist-up or tighter, the
  person is at least 30% of frame height in full-body shots, each event has a named reaction pose, faces change, and
  there is a point-of-view shot of your own hands when the change shows there (`unreal.md`, merged 7749615).
- Helpers in `blender_worker/codebuilt/library.py`: `react_person` (13 reactions, 7 faces, 4 hand shapes; the older
  people show 5 of the faces, the six ForgeIf characters all 7 but no hand shapes) and `pov_hands`. Test pictures: `whatif-research-1126/E-build/sheet_*.jpg`.

### Steps and evidence
1. 2026-11-25: contact sheets of four drafts showed "you" as a mannequin: same person, small, arms out in an A-pose,
   no face, almost every frame; nothing happens to the body; frame 0 is a calm room.
2. 2026-11-26 lane B (5 Zack D. Films shorts, 2 other channels, 3 of ours; eyeball counts, about plus or minus 3
   shots): close-up or closer shots 55 to 76% (mean about 69%) for Zack against 0 to 47% (mean about 27%) for ours;
   body visibly reacts in 23 to 60% (mean about 34%) against 0 to 30% (mean about 15%); person height in full-body
   shots 30 to 60% of frame against 8 to 25%. Shot rate is not the gap (21 to 26 per 30 s against 17 to 24).
3. 2026-11-26 lane D: the people have 137 bones and face bones that move, so the old text "no face rig" was wrong;
   `pose_person` could only swing upper arms and legs. That was the root cause.

### Still unproven
- Lane B's samples are tiny (the report says "ranges, not statistics"). No video has been made with the new picture
  rules yet. Known weak in the new helpers (session 11-26): "crouch" reads as sitting; white sock patches at the
  ankles come from the people assets.

## 5. How Auto uses this (built 2026-11-26)

Before this work the owner had to pick route "unreal" by hand and the job told the author only a channel id.
Now a channel can say what it makes, and Auto reads it. Nothing about ForgeIf is written in code: the words come
from the channel's own record.

- **Channel field `forge_short`** (optional): `{ route, length, voice, daily: { enabled, count, time } }`.
  `route` is one of the Make a short routes or `auto`; `length` is 30 or 60; `voice` is `auto` or a voice id (a
  voice folder deleted later counts as Auto, the channel still loads). `daily.count` is 1 to 4; `daily.time` is
  `HH:MM` local and must be from 07:00 to 20:59. Absent means today's behaviour. Edit it in the channel form
  ("Make a short defaults") or through the channel update API.
- **Defaults**: a job whose route is Auto takes the channel's route; same for voice; the length applies only when the
  request gave none. An explicit choice on the page always wins.
- **The author is told the channel**: name, description, profile niche and avoid list (public text only, cleaned and
  cut), then "Pick a topic that fits this channel." No key, secret or token is ever passed.
- **How many**: `count` 1 to 5 on the job request, only with an empty sentence (otherwise 400). The response keeps
  `job` and adds `jobs`. The page has a "How many" box that is off while a sentence is typed, and choosing a channel
  sets route, length and voice to that channel's defaults.
- **Daily maker** (OFF for every channel): when a channel says `daily.enabled`, the dashboard queues `daily.count`
  Auto jobs once per local day at or after `daily.time` (Sonnet, empty sentence, channel defaults). The last run day
  is kept in `output/agent-jobs/_forge-short-queue/daily-state.json`. A restart the same day queues nothing; a
  dashboard that starts later catches up once. It never queues from 21:00 to 07:00, never while Pause or the kill
  switch is on, and it only queues drafts: it cannot publish, schedule or upload (CLAUDE.md rule 6). The page shows
  one line per channel with an On/Off switch and the last run date. Nobody switched it on.
- **Skill text** (as built on 2026-11-26; since 2026-12-01 topics come from a live scan and the proven list is only a
  fallback, and since 2026-12-09 unreal uses man-young on every video): Auto picks a voice by reading `voices/`;
  unreal prefers man-young and varies about one video in three;
  with no sentence on route unreal the author takes an unused proven question (compared by meaning with every title in
  `output/drafts`) and says so in its last message when fewer than 5 are left. The list file is never edited by a job
  (rule 5: a job writes only in its own folder).

### What to check once it runs
1. Watch 72 hours of views for the first Auto videos, per video, against the 2,655 to 1,058 range of the unreal ones.
2. Read "viewed vs swiped away" and "stayed to watch" in Studio (the logins cannot read them, session 11-24).
3. Count how often the same set, shape or ending repeats across a day: lane C names that as the one real policy risk.
4. When the proven list has fewer than 5 unused questions, refill it from lane A (rows 16 to 30 of its table).
