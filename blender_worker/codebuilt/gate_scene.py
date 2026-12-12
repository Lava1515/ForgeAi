"""Gate A, the part that runs inside Blender: deterministic checks on a built scene, no render needed.

    blender -b --factory-startup -P gate_scene.py -- <request.json>

`gates.py` writes the request and reads the answer; see its docstring for the whole gate. This file loads the job's build
script with rendering switched off (the script's own `pose(t)` is then called per sampled frame), evaluates every mesh
through the depsgraph (so armature-deformed bodies are where the render would put them) and checks:
  camera_obstruction  a 3x3 grid of rays from the lens every `every` frames; a frame fails when 3 or more of the 9 rays hit
                      a mesh closer than 0.25 m (scaled to the person) beyond the camera's clip start. The subject in
                      focus is not an obstruction (the DOF focus object, or a hit within 35% of the focus distance).
  overlap             BVHTree.overlap() of each person against solid props and the other people; a pair fails when a
                      person vertex sits deeper than 0.02 m inside the other mesh (as deep as the floor check allows)
  floor               a person's lowest vertices against the floor under them: fails below floor_z - 0.02 m
  contact             each physical beat (push, grab, sit, lie ...): the skin around the acting bone (within 0.15 m of it)
                      must come within 0.12 m of its target
Every length is given in metres for a 1.75 m person and scaled by the person's height in the scene (these builds often
make the person 1 unit tall). It also writes, for the times asked, each person's head position on screen (for the face
tile of Gate B), and in preview mode renders those times fast (EEVEE, few samples, half size).

Which mesh counts as what (the builder may set the custom property forge_gate on an object to decide):
  forge_gate = "floor" | "solid" | "ignore"
  default "ignore": not a mesh, hidden for render, a volume-only material (haze), or a name containing one of IGNORE_WORDS
  default "floor":  a name containing one of FLOOR_WORDS
  default "solid":  every other mesh. Parked sets need nothing: only meshes whose box meets the person's are compared.
claude-max · claude-opus-5-5 · 2026-12-12.
"""
import json
import os
import runpy
import sys

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
from mathutils.bvhtree import BVHTree

IGNORE_WORDS = ("haze", "fog", "mist", "volume", "backdrop", "sky", "smoke", "dust", "spark", "glow", "beam", "rain", "snow", "particle")
FLOOR_WORDS = ("floor", "ground", "terrain", "street", "road", "pavement", "sidewalk")
REAL_HEIGHT = 1.75  # metres: the thresholds below are for a person this tall
LIMITS_M = {"obstruction": 0.25, "overlap": 0.02, "floor": 0.02, "contact": 0.12}
BONES = {  # beat bone names -> the rig's bones (the six: wrist.L/R, root at the hips; older people may use other names)
    "hand_l": ("wrist.L", "hand.L", "hand_l"), "hand_r": ("wrist.R", "hand.R", "hand_r"),
    "foot_l": ("foot.L", "foot_l"), "foot_r": ("foot.R", "foot_r"),
    "pelvis": ("root", "pelvis", "hips", "spine05"), "head": ("head",),
}
CONTACT_KINDS = {"push": "hand_r", "grab": "hand_r", "touch": "hand_r", "hit": "hand_r", "hold": "hand_r", "lean": "hand_r",
                 "sit": "pelvis", "lie": "pelvis"}


def role(o):
    tag = str(o.get("forge_gate", "")).lower()
    if tag in ("ignore", "floor", "solid"):
        return tag
    if o.type != "MESH" or o.hide_render:
        return "ignore"
    n = o.name.lower()
    if any(w in n for w in IGNORE_WORDS) or volume_only(o):
        return "ignore"
    return "floor" if any(w in n for w in FLOOR_WORDS) else "solid"


def volume_only(o):
    mats = [s.material for s in o.material_slots if s.material]
    if not mats:
        return False
    for m in mats:
        out = m.node_tree and next((n for n in m.node_tree.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if not out or out.inputs["Surface"].is_linked or not out.inputs["Volume"].is_linked:
            return False
    return True


def load(script, tmp):
    """Run the build script with every render call turned into nothing; returns its globals (pose lives there)."""
    real = bpy.ops.render

    class NoRender:
        def render(self, *a, **k):
            return {"FINISHED"}

        def __getattr__(self, name):
            return getattr(real, name)

    sys.argv = [bpy.app.binary_path, "--", "--out", tmp, "--frames", "0", "--scale", "10"]
    bpy.ops.render = NoRender()
    try:
        return runpy.run_path(script, run_name="__main__")
    finally:
        bpy.ops.render = real


def people(scene):
    out = []
    for o in scene.objects:
        if o.type == "EMPTY" and str(o.get("asset_id", "")).startswith("person_"):
            kids = o.children_recursive
            out.append({"root": o, "name": o.name, "id": o["asset_id"], "meshes": [m for m in kids if m.type == "MESH"],
                        "rig": next((m for m in kids if m.type == "ARMATURE"), None)})
    return out


def mesh_world(o, dg):
    """World-space vertices (n, 3) and triangles (m, 3) of the evaluated mesh (modifiers and armature applied)."""
    oe = o.evaluated_get(dg)
    me = oe.to_mesh()
    try:
        co = np.empty(len(me.vertices) * 3, np.float64)
        me.vertices.foreach_get("co", co)
        me.calc_loop_triangles()
        tri = np.empty(len(me.loop_triangles) * 3, np.int64)
        me.loop_triangles.foreach_get("vertices", tri)
        m = np.array(oe.matrix_world)
        return co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3], tri.reshape(-1, 3)
    finally:
        oe.to_mesh_clear()


def bvh(verts, tris):
    return BVHTree.FromPolygons(verts.tolist(), tris.tolist())


def box_of(points):
    a = np.asarray([tuple(p) for p in points]) if not isinstance(points, np.ndarray) else points
    return Vector(a.min(0)), Vector(a.max(0))


def obj_box(o, dg):
    oe = o.evaluated_get(dg)
    return box_of([oe.matrix_world @ Vector(c) for c in oe.bound_box])


def hits_along(tree, x, d, cap=16):
    """How many faces a ray from x crosses in direction d (to the end of the scene)."""
    n, start = 0, x
    while n < cap:
        loc, _nrm, _i, _dist = tree.ray_cast(start, d)
        if loc is None:
            break
        n += 1
        start = loc + d * 1e-5
    return n


UP, DOWN = Vector((0, 0, 1)), Vector((0, 0, -1))


def inside(tree, x):
    """Inside a closed mesh: an odd number of faces both above and below. An open sheet (a plane, a blanket) never is.
    ponytail: a ray that runs exactly through an edge counts two faces and flips the answer for that one vertex."""
    return hits_along(tree, x, UP) % 2 == 1 and hits_along(tree, x, DOWN) % 2 == 1


def in_view(scene, cam, box):
    """Does the box reach into the camera's picture? (Parked sets and people far below never do.)"""
    pts = [Vector((x, y, z)) for x in (box[0].x, box[1].x) for y in (box[0].y, box[1].y) for z in (box[0].z, box[1].z)]
    pv = [world_to_camera_view(scene, cam, p) for p in pts]
    front = [p for p in pv if p.z > cam.data.clip_start]
    if not front or min(p.z for p in front) > cam.data.clip_end:
        return False
    return min(p.x for p in front) <= 1 and max(p.x for p in front) >= 0 and min(p.y for p in front) <= 1 and max(p.y for p in front) >= 0


def meet(a, b, pad=0.0):
    return all(a[0][i] - pad <= b[1][i] and b[0][i] - pad <= a[1][i] for i in range(3))


def bone_points(p, name):
    rig = p["rig"]
    if rig is None:
        return None, "no armature"
    for cand in BONES.get(name, (name,)):
        pb = rig.pose.bones.get(cand)
        if pb:
            mw = rig.matrix_world
            return [mw @ pb.head, mw @ ((pb.head + pb.tail) / 2), mw @ pb.tail], None
    return None, f"no bone {name!r} on {p['name']}"


def find_obj(scene, name):
    exact = scene.objects.get(name)
    if exact:
        return exact
    low = name.lower()
    return next((o for o in scene.objects if o.name.lower().startswith(low)), None)


def main():
    req = json.load(open(sys.argv[sys.argv.index("--") + 1], encoding="utf-8"))
    os.makedirs(req["tmp"], exist_ok=True)
    ns = load(req["script"], req["tmp"])
    pose = ns.get("pose")
    scene = bpy.context.scene
    fps = scene.render.fps / scene.render.fps_base
    cam = scene.camera
    ppl = people(scene)
    notes = [] if pose else ["the build script has no pose(t): frames were set with frame_set only"]

    # The scale: the person's rest height (undeformed mesh) against a real 1.75 m person.
    height = None
    for p in ppl:
        zs = []
        for m in p["meshes"]:
            co = np.empty(len(m.data.vertices) * 3)
            m.data.vertices.foreach_get("co", co)
            mw = np.array(m.matrix_world)
            zs.append((co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3])[:, 2])
        if zs:
            z = np.concatenate(zs)
            height = max(height or 0.0, float(z.max() - z.min()))
    k = (height / REAL_HEIGHT) if height else 1.0
    lim = {n: v * k for n, v in LIMITS_M.items()}
    if not ppl:
        notes.append("no library person in the scene: lengths are taken as metres")

    def at(f):
        scene.frame_set(f)
        if pose:
            pose(f / fps)
        bpy.context.view_layer.update()
        return bpy.context.evaluated_depsgraph_get()

    nframes = getattr(ns.get("TL"), "NFRAMES", None)  # the script's own length when it has a timeline module
    last = max(0, (int(nframes) if nframes else int(round(req["duration"] * fps))) - 1)
    beats = req.get("beats", [])
    beat_frames = {min(last, int(round(b["t"] * fps))) for b in beats}
    frames = sorted(set(range(0, last + 1, int(req.get("every", 10)))) | beat_frames)
    res = {"obstruction": [], "overlap": [], "floor": [], "contact": []}

    for f in frames:
        dg = at(f)
        t = round(f / fps, 3)
        # Camera obstruction: 3x3 rays through the frame, hits between clip start and the limit.
        if cam:
            mw = cam.matrix_world
            o = mw.translation.copy()
            tr, br, bl, tl = cam.data.view_frame(scene=scene)
            dof = cam.data.dof
            focus = dof.focus_distance if dof.use_dof and not dof.focus_object else None
            pov = {p["name"] for p in ppl if (bp := bone_points(p, "head")[0]) and (bp[1] - o).length < 0.15 * (height or 1)}
            hits, names = 0, set()
            for u in (1 / 6, 0.5, 5 / 6):
                for v in (1 / 6, 0.5, 5 / 6):
                    d = (mw.to_3x3() @ (bl + (br - bl) * u + (tl - bl) * v)).normalized()
                    start, left = o + d * cam.data.clip_start, lim["obstruction"] - cam.data.clip_start
                    for _ in range(8):
                        ok, loc, _n, _i, hit, _m = scene.ray_cast(dg, start, d, distance=max(left, 0.0))
                        if not ok:
                            break
                        top = hit.original
                        owner = next((p["name"] for p in ppl if top in p["meshes"]), None)
                        near = (loc - o).length
                        subject = top == dof.focus_object or (focus and abs(near - focus) <= 0.35 * focus)
                        if role(top) == "ignore" or owner in pov or subject:
                            left -= (loc - start).length + 1e-4
                            start = loc + d * 1e-4
                            continue
                        hits += 1
                        names.add(top.name)
                        break
            if hits >= 3:
                res["obstruction"].append({"frame": f, "t": t, "rays_blocked": hits, "of": 9, "objects": sorted(names)})

        # People in the picture: evaluated meshes once per frame (a person parked out of view is not checked).
        bodies = []
        for p in ppl:
            parts = [mesh_world(m, dg) for m in p["meshes"] if not m.hide_render]
            if not parts:
                continue
            verts = np.concatenate([v for v, _ in parts])
            offs = np.cumsum([0] + [len(v) for v, _ in parts[:-1]])
            tris = np.concatenate([t + o for (_, t), o in zip(parts, offs)])
            pbox = box_of(verts)
            if cam and not in_view(scene, cam, pbox):
                continue
            bodies.append({"p": p, "verts": verts, "tris": tris, "box": pbox, "bvh": None})

        def body_bvh(b):
            if b["bvh"] is None:
                b["bvh"] = bvh(b["verts"], b["tris"])
            return b["bvh"]

        others = [o for o in scene.objects if o.type == "MESH" and not any(o in p["meshes"] for p in ppl)]
        for b in bodies:
            p, verts, pbox = b["p"], b["verts"], b["box"]
            # Overlap with solid props and the other people: deepest person vertex inside the other mesh.
            cands = []
            for o in others:
                ob = obj_box(o, dg)
                if role(o) == "solid" and meet(pbox, ob, lim["overlap"]):
                    ov, ot = mesh_world(o, dg)
                    if len(ot):
                        cands.append((o.name, bvh(ov, ot), ob))
            for q in bodies:
                if q is not b and meet(pbox, q["box"]):
                    cands.append((q["p"]["name"], body_bvh(q), q["box"]))
            for name, qbvh, qbox in cands:
                if not body_bvh(b).overlap(qbvh):
                    continue
                inside_box = verts[np.all((verts >= np.array(qbox[0])) & (verts <= np.array(qbox[1])), axis=1)]
                deep = 0.0
                for x in inside_box:
                    x = Vector(x)
                    loc, _nrm, _i, dist = qbvh.find_nearest(x)
                    if loc is not None and dist > max(deep, lim["overlap"]) and inside(qbvh, x):
                        deep = dist
                if deep > lim["overlap"]:
                    res["overlap"].append({"frame": f, "t": t, "actor": p["name"], "with": name, "depth": round(deep, 4),
                                           "depth_m": round(deep / k, 3)})

            # Floor: the lowest vertices against the floor right under them.
            floors = []
            for o in others:
                if role(o) == "floor":
                    fb = obj_box(o, dg)
                    if fb[0].x <= pbox[1].x and pbox[0].x <= fb[1].x and fb[0].y <= pbox[1].y and pbox[0].y <= fb[1].y:
                        fv, ft = mesh_world(o, dg)
                        if len(ft):
                            floors.append((o.name, bvh(fv, ft)))
            if floors:
                deepest = None
                up = 0.5 * (height or 1)
                for x in verts[np.argsort(verts[:, 2])[:60]]:
                    x = Vector(x)
                    for name, fb in floors:
                        loc, _n, _i, _d = fb.ray_cast(x + Vector((0, 0, up)), Vector((0, 0, -1)), up + 1.0)
                        if loc is not None and loc.z - x.z > lim["floor"] and (deepest is None or loc.z - x.z > deepest[1]):
                            deepest = (name, loc.z - x.z, loc.z, x.z)
                if deepest:
                    res["floor"].append({"frame": f, "t": t, "actor": p["name"], "floor": deepest[0], "below": round(deepest[1], 4),
                                         "below_m": round(deepest[1] / k, 3), "floor_z": round(deepest[2], 4), "min_z": round(deepest[3], 4)})

        # Contact at the peak of each physical beat on this frame.
        for b in beats:
            if b["kind"] not in CONTACT_KINDS or min(last, int(round(b["t"] * fps))) != f:
                continue
            rec = {"frame": f, "t": t, "kind": b["kind"], "actor": b.get("actor"), "bone": b.get("bone") or CONTACT_KINDS[b["kind"]],
                   "target": b.get("target"), "word": b.get("word")}
            p = next((q for q in ppl if b.get("actor") in (q["name"], q["id"])), ppl[0] if len(ppl) == 1 and not b.get("actor") else None)
            tgt = find_obj(scene, b["target"]) if b.get("target") else None
            pts, why = bone_points(p, rec["bone"]) if p else (None, f"no person {b.get('actor')!r}")
            if not tgt:
                why = why or f"no object {b.get('target')!r}"
            if why:
                res["contact"].append({**rec, "pass": False, "why": why})
                continue
            tv, tp = mesh_world(tgt, dg) if tgt.type == "MESH" else (None, [])
            if not len(tp):
                res["contact"].append({**rec, "pass": False, "why": f"{tgt.name!r} is not a mesh with faces"})
                continue
            tb = bvh(tv, tp)
            # The skin around the acting bone (within 0.15 m of it), not the bone itself: a pelvis bone sits half a hip inside the body.
            body = next((bb for bb in bodies if bb["p"] is p), None)
            near = pts
            if body is not None:
                bp = np.array([tuple(x) for x in pts])
                d2 = ((body["verts"][:, None, :] - bp[None, :, :]) ** 2).sum(-1).min(1)
                skin = body["verts"][d2 <= (0.15 * k) ** 2]
                near = [Vector(x) for x in skin] or pts
            dist = min(tb.find_nearest(x)[3] for x in near)
            res["contact"].append({**rec, "pass": dist <= lim["contact"], "distance": round(dist, 4), "distance_m": round(dist / k, 3)})

    # The worst frame of each kind of fail: Gate B shows the reviewer a strip there.
    def worst_of(check, recs, key, val):
        best = {}
        for r in recs:
            kk = tuple(str(r.get(x)) for x in key)
            if kk not in best or r[val] > best[kk][val]:
                best[kk] = r
        return [{"check": check, "what": " in ".join(kk) if kk else check, "t": r["t"], "frame": r["frame"], "size": r[val],
                 "unit": val} for kk, r in best.items()]
    worst = sorted(worst_of("floor", res["floor"], ("actor", "floor"), "below_m") + worst_of("overlap", res["overlap"], ("actor", "with"), "depth_m")
                   + worst_of("camera_obstruction", res["obstruction"], (), "rays_blocked"), key=lambda w: -w["size"])[:10]
    worst += [{"check": "contact", "what": f"{c.get('actor')} {c['bone']} to {c.get('target')}", "t": c["t"], "frame": c["frame"],
               "size": c.get("distance_m"), "unit": "distance_m"} for c in res["contact"] if c.get("pass") is not True][:6]

    # Heads on screen for Gate B's face tiles, at the times asked.
    heads = []
    W, H = scene.render.resolution_x, scene.render.resolution_y
    for tt in sorted(set(req.get("head_times", [])) | {w["t"] for w in worst}):
        f = min(last, int(round(tt * fps)))
        at(f)
        for p in ppl:
            pts, _ = bone_points(p, "head")
            if not pts or not cam:
                continue
            c = (pts[0] + pts[2]) / 2
            up = cam.matrix_world.to_3x3() @ Vector((0, 1, 0))
            a, b2 = world_to_camera_view(scene, cam, c), world_to_camera_view(scene, cam, c + up * 0.13 * (height or 1))
            heads.append({"t": tt, "frame": f, "actor": p["name"], "x": round(a.x * W), "y": round((1 - a.y) * H),
                          "size": round(abs(b2.y - a.y) * H), "in_view": bool(a.z > 0 and 0 <= a.x <= 1 and 0 <= a.y <= 1)})

    # Preview frames (Gate B on a fast preview): EEVEE, few samples, half size.
    rendered = []
    if req.get("render"):
        r = req["render"]
        os.makedirs(r["dir"], exist_ok=True)
        eng = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
        scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in eng else "BLENDER_EEVEE_NEXT"
        scene.eevee.taa_render_samples = int(r.get("samples", 4))
        scene.render.resolution_percentage = int(r.get("scale", 50))
        scene.render.image_settings.file_format = "JPEG"
        times = list(r["times"]) + [w["t"] + d for w in worst for d in (-0.25, 0.0, 0.25)]
        for f in sorted({min(last, max(0, int(round(tt * fps)))) for tt in times}):
            at(f)
            scene.render.filepath = os.path.join(r["dir"], f"f_{f:04d}.jpg")
            bpy.ops.render.render(write_still=True)
            rendered.append(f)

    def check(name, fails, key="frame"):
        bad = [x for x in fails if x.get("pass") is not True] if name == "contact" else fails
        return {"pass": not bad, "limit": round(lim[name], 4), "limit_m": LIMITS_M[name], "fails": bad,
                **({"checked": fails} if name == "contact" else {})}

    out = {"version": 1, "script": req["script"], "fps": fps, "person_height": round(height, 4) if height else None,
           "units_per_m": round(k, 4), "people": [p["name"] for p in ppl], "sampled_frames": len(frames), "notes": notes,
           "checks": {"camera_obstruction": check("obstruction", res["obstruction"]), "overlap": check("overlap", res["overlap"]),
                      "floor": check("floor", res["floor"]), "contact": check("contact", res["contact"])},
           "worst": worst, "heads": heads, "rendered": rendered}
    with open(req["out"], "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=1)
    print("GATE_A_DONE", req["out"], flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # the driver reads the exit code and the last line
        import traceback
        traceback.print_exc()
        print("GATE_A_ERROR", repr(e)[:500], flush=True)
        sys.exit(3)
    sys.exit(0)
