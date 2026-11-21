---
name: forge-topics
description: Find what to make next for the forge-short skill, with evidence. Reads four outside signals (videos far above their channel's usual views, YouTube search suggestions, our own best videos, and whether a topic was already done), then scores the topics you propose from them. Use for "what should we make next", "what is trending", "find topics", or before a batch of shorts. It never invents a topic without evidence, never uploads, and changes nothing outside its job folder.
---

# forge-topics: what to make next, with evidence

First version by `agy · gemini-3.8-flash-high`, reworked by `claude-pro · claude-fable-5-2`, 2026-11-21 (the first
version had its ten topics written into the code; now the tool only reads signals and scores what you propose).

Nobody can know what will trend. This skill reads what already pulled viewers and what people type, and keeps the
evidence attached to every topic. A high score means demand was seen. It does not promise views.

## Rules

- Write only inside your job folder `output/agent-jobs/forge-topics-<MMDD>/`. No commit. Install and upgrade nothing.
- Send nothing about the owner, the channel or the project in any request.
- A topic is an idea. Never copy another channel's title, script, look or design; the sentence is ours.
- No topic that forge-short may not make: gore, weapons as the subject, politics, current wars or disputed borders,
  brands, real living people, medical advice.

## Step 1: read the signals (about 2 minutes, about 150 requests)

```
python .claude/skills/forge-topics/tools/topics.py collect output/agent-jobs/forge-topics-<MMDD>
```

It writes `signals.md` (read this) and `signals.json`:
1. **Videos far above their channel's usual views**, from the channels in `channels.txt` (edit that file to add or
   drop channels; one line each with the reason). The strongest 25 also get their upload date. A video at many times
   its channel's median means the topic carried it, not the channel.
2. **What people type**: YouTube search suggestions. "how does a ...", "inside a ..." and "what happens if you ..."
   are useful; plain "what if ..." is mostly fan fiction about shows and games, so skip those.
3. **Our own best videos** by views per hour. These are already made: they show what our audience likes, they are
   not topics. A sibling is fine (we did a door lock: a padlock is a sibling), a repeat is not.
4. The titles we already drafted or published.

## Step 2: propose candidates (your judgement)

Read `signals.md` and write `candidates.json`: 10 to 15 entries, each one tied to a line you saw.

```json
{"route": "teardown",
 "subject": "airliner brakes",
 "sentence": "How the brakes of an airliner stop it on the runway.",
 "viewer_hook": "Every passenger has felt it and nobody has seen it.",
 "search_check": "how airliner brakes work 3d",
 "outlier_match_channel": "Animagraffs",
 "outlier_match_keywords": ["airliner brakes"],
 "suggestion_keywords": []}
```

- `route`: what-if, teardown, journey, history or maps (see forge-short). Teardown and what-if come out strongest.
- `subject`: one to three plain words. If all of them appear in a title we already have, the topic is dropped.
- `sentence`: the one sentence handed to forge-short. At most 22 words and **no numbers**: facts and numbers are
  sourced later, by the author, with links. A sentence that states a number here is dropped.
- `outlier_match_keywords` / `suggestion_keywords`: words from the exact title or suggestion you saw. If nothing
  matches, the topic has no evidence and is dropped.
- Prefer what touches the viewer's own body, home, food, money, sleep or safety, and what fits one small bright set.

## Step 3: score

```
python .claude/skills/forge-topics/tools/topics.py finish output/agent-jobs/forge-topics-<MMDD>
```

It drops what breaks a rule (see `dropped.json` and the printed reasons), runs a light search for each topic, and
writes `topics.md` and `topics.json`, ranked. The score rule is printed per topic: points for the outlier's size, for
a matching search suggestion, for an outlier from the last 90 days, and for or against how crowded the topic looks.

## What not to trust

- The "supply" label comes from a search of five results. `CLEAR_3D_GAP` only means none of those five was a
  well-viewed 3D short; the channel the outlier came from has, by definition, made it.
- Most outliers are one or two years old. That is an evergreen winner, not a current trend; only the ones marked
  recent are rising now.
- Our own channel's numbers are small (about ten views an hour at best), so they say little.
- Comments with like counts would be the best signal, and the local scans do not hold comment text yet.

## Hand-over

Give the owner the top of `topics.md`: the sentence, the route, and the one line of evidence with its link and date.
The owner picks; forge-short makes it. End your report with what you did not trust in this run.
