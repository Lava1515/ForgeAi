"""Every time in the video, in one place, read from voice/timing.json: the picture follows the voice, never the
other way round. build_and_render.py, overlay.py and audio.py all import this. The voice take is laid into the mix
whole, at VOICE_OFFSET; its sentences are never cut apart or moved (the draft tool refuses a mix whose voice moved).
In a job this file is src/timeline.py and the voice is in <job>/voice/."""
import json, os

FPS, N = 30, 150
DUR = N / FPS
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_p = os.path.join(HERE, "voice", "timing.json")
# Without a voice take yet (first test stills), the times of the demo's own take: "One!" "Two!" "Three!" "Yay!"
_S = json.load(open(_p))["sentences"] if os.path.exists(_p) else [{"start": 0.0}, {"start": 0.996}, {"start": 1.908}, {"start": 2.983}]

VOICE_OFFSET = 0.83                                                    # where the whole take starts in the video
LAND = [round(VOICE_OFFSET + s["start"] + 0.02, 3) for s in _S[:3]]    # each ball lands as its number is spoken
PARTY = round(VOICE_OFFSET + _S[3]["start"] - 0.25, 3)                 # confetti starts just before "Yay!"
