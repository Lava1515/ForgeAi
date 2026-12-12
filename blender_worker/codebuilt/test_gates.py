"""The review gates (gates.py, gate_scene.py). Real damage only: strips at the wrong seconds, beats the builder invents off
the spoken words, and a Gate A that silently passes everything. claude-max · claude-opus-5-5 · 2026-12-12.
"""
import os
import textwrap

import pytest

from blender_worker.codebuilt import gates

TIMING = {"duration": 10.0, "sentences": [{"text": "You push the door.", "start": 1.0, "end": 2.2},
                                          {"text": "Then everything goes black.", "start": 6.0, "end": 7.6}],
          "words": [{"text": "You", "start": 1.0, "end": 1.2}, {"text": "push", "start": 1.2, "end": 1.5},
                    {"text": "the", "start": 1.5, "end": 1.6}, {"text": "door.", "start": 1.6, "end": 2.2},
                    {"text": "Then", "start": 6.0, "end": 6.2}, {"text": "everything", "start": 6.2, "end": 6.7},
                    {"text": "goes", "start": 6.7, "end": 7.0}, {"text": "black.", "start": 7.0, "end": 7.6}]}


def test_strip_times_are_anchored_on_the_beats_and_clamped():
    beats = [{"t": 0.1, "kind": "fall", "source": "x"}, {"t": 4.4, "kind": "push", "source": "x"}, {"t": 9.95, "kind": "sit", "source": "x"}]
    plan = gates.strip_plan(10.0, beats, recheck=[{"second": "6.2 to 7.0", "problem": "p"}, {"second": "0:03", "problem": "q"}], end=10.0)
    by = {s["name"][:3]: s["times"] for s in plan}
    assert plan[0]["times"] == [0.0, 0.5, 1.0]                              # the opening first
    assert by["s01"] == [0.0, 0.1, 0.35] and by["s02"] == [4.15, 4.4, 4.65]  # peak -0.25, peak, +0.25, never before 0
    assert by["s03"] == [9.7, 9.95, 9.967]                                  # never past the last frame
    assert by["r01"] == [6.2, 6.6, 7.0] and by["r02"] == [2.75, 3.0, 3.25]  # a fixed range, start / middle / end; a second
    assert plan[-1]["times"] == [9.967, 0.0]                                # the loop pair last


def test_beats_must_sit_on_a_spoken_word_and_blackout_comes_from_the_words():
    ok, bad = gates.check_beats(TIMING, {"beats": [
        {"word": "push", "time": 1.6, "kind": "push", "target": "door"},
        {"word": "grab", "time": 1.6, "kind": "grab", "target": "door"},   # never said
        {"word": "push", "time": 5.0, "kind": "push", "target": "door"},   # said, but far from here
        {"word": "push", "time": 1.6, "kind": "push"}]})                    # contact without a target
    assert [b["t"] for b in ok] == [1.6] and len(bad) == 3
    auto = gates.auto_beats(TIMING)
    assert {b["kind"] for b in auto} == {"push", "blackout"}
    assert next(b for b in auto if b["kind"] == "blackout")["t"] == 7.0


SCENE = '''
import bpy, sys
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 30

def cube(name, size, loc, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = size
    if parent:
        o.parent = parent
    return o

root = bpy.data.objects.new("you", None)
sc.collection.objects.link(root)
root["asset_id"] = "person_test"
body = cube("body", (0.4, 0.3, 1.75), (0, 0, 0.875), root)
sub = body.modifiers.new("dense", "SUBSURF")  # a real body has many vertices; the depth is measured on them
sub.subdivision_type, sub.levels, sub.render_levels = "SIMPLE", 4, 4
cube("floor", (6, 6, 0.2), (0, 0, -0.1))
table = cube("table", (0.6, 0.6, 0.8), (0, 1.5, 0.4))
board = cube("board", (0.6, 0.02, 0.6), (0, -2.9, 0.9))
cam_data = bpy.data.cameras.new("cam")
cam_data.clip_start = 0.01
cam = bpy.data.objects.new("cam", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = (0, -3, 0.9)
cam.rotation_euler = (1.5708, 0, 0)

def pose(t):
    # 0-0.5 s clean; 0.5-1 s the body sinks 0.3 m under the floor; 1-1.5 s it stands inside the table; 1.5-2 s a board
    # covers the lens 0.1 m in front of it.
    root.location = (0, 0, -0.3) if 0.5 <= t < 1.0 else (0, 1.5, 0.05) if 1.0 <= t < 1.5 else (0, 0, 0)
    board.location = (0, -2.9, 0.9) if t >= 1.5 else (0, -2.9, 50)

for f in [int(x) for x in argv[argv.index("--frames") + 1].split(",")] if "--frames" in argv else []:
    pose(f / 30)
    bpy.ops.render.render(write_still=True)
'''


@pytest.mark.skipif(not os.path.isfile(gates.BLENDER), reason="Blender is not installed here")
def test_gate_a_fails_a_sunk_body_a_body_in_a_prop_and_a_covered_lens_and_passes_a_clean_frame(tmp_path):
    script = tmp_path / "scene.py"
    script.write_text(textwrap.dedent(SCENE), encoding="utf-8")
    req = {"script": str(script), "out": str(tmp_path / "gate_a.json"), "tmp": str(tmp_path / "tmp"), "duration": 2.0, "every": 5,
           "beats": [{"t": 0.2, "kind": "touch", "actor": "you", "bone": "head", "target": "table"}], "head_times": [], "render": None}
    rep = gates.run_gate_a(req, str(tmp_path))
    c = rep["checks"]
    assert rep["person_height"] == pytest.approx(1.75, abs=0.01)
    floor_t = {x["t"] for x in c["floor"]["fails"]}
    assert floor_t and all(0.5 <= t < 1.0 for t in floor_t)
    assert {x["with"] for x in c["overlap"]["fails"]} == {"table"} and all(1.0 <= x["t"] < 1.5 for x in c["overlap"]["fails"])
    obstructed = {x["t"] for x in c["camera_obstruction"]["fails"]}
    assert obstructed and all(t >= 1.5 for t in obstructed)
    assert not c["contact"]["pass"]  # a beat whose person has no armature is a fail, never a silent pass
    for check in ("floor", "overlap", "camera_obstruction"):
        assert all(x["t"] >= 0.5 for x in c[check]["fails"]), f"{check} failed a clean frame"
