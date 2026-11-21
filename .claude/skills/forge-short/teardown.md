# Teardown of an everyday object (for forge-short)

Written by `claude-pro · claude-fable-5-2`, 2026-11-21, from the door-lock and zipper shorts. This replaces
`codebuilt-teardown` for hand-built shorts; that skill belongs to the pipeline and is about one stealth-jet set.

**Pick the object.** Something in every home that hides a small trick: a lock, a zipper, a ballpoint pen, a tap,
a light switch, a stapler, a toaster. The trick is the video: one sentence the viewer did not know ("the slider
isn't the lock").

**Shape (30 s).**
1. 0 to 2 s: the whole object, closed, on a real surface, named by the voice. A question it cannot answer by looking.
2. 2 to 8 s: open it. A cut-away half, a lifted cover, or a see-through shell. Parts come out or light up one by one.
3. 8 to 20 s: the mechanism runs, slowly, from two or three angles. One driver moves (the key, the slider, the
   button) and everything else follows from it. A counter or a number where one is true (5 pins, 120 teeth).
4. 20 to 26 s: the turn: the part everyone thinks does the work does not, or one tiny part does all of it.
5. Last line and a closing picture that is new, not the opening shot again: the object back in use, or the one
   part alone in the light.

**Build.**
- Every part's position is a function of one driver value, so any frame renders alone and nothing drifts.
- Real proportions from a source (a patent drawing, a maker's diagram, an encyclopedia). Count the parts honestly;
  if you draw fewer or bigger than real, say so in the honest limits.
- Metals need a world to reflect: a library sky or room, a warm key and a cool rim. Mix materials (brass, steel,
  rubber, cloth, wood) and one accent colour so the frame is not all grey.
- Seeing inside: cut the shell in half with a clean lit cut face, or fade a cover by material alpha. Keep the
  inside brighter than the shell. A glow marks the part the voice is naming, one at a time.
- Macro: 10 to 20 cm away needs f/16 to f/32. No shot over about 2.5 s without a new angle or a new state.

**Labels.** Plain names a viewer would use ("pin", "spring", "slider"), one or two words, on the spoken word,
stuck to the saved 3D point with a thin line, never covering the part. At most two labels on screen. A part name
you invented for clarity is fine; a brand or model name is not.

**Sound.** Each move gets its own small sound (click, slide, spring, latch), pitched up as a count rises, and one
bigger sound on the turn.
