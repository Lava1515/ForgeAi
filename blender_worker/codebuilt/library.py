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
    library.dress_person(person, top="red", bottom="black")   # once, after model: this video's clothes (OUTFIT_COLOURS)
    library.pov_hands(person, cam)       # camera at the person's eyes, looking down at their hands
    library.sit_person(person, seat_height=0.45, seat_front=0.0)   # every frame: on a seat the scene built
    library.idle_person(bystander, t)     # every frame: breathing, sway, a look around (bystanders are never statues)

`catalog()`, `find()` and `picker_text()` need no Blender. Author: claude-pro · claude-fable-5-2, 2026-11-19.
People are fully rigged (137 bones: spine, elbows, knees, fingers, jaw, eyelids, brows, mouth corners).
`pose_person` swings arms and legs only; `react_person` (REACTIONS, FACES, HANDS) gives a whole-body reaction with
a face and hands, and `pov_hands` / `pov_hands_off` give a first-person view of the person's own hands.
`sit_person` seats a person on a seat the scene built (seat height and front edge as arguments); `idle_person(root, t)`
adds breathing and a slow sway, called every frame. `react_person` keeps hands and elbows in front of the torso and
the neck, and a raised arm lifts its shoulder (2026-12-11, claude-max · claude-opus-5-5).
The six ForgeIf main characters (`person_max`, `person_maya`, `person_ruby`, `person_lena`, `person_dana`,
`person_adam`; 2026-12-08) have 29 bones and no face or finger bones: their faces are shape keys named after FACES,
which `react_person` sets, and their hands stay open. "smile" and "worried" exist on these six only.
They are the default "you" of a video; bystanders and crowds are the older people (the six are about 1M polygons each).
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
        for o in objs:                                     # a face made of shape keys (the ForgeIf six): see _face_keys
            if o.type == 'MESH' and o.data.shape_keys and any(k.name in FACES[1:] for k in o.data.shape_keys.key_blocks):
                o["face_keys"] = 1
            if o.type == 'MESH':                           # skin, cloth and hair are never metal (2026-12-12): the six's
                for slot in o.material_slots:              # scan texture drove Metallic up to 0.8 on skin and shirts
                    m = slot.material
                    for n in (m.node_tree.nodes if m and m.use_nodes else ()):
                        if n.type == 'BSDF_PRINCIPLED':
                            for link in list(n.inputs["Metallic"].links):
                                m.node_tree.links.remove(link)
                            n.inputs["Metallic"].default_value = 0.0
        pose_person(root)
        dress_person(root)
    return root


def _rig(root):
    for o in root.children:
        if o.type == 'ARMATURE':
            return o
    raise LibraryError(f"{root.name!r} is not a library person (no armature under the root)")


# ---- how a person looks (2026-12-01): the assets come with chalk-pale matte skin, a printed logo on most shirts, and all
# wear the same blue shirt and jeans. `dress_person` is called once by `model` (logo off, skin and eyes fixed) and may be
# called again to give this video's person its own clothes colours.
OUTFIT_COLOURS = {
    "blue": (0.10, 0.30, 0.60), "red": (0.62, 0.08, 0.07), "green": (0.10, 0.42, 0.20), "yellow": (0.85, 0.60, 0.08),
    "orange": (0.85, 0.32, 0.05), "white": (0.82, 0.82, 0.80), "black": (0.035, 0.035, 0.04), "grey": (0.30, 0.31, 0.33),
    "pink": (0.80, 0.30, 0.45), "purple": (0.36, 0.16, 0.55), "teal": (0.05, 0.45, 0.47), "brown": (0.33, 0.19, 0.10),
}
# Where the printed logo sits in each suit texture (u0, v0, u1, v1), measured on the images on 2026-12-01.
_LOGO_BOX = {"female_casualsuit01": (0.68, 0.66, 0.91, 0.88), "female_casualsuit02": (0.68, 0.66, 0.91, 0.88),
             "male_casualsuit02": (0.46, 0.73, 0.66, 0.93), "male_casualsuit04": (0.46, 0.73, 0.66, 0.93)}
_SKIN_SLOTS = ("body", "nipple", "lips", "fingernails", "toenails", "ears", "genitals")


def _colour(value, what):
    if value is None:
        return None
    if isinstance(value, str):
        if value not in OUTFIT_COLOURS:
            raise LibraryError(f"unknown {what} colour {value!r}; one of {sorted(OUTFIT_COLOURS)} or an (r, g, b)")
        return OUTFIT_COLOURS[value]
    r, g, b = (float(x) for x in value)
    return (r, g, b)


def _linear(c):
    return tuple(max(0.0, float(x)) ** 2.2 for x in c)


def _fine_bump(nt, bsdf, scale, strength, distance=0.002):
    """Fine procedural relief (cloth weave, skin pores) added on top of whatever already drives the normal."""
    if nt.nodes.get("person_fine_bump"):
        return
    coord = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = scale; noise.inputs["Detail"].default_value = 6.0
    nt.links.new(coord.outputs["Object"], noise.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump"); bump.name = "person_fine_bump"
    bump.inputs["Strength"].default_value = strength; bump.inputs["Distance"].default_value = distance
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    old = bsdf.inputs["Normal"].links
    if old:
        nt.links.new(old[0].from_socket, bump.inputs["Normal"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def _split_shirt(o, slot, tex, suit):
    """Give the shirt faces of a suit mesh their own material slot and return that material (made once).

    A face is shirt when the texture under its middle is the shirt's saturated blue, an orange stripe, or inside the
    printed logo: read from the image itself, so no hand-made mask can drift from the mesh."""
    import numpy as np
    mesh = o.data
    done = next((m for m in mesh.materials if m and m.get("person_top")), None)
    if done:
        return done
    img = tex.image
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
    uv = mesh.uv_layers.active.data
    box = _LOGO_BOX[suit]
    top = mesh.materials[slot].copy(); top["person_top"] = True
    mesh.materials.append(top); top_slot = len(mesh.materials) - 1
    # Faces are grouped into the pieces the cloth was cut from (UV islands), and a whole piece is shirt or not: a single
    # face of saturated denim must not turn a patch of the trousers into shirt.
    parent = {}

    def find(k):
        while parent.setdefault(k, k) != k:
            parent[k] = parent[parent[k]]; k = parent[k]
        return k

    faces = [poly for poly in mesh.polygons if poly.material_index == slot]
    like = {}
    for poly in faces:
        keys = [(mesh.loops[i].vertex_index, round(uv[i].uv[0], 4), round(uv[i].uv[1], 4)) for i in poly.loop_indices]
        for k in keys[1:]:
            parent[find(k)] = find(keys[0])
        u = sum(k[1] for k in keys) / len(keys); v = sum(k[2] for k in keys) / len(keys)
        r, g, b = (float(x) for x in px[min(h - 1, max(0, int(v * h))), min(w - 1, max(0, int(u * w))), :3])
        hi, lo = max(r, g, b), min(r, g, b)
        sat = (hi - lo) / hi if hi > 1e-6 else 0.0
        like[poly.index] = (keys[0], (b == hi and sat > 0.58) or (r == hi and sat > 0.5 and g > b and hi > 0.5)
                            or (box[0] < u < box[2] and box[1] < v < box[3]))
    votes = {}
    for key, yes in like.values():
        n = votes.setdefault(find(key), [0, 0]); n[0] += 1; n[1] += yes
    for poly in faces:
        n = votes[find(like[poly.index][0])]
        if n[1] * 2 > n[0]:
            poly.material_index = top_slot
    nt = top.node_tree
    t = next(n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image == img)
    rgb = nt.nodes.new("ShaderNodeRGB"); rgb.name = "person_top_colour"
    rgb.outputs[0].default_value = (*_linear(OUTFIT_COLOURS["blue"]), 1.0)
    for link in list(t.outputs[0].links):
        nt.links.new(rgb.outputs[0], link.to_socket)
    for link in list(t.outputs[1].links):      # the shirt is solid: no texture alpha
        nt.links.remove(link)
    # a plain colour alone reads as plastic: knitted cotton is matte, a little uneven in colour, with a fine weave
    b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if b:
        b.inputs["Roughness"].default_value = 0.88
        b.inputs["Sheen Weight"].default_value = 0.35; b.inputs["Sheen Roughness"].default_value = 0.5
        coord = nt.nodes.new("ShaderNodeTexCoord")
        mottle = nt.nodes.new("ShaderNodeTexNoise"); mottle.inputs["Scale"].default_value = 40.0; mottle.inputs["Detail"].default_value = 8.0
        nt.links.new(coord.outputs["Object"], mottle.inputs["Vector"])
        shade = nt.nodes.new("ShaderNodeMapRange"); shade.inputs[3].default_value = 0.82; shade.inputs[4].default_value = 1.08
        nt.links.new(mottle.outputs["Fac"], shade.inputs[0])
        mul = nt.nodes.new("ShaderNodeVectorMath"); mul.operation = "SCALE"
        nt.links.new(rgb.outputs[0], mul.inputs[0]); nt.links.new(shade.outputs[0], mul.inputs["Scale"])
        for link in list(rgb.outputs[0].links):
            if link.to_node != mul:
                nt.links.new(mul.outputs[0], link.to_socket)
        _fine_bump(nt, b, 2600.0, 0.35)
    return top


def _trouser_nodes(mat, tex):
    """Trousers keep their cloth: a tint, and the pure white blotches painted at the hems are filled with denim."""
    nt = mat.node_tree
    tint = nt.nodes.get("person_bottom_tint")
    if tint:
        return tint
    sep = nt.nodes.new("ShaderNodeSeparateColor"); sep.mode = "HSV"; nt.links.new(tex.outputs[0], sep.inputs[0])
    bright = nt.nodes.new("ShaderNodeMapRange"); bright.interpolation_type = "SMOOTHSTEP"
    nt.links.new(sep.outputs[2], bright.inputs[0]); bright.inputs[1].default_value = 0.55; bright.inputs[2].default_value = 0.75
    pale = nt.nodes.new("ShaderNodeMath"); pale.operation = "LESS_THAN"; nt.links.new(sep.outputs[1], pale.inputs[0]); pale.inputs[1].default_value = 0.3
    both = nt.nodes.new("ShaderNodeMath"); both.operation = "MULTIPLY"; nt.links.new(bright.outputs[0], both.inputs[0]); nt.links.new(pale.outputs[0], both.inputs[1])
    fill = nt.nodes.new("ShaderNodeMix"); fill.data_type = "RGBA"
    nt.links.new(both.outputs[0], fill.inputs[0]); nt.links.new(tex.outputs[0], fill.inputs[6]); fill.inputs[7].default_value = (0.075, 0.16, 0.26, 1.0)
    tint = nt.nodes.new("ShaderNodeMix"); tint.name = "person_bottom_tint"; tint.data_type = "RGBA"; tint.blend_type = "MULTIPLY"
    tint.inputs[0].default_value = 1.0; tint.inputs[7].default_value = (1.0, 1.0, 1.0, 1.0)
    for link in list(tex.outputs[0].links):
        if link.to_node not in (sep, fill):
            nt.links.new(tint.outputs[2], link.to_socket)
    for link in list(tex.outputs[1].links):    # frayed hems are cut out with alpha and showed the pale inside of the leg
        nt.links.remove(link)
    nt.links.new(fill.outputs[2], tint.inputs[6])
    return tint


def dress_person(root, top=None, bottom=None):
    """Give a library person plain clothes of your own colours, and skin and eyes that take the light.

    `model` already calls this once, so every person has no printed logo, warm skin with a little subsurface glow and
    glossy eyes. Call it again right after `model` to choose the clothes: `top` and `bottom` are a name from
    OUTFIT_COLOURS ("red", "white", "black", ...) or an (r, g, b) as you would pick it on screen; None keeps what is
    set. The four casual suits take both; `female_elegantsuit01` and `male_casualsuit01` have no plain shirt and are
    left as they are. `bottom` tints the blue denim, so dark and warm colours work and light ones do not. Use a
    different top than the last few videos, so "you" is not the same blue shirt every time. Call it once, not per frame.
    """
    top, bottom = _colour(top, "top"), _colour(bottom, "bottom")
    for o in parts(root).values():
        for slot, mat in enumerate(list(o.data.materials)):
            if mat is None or not mat.use_nodes or mat.get("person_top"):
                continue
            nt = mat.node_tree
            bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image and "diffuse" in n.image.name), None) \
                or next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image and n.outputs[0].links), None)
            if bsdf is None:
                continue
            image = tex.image.name if tex else ""
            suit = next((k for k in _LOGO_BOX if image.startswith(k)), None)
            if suit:
                shirt = _split_shirt(o, slot, tex, suit)
                tint = _trouser_nodes(mat, tex)
                if top:
                    shirt.node_tree.nodes["person_top_colour"].outputs[0].default_value = (*_linear(top), 1.0)
                if bottom:
                    # a multiply over blue denim: lift the tint so the chosen colour stays readable
                    tint.inputs[7].default_value = (*(min(1.0, c * 3.0 + 0.05) for c in _linear(bottom)), 1.0)
            elif any(f"_body.{k}" in mat.name for k in _SKIN_SLOTS):
                if not mat.get("person_skin"):
                    mat["person_skin"] = True
                    bsdf.inputs["Roughness"].default_value = 0.46
                    bsdf.inputs["Subsurface Weight"].default_value = 0.22
                    bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.35, 0.18)
                    bsdf.inputs["Subsurface Scale"].default_value = 0.012 * max(root.scale.z, 1e-6) * 1.6
                    if tex:   # warm the pale texture a little: under AgX it otherwise reads as chalk
                        warm = nt.nodes.new("ShaderNodeMix"); warm.data_type = "RGBA"; warm.blend_type = "MULTIPLY"; warm.inputs[0].default_value = 1.0
                        # the light-skinned textures are almost white; the darker ones only need a touch
                        warm.inputs[7].default_value = (0.80, 0.58, 0.47, 1.0) if "lightskinned" in image else (0.92, 0.80, 0.72, 1.0)
                        for link in list(tex.outputs[0].links):
                            nt.links.new(warm.outputs[2], link.to_socket)
                        nt.links.new(tex.outputs[0], warm.inputs[6])
                    if mat.name.endswith("_body.body") or "_body.body." in mat.name:
                        _fine_bump(nt, bsdf, 5200.0, 0.22, 0.001)   # pores, so a close-up is not a smooth doll
            elif "_eye" in image:
                # wet, but not a mirror: a strong coat made brown eyes glow red under the key light
                bsdf.inputs["Roughness"].default_value = 0.22
                bsdf.inputs["Coat Weight"].default_value = 0.35; bsdf.inputs["Coat Roughness"].default_value = 0.08
                if not mat.get("person_eye") and tex:
                    mat["person_eye"] = True
                    dim = nt.nodes.new("ShaderNodeMix"); dim.data_type = "RGBA"; dim.blend_type = "MULTIPLY"; dim.inputs[0].default_value = 1.0
                    dim.inputs[7].default_value = (0.62, 0.62, 0.66, 1.0)
                    for link in list(tex.outputs[0].links):
                        nt.links.new(dim.outputs[2], link.to_socket)
                    nt.links.new(tex.outputs[0], dim.inputs[6])
    return root


def pose_person(root, arms_down=1.0, arms=(0.0, 0.0), legs=(0.0, 0.0), head_yaw=0.0):
    """Pose a library person; a pure function of its arguments, so call it every frame with values computed from t.

    The person faces -Y. arms_down: 0 is the authored pose with the arms held out, 1 (default, set by
    `model`) lets them hang by the sides. arms=(left, right) and legs=(left, right) swing forward (+) or back (-) in
    radians; a walk is legs=(0.5*sin(t*8), -0.5*sin(t*8)) with arms=(-0.4*sin(t*8), 0.4*sin(t*8)). head_yaw turns
    the head, + to the person's left. Move, turn and scale the person with the root.
    Only swings the limbs; for a body that reacts (elbows, knees, spine, face, hands) use `react_person`.
    """
    from mathutils import Matrix

    rig = _rig(root)
    _seat_press(root, None)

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
             "look_at_hands", "clutch_chest", "clutch_head", "shiver", "facepalm", "hand_to_mouth", "think", "shrug")
FACES = ("neutral", "gasp", "wince", "scream", "eyes_shut", "smile", "worried")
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
    "reach": dict(hand_R=(0.12, 1.0, 0.62), pole_R=(0.4, 0.0, -0.9), hand_L=(0.3, -0.45, -0.7), pole_L=(0.3, -0.9, -0.2),
                  roll_R=0.0, root=(0.0, 0.1, -0.03), lean=(0.28, 0.0, 0.25), head=(-0.2, -0.1, 0.0),
                  foot_L=(0.0, -0.15, 0.0), foot_R=(0.0, 0.25, 0.0), hands="spread"),
    "crouch": dict(_arms(((0.2, 0.55, -0.55), (0.7, 0.2, -0.3))), root=(0.0, -0.1, -0.34), lean=(0.5, 0.0, 0.0),
                   head=(-0.35, 0.0, 0.0), foot_L=(0.05, 0.0, 0.0), foot_R=(-0.05, 0.0, 0.0), knee=(0.2, 1.0, 0.0),
                   hands="relaxed"),
    "brace": dict(hand_L=(0.4, 0.7, -0.15), pole_L=(0.8, -0.3, -0.5), hand_R=(0.3, 0.6, -0.3), pole_R=(0.8, -0.3, -0.5),
                  root=(0.0, 0.03, -0.14), lean=(0.12, -0.22, 0.12),
                  head=(0.0, 0.0, -0.1), foot_L=(0.2, 0.05, 0.0), foot_R=(-0.2, -0.05, 0.0), knee=(0.4, 1.0, 0.0),
                  hands="spread"),
    "stagger": dict(hand_L=(0.5, 0.55, 0.2), pole_L=(0.8, -0.2, -0.6), hand_R=(-0.1, 0.62, -0.2), pole_R=(0.7, 0.0, -0.8),
                    roll_R=0.0, root=(0.0, -0.1, -0.08), lean=(-0.2, 0.2, 0.28), head=(-0.1, -0.25, -0.2),
                    foot_L=(0.06, 0.12, 0.0), foot_R=(0.0, -0.32, 0.06), hands="spread"),
    "fall_back": dict(_arms(((0.75, 0.35, 0.7), (0.6, 0.2, -0.5)), ((0.7, 0.45, 0.55), (0.6, 0.2, -0.5))),
                      root=(0.0, -0.1, -0.12), lean=(-0.55, 0.0, 0.0), head=(-0.3, 0.0, 0.1),
                      foot_L=(0.1, 0.4, 0.28), foot_R=(-0.05, 0.12, 0.08), knee=(0.2, 1.0, 0.0), hands="spread"),
    "look_at_hands": dict(_arms(((-0.1, 0.8, -0.28), (0.3, -0.2, -1.0))), roll_L=1.45, roll_R=1.45, root=(0.0, 0.0, -0.02),
                          lean=(0.12, 0.0, 0.0), head=(0.5, 0.0, 0.0), hands="relaxed"),
    "clutch_chest": dict(hand_L=(-0.22, 0.2, -0.1), pole_L=(0.9, -0.2, -0.5), hand_R=(-0.18, 0.24, -0.02),
                         pole_R=(0.9, -0.2, -0.4), root=(0.0, 0.0, -0.05), lean=(0.22, 0.0, 0.0), head=(0.2, 0.0, 0.0),
                         shrug=0.12, hands="fist"),
    # despair: one hand at the temple, the other higher on the side of the head, elbows forward, head bowed and tilted
    # (2026-12-11: both hands flat on top of the crown, elbows by the ears, read stiff and slid behind the head)
    "clutch_head": dict(hand_L=(-0.12, 0.3, 0.3), pole_L=(0.7, 0.7, -0.4), hand_R=(-0.2, 0.26, 0.42), pole_R=(0.6, 0.8, -0.2),
                        root=(0.0, 0.0, -0.05), lean=(0.22, 0.06, 0.1), head=(0.32, 0.1, 0.12), shrug=0.08, hands="claw"),
    # embarrassed or "oh no": one hand over the eyes, the other arm loose
    "facepalm": dict(hand_R=(-0.3, 0.42, 0.3), pole_R=(0.3, 0.3, -1.0), roll_R=0.4, hand_L=(0.12, 0.1, -0.9),
                     pole_L=(0.4, -0.6, -0.2), root=(0.0, 0.0, -0.03), lean=(0.2, 0.0, 0.0), head=(0.32, 0.0, -0.08),
                     hands="relaxed"),
    # shock or realising: fingers to the mouth, the other hand at the chest
    "hand_to_mouth": dict(hand_R=(-0.27, 0.44, 0.06), pole_R=(0.3, 0.3, -1.0), roll_R=0.3, hand_L=(-0.1, 0.36, -0.3),
                          pole_L=(0.6, -0.1, -0.8), root=(0.0, -0.03, -0.02), lean=(-0.05, 0.0, 0.0), head=(-0.08, 0.0, 0.05),
                          shrug=0.1, hands="relaxed"),
    # wondering: hand at the chin, the other arm across the waist under that elbow
    "think": dict(hand_R=(-0.25, 0.44, -0.1), pole_R=(0.2, 0.2, -1.0), roll_R=0.5, hand_L=(-0.28, 0.36, -0.5),
                  pole_L=(0.6, -0.2, -0.8), lean=(0.05, 0.0, 0.0), head=(0.08, -0.15, 0.1), hands="relaxed"),
    # "who knows": forearms out, palms up, shoulders up
    "shrug": dict(_arms(((0.3, 0.5, -0.5), (0.6, -0.4, -0.6))), roll_L=1.3, roll_R=1.3, shrug=0.35,
                  head=(0.0, 0.0, 0.15), hands="spread"),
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


def _share(weights, has):
    """A motion shared over a chain of bones: the bones this rig has take all of it (the ForgeIf six have fewer)."""
    got = {n: w for n, w in weights.items() if has(n)}
    total = sum(got.values())
    return {n: w / total for n, w in got.items()}


def _rig_pose(rig, spec, hands_a, hands_b, hand_w, face, face_amount, head_yaw, abs_hands=None):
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

    mid = rest["neck01"].translation if has("neck01") else Vector((0.0, 0.0, 1.4 * k))

    def keep_in_front(n, C, P, sd):
        """2026-12-11: a hand target or an elbow never goes behind the torso or the neck. P (armature space) is taken into
        the torso's own rest frame (lean and shrug undone), pushed forward to the body's front if it lies in front of or
        behind the body's width, and brought back."""
        D3 = C.to_3x3() @ rest[n].to_3x3().inverted()
        Sc, Sr = C.translation, rest[n].translation
        p = D3.inverted() @ (P - Sc) + Sr
        dx, h = abs(p.x - mid.x), (p.z - Sr.z) / k
        inside = max(0.0, min(1.0, (0.24 * k - dx) / (0.07 * k)))      # 1 in front of the chest and head, 0 beside them
        zone = 0.14 if h < 0.0 else 0.14 - 0.06 * min(1.0, h / 0.08)   # chest front, then face and neck
        if h > 0.33:
            zone += (-0.02 - zone) * min(1.0, (h - 0.33) / 0.12)        # above the head
        f_min = (-0.12 + (zone + 0.12) * inside) * k
        if mid.y - p.y < f_min:
            p.y = mid.y - f_min
        return Sc + D3 @ (p - Sr)

    arm = {sd: (rest["lowerarm01." + sd].translation - rest["upperarm01." + sd].translation).length +
           (rest["wrist." + sd].translation - rest["lowerarm01." + sd].translation).length
           for sd in "LR" if has("upperarm01." + sd) and has("lowerarm01." + sd) and has("wrist." + sd)}
    lean = spec["lean"]
    sp_w = _share({"spine05": 0.15, "spine04": 0.2, "spine03": 0.25, "spine02": 0.25, "spine01": 0.15}, has)
    hd_w = _share({"neck01": 0.2, "neck02": 0.2, "neck03": 0.2, "head": 0.4}, has)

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
            # a raised hand lifts its shoulder too, as a real shoulder blade turns (2026-12-11: less stretch at the armpit)
            lift = spec["shrug"] + 0.2 * max(0.0, min(1.0, (spec["hand_" + n[-1]][2] + 0.1) / 0.8))
            add(delta_op(cur(), R('Y', -lift if n.endswith("L") else lift)))
        for sd in "LR":
            if n == "upperarm01." + sd and sd in arm:
                S = cur().translation
                s, f, u = spec["hand_" + sd]
                if abs_hands and sd in abs_hands:          # (sit_person) on the person's own thigh: never behind the body,
                    T = Vector(abs_hands[sd])               # and the chest's front plane is too far out at the lap
                else:
                    T = keep_in_front(n, cur(), S + side_vec(sd, (s, f, u)) * arm[sd], sd)
                l1 = (rest["lowerarm01." + sd].translation - rest[n].translation).length
                l2 = arm[sd] - l1
                pole = side_vec(sd, spec["pole_" + sd])
                E, Tc = _solve_ik(S, T, l1, l2, pole)
                # an elbow behind the body is bent forward by how far behind it is: the pole is blended, never swapped,
                # so a reaction that blends into it moves the elbow smoothly; the solved elbow is checked once more
                w = 0.0
                for _ in range(2):
                    w = min(1.0, w + (keep_in_front(n, cur(), E, sd) - E).length / (0.06 * k))
                    if w <= 0.0:
                        break
                    E, Tc = _solve_ik(S, T, l1, l2, pole.normalized().lerp(side_vec(sd, (0.5, 1.0, -0.4)).normalized(), w))
                st["T" + sd] = Tc
                add(aim(cur(), n, "lowerarm01." + sd, E - S))
            if n == "lowerarm01." + sd and "T" + sd in st:
                add(aim(cur(), n, "wrist." + sd, st["T" + sd] - cur().translation))
            if n == "wrist." + sd and abs_hands and "frame" + sd in abs_hands:
                # (sit_person) the hand turned so its own length axis yl and palm normal nl (wrist frame) lie along yt, nt
                yl, nl, yt, nt = abs_hands["frame" + sd]
                Bl = Matrix((yl, nl, yl.cross(nl))).transposed()
                Bt = Matrix((yt, nt, yt.cross(nt))).transposed()
                add((cur().to_3x3().inverted() @ Bt @ Bl.inverted()).to_4x4())
            elif n in ("lowerarm02." + sd, "wrist." + sd):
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


def _face_keys(root, face, amount):
    """People whose face is shape keys named after FACES (the ForgeIf six): show `face`, put the others back to 0.
    Only the person's own meshes that `model` marked are touched, never a prop that was parented to the person."""
    for o in parts(root).values():
        if o.get("face_keys") and o.data.shape_keys:
            for kb in o.data.shape_keys.key_blocks:
                if kb.name in FACES[1:]:                      # "neutral" is no key: it is all the others at 0
                    kb.value = max(0.0, min(1.0, amount)) if kb.name == face else 0.0


def react_person(root, pose, amount=1.0, to=None, blend=0.0, face=None, face_amount=1.0, hands=None, head_yaw=0.0):
    """Give a library person a named reaction: body, face and hands. A pure function of its arguments.

    Call it every frame with values computed from t; any frame renders alone. It sets every bone it drives, so a bone
    a previous call moved returns to rest. Do not mix it with `pose_person` on the same person.

    pose: one of REACTIONS ("stand" is the relaxed stand with the arms hanging; the arms-out rest pose never shows).
    amount: 0 is "stand", 1 the full reaction, above 1 exaggerates. to / blend: a second reaction and how far (0..1)
    to move from `pose` to `to`, to animate into a reaction: blend = ease((t - t0) / 0.25) on the event word.
    face: one of FACES (default: the face is left neutral); face_amount scales it (0 to 1 on the ForgeIf six, whose
    faces are shape keys; "smile" and "worried" show on those six only, the older people stay neutral for them).
    On the six: one face at a time, never two mixed; hold it at 0.5 or more (its paint comes on between 0.25 and 0.45)
    and go from 0 to 1 within 2 to 3 frames; only shut eyes may go on top (set the head mesh's `eyes_shut` shape key
    to 1 after this call, which resets every face key).
    hands: one of HANDS (default: the reaction's own, a fist for flinch or grab; the six have no finger bones, their
    hands stay open). head_yaw turns the head, + to the person's left.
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
    _seat_press(root, None)
    _rig_pose(rig, spec, h1, h2, w, _FACE.get(face, {}), face_amount, head_yaw)
    _face_keys(root, face, face_amount)
    return root


def _seat_sizes(root, rig, c):
    """How far the person's own body reaches behind the hip joint (the buttocks), and behind the thigh and shin bones,
    measured once on the rest mesh: seated, the back of the body is what lies on the seat. Body meshes only (no
    hair, no head mesh). Returns (butt, thigh, shin) in armature units."""
    import numpy as np

    if "seat" in c:
        return c["seat"]
    rest, k = c["rest"], c["k"]
    to_arm = rig.matrix_world.inverted()
    P = []
    for o in parts(root).values():
        if o.get("face_keys") or _POV_HIDE.search(o.name.partition(".")[2]) or o.name.endswith(".head"):
            continue
        a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get("co", a)
        M = np.array(to_arm @ o.matrix_world)
        P.append(a.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3])
    P = np.concatenate(P) if P else np.zeros((0, 3))
    out = []
    H = [np.array(rest["upperleg01." + sd].translation) for sd in "LR"]
    K = [np.array(rest["lowerleg01." + sd].translation) for sd in "LR"]
    A = [np.array(rest["foot." + sd].translation) for sd in "LR"]
    mid = (H[0] + H[1]) / 2
    m = (np.abs(P[:, 0] - mid[0]) < 0.18 * k) & (P[:, 2] > mid[2] - 0.15 * k) & (P[:, 2] < mid[2] + 0.05 * k)
    out.append(float(P[m, 1].max() - mid[1]) if m.any() else 0.095 * k)
    for J0, J1, dflt in ((H, K, 0.065), (K, A, 0.05)):
        back = []
        for j0, j1 in zip(J0, J1):
            q = (j0 + j1) / 2
            m = (np.abs(P[:, 2] - q[2]) < 0.03 * k) & (np.abs(P[:, 0] - q[0]) < 0.1 * k)
            if m.any():
                back.append(float(P[m, 1].max() - q[1]))
        out.append(max(back) if back else dflt * k)
    c["seat"] = tuple(max(v, 0.03 * k) for v in out)
    return c["seat"]


_PRESS = "forge_seat_press"


def _press_group():
    """Geometry nodes: every point under the seat's top (by at most Depth) and behind its front face is moved straight up
    onto the top. Inputs in the mesh's own space: Edge (a point of the front edge), Up, Back (into the seat), Depth."""
    import bpy

    ng = bpy.data.node_groups.get(_PRESS)
    if ng:
        return ng
    ng = bpy.data.node_groups.new(_PRESS, 'GeometryNodeTree')
    for nm, kind, io in (("Geometry", "Geometry", 'INPUT'), ("Geometry", "Geometry", 'OUTPUT'), ("Edge", "Vector", 'INPUT'),
                         ("Up", "Vector", 'INPUT'), ("Back", "Vector", 'INPUT'), ("Depth", "Float", 'INPUT')):
        ng.interface.new_socket(nm, in_out=io, socket_type="NodeSocket" + kind)
    N, L = ng.nodes, ng.links
    gi, go, pos = N.new('NodeGroupInput'), N.new('NodeGroupOutput'), N.new('GeometryNodeInputPosition')

    def node(kind, op, *ins):
        n = N.new(kind)
        n.operation = op
        for i, x in enumerate(ins):
            if isinstance(x, float):
                n.inputs[i].default_value = x
            else:
                L.new(x, n.inputs[i])
        return n.outputs[0] if kind == 'ShaderNodeMath' or op != 'DOT_PRODUCT' else n.outputs["Value"]

    rel = node('ShaderNodeVectorMath', 'SUBTRACT', pos.outputs[0], gi.outputs["Edge"])
    up = node('ShaderNodeVectorMath', 'DOT_PRODUCT', rel, gi.outputs["Up"])
    back = node('ShaderNodeVectorMath', 'DOT_PRODUCT', rel, gi.outputs["Back"])
    sel = node('ShaderNodeMath', 'MULTIPLY', node('ShaderNodeMath', 'LESS_THAN', up, 0.0),
               node('ShaderNodeMath', 'MULTIPLY', node('ShaderNodeMath', 'GREATER_THAN', back, 0.0),
                    node('ShaderNodeMath', 'GREATER_THAN', up, node('ShaderNodeMath', 'MULTIPLY', gi.outputs["Depth"], -1.0))))
    lift = N.new('ShaderNodeVectorMath')
    lift.operation = 'SCALE'
    L.new(gi.outputs["Up"], lift.inputs[0])
    L.new(node('ShaderNodeMath', 'MULTIPLY', up, -1.0), lift.inputs["Scale"])
    sp = N.new('GeometryNodeSetPosition')
    L.new(gi.outputs["Geometry"], sp.inputs["Geometry"])
    L.new(sel, sp.inputs["Selection"])
    L.new(lift.outputs[0], sp.inputs["Offset"])
    L.new(sp.outputs[0], go.inputs[0])
    return ng


def _seat_press(root, seat):
    """The seat press on a person's own meshes (after their armature): seat = (front edge point, up, back, depth) in
    world space, or None to switch it off (react_person and pose_person do; it is only added by sit_person)."""
    import bpy

    for o in _rig(root).children:
        if o.type != 'MESH':
            continue
        md = o.modifiers.get("seat_press")
        if seat is None:
            if md and (md.show_viewport or md.show_render):   # both, always (render-only on still deformed)
                md.show_viewport = md.show_render = False
            continue
        if md is None:
            md = o.modifiers.new("seat_press", 'NODES')
            md.node_group = _press_group()
        Mi = o.matrix_world.inverted()
        ids = {it.name: it.identifier for it in md.node_group.interface.items_tree
               if it.item_type == 'SOCKET' and it.in_out == 'INPUT'}
        edge, up, back, depth = seat
        ins = md.properties.inputs                          # Blender 5: no more md[identifier]
        getattr(ins, ids["Edge"]).value = tuple(Mi @ edge)
        getattr(ins, ids["Up"]).value = tuple((Mi.to_3x3() @ up).normalized())
        getattr(ins, ids["Back"]).value = tuple((Mi.to_3x3() @ back).normalized())
        getattr(ins, ids["Depth"]).value = depth / o.matrix_world.to_3x3().col[2].length
        md.show_viewport = md.show_render = True
        o.update_tag()


def sit_person(root, seat_height, seat_front=0.0, lean=0.08, face=None, face_amount=1.0, head_yaw=0.0):
    """Sit a library person on a seat you built: hips on the seat's top, knees past its front edge, feet on the floor.

    A pure function of its arguments, like `react_person` (call it every frame instead of react_person while seated;
    it sets every bone). Put the root on the floor where the person sits, turned so the person faces away from the
    seat (the person faces -Y). seat_height: the seat's top above that floor, in scene units (the same units as the
    seat you made, whatever the person's height). seat_front: how far the seat's front edge lies in front of the root,
    along the way the person faces, in scene units (0: the root is under the front edge; negative: behind it). The
    thighs rest on the seat, the shins come down in front of the edge, the palms lie flat on the thighs. The legs are
    solved and checked against the seat (a box behind the front edge, up to seat_height): the buttocks sit on its top,
    pressed flat on it (a "seat_press" modifier on the person's meshes, switched off again by react_person and
    pose_person), and the feet move forward until no shin is inside it. On a seat higher than the knee (a stool, a
    wall) the thighs stay level and the feet hang; on a low one the hips stay on it and the knees come up. A held shot
    gives the same picture on every frame, checked on every call; a seated person holds still (idle_person's motion is
    set to rest; do not call idle_person after sit_person). The person's "sit_check" property tells what was measured. Checked on
    0.25 and 0.45 m for the ForgeIf six and 0.7 m for Max. face, face_amount, head_yaw as in `react_person`. lean:
    forward lean of the back in radians. (2026-12-11: legs went through benches and seats made up by a builder; 2026-12-12: people
    floated over low seats, hands cupped over the lap; the palm frame comes from the palm alone and the stance is
    narrower, which keeps the skin between the thighs from stretching.)
    """
    import bpy
    from mathutils import Vector

    rig = _rig(root)
    if face is not None and face not in FACES:
        raise LibraryError(f"unknown face {face!r}; use one of {list(FACES)}")
    bpy.context.view_layer.update()
    c = _rest_info(rig)
    rest, k = c["rest"], c["k"]
    need = [b + sd for b in ("upperleg01.", "lowerleg01.", "foot.") for sd in "LR"]
    if any(b not in rest for b in need):
        raise LibraryError(f"{root.name!r} has no leg bones to sit with")
    rw = root.matrix_world
    fwd = (rw.to_3x3() @ Vector((0.0, -1.0, 0.0))).normalized()
    up = Vector((0.0, 0.0, 1.0))
    to_arm = rig.matrix_world.inverted()
    floor = to_arm @ rw.translation
    edge = to_arm @ (rw.translation + fwd * seat_front + up * seat_height)
    H0 = (rest["upperleg01.L"].translation + rest["upperleg01.R"].translation) / 2
    l1 = (rest["lowerleg01.L"].translation - rest["upperleg01.L"].translation).length
    l2 = (rest["foot.L"].translation - rest["lowerleg01.L"].translation).length
    ank = rest["foot.L"].translation.z                      # the ankle's height over the sole
    butt, r_th, r_sh = _seat_sizes(root, rig, c)            # this body's buttocks, thigh and shin, measured at rest
    clear = edge.z + r_th + 0.005 * k                       # the thigh bone over the edge: the thigh's own thickness

    def plan(hz):
        """Hip, knee and ankle targets for hips at height hz. A usual seat: knee 7 cm past the edge with the shin
        upright and the foot flat, the hip a thigh's length behind (a low seat: knees up, feet forward, hips on it).
        A high seat (a stool, a wall, a bar): the hip half a thigh behind the edge, the thigh just over the edge, the
        shin hanging straight down; the feet reach the floor only if the shin is long enough."""
        ky, kz = edge.y - max(0.07 * k, r_th + 0.02 * k), floor.z + ank + l2
        dz = max(-0.95 * l1, min(0.95 * l1, hz - kz))
        hy = ky + (l1 * l1 - dz * dz) ** 0.5
        t = (hy - edge.y) / max(hy - ky, 1e-6)
        if hz - kz <= 0.95 * l1 and hz + (kz - hz) * t >= clear:   # the thigh reaches the knee and clears the edge
            return False, hy, ky, kz, ky - 0.03 * k, floor.z + ank
        d = 0.5 * l1
        th = math.atan2(max(hz - clear, 0.0), d + r_th)     # still over the seat a thigh's thickness past the edge
        hy = edge.y + d
        ky, kz = hy - l1 * math.cos(th), hz - l1 * math.sin(th)
        drop = kz - (floor.z + ank)                         # knee over the ankle's floor height
        if drop >= l2:                                      # the shin hangs straight, the foot off the floor
            return True, hy, ky, kz, ky - 0.02 * k, kz - l2
        return True, hy, ky, kz, ky - (l2 * l2 - drop * drop) ** 0.5, floor.z + ank   # foot planted a shin ahead

    spec = dict(_STAND)
    spec.update(knee=(0.0, 1.0, 0.5), lean=(lean, 0.0, 0.0), roll_L=-1.3, roll_R=-1.3, hands="relaxed")   # palms down

    def solve(hz, ahead, hands=None):
        high, hy, ky, kz, ay, az = plan(hz)
        ay -= ahead
        spec.update(root=(0.0, -(hy - H0.y) / k, (hz - H0.z) / k),
                    foot_L=(-0.03, -(ay - rest["foot.L"].translation.y) / k, (az - rest["foot.L"].translation.z) / k),
                    foot_R=(-0.03, -(ay - rest["foot.R"].translation.y) / k, (az - rest["foot.R"].translation.z) / k))
        return _rig_pose(rig, spec, "relaxed", "relaxed", 0.0, _FACE.get(face, {}), face_amount, head_yaw, abs_hands=hands)

    import numpy as np
    meshes = [o for o in parts(root).values()
              if not (o.get("face_keys") or _POV_HIDE.search(o.name.partition(".")[2]) or o.name.endswith(".head"))]
    if "hand" not in c:      # once per person: which points are legs and body (not arms), and each hand's own shape
        arm_re = re.compile(r"^(upperarm|lowerarm|wrist|finger|metacarpal|hand|clavicle)")
        c["not_arm"], pts = {}, {"L": [], "R": []}
        for o in meshes:
            arm_g = {g.index for g in o.vertex_groups if arm_re.match(g.name)}
            wg = {sd: (o.vertex_groups["wrist." + sd].index if "wrist." + sd in o.vertex_groups else -1) for sd in "LR"}
            n = len(o.data.vertices)
            w, wh = np.zeros(n), {sd: np.zeros(n) for sd in "LR"}
            for v in o.data.vertices:
                for g in v.groups:
                    if g.group in arm_g:
                        w[v.index] += g.weight
                    for sd in "LR":
                        if g.group == wg[sd]:
                            wh[sd][v.index] = g.weight
            c["not_arm"][o.name] = w < 0.3
            a = np.empty(n * 3); o.data.vertices.foreach_get("co", a)
            M = np.array(to_arm @ o.matrix_world)
            q = a.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
            for sd in "LR":
                pts[sd].append(q[wh[sd] > 0.5])
        c["hand"] = {}
        for sd in "LR":
            Q = np.concatenate(pts[sd]) if pts[sd] else np.zeros((0, 3))
            if len(Q) < 50:
                continue
            Wr = np.array(rest["wrist." + sd].inverted())
            Q = Q @ Wr[:3, :3].T + Wr[:3, 3]                  # the hand in its wrist bone's rest frame
            # 2026-12-12 (third Codex review: hands cupped, only the heel touched): the six have no finger bones and
            # their fingers are sculpted curled, so the frame comes from the palm alone (wrist to knuckles): its
            # thinnest axis across the hand's length (wrist to the hand's middle) is the palm's normal, turned to the
            # side the fingertips and thumb curl to (a back of the hand on the thigh is a cupped hand); "skin" is how
            # far the palm's skin lies from the palm's middle.
            L = Q.mean(0) / np.linalg.norm(Q.mean(0))
            pm = (Q @ L > 0.02 * k) & (Q @ L < 0.085 * k)
            Qp = Q[pm] if pm.sum() > 30 else Q
            ctr = Qp.mean(0)
            A = np.linalg.svd(np.eye(3) - np.outer(L, L))[0][:, :2]     # the plane across the hand's length
            e = np.linalg.eigh(np.cov(((Qp - ctr) @ A).T))[1][:, 0]
            nrm = A @ e
            if (Q[Q @ L > (Q @ L).max() - 0.03 * k].mean(0) - ctr) @ nrm < 0:
                nrm = -nrm
            y = L - nrm * (L @ nrm); y /= np.linalg.norm(y)
            c["hand"][sd] = (Vector(ctr), Vector(y), Vector(nrm), float(np.percentile((Qp - ctr) @ nrm, 95)))
    to_arm_m = np.array(to_arm)

    def body_points():
        """The posed legs and body (no arms, hair or head mesh) in armature space, from the evaluated mesh."""
        bpy.context.view_layer.update()
        dg, out = bpy.context.evaluated_depsgraph_get(), []
        for o in meshes:
            me = o.evaluated_get(dg).data
            q = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", q)
            M = to_arm_m @ np.array(o.matrix_world)
            q = q.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
            keep = c["not_arm"].get(o.name)
            out.append(q[keep] if keep is not None and len(keep) == len(q) else q)
        return np.concatenate(out) if out else np.zeros((0, 3))

    # 2026-12-12 (Codex review: Max and Ruby floated over a low seat; one held frame showed a leg in the seat, the next a
    # jump). A round body on a flat seat touches it in one point and reads as floating: the posed mesh is sunk SINK
    # under the seat's top and the seat press (_seat_press) lays every point up to PRESS under the top flat on it, as
    # flesh spreads on a seat. The legs are solved and the raw posed mesh measured: the hips go up or down until its
    # lowest point on the seat is SINK +- 0.2 cm under the top, and anything deeper than PRESS behind the front face
    # (calves, heels) moves the feet forward. Only a solve that passed is kept, with its pose; a later call (a held
    # shot) solves again and is used only if it gives the very same pose, else everything is solved and checked anew.
    SINK, PRESS, PALM = 0.012 * k, 0.03 * k, 0.62           # PALM: how far from hip to knee the palm lies
    lo, hi = -SINK - 0.002 * k, -SINK + 0.002 * k

    def seat_test(P):
        """(gap, front): the lowest point well behind the edge (buttocks, thighs) against the seat's top (< 0: under
        it), and how far anything deeper under the top than the press reaches behind the front face."""
        behind = (P[:, 1] > edge.y) & (P[:, 2] < edge.z + 0.3 * k)
        deep = behind & (P[:, 1] >= edge.y + 0.05 * k)
        gap = float(P[deep, 2].min() - edge.z) if deep.any() else 0.3 * k
        low = behind & (P[:, 2] < edge.z - PRESS)
        return gap, (float(P[low, 1].max() - edge.y) if low.any() else 0.0)

    def sig(pose):
        return np.array([list(map(list, m)) for m in pose.values()])

    for pb in rig.pose.bones:                               # seated, the person holds still: idle_person's helpers
        con = pb.constraints.get("idle")                    # go to rest (they would move the checked mesh)
        if con and con.target:
            con.target.rotation_euler = (0.0, 0.0, 0.0)
    _seat_press(root, None)                                 # the solve measures the raw mesh
    key = ("seat", round((edge.z - floor.z) / k, 3), round(lean, 4))
    hit = c.get(key)
    if hit:
        hz, ahead = edge.z + hit["off"], hit["ahead"]
        pose = solve(hz, ahead)
        if np.abs(sig(pose) - hit["sig"]).max() > 1e-6:      # not the checked pose: solve and check again
            del c[key]
            hit = None
    if not hit:
        hz, ahead, tested, ok = edge.z + butt - SINK, 0.0, [], False
        for _ in range(12):
            pose = solve(hz, ahead)
            gap, front = seat_test(body_points())
            tested.append((hz, ahead, gap, front))
            if not lo <= gap <= hi:
                hz += max(-0.15 * k, min(0.15 * k, -SINK - gap))
            elif front > 0.0:
                ahead += front + 0.01 * k
            else:
                ok = True
                break
        if not ok:                                          # the clear one nearest the sink, or one lifted clear
            # real contact: the raw lowest point on or under the top, within the press (an air gap, or the 0.3 k
            # "nothing found" value, is never a pass)
            clear_ones = [t for t in tested if t[3] <= 0.0 and -PRESS <= t[2] <= 0.0]
            if clear_ones:
                hz, ahead = min(clear_ones, key=lambda t: abs(t[2] + SINK))[:2]
            else:
                t = max(tested, key=lambda t: t[0])
                hz, ahead = t[0] + max(0.0, -PRESS - t[2]) + 0.02 * k, t[1] + max(0.0, t[3]) + 0.02 * k
            pose = solve(hz, ahead)
            gap, front = seat_test(body_points())
            ok = front <= 0.0 and -PRESS <= gap <= 0.0
        P = body_points()
        rise = {}                       # the thigh's top over the bone at the hand, square to the thigh, on the posed mesh
        for sd in "LR":
            H, K = pose["upperleg01." + sd].translation, pose["lowerleg01." + sd].translation
            yt = np.array(K - H); yt /= np.linalg.norm(yt)
            u = np.array((0.0, 0.0, 1.0)) - yt * yt[2]; u /= np.linalg.norm(u)
            d = P - np.array(H.lerp(K, PALM))
            m = (np.abs(d @ yt) < 0.01 * k) & (np.abs(d @ np.cross(yt, u)) < 0.025 * k) & (np.abs(d @ u) < 0.25 * k)
            h = np.sort(d[m] @ u)
            h = h[h > 0.0]                                  # outward from the bone to the first gap: the thigh's own
            cut = np.nonzero(np.diff(h) > 0.02 * k)[0]      # skin, not the belly or chest above a raised knee
            rise[sd] = float(h[: cut[0] + 1][-1] if len(cut) else h[-1]) if len(h) else max(r_th, 0.07 * k)
        hit = dict(off=hz - edge.z, ahead=ahead, rise=rise, sig=sig(pose), ok=ok, gap=gap, front=front)
    # Hands: each palm flat on top of its own thigh, PALM of the way to the knee, the fingers along the thigh
    # towards the knee (the hand's own palm normal and length axis, measured on the rest mesh). The wrist target is
    # corrected until the hand's middle lands there.
    tops, frames = {}, {}
    down = Vector((0.0, 0.0, -1.0))
    for sd in "LR":
        H, K = pose["upperleg01." + sd].translation, pose["lowerleg01." + sd].translation
        ctr, yl, nl, half = c["hand"].get(sd, (Vector((0.0, 0.09 * k, 0.0)), Vector((0, 1, 0)), Vector((0, 0, 1)), 0.015 * k))
        yt = (K - H).normalized()
        nt = (down - yt * down.dot(yt)).normalized()
        frames["frame" + sd] = (yl, nl, yt, nt)
        # the palm's skin 7 mm into the thigh's top: a resting hand presses into the soft thigh, and a flat palm on a
        # round thigh touches only along a line otherwise (the hand hides the overlap)
        tops[sd] = H.lerp(K, PALM) - nt * (hit["rise"][sd] + half - 0.007 * k)

    def palm(pz, sd):
        return pz["wrist." + sd] @ c["hand"].get(sd, (Vector((0.0, 0.09 * k, 0.0)),))[0]

    target, best = {sd: tops[sd].copy() for sd in "LR"}, (float("inf"), None)
    for _ in range(5):                                      # the best target is kept: an unreachable one never runs off
        pz = solve(hz, ahead, {**target, **frames})
        miss = {sd: tops[sd] - palm(pz, sd) for sd in "LR"}
        worst = max(m.length for m in miss.values())
        if worst < best[0]:
            best = (worst, dict(target))
        if worst < 0.005 * k:
            break
        for sd in "LR":
            target[sd] = target[sd] + miss[sd]
    pz = solve(hz, ahead, {**best[1], **frames})
    miss = {sd: (tops[sd] - palm(pz, sd)).length for sd in "LR"}
    s_w = (rig.matrix_world.to_3x3() @ Vector((0.0, 0.0, 1.0))).length
    _seat_press(root, (rw.translation + fwd * seat_front + up * seat_height, up, -fwd, PRESS * s_w))
    _face_keys(root, face, face_amount)
    # Checked on every call, on the final pressed mesh: nothing in the seat. A kept solve is used only if its body
    # (legs, body, buttocks) evaluates to the very same points as when it was checked; else all is solved anew.
    bpy.context.view_layer.update()
    dg, n_in, ev = bpy.context.evaluated_depsgraph_get(), 0, []
    for o in rig.children:
        if o.type == 'MESH':
            me = o.evaluated_get(dg).data
            q = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", q)
            M = to_arm_m @ np.array(o.matrix_world)
            q = q.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
            n_in += int(((q[:, 1] > edge.y + 0.001 * k) & (q[:, 2] < edge.z - 0.001 * k)).sum())
            if o in meshes:
                ev.append(q.astype(np.float32))
    ev = np.concatenate(ev) if ev else np.zeros((0, 3), np.float32)
    if "ev" in hit:
        if ev.shape != hit["ev"].shape or np.abs(ev - hit["ev"]).max() > 1e-5 or n_in:
            c.pop(key, None)
            return sit_person(root, seat_height, seat_front, lean, face, face_amount, head_yaw)
        held = "the same mesh as the checked frame"
    else:
        hit["ev"] = ev
        if hit["ok"] and n_in == 0:
            c[key] = hit
        held = "checked now"
    root["sit_check"] = (f"raw lowest point {hit['gap'] / k:+.3f} under the seat top (pressed flat), deep reach "
                         f"{hit['front'] / k:.3f}, points inside the seat {n_in} ({held}), verified "
                         f"{bool(hit['ok'] and n_in == 0)}; wrist target error L {miss['L'] / k:.3f} "
                         f"R {miss['R'] / k:.3f} (metres on a 1.7 m person; palm contact is measured by sit_check.py)")
    return root


# Idle: small slow motions that make a standing person read as alive. Each entry: bone, the axis it turns about, the
# size in radians and the period in seconds; the phase comes from the person's name so two bystanders never move alike.
_IDLE = (("spine01", 0, 0.018, 4.2), ("spine03", 1, 0.022, 7.3), ("spine02", 1, 0.022, 7.3), ("neck01", 2, 0.09, 9.1),
         ("head", 0, 0.035, 5.7), ("clavicle.L", 1, 0.02, 4.2), ("clavicle.R", 1, -0.02, 4.2))


def idle_person(root, t, amount=1.0):
    """Idle motion for a standing person: breathing, a slow sway and a look around. Call it every frame with the
    video's time t in seconds, after `react_person` or `pose_person` (or alone, for a bystander nobody poses).

    A pure function of t: it turns a hidden helper per bone that a bone constraint adds on top of the pose, so any
    still renders alone and the same t gives the same picture (no frame number, no drivers). amount scales it (1 is
    calm; 2 nervous); amount=0 is still. For bystanders and crowds, and for "you" in a held shot; not for a seated
    person (sit_person sets it to rest).
    (2026-12-11: bystanders stood like statues.)
    """
    import bpy

    rig = _rig(root)
    seed = sum(map(ord, root.name)) % 97
    for name, axis, size, period in _IDLE:
        pb = rig.pose.bones.get(name)
        if pb is None:
            continue
        con = pb.constraints.get("idle")
        if con is None:
            src = bpy.data.objects.new(f"{root.name}_idle_{name}", None)
            for col in rig.users_collection:
                col.objects.link(src)
            src.hide_render = src.hide_viewport = True
            con = pb.constraints.new('COPY_ROTATION')
            con.name, con.target = "idle", src
            con.mix_mode, con.target_space, con.owner_space = 'ADD', 'LOCAL', 'LOCAL'
        rot = [0.0, 0.0, 0.0]
        rot[axis] = size * amount * math.sin(2 * math.pi * t / period + seed * 0.37 + axis)
        con.target.rotation_euler = rot
    return root


_POV_HIDE = re.compile(r"hair|long|short|bob|afro|bun|braid|ponytail|eyebrow|eyelash|beard|mustache|hat|cap|helmet|glasses", re.I)


def pov_hands(root, cam, look_down_deg=40.0, lens=20.0, hide_head=True):
    """Point of view: put camera `cam` at the person's eyes, looking down at their own hands, arms or feet.

    The view turns with the root (not with the head's nod) and looks `look_down_deg` below level. Pair it with
    `react_person(root, "look_at_hands", ...)`, or any reaction that holds the hands in front. The camera sits just in
    front of the face, so the person's own face never blocks the view; hide_head also hides the separate hair,
    eyebrow and eyelash meshes, and on the ForgeIf six the whole head mesh (put back with `pov_hands_off`, or they
    stay headless). Call it every frame, after `react_person`; it sets the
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
        for o in rig.children:                             # not what the scene hid itself: pov_hands_off would show it
            if o.type == 'MESH' and not o.hide_render and (o.get("face_keys") or _POV_HIDE.search(o.name.partition(".")[2])):
                o.hide_render = o.hide_viewport = True
                o["pov_hid"] = 1
    return cam


def pov_hands_off(root):
    """Undo `pov_hands`' hiding: the person's hair, brows, lashes (the six: head) show again. Safe every frame."""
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
