"""Asset library: real CC0 lighting, models and people for a scene (the loaders run inside Blender).

Everything here is read from `assets/` next to this file, which the job fence already mounts read-only. Nothing is
downloaded at render time: `tools/asset_library.py` fetches assets on the host and writes `assets/catalog.json`.

    from blender_worker.codebuilt import library
    library.find("sunset", kind="hdri")            # pure Python: catalog entries, best match first
    library.hdri(scene, "some_hdri_id", strength=1.0, rotation_deg=40, visible=False)
    drill = library.model(c, "Drill_01", loc=(0, 0, 0), height=0.3)   # root empty; children are the real meshes
    person = library.model(c, "person_adult_f_01", loc=(2, 0, 0), height=1.7)
    library.pose_person(person, arms=(0.4, -0.4), legs=(-0.4, 0.4))   # every frame, from t (walkers, bystanders)
    library.react_person(person, "flinch", to="cover_face", blend=0.5, face="gasp", hands="fist")   # reactions, every frame
    library.pov_hands(person, cam)       # camera at the person's eyes, looking down at their hands

`catalog()`, `find()` and `picker_text()` need no Blender. Author: claude-pro · claude-fable-5-2, 2026-11-19.
People are fully rigged (137 bones: spine, elbows, knees, fingers, jaw, eyelids, brows, mouth corners).
`pose_person` swings arms and legs only; `react_person` (REACTIONS, FACES, HANDS) gives a whole-body reaction with
a face and hands, and `pov_hands` / `pov_hands_off` give a first-person view of the person's own hands.
Added by claude-pro · claude-sonnet-5-5, 2026-11-26.
"""
import json
import math
import os
import re
from pathlib import Path

ROOT = Path(os.environ.get("CODEBUILT_ASSETS") or Path(__file__).resolve().parent / "assets")
KINDS = ("hdri", "model", "person")


class LibraryError(ValueError):
    """An asset that is not in the local library was asked for, or its file is missing."""


def catalog(root=None):
    """All local assets as a list of dicts (id, kind, name, file, category, tags, ...). Empty when nothing is fetched."""
    p = Path(root or ROOT) / "catalog.json"
    if not p.is_file():
        return []
    return [e for e in json.loads(p.read_text(encoding="utf-8")).get("assets", [])
            if not str(e.get("category", "")).lower().split("/")[0] == "weapons"
            and not re.search(r"rifle|sword|katana|cannon", e["id"], re.I)]


def _text(e):
    attrs = " ".join(str(v) for v in (e.get("attributes") or {}).values())
    return " ".join([e["id"], e.get("name", ""), e.get("category", ""), " ".join(e.get("tags", [])), attrs]).lower().replace("_", " ")


def find(words, kind=None, root=None):
    """Entries matching the words (a string or a list), most matched words first. kind: 'hdri', 'model' or 'person'."""
    if kind is not None and kind not in KINDS:
        raise LibraryError(f"kind must be one of {KINDS}, got {kind!r}")
    ws = [w for w in (words.lower().split() if isinstance(words, str) else [str(w).lower() for w in words]) if w]
    scored = []
    for e in catalog(root):
        if kind and e["kind"] != kind:
            continue
        t = _text(e)
        n = sum(1 for w in ws if w in t)
        if n or not ws:
            scored.append((-n, e["id"].lower(), e))
    return [e for _, _, e in sorted(scored, key=lambda s: s[:2])]


def get(asset_id, root=None):
    """The catalog entry and the absolute file path of one asset. Raises LibraryError with the nearest ids if unknown."""
    base = Path(root or ROOT)
    for e in catalog(base):
        if e["id"] == asset_id:
            f = (base / e["file"]).resolve()
            if base.resolve() not in f.parents or not f.is_file():
                raise LibraryError(f"asset file is missing for {asset_id!r}: {e['file']}")
            return e, f
    near = [e["id"] for e in find(asset_id.replace("_", " "), root=base)[:5]]
    raise LibraryError(f"no asset {asset_id!r} in the local library; nearest: {near or 'none'}")


def picker_text(root=None, limit=400):
    """One line per asset for a prompt: kind, id, real size, what it is."""
    lines = []
    for e in catalog(root)[:limit]:
        if e["kind"] == "hdri":
            a = e.get("attributes") or {}
            what = ", ".join(str(a[k]) for k in ("environment", "time_of_day", "weather", "light_type") if a.get(k))
            lines.append(f"hdri   {e['id']}: {what or e.get('category', '')}")
        else:
            d = e.get("dimensions_m") or []
            size = " x ".join(f"{v:.2f}" for v in d) + " m" if len(d) == 3 else "size unknown"
            lines.append(f"{e['kind']:6s} {e['id']}: {e.get('name', '')} ({size}) {e.get('category', '')}")
    return "\n".join(lines)


# ---------------------------------------------------------------- inside Blender
def hdri(scene, asset_id, strength=1.0, rotation_deg=0.0, visible=False, background=(0.05, 0.05, 0.06)):
    """Light the scene with a real photographed sky or room.

    visible=False (default) keeps the camera background a plain colour while objects are lit and reflect the real
    environment: the look of a studio shot. visible=True shows the photograph behind the scene. rotation_deg turns the
    light around the vertical axis; turn it until the sun or key light comes from where the shot needs it.
    Replaces the world's nodes. Returns the world.
    """
    import bpy

    e, path = get(asset_id)
    if e["kind"] != "hdri":
        raise LibraryError(f"{asset_id!r} is a {e['kind']}, not an hdri")
    world = scene.world or bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(rotation_deg))
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(path), check_existing=True)
    light = nt.nodes.new("ShaderNodeBackground")
    light.inputs["Strength"].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(coord.outputs["Generated"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], light.inputs["Color"])
    if visible:
        nt.links.new(light.outputs["Background"], out.inputs["Surface"])
        return world
    plain = nt.nodes.new("ShaderNodeBackground")
    plain.inputs["Color"].default_value = (*background, 1.0)
    plain.inputs["Strength"].default_value = 1.0
    path_node = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(path_node.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(light.outputs["Background"], mix.inputs[1])
    nt.links.new(plain.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return world


def _bounds(objs):
    from mathutils import Vector

    lo, hi = Vector((1e18,) * 3), Vector((-1e18,) * 3)
    seen = False
    for o in objs:
        if o.type != 'MESH':
            continue
        for corner in o.bound_box:
            w = o.matrix_world @ Vector(corner)
            lo = Vector(min(a, b) for a, b in zip(lo, w))
            hi = Vector(max(a, b) for a, b in zip(hi, w))
            seen = True
    return (lo, hi) if seen else (Vector((0, 0, 0)), Vector((0, 0, 0)))


def model(c, asset_id, loc=(0.0, 0.0, 0.0), height=None, scale=1.0, yaw_deg=0.0, name=None):
    """Append a real model (or a person) into collection `c` and return its root empty.

    The model stands on `loc` (its lowest point at loc z, centred in x and y). `height` in scene units rescales it so
    its tallest side is that high; otherwise `scale` multiplies the authored real-world size (metres). Parts keep
    their names and materials, so they can be found with `parts(root)` and animated one by one. Move, turn and scale
    the returned root; do not re-parent its children.
    """
    import bpy
    from mathutils import Vector

    e, path = get(asset_id)
    if e["kind"] not in ("model", "person"):
        raise LibraryError(f"{asset_id!r} is a {e['kind']}, not a model")
    with bpy.data.libraries.load(str(path), link=False) as (src, dst):
        dst.objects = list(src.objects)
    objs = [o for o in dst.objects if o is not None and o.type in ('MESH', 'EMPTY', 'ARMATURE', 'CURVE')]
    for o in dst.objects:
        if o is not None and o not in objs:
            bpy.data.objects.remove(o)
    if not objs:
        raise LibraryError(f"{asset_id!r} has no usable objects")
    for o in objs:
        c.objects.link(o)
    bpy.context.view_layer.update()
    lo, hi = _bounds(objs)
    root = bpy.data.objects.new(name or asset_id, None)
    root.empty_display_size = 0.2
    c.objects.link(root)
    # Root sits under the model's centre at its lowest point, so `loc` is where the model stands.
    root.location = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    bpy.context.view_layer.update()
    for o in objs:
        if o.parent is None:
            world = o.matrix_world.copy()
            o.parent = root
            o.matrix_parent_inverse = root.matrix_world.inverted()
            o.matrix_world = world
    tall = max(hi.z - lo.z, 1e-9)
    s = (height / tall) if height else scale
    root.scale = (s, s, s)
    root.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    root.location = Vector(loc)
    root["asset_id"] = asset_id
    root["asset_licence"] = e.get("licence", "")
    if e["kind"] == "person":
        pose_person(root)
    return root


def _rig(root):
    for o in root.children:
        if o.type == 'ARMATURE':
            return o
    raise LibraryError(f"{root.name!r} is not a library person (no armature under the root)")


def pose_person(root, arms_down=1.0, arms=(0.0, 0.0), legs=(0.0, 0.0), head_yaw=0.0):
    """Pose a library person; a pure function of its arguments, so call it every frame with values computed from t.

    The person faces -Y, like `figures`. arms_down: 0 is the authored pose with the arms held out, 1 (default, set by
    `model`) lets them hang by the sides. arms=(left, right) and legs=(left, right) swing forward (+) or back (-) in
    radians; a walk is legs=(0.5*sin(t*8), -0.5*sin(t*8)) with arms=(-0.4*sin(t*8), 0.4*sin(t*8)). head_yaw turns
    the head, + to the person's left. Move, turn and scale the person with the root.
    Only swings the limbs; for a body that reacts (elbows, knees, spine, face, hands) use `react_person`.
    """
    from mathutils import Matrix

    rig = _rig(root)

    def turn(name, rot):
        pb = rig.pose.bones.get(name)
        if pb is None:
            return
        rest = pb.bone.matrix_local
        head = Matrix.Translation(rest.to_translation())
        pb.matrix = head @ rot @ head.inverted() @ rest

    hang = math.radians(30.0) * arms_down
    for side, sign, i in ((".L", 1.0, 0), (".R", -1.0, 1)):
        turn("upperarm01" + side, Matrix.Rotation(-arms[i], 4, 'X') @ Matrix.Rotation(sign * hang, 4, 'Y'))
        turn("upperleg01" + side, Matrix.Rotation(-legs[i], 4, 'X'))
    turn("neck01", Matrix.Rotation(head_yaw, 4, 'Z'))
    return root


# ---------------------------------------------------------------- reactions (body, face, hands, point of view)
REACTIONS = ("stand", "flinch", "cover_face", "grab", "reach", "crouch", "brace", "stagger", "fall_back",
             "look_at_hands", "clutch_chest", "clutch_head", "shiver")
FACES = ("neutral", "gasp", "wince", "scream", "eyes_shut")
HANDS = ("relaxed", "fist", "spread", "claw")

# One reaction is a few numbers; everything not named stays as in "stand". Sides: s = outward, f = forward, u = up.
#   hand_L/hand_R  where the hand goes, from the shoulder joint, in arm lengths (s, f, u); pole_L/pole_R: which way the
#                  elbow points; roll_L/roll_R: forearm twist in radians, + turns the palm up
#   foot_L/foot_R  where the ankle goes, from its rest place, in metres (s, f, u); knee: which way the knees point
#   root           the whole body (s, f, u) in metres (u < 0 lowers the hips; the feet stay planted)
#   lean           spine (forward, bend to the person's left, twist to the left) in radians
#   head           head on the neck (nod down, turn to the left, tilt to the left) in radians
#   shrug          shoulders up in radians;   hands: default hand shape for the reaction
_STAND = dict(
    hand_L=(0.16, 0.05, -0.92), hand_R=(0.16, 0.05, -0.92), pole_L=(0.4, -0.6, -0.2), pole_R=(0.4, -0.6, -0.2),
    roll_L=0.0, roll_R=0.0, foot_L=(0.0, 0.0, 0.0), foot_R=(0.0, 0.0, 0.0), knee=(0.15, 1.0, 0.0),
    root=(0.0, 0.0, 0.0), lean=(0.03, 0.0, 0.0), head=(0.0, 0.0, 0.0), shrug=0.0, hands="relaxed")


def _arms(L, R=None, **kw):
    """Both arms from one (hand, pole) pair, mirrored; give R only for an asymmetric reaction."""
    R = R or L
    return dict(hand_L=L[0], pole_L=L[1], hand_R=R[0], pole_R=R[1], **kw)


_POSES = {
    "stand": {},
    "flinch": dict(_arms(((0.22, 0.42, 0.34), (0.7, 0.0, -0.8)), ((0.1, 0.5, 0.3), (0.7, 0.0, -0.8))),
                   root=(0.0, -0.05, -0.05), lean=(-0.3, 0.0, 0.2), head=(-0.2, 0.2, 0.25), shrug=0.2,
                   foot_L=(0.03, 0.0, 0.0), foot_R=(-0.03, -0.12, 0.0), hands="fist"),
    "cover_face": dict(_arms(((-0.28, 0.34, 0.4), (0.9, 0.1, -0.5))), root=(0.0, 0.0, -0.04), lean=(0.18, 0.0, 0.0),
                       head=(0.12, 0.0, 0.0), shrug=0.1, hands="spread"),
    "grab": dict(_arms(((-0.05, 0.92, 0.2), (0.5, 0.0, -0.8))), root=(0.0, 0.08, -0.06), lean=(0.3, 0.0, 0.0),
                 head=(-0.12, 0.0, 0.0), foot_L=(0.0, 0.1, 0.0), foot_R=(0.0, -0.12, 0.0), hands="fist"),
    "reach": dict(hand_R=(0.12, 1.0, 0.62), pole_R=(0.4, 0.0, -0.9), hand_L=(0.95, -0.4, -0.2), pole_L=(0.5, -0.6, -0.4),
                  roll_R=0.0, root=(0.0, 0.1, -0.03), lean=(0.28, 0.0, 0.25), head=(-0.2, -0.1, 0.0),
                  foot_L=(0.0, -0.15, 0.0), foot_R=(0.0, 0.25, 0.0), hands="spread"),
    "crouch": dict(_arms(((0.2, 0.55, -0.55), (0.7, 0.2, -0.3))), root=(0.0, -0.1, -0.34), lean=(0.5, 0.0, 0.0),
                   head=(-0.35, 0.0, 0.0), foot_L=(0.05, 0.0, 0.0), foot_R=(-0.05, 0.0, 0.0), knee=(0.2, 1.0, 0.0),
                   hands="relaxed"),
    "brace": dict(hand_L=(0.95, 0.15, 0.05), pole_L=(0.4, -0.5, -0.4), hand_R=(0.7, 0.5, -0.55), pole_R=(0.5, -0.3, -0.5),
                  root=(0.0, 0.03, -0.14), lean=(0.12, -0.22, 0.12),
                  head=(0.0, 0.0, -0.1), foot_L=(0.2, 0.05, 0.0), foot_R=(-0.2, -0.05, 0.0), knee=(0.4, 1.0, 0.0),
                  hands="spread"),
    "stagger": dict(hand_L=(0.95, 0.2, 0.15), pole_L=(0.5, -0.4, -0.5), hand_R=(-0.1, 0.62, -0.2), pole_R=(0.7, 0.0, -0.8),
                    roll_R=0.0, root=(0.0, -0.1, -0.08), lean=(-0.2, 0.2, 0.28), head=(-0.1, -0.25, -0.2),
                    foot_L=(0.06, 0.12, 0.0), foot_R=(0.0, -0.32, 0.06), hands="spread"),
    "fall_back": dict(_arms(((0.75, 0.35, 0.7), (0.6, 0.2, -0.5)), ((0.7, 0.45, 0.55), (0.6, 0.2, -0.5))),
                      root=(0.0, -0.1, -0.12), lean=(-0.55, 0.0, 0.0), head=(-0.3, 0.0, 0.1),
                      foot_L=(0.1, 0.4, 0.28), foot_R=(-0.05, 0.12, 0.08), knee=(0.2, 1.0, 0.0), hands="spread"),
    "look_at_hands": dict(_arms(((-0.2, 0.85, -0.05), (0.5, -0.2, -0.9))), roll_L=1.2, roll_R=1.2, root=(0.0, 0.0, -0.02),
                          lean=(0.12, 0.0, 0.0), head=(0.5, 0.0, 0.0), hands="relaxed"),
    "clutch_chest": dict(hand_L=(-0.22, 0.2, -0.1), pole_L=(0.9, -0.2, -0.5), hand_R=(-0.18, 0.24, -0.02),
                         pole_R=(0.9, -0.2, -0.4), root=(0.0, 0.0, -0.05), lean=(0.22, 0.0, 0.0), head=(0.2, 0.0, 0.0),
                         shrug=0.12, hands="fist"),
    "clutch_head": dict(_arms(((-0.02, 0.1, 0.5), (0.8, 0.6, 0.0))), root=(0.0, 0.0, -0.06), lean=(0.25, 0.0, 0.0),
                        head=(0.25, 0.0, 0.0), shrug=0.15, hands="claw"),
    "shiver": dict(hand_L=(-0.55, 0.33, -0.2), pole_L=(0.3, 0.0, -1.0), hand_R=(-0.6, 0.38, -0.15), pole_R=(0.3, 0.0, -1.0),
                   root=(0.0, 0.0, -0.04), lean=(0.2, 0.0, 0.0), head=(0.12, 0.0, 0.0), shrug=0.3,
                   foot_L=(-0.04, 0.0, 0.0), foot_R=(0.04, 0.0, 0.0), hands="fist"),
}


def _pose_spec(name):
    if name not in _POSES:
        raise LibraryError(f"unknown reaction {name!r}; use one of {list(REACTIONS)}")
    spec = dict(_STAND)
    spec.update(_POSES[name])
    return spec


def _mix(a, b, w):
    """Blend two numbers or equal-length tuples of numbers; strings (the default hand shape) switch at w >= 0.5."""
    if isinstance(a, str):
        return b if w >= 0.5 else a
    if isinstance(a, tuple):
        return tuple(x + (y - x) * w for x, y in zip(a, b))
    return a + (b - a) * w


def _blend(a, b, w):
    return {k: _mix(a[k], b[k], w) for k in a}


# Hand shapes: per finger (index to little, 2..5) the bend of its three joints, and the thumb; radians about the bone's
# own X. spread: fingers apart (about Z).
_HAND = {
    "relaxed": dict(curl=(0.25, 0.35, 0.3), thumb=(0.1, 0.2, 0.15), spread=0.0),
    "fist": dict(curl=(1.45, 1.7, 1.2), thumb=(0.7, 0.9, 1.0), spread=0.0),
    "spread": dict(curl=(-0.05, 0.0, 0.0), thumb=(-0.1, 0.0, 0.0), spread=0.2),
    "claw": dict(curl=(0.2, 0.9, 0.9), thumb=(0.3, 0.3, 0.4), spread=0.1),
}

# Faces: bone name (without .L/.R, both sides) -> ("turn", about the head's X axis, radians) or ("move", (s, f, u) in
# metres at a 1.6 m person: s outward, f forward, u up). Unknown bones are skipped.
_FACE = {
    "neutral": {},
    "gasp": {"jaw": ("turn", 0.35), "oculi02": ("move", (0, 0, 0.008)), "oculi01": ("move", (0, 0, 0.01)),
             "orbicularis03": ("turn", -0.25), "orbicularis04": ("turn", 0.2)},
    "wince": {"jaw": ("turn", 0.05), "oculi02": ("move", (0, 0, -0.008)), "oculi01": ("move", (0, 0, -0.012)),
              "orbicularis03": ("turn", 0.5), "orbicularis04": ("turn", -0.4),
              "oris07": ("move", (0.0, 0.0, -0.01)), "risorius03": ("move", (-0.005, 0, -0.008))},
    "scream": {"jaw": ("turn", 0.6), "oculi02": ("move", (0, 0, 0.008)), "oculi01": ("move", (0, 0, 0.01)),
               "oris07": ("move", (0.008, 0, 0.0)), "risorius03": ("move", (0.008, 0, 0.0))},
    "eyes_shut": {"orbicularis03": ("turn", 0.45), "orbicularis04": ("turn", -0.35)},
}

_CACHE = {}


def _rest_info(rig):
    key = rig.name
    c = _CACHE.get(key)
    if c and c["count"] == len(rig.data.bones) and c["data"] is rig.data:
        return c
    bones = rig.data.bones

    def depth(b):
        return 0 if b.parent is None else 1 + depth(b.parent)

    order = [b.name for b in sorted(bones, key=depth)]
    rest = {b.name: b.matrix_local.copy() for b in bones}
    par = {b.name: (b.parent.name if b.parent else None) for b in bones}
    k = (bones["head"].tail_local.z if "head" in bones else 1.6) / 1.607
    c = dict(count=len(bones), data=rig.data, order=order, rest=rest, par=par, k=k, inv={n: m.inverted() for n, m in rest.items()})
    _CACHE[key] = c
    return c


def _solve_ik(S, T, l1, l2, pole):
    """Elbow or knee position for a two-segment limb from S to T (clamped to reach), bending towards `pole`."""
    from mathutils import Vector

    d = T - S
    dist = min(max(d.length, abs(l1 - l2) + 1e-4), (l1 + l2) * 0.995)
    d = d.normalized() * dist
    a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = max(l1 * l1 - a * a, 0.0) ** 0.5
    dn = d.normalized()
    p = pole - dn * pole.dot(dn)
    p = p.normalized() if p.length > 1e-6 else dn.cross(Vector((0.0, 0.0, 1.0))).normalized()
    return S + dn * a + p * h, S + d


def _rig_pose(rig, spec, hands_a, hands_b, hand_w, face, face_amount, head_yaw):
    """Compute and write the basis of every bone this module drives. Pure: only its arguments matter."""
    from mathutils import Euler, Matrix, Vector

    c = _rest_info(rig)
    rest, par, inv, k = c["rest"], c["par"], c["inv"], c["k"]
    has = rest.__contains__
    pose, basis, st = {}, {}, {}

    def R(axis, ang):
        return Matrix.Rotation(ang, 3, axis)

    def delta_op(C, d3):
        """Local matrix that makes the carried frame C turn by the armature-space rotation d3 about its own head."""
        c3 = C.to_3x3()
        return (c3.inverted() @ d3 @ c3).to_4x4()

    def aim(C, n, ref, target):
        """Op: turn bone n about its head so that its rest vector to `ref` points along `target`."""
        v0 = rest[ref].translation - rest[n].translation
        v = (C.to_3x3() @ rest[n].to_3x3().inverted()) @ v0
        if v.length < 1e-9 or target.length < 1e-9:
            return Matrix.Identity(4)
        return delta_op(C, v.rotation_difference(target).to_matrix())

    def move(C, v):
        return Matrix.Translation(C.to_3x3().inverted() @ v)

    def local(rx=0.0, ry=0.0, rz=0.0):
        return Euler((rx, ry, rz), 'XYZ').to_matrix().to_4x4()

    def side_vec(sd, v):
        return Vector((v[0] * (1 if sd == "L" else -1), -v[1], v[2]))

    arm = {sd: (rest["lowerarm01." + sd].translation - rest["upperarm01." + sd].translation).length +
           (rest["wrist." + sd].translation - rest["lowerarm01." + sd].translation).length
           for sd in "LR" if has("upperarm01." + sd) and has("lowerarm01." + sd) and has("wrist." + sd)}
    lean = spec["lean"]
    sp_w = {"spine05": 0.15, "spine04": 0.2, "spine03": 0.25, "spine02": 0.25, "spine01": 0.15}
    hd_w = {"neck01": 0.2, "neck02": 0.2, "neck03": 0.2, "head": 0.4}

    def ops(n, C):
        """The local matrix for bone n given its carried matrix C (parent's pose applied, own basis identity)."""
        out = Matrix.Identity(4)

        def add(m, frame=None):
            nonlocal out
            out = out @ m

        def cur():
            return C @ out

        if n == "root":
            s, f, u = spec["root"]
            add(move(cur(), Vector((s, -f, u)) * k))
        if n in sp_w:
            w = sp_w[n]
            add(delta_op(cur(), R('X', lean[0] * w) @ R('Y', lean[1] * w) @ R('Z', lean[2] * w)))
        if n in hd_w:
            w = hd_w[n]
            h = spec["head"]
            add(delta_op(cur(), R('X', h[0] * w) @ R('Y', h[2] * w) @ R('Z', (h[1] + head_yaw) * w)))
        if n in ("clavicle.L", "clavicle.R"):
            add(delta_op(cur(), R('Y', -spec["shrug"] if n.endswith("L") else spec["shrug"])))
        for sd in "LR":
            if n == "upperarm01." + sd and sd in arm:
                S = cur().translation
                s, f, u = spec["hand_" + sd]
                T = S + side_vec(sd, (s, f, u)) * arm[sd]
                l1 = (rest["lowerarm01." + sd].translation - rest[n].translation).length
                l2 = arm[sd] - l1
                E, Tc = _solve_ik(S, T, l1, l2, side_vec(sd, spec["pole_" + sd]))
                st["T" + sd] = Tc
                add(aim(cur(), n, "lowerarm01." + sd, E - S))
            if n == "lowerarm01." + sd and "T" + sd in st:
                add(aim(cur(), n, "wrist." + sd, st["T" + sd] - cur().translation))
            if n in ("lowerarm02." + sd, "wrist." + sd):
                add(local(0.0, spec["roll_" + sd] * 0.5 * (-1 if sd == "L" else 1), 0.0))
            if n == "upperleg01." + sd and has("foot." + sd) and has("lowerleg01." + sd):
                H = cur().translation
                s, f, u = spec["foot_" + sd]
                F0 = rest["foot." + sd].translation
                T = F0 + Vector((s * (1 if sd == "L" else -1), -f, u)) * k
                l1 = (rest["lowerleg01." + sd].translation - rest[n].translation).length
                l2 = (F0 - rest["lowerleg01." + sd].translation).length
                K, Tc = _solve_ik(H, T, l1, l2, side_vec(sd, spec["knee"]))
                st["F" + sd] = Tc
                add(aim(cur(), n, "lowerleg01." + sd, K - H))
            if n == "lowerleg01." + sd and "F" + sd in st:
                add(aim(cur(), n, "foot." + sd, st["F" + sd] - cur().translation))
            if n == "foot." + sd and has("toe1-1." + sd):
                add(aim(cur(), n, "toe1-1." + sd, rest["toe1-1." + sd].translation - rest[n].translation))
        # hands
        if n.startswith("finger") and n[6:7].isdigit():
            fi = int(n[6]); seg = int(n[8]) if len(n) > 8 and n[8].isdigit() else 1
            sd = n[-1]
            ha, hb = _HAND[hands_a], _HAND[hands_b]
            if fi == 1:
                a = ha["thumb"][seg - 1]; b = hb["thumb"][seg - 1]
                v = a + (b - a) * hand_w
                add(local(v, 0.0, 0.0))
            else:
                a = ha["curl"][seg - 1]; b = hb["curl"][seg - 1]
                v = a + (b - a) * hand_w
                sa, sb = ha["spread"], hb["spread"]
                spr = (sa + (sb - sa) * hand_w) * (fi - 3.5) * (1 if sd == "L" else -1) if seg == 1 else 0.0
                add(local(v, 0.0, spr))
        base = n.rsplit(".", 1)[0] if n[-2:] in (".L", ".R") else n
        if face and base in face:
            kind, val = face[base]
            if kind == "turn":
                add(delta_op(cur(), R('X', val * face_amount)))
            else:
                add(move(cur(), side_vec(n[-1] if n[-2:] in (".L", ".R") else "L", val) * (k * face_amount)))
        return out

    for n in c["order"]:
        p = par[n]
        C = rest[n].copy() if p is None else pose[p] @ inv[p] @ rest[n]
        B = ops(n, C)
        basis[n] = B
        pose[n] = C @ B
    for n, B in basis.items():
        pb = rig.pose.bones.get(n)
        if pb is None:
            continue
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = B.to_quaternion()
        pb.location = B.to_translation()
        pb.scale = (1.0, 1.0, 1.0)
    return pose


def react_person(root, pose, amount=1.0, to=None, blend=0.0, face=None, face_amount=1.0, hands=None, head_yaw=0.0):
    """Give a library person a named reaction: body, face and hands. A pure function of its arguments.

    Call it every frame with values computed from t; any frame renders alone. It sets every bone it drives, so a bone
    a previous call moved returns to rest. Do not mix it with `pose_person` on the same person.

    pose: one of REACTIONS ("stand" is the relaxed stand with the arms hanging; the arms-out rest pose never shows).
    amount: 0 is "stand", 1 the full reaction, above 1 exaggerates. to / blend: a second reaction and how far (0..1)
    to move from `pose` to `to`, to animate into a reaction: blend = ease((t - t0) / 0.25) on the event word.
    face: one of FACES (default: the face is left neutral); face_amount scales it. hands: one of HANDS (default: the
    reaction's own, a fist for flinch or grab). head_yaw turns the head, + to the person's left.
    Unknown names raise LibraryError listing the valid ones. Move, turn and scale the person with the root; for a
    fall, rotate the pivot empty it hangs from. Missing bones are skipped.
    """
    if face is not None and face not in FACES:
        raise LibraryError(f"unknown face {face!r}; use one of {list(FACES)}")
    if hands is not None and hands not in HANDS:
        raise LibraryError(f"unknown hands {hands!r}; use one of {list(HANDS)}")
    rig = _rig(root)
    stand = _pose_spec("stand")
    a = _blend(stand, _pose_spec(pose), amount)
    if to is not None:
        b = _blend(stand, _pose_spec(to), amount)
        spec = _blend(a, b, max(0.0, min(1.0, blend)))
    else:
        spec = a
    h1 = hands or _pose_spec(pose)["hands"]
    h2 = hands or (_pose_spec(to)["hands"] if to is not None else h1)
    w = max(0.0, min(1.0, blend)) if (to is not None and hands is None) else 0.0
    _rig_pose(rig, spec, h1, h2, w, _FACE[face or "neutral"], face_amount, head_yaw)
    return root


_POV_HIDE = re.compile(r"hair|long|short|bob|afro|bun|braid|ponytail|eyebrow|eyelash|beard|mustache|hat|cap|helmet|glasses", re.I)


def pov_hands(root, cam, look_down_deg=40.0, lens=26.0, hide_head=True):
    """Point of view: put camera `cam` at the person's eyes, looking down at their own hands, arms or feet.

    The view turns with the root (not with the head's nod) and looks `look_down_deg` below level. Pair it with
    `react_person(root, "look_at_hands", ...)`, or any reaction that holds the hands in front. The camera sits just in
    front of the face, so the person's own face never blocks the view; hide_head also hides the separate hair,
    eyebrow and eyelash meshes (put back with `pov_hands_off`). Call it every frame, after `react_person`; it sets the
    camera's position, rotation, lens and clip start and returns the camera. A hand held higher than the eyes, or
    close behind the lens, is out of frame: keep hands in front and below the eyes, about 0.3 to 0.6 m ahead.
    """
    import bpy
    from mathutils import Matrix, Vector

    rig = _rig(root)
    bpy.context.view_layer.update()
    pb = rig.pose.bones
    eyes = [rig.matrix_world @ pb[n].head for n in ("eye.L", "eye.R") if n in pb]
    if not eyes:
        raise LibraryError(f"{root.name!r} has no eye bones")
    eye = sum(eyes, Vector()) / len(eyes)
    r3 = root.matrix_world.to_3x3()
    fwd, up = (r3 @ Vector((0, -1, 0))).normalized(), (r3 @ Vector((0, 0, 1))).normalized()
    sc = root.matrix_world.to_scale().x * _rest_info(rig)["k"]
    a = math.radians(look_down_deg)
    d = fwd * math.cos(a) - up * math.sin(a)
    right = d.cross(up).normalized()
    cam.matrix_world = Matrix.Translation(eye + fwd * 0.075 * sc) @ Matrix(
        ((right.x, right.cross(d).x, -d.x), (right.y, right.cross(d).y, -d.y), (right.z, right.cross(d).z, -d.z))).to_4x4()
    cam.data.lens = lens
    cam.data.clip_start = 0.01
    if hide_head:
        for o in rig.children:
            if o.type == 'MESH' and _POV_HIDE.search(o.name.partition(".")[2]):
                o.hide_render = o.hide_viewport = True
                o["pov_hid"] = 1
    return cam


def pov_hands_off(root):
    """Undo `pov_hands`' hiding: the person's hair, eyebrows and eyelashes show again. Safe to call every frame."""
    for o in _rig(root).children:
        if o.get("pov_hid"):
            o.hide_render = o.hide_viewport = False
            del o["pov_hid"]
    return root


def parts(root):
    """Every mesh under a model root, by name: {name: object}."""
    out = {}
    stack = list(root.children)
    while stack:
        o = stack.pop()
        if o.type == 'MESH':
            out[o.name] = o
        stack.extend(o.children)
    return out


def used(scene):
    """Ids of library assets present in the scene (for the credits and the making-of)."""
    ids = {o["asset_id"] for o in scene.objects if "asset_id" in o}
    w = scene.world
    if w and w.use_nodes:
        for n in w.node_tree.nodes:
            if n.type == 'TEX_ENVIRONMENT' and n.image:
                stem = Path(n.image.filepath).stem
                ids.update(e["id"] for e in catalog() if e["kind"] == "hdri" and Path(e["file"]).stem == stem)
    return sorted(ids)
