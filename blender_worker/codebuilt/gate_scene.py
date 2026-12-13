"""Gate A, the part that runs inside Blender: deterministic checks on a built scene, no render needed.

    blender -b --factory-startup -P gate_scene.py -- <request.json>

`gates.py` writes the request and reads the answer; see its docstring for the whole gate. This file loads the job's build
script with rendering switched off (the script's own `pose(t)` is then called per sampled frame), evaluates every mesh
through the depsgraph (so armature-deformed bodies are where the render would put them) and checks, for every person
the camera sees:
  camera_obstruction  a 3x3 grid of rays from the lens every `every` frames; a frame fails when 3 or more of the 9 rays hit
                      a mesh closer than 0.25 m beyond the camera's clip start. The subject in focus is not an obstruction
                      (the DOF focus object, or a hit within 35% of the focus distance).
  overlap             a body inside a solid thing or another body: person vertices inside the other mesh (odd ray
                      crossings up and down, so a body fully enclosed counts even when no surfaces cross; BVHTree.overlap()
                      alone cannot see that); fails deeper than 0.02 m
  floor               the person's support: the highest floor under the pelvis, in the shot, not above the pelvis; fails
                      when a vertex is more than 0.02 m under it
  contact             each physical beat: the skin within 0.15 m of the named bone must come within 0.12 m of the target
                      (its mesh, the meshes under it when it is an empty, or its declared contact point)
Each check reports status "pass", "fail" or "not_run" (with the reason): a check with nothing to measure never reads as
a pass. Lengths are metres for a 1.75 m person, scaled by the person's height in the scene; all sums are in scene units.

Which mesh counts as what (custom properties the builder may set; pose(t) may change them per shot):
  forge_gate = "floor" | "solid" | "ignore"
  forge_owner = "<person root name>": a garment or prop that is part of that person (meshes under the person's root are)
  default "ignore": not a mesh, hidden for render, a volume-only material, or a name containing one of IGNORE_WORDS
  default "floor":  a name containing one of FLOOR_WORDS;  default "solid": every other mesh.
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

IGNORE_WORDS = ("haze", "fog", "mist", "volume", "backdrop", "sky", "smoke", "dust", "spark", "glow", "beam", "rain", "snow",
                "particle", "water")
FLOOR_WORDS = ("floor", "ground", "terrain", "street", "road", "pavement", "sidewalk")
REAL_HEIGHT = 1.75  # metres: the thresholds below are for a person this tall
LIMITS_M = {"obstruction": 0.25, "overlap": 0.02, "floor": 0.02, "contact": 0.12}
SKIN_M = 0.15
BONES = {  # beat bone names -> the rig's bones (the six: wrist.L/R, root at the hips; older people may use other names)
    "hand_l": ("wrist.L", "hand.L", "hand_l"), "hand_r": ("wrist.R", "hand.R", "hand_r"),
    "foot_l": ("foot.L", "foot_l"), "foot_r": ("foot.R", "foot_r"),
    "pelvis": ("root", "pelvis", "hips", "spine05"), "head": ("head",),
}
CONTACT = {"push", "grab", "touch", "hit", "hold", "lean", "sit", "lie", "kick"}
UP, DOWN = Vector((0, 0, 1)), Vector((0, 0, -1))
MAX_DEPTH_SAMPLES = 4000


def role(o):
    if o.type != "MESH" or o.hide_render:  # hidden from the render: never counts, whatever its tag says
        return "ignore"
    tag = str(o.get("forge_gate", "")).lower()
    if tag in ("ignore", "floor", "solid"):
        return tag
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
            kids = list(o.children_recursive)
            kids += [m for m in scene.objects if str(m.get("forge_owner", "")) == o.name and m not in kids]
            out.append({"root": o, "name": o.name, "id": o["asset_id"], "meshes": [m for m in kids if m.type == "MESH"],
                        "own": [m for m in o.children_recursive if m.type == "MESH"],  # without the forge_owner parts: those may be parked far away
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


def meshes_world(objs, dg):
    """Several meshes as one (vertices, triangles)."""
    parts = [mesh_world(o, dg) for o in objs]
    parts = [p for p in parts if len(p[1])]
    if not parts:
        return None, None
    offs = np.cumsum([0] + [len(v) for v, _ in parts[:-1]])
    return np.concatenate([v for v, _ in parts]), np.concatenate([t + o for (_, t), o in zip(parts, offs)])


def bvh(verts, tris):
    return BVHTree.FromPolygons(verts.tolist(), tris.tolist())


def box_of(points):
    a = points if isinstance(points, np.ndarray) else np.asarray([tuple(p) for p in points])
    return Vector(a.min(0)), Vector(a.max(0))


def obj_box(o, dg):
    oe = o.evaluated_get(dg)
    return box_of([oe.matrix_world @ Vector(c) for c in oe.bound_box])


def meet(a, b, pad=0.0):
    return all(a[0][i] - pad <= b[1][i] and b[0][i] - pad <= a[1][i] for i in range(3))


def hits_along(tree, x, d, cap=16):
    n, start = 0, x
    while n < cap:
        loc, _nrm, _i, _dist = tree.ray_cast(start, d)
        if loc is None:
            break
        n += 1
        start = loc + d * 1e-5
    return n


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


def bone_points(p, name):
    rig = p["rig"]
    if rig is None:
        return None, "the person has no armature"
    for cand in BONES.get(name, (name,)):
        pb = rig.pose.bones.get(cand)
        if pb:
            mw = rig.matrix_world
            return [mw @ pb.head, mw @ ((pb.head + pb.tail) / 2), mw @ pb.tail], None
    return None, f"no bone {name!r} on the person"


def target_points(scene, b, dg):
    """What the beat's bone must reach: (kind, data, error). kind "mesh" -> a BVH; "points" -> an (n, 3) array."""
    tgt = scene.objects.get(b["target"])  # exact names only: a prefix could pick the wrong thing
    if tgt is None:
        return None, None, "no object with that exact target name"
    if tgt.hide_render:
        return None, None, "the target is hidden from the render"
    if b.get("point"):
        e = scene.objects.get(b["point"])
        if e is None:
            return None, None, "no contact point object with that exact name"
        return "points", np.array([tuple(e.matrix_world.translation)]), None
    meshes = [tgt] if tgt.type == "MESH" else [o for o in tgt.children_recursive if o.type == "MESH" and not o.hide_render]
    if b.get("vertex_group"):
        pts = []
        for m in meshes:
            g = m.vertex_groups.get(b["vertex_group"])
            if g:  # the evaluated mesh: where the vertices are in this frame (armature and modifiers applied), not at rest
                me_ = m.evaluated_get(dg)
                me = me_.to_mesh()
                try:
                    pts += [tuple(me_.matrix_world @ v.co) for v in me.vertices if any(x.group == g.index and x.weight > 0 for x in v.groups)]
                finally:
                    me_.to_mesh_clear()
        return ("points", np.array(pts), None) if pts else (None, None, "the target has no vertices in that vertex group")
    v, t = meshes_world(meshes, dg)
    if v is None:
        return None, None, "the target is not a mesh and has no meshes under it"
    return "mesh", bvh(v, t), None


def status(fails, measured, why_not):
    if fails:
        return "fail"
    return "pass" if measured else "not_run"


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
        for m in p["own"] or p["meshes"]:  # an owned part parked at z = -30000 made the person 30,001.75 units tall (fs-1213-you-woke-up-and-your-skin-2)
            co = np.empty(len(m.data.vertices) * 3)
            m.data.vertices.foreach_get("co", co)
            mw = np.array(m.matrix_world)
            zs.append((co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3])[:, 2])
        if zs:
            z = np.concatenate(zs)
            height = max(height or 0.0, float(z.max() - z.min()))
    H = height or REAL_HEIGHT
    k = H / REAL_HEIGHT  # scene units per metre
    lim = {n: v * k for n, v in LIMITS_M.items()}

    def at(f):
        scene.frame_set(f)
        if pose:
            pose(f / fps)
        bpy.context.view_layer.update()
        return bpy.context.evaluated_depsgraph_get()

    nframes = getattr(ns.get("TL"), "NFRAMES", None)  # the script's own length when it has a timeline module
    last = max(0, (int(nframes) if nframes else int(round(req["duration"] * fps))) - 1)
    beats = req.get("beats", [])
    fof = lambda t: min(last, max(0, int(round(t * fps))))
    frames = sorted(set(range(0, last + 1, int(req.get("every", 10)))) | {fof(b["t"]) for b in beats})
    res = {"obstruction": [], "overlap": [], "floor": [], "contact": []}
    measured = {"obstruction": 0, "overlap": 0, "floor": 0}

    for f in frames:
        dg = at(f)
        t = round(f / fps, 3)
        if cam:
            measured["obstruction"] += 1
            mw = cam.matrix_world
            o = mw.translation.copy()
            tr, br, bl, tl = cam.data.view_frame(scene=scene)
            dof = cam.data.dof
            focus = dof.focus_distance if dof.use_dof and not dof.focus_object else None
            pov = {p["name"] for p in ppl if (bp := bone_points(p, "head")[0]) and (bp[1] - o).length < 0.15 * H}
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
            live = [m for m in p["meshes"] if not m.hide_render]
            ref = [m for m in live if m in p["own"]] or p["own"]  # where the body is: its own meshes, also when all are hidden from the render in this frame
            if ref:  # an owned part (forge_owner) parked away from the body (two body heights or more) is not the body in this frame
                near = box_of([c for m in ref for c in obj_box(m, dg)])
                live = [m for m in live if m in p["own"] or meet(obj_box(m, dg), near, pad=2 * H)]
            verts, tris = meshes_world(live, dg)
            if verts is None:
                continue
            pbox = box_of(verts)
            if cam and not in_view(scene, cam, pbox):
                continue
            bodies.append({"p": p, "verts": verts, "tris": tris, "box": pbox, "bvh": None})

        def body_bvh(b):
            if b["bvh"] is None:
                b["bvh"] = bvh(b["verts"], b["tris"])
            return b["bvh"]

        owned = {m for p in ppl for m in p["meshes"]}
        others = [o for o in scene.objects if o.type == "MESH" and o not in owned]
        for b in bodies:
            p, verts, pbox = b["p"], b["verts"], b["box"]
            measured["overlap"] += 1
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
                # Depth on its own, not only where surfaces cross: a body fully inside a thing crosses no surface at all.
                pts = verts[np.all((verts >= np.array(qbox[0])) & (verts <= np.array(qbox[1])), axis=1)]
                if len(pts) > MAX_DEPTH_SAMPLES:
                    pts = pts[np.linspace(0, len(pts) - 1, MAX_DEPTH_SAMPLES).astype(int)]
                deep = 0.0
                for x in pts:
                    x = Vector(x)
                    loc, _nrm, _i, dist = qbvh.find_nearest(x)
                    if loc is not None and dist > max(deep, lim["overlap"]) and inside(qbvh, x):
                        deep = dist
                if deep > lim["overlap"]:
                    res["overlap"].append({"frame": f, "t": t, "actor": p["name"], "with": name, "depth": round(deep, 4),
                                           "depth_m": round(deep / k, 3)})

            # Floor: the support is the first floor surface straight down from the pelvis, the highest one below it (a ceiling,
            # an upper storey or a shelf above the pelvis never is). ponytail: a body sunk past its pelvis is measured against the
            # next surface down (the slab's underside), so it reads shallower than it is; still a fail.
            pel = bone_points(p, "pelvis")[0]
            c = pel[0] if pel else Vector(((pbox[0].x + pbox[1].x) / 2, (pbox[0].y + pbox[1].y) / 2, (pbox[0].z + pbox[1].z) / 2))
            support = None
            for o in others:
                if role(o) != "floor":
                    continue
                fb = obj_box(o, dg)
                if not (fb[0].x <= c.x <= fb[1].x and fb[0].y <= c.y <= fb[1].y) or fb[0].z > c.z or (cam and not in_view(scene, cam, fb)):
                    continue
                fv, ft = mesh_world(o, dg)
                if not len(ft):
                    continue
                tree = bvh(fv, ft)
                loc, _n, _i, _d = tree.ray_cast(c, DOWN)
                if loc is not None and (support is None or loc.z > support[1]):
                    support = (o.name, loc.z, tree, fb)
            if support:
                measured["floor"] += 1
                name, fz, tree, fb = support
                deepest = None
                for x in verts[np.argsort(verts[:, 2])[:200]]:
                    x = Vector(x)
                    if x.z >= fz - lim["floor"]:
                        break
                    top = fz + 0.05 * H
                    loc, _n, _i, _d = tree.ray_cast(Vector((x.x, x.y, top)), DOWN, top - x.z + 0.05 * H)
                    if loc is not None and abs(loc.z - fz) < 0.05 * H and loc.z - x.z > lim["floor"]:
                        if deepest is None or loc.z - x.z > deepest:
                            deepest = loc.z - x.z
                if deepest:
                    res["floor"].append({"frame": f, "t": t, "actor": p["name"], "floor": name, "below": round(deepest, 4),
                                         "below_m": round(deepest / k, 3)})

        # Contact at the peak of each physical beat on this frame.
        for b in beats:
            if b["kind"] not in CONTACT or fof(b["t"]) != f:
                continue
            rec = {"frame": f, "t": t, "kind": b["kind"], "actor": b.get("actor"), "bone": b["bone"], "target": b["target"], "word": b.get("word")}
            p = next((q for q in ppl if b.get("actor") in (q["name"], q["id"])), ppl[0] if len(ppl) == 1 and not b.get("actor") else None)
            pts, why = bone_points(p, b["bone"]) if p else (None, "no person with that actor name")
            kind, data, why2 = target_points(scene, b, dg) if not why else (None, None, None)
            why = why or why2
            if why:  # nothing to measure against: unmeasured, and gates.py reports it as a beats.json error (never a silent pass)
                res["contact"].append({**rec, "pass": None, "why": why})
                continue
            body = next((bb for bb in bodies if bb["p"] is p), None)
            near = np.array([tuple(x) for x in pts])
            if body is not None:  # the skin around the bone, not the bone: a pelvis bone sits half a hip inside the body
                d2 = ((body["verts"][:, None, :] - near[None, :, :]) ** 2).sum(-1).min(1)
                skin = body["verts"][d2 <= (SKIN_M * k) ** 2]
                near = skin if len(skin) else near
            if kind == "mesh":
                dist = min(data.find_nearest(Vector(x))[3] for x in near)
            else:
                sub = near[np.linspace(0, len(near) - 1, min(len(near), 3000)).astype(int)]
                dist = float(np.sqrt(((sub[:, None, :] - data[None, :, :]) ** 2).sum(-1).min()))
            res["contact"].append({**rec, "pass": dist <= lim["contact"], "distance": round(dist, 4), "distance_m": round(dist / k, 3)})

    # The worst frame of each kind of fail: Gate B shows the reviewer a strip there.
    def worst_of(check, recs, key, val):
        best = {}
        for r in recs:
            kk = tuple(str(r.get(x)) for x in key)
            if kk not in best or r[val] > best[kk][val]:
                best[kk] = r
        return [{"check": check, "t": r["t"], "frame": r["frame"], "size": r[val], "unit": val} for r in best.values()]
    worst = sorted(worst_of("floor", res["floor"], ("actor", "floor"), "below_m") + worst_of("overlap", res["overlap"], ("actor", "with"), "depth_m")
                   + worst_of("camera_obstruction", res["obstruction"], (), "rays_blocked"), key=lambda w: -w["size"])
    one = {}
    for w in worst:  # one strip per check and frame: the deepest (two props at one second are one picture)
        one.setdefault((w["check"], w["frame"]), w)
    worst = list(one.values())[:10]
    worst += [{"check": "contact", "t": c["t"], "frame": c["frame"], "size": c.get("distance_m"), "unit": "distance_m"}
              for c in res["contact"] if c.get("pass") is False][:6]

    # Heads on screen for Gate B's face tiles.
    heads = []
    W, Hpx = scene.render.resolution_x, scene.render.resolution_y
    for tt in sorted(set(req.get("head_times", [])) | {w["t"] for w in worst}):
        f = fof(tt)
        at(f)
        for i, p in enumerate(ppl, 1):
            pts, _ = bone_points(p, "head")
            if not pts or not cam:
                continue
            c = (pts[0] + pts[2]) / 2
            up = cam.matrix_world.to_3x3() @ Vector((0, 1, 0))
            a, b2 = world_to_camera_view(scene, cam, c), world_to_camera_view(scene, cam, c + up * 0.13 * H)
            heads.append({"t": tt, "frame": f, "person": i, "x": round(a.x * W), "y": round((1 - a.y) * Hpx),
                          "size": round(abs(b2.y - a.y) * Hpx), "in_view": bool(a.z > 0.13 * H and 0 <= a.x <= 1 and 0 <= a.y <= 1)})  # a.z: the camera inside the head (a point-of-view shot) is not a head in view; its size blows up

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
        for f in sorted({fof(tt) for tt in times}):
            at(f)
            scene.render.filepath = os.path.join(r["dir"], f"f_{f:04d}.jpg")
            bpy.ops.render.render(write_still=True)
            rendered.append(f)

    why = {"obstruction": "the scene has no camera", "overlap": "no person was in the picture in any sampled frame",
           "floor": "no person stood over a floor in the picture", "contact": "no physical beat could be measured"}

    def check(name):
        fails = [x for x in res[name] if x.get("pass", False) is False]
        n = sum(x["pass"] is not None for x in res["contact"]) if name == "contact" else measured[name]
        st = status(fails, n, why[name])
        out = {"status": st, "pass": st == "pass", "limit": round(lim[name], 4), "limit_m": LIMITS_M[name], "measured": n, "fails": fails}
        if st == "not_run":
            out["why_not"] = why[name]
        if name == "contact":
            out["checked"] = res["contact"]
            out["unmeasured"] = [x for x in res["contact"] if x["pass"] is None]
        return out

    out = {"version": 2, "fps": fps, "person_height": round(height, 4) if height else None, "units_per_m": round(k, 4),
           "people": len(ppl), "sampled_frames": len(frames), "notes": notes,
           "checks": {"camera_obstruction": check("obstruction"), "overlap": check("overlap"), "floor": check("floor"), "contact": check("contact")},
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
