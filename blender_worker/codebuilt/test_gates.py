"""The review gates (gates.py, gate_scene.py). Real damage only: strips at the wrong seconds or from an old round, beats
the builder invents off the spoken words, a valid blackout that crashes the gate, a touch nobody measured reading as a
pass, and a Gate A that silently passes everything. claude-max · claude-opus-5-5 · 2026-12-12.
"""
import json
import os
import shutil
import subprocess
import textwrap

import pytest

from blender_worker.codebuilt import gates

W = lambda text, a, b: {"text": text, "start": a, "end": b}
TIMING = {"duration": 10.0, "sentences": [{"text": "You push the door.", "start": 1.0, "end": 2.2},
                                          {"text": "You faint, and everything goes black.", "start": 6.0, "end": 8.0}],
          "words": [W("You", 1.0, 1.2), W("push", 1.2, 1.5), W("the", 1.5, 1.6), W("door.", 1.6, 2.2),
                    W("You", 6.0, 6.2), W("faint,", 6.2, 6.6), W("and", 6.6, 6.7), W("everything", 6.7, 7.2),
                    W("goes", 7.2, 7.5), W("black.", 7.5, 8.0)]}
HAVE_FFMPEG = shutil.which("ffmpeg") and shutil.which("ffprobe")
HAVE_BLENDER = os.path.isfile(gates.BLENDER)


def test_strip_times_are_anchored_on_the_beats_and_clamped_and_a_bad_recheck_is_loud():
    beats = [{"t": 0.1, "kind": "fall"}, {"t": 4.4, "kind": "push"}, {"t": 9.95, "kind": "sit"}]
    plan, problems = gates.strip_plan(10.0, beats, recheck=[{"second": "6.2 to 7.0", "problem": "p"}, {"second": "0:03"}, {"second": "soon"}], end=10.0)
    by = {s["name"]: s["times"] for s in plan}
    assert by["S00"] == [0.0, 0.5, 1.0] and plan[0]["name"] == "S00"     # the opening first
    assert by["S01"] == [0.0, 0.1, 0.35] and by["S02"] == [4.15, 4.4, 4.65]  # peak -0.25, peak, +0.25, never before 0
    assert by["S03"] == [9.7, 9.95, 9.967]                               # never past the last frame
    assert by["R01"] == [6.2, 6.6, 7.0] and by["R02"] == [2.75, 3.0, 3.25]  # a fixed range: start / middle / end
    assert plan[-1]["times"] == [9.967, 0.0]                             # the loop pair last
    assert len(problems) == 1 and "NOT POSSIBLE" in problems[0]          # a fix with no time is not silently skipped
    assert all("push" not in s["label"] for s in plan)                   # labels never carry a beat's own words


def test_beats_contract_blackouts_and_unmeasured_contact():
    ok, bad = gates.check_beats(TIMING, [
        {"word": "push", "time": 1.6, "kind": "push", "bone": "hand_r", "target": "door"},
        {"word": "black", "time": 7.8, "kind": "blackout"},                  # a builder blackout: has no window of its own
        {"word": "grab", "time": 1.6, "kind": "grab", "bone": "hand_r", "target": "door"},  # never said
        {"word": "push", "time": 5.0, "kind": "push", "bone": "hand_r", "target": "door"},  # said, but far from here
        {"word": "push", "time": 1.6, "kind": "push", "target": "door"}])     # a touch without the acting bone
    assert [b["t"] for b in ok] == [1.6, 7.8] and len(bad) == 3
    beats, missing = gates.plan_beats(TIMING, ok)
    assert not missing
    assert sorted(b["kind"] for b in beats) == ["blackout", "blackout", "push"]  # "faint" and the builder's "black": one beat each, no duplicates
    for b in beats:                                                        # one window function for every blackout, never a KeyError
        if b["kind"] == "blackout":
            a, z = gates.blackout_window(b, TIMING, 10.0)
            assert a < b["t"] < z <= 10.0
    _, missing = gates.plan_beats(TIMING, [])
    assert len(missing) == 1 and "NOT measured" in missing[0]              # a spoken push with no beat is reported, not passed


def test_beats_file_shape(tmp_path):
    (tmp_path / "beats.json").write_text('[{"word": "push"}]', encoding="utf-8")
    items, problems = gates.load_beats(str(tmp_path))
    assert items == [] and problems
    os.remove(tmp_path / "beats.json")
    assert gates.load_beats(str(tmp_path)) == (None, [])


@pytest.mark.skipif(not HAVE_FFMPEG, reason="ffmpeg is not installed here")
def test_extract_never_returns_a_frame_of_an_earlier_round(tmp_path):
    video = str(tmp_path / "v.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=64x96:rate=30:duration=1", "-pix_fmt", "yuv420p", video], check=True)
    assert gates.probe(video) == (30.0, 30)
    out = str(tmp_path / "frames")
    gates.extract(video, [0, 5, 9], out)
    got = gates.extract(video, [20], out)
    assert list(got) == [20] and os.listdir(out) == ["x_0001.jpg"]


SCENE = '''
import bpy, sys, os
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 30
sc.render.resolution_x, sc.render.resolution_y = 108, 192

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
root["asset_id"] = os.environ.get("GATE_TEST_ASSET", "person_test")
body = cube("torso", (0.4, 0.3, 1.75), (0, 0, 0.875), root)
sub = body.modifiers.new("dense", "SUBSURF")  # a real body has many vertices; the depth is measured on them
sub.subdivision_type, sub.levels, sub.render_levels = "SIMPLE", 4, 4
cube("floor", (6, 6, 0.2), (0, 0, -0.1))
cube("table", (0.6, 0.6, 0.8), (0, 1.5, 0.4))
cube("crate", (3, 3, 3), (0, 6, 1.5))
board = cube("board", (0.6, 0.02, 0.6), (0, -2.9, 0.9))
cam_data = bpy.data.cameras.new("cam")
cam_data.clip_start = 0.01
cam = bpy.data.objects.new("cam", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = (0, -3, 0.9)
cam.rotation_euler = (1.5708, 0, 0)
light = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sc.collection.objects.link(light)

def pose(t):
    # 0-0.5 s clean; 0.5-1 s sunk 0.3 m under the floor; 1-1.5 s inside the table; 1.5-2 s a board covers the lens;
    # 2-2.5 s wholly inside a big crate (no surface crosses another).
    root.location = ((0, 0, -0.3) if 0.5 <= t < 1.0 else (0, 1.5, 0.05) if 1.0 <= t < 1.5 else (0, 6, 0.5) if 2.0 <= t < 2.5 else (0, 0, 0))
    board.location = (0, -2.9, 0.9) if 1.5 <= t < 2.0 else (0, -2.9, 50)

for f in [int(x) for x in argv[argv.index("--frames") + 1].split(",")] if "--frames" in argv else []:
    pose(f / 30)
    bpy.ops.render.render(write_still=True)
'''


def _job(tmp_path):
    job = tmp_path / "job"
    (job / "src").mkdir(parents=True)
    (job / "voice").mkdir()
    (job / "src" / "build_and_render.py").write_text(textwrap.dedent(SCENE), encoding="utf-8")
    timing = {"duration": 2.5, "sentences": [{"text": "You push the table.", "start": 0.1, "end": 1.0},
                                             {"text": "Then it goes black.", "start": 1.2, "end": 2.0}],
              "words": [W("You", 0.1, 0.3), W("push", 0.3, 0.5), W("the", 0.5, 0.6), W("table.", 0.6, 1.0),
                        W("Then", 1.2, 1.3), W("it", 1.3, 1.4), W("goes", 1.4, 1.6), W("black.", 1.6, 2.0)]}
    (job / "voice" / "timing.json").write_text(json.dumps(timing), encoding="utf-8")
    (job / "beats.json").write_text(json.dumps({"beats": [{"word": "push", "time": 0.4, "kind": "push", "actor": "you", "bone": "hand_r", "target": "table"}]}), encoding="utf-8")
    return job


@pytest.mark.skipif(not HAVE_BLENDER, reason="Blender is not installed here")
def test_gate_a_fails_a_sunk_body_a_body_in_a_prop_a_body_wholly_inside_and_a_covered_lens_and_passes_a_clean_frame(tmp_path):
    job = _job(tmp_path)
    req = {"script": str(job / "src" / "build_and_render.py"), "out": str(tmp_path / "gate_a.json"), "tmp": str(tmp_path / "tmp"), "duration": 2.5,
           "every": 5, "beats": [{"t": 0.2, "kind": "touch", "actor": "you", "bone": "head", "target": "table"}], "head_times": [], "render": None}
    c = gates.run_gate_a(req, str(tmp_path))["checks"]
    assert {x["t"] for x in c["floor"]["fails"]} and all(0.5 <= x["t"] < 1.0 for x in c["floor"]["fails"])
    inside = {(x["with"], 1.0 <= x["t"] < 1.5 or 2.0 <= x["t"] < 2.5) for x in c["overlap"]["fails"]}
    assert inside == {("table", True), ("crate", True)}                 # the crate: wholly inside, no surface crossing
    assert c["camera_obstruction"]["fails"] and all(1.5 <= x["t"] < 2.0 for x in c["camera_obstruction"]["fails"])
    assert c["contact"]["status"] == "fail"                             # a beat it cannot measure is a fail, never a pass
    # No person in the scene: the body checks are NOT RUN, not passed.
    os.environ["GATE_TEST_ASSET"] = "not_a_person"
    try:
        c2 = gates.run_gate_a({**req, "beats": [], "out": str(tmp_path / "gate_a2.json")}, str(tmp_path))["checks"]
    finally:
        del os.environ["GATE_TEST_ASSET"]
    assert c2["overlap"]["status"] == c2["floor"]["status"] == c2["contact"]["status"] == "not_run"


@pytest.mark.skipif(not (HAVE_BLENDER and HAVE_FFMPEG), reason="Blender or ffmpeg is not installed here")
def test_preview_round_then_final_round_through_the_real_files(tmp_path):
    job = _job(tmp_path)
    assert gates.main([str(job), "--round", "1"]) == 0                   # no final.mp4 yet: the preview renders the strips
    r1 = json.loads((job / "gates" / "r1" / "gates.json").read_text(encoding="utf-8"))
    assert r1["mode"] == "preview" and r1["round"] == 1 and r1["gate_a"]["floor"] == "fail"
    assert all(os.path.isfile(s["file"]) for s in r1["strips"]) and (job / "gates" / "r1" / "REVIEW-INPUT.md").is_file()
    assert [b["status"] for b in r1["blackout"]] in (["pass"], ["fail"])
    # the builder renders and encodes; round 2 reads the frames from the video and shows the fixed second again
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=108x192:rate=30:duration=2.5", "-pix_fmt", "yuv420p",
                    str(job / "final.mp4")], check=True)
    (job / "gates" / "r2").mkdir()
    (job / "gates" / "r2" / "recheck.json").write_text(json.dumps([{"second": "0.5 to 1.0", "problem": "sunk"}, {"second": "later", "problem": "x"}]), encoding="utf-8")
    assert gates.main([str(job), "--round", "2"]) == 0
    r2 = json.loads((job / "gates" / "r2" / "gates.json").read_text(encoding="utf-8"))
    names = [s["name"] for s in r2["strips"]]
    assert r2["mode"] == "final" and "R01" in names and len(r2["recheck_problems"]) == 1
    assert (job / "gates" / "r1" / "gates.json").is_file()               # round 1's evidence is kept, round 2 has its own
    text = (job / "gates" / "r2" / "REVIEW-INPUT.md").read_text(encoding="utf-8")
    assert "NOT POSSIBLE" in text                                       # builder names (objects, bones) never reach the reviewer;
    assert not any(w in text for w in ("crate", "board", "hand_r", "torso"))  # narration words like "table" may
