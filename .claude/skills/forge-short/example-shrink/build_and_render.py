"""Shrink short: you halve every second. Twelve small sets around one person, built in code.

The person keeps the same size in Blender (1 unit tall, feet at the origin). Each set is built at the scale of its
shot and grows around the person while the shot runs; cuts jump to the next scale. Inactive sets sit far away, so
only transforms change per frame.

blender -b --factory-startup -P src/build_and_render.py -- --out <frames dir> [--frames 5,160] [--scale 50] [--range a,b]
"""
import bpy, bmesh, sys, os, math, json, random
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, "C:/code/ForgeAi")
import timeline as TL
from blender_worker.codebuilt import library

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = arg("--out", os.path.join(os.path.dirname(HERE), "frames"))
SCALE = int(arg("--scale", "100"))
FRAMES = [int(x) for x in arg("--frames").split(",")] if arg("--frames") else None
RANGE = [int(x) for x in arg("--range").split(",")] if arg("--range") else None
R = random.Random(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection
FAR = 30000.0


# ------------------------------------------------------------------ helpers
def mat(name, base=(0.8, 0.8, 0.8), rough=0.5, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1)
    b.inputs["Roughness"].default_value = rough
    for k, v in kw.items():
        b.inputs[k].default_value = v
    return m, m.node_tree, b


def ramp(nt, src, stops):
    r = nt.nodes.new("ShaderNodeValToRGB")
    el = r.color_ramp.elements
    el[0].position, el[0].color = stops[0][0], (*stops[0][1], 1)
    el[1].position, el[1].color = stops[-1][0], (*stops[-1][1], 1)
    for p, c in stops[1:-1]:
        e = el.new(p)
        e.color = (*c, 1)
    nt.links.new(src, r.inputs["Fac"])
    return r


def noisy(name, c0, c1, scale, rough=0.5, bump=0.3, detail=6.0, coat=0.0, emit=None, estr=0.0, **kw):
    """A surface with colour variation and bump from one noise, in object coordinates (so it grows with its set)."""
    m, nt, b = mat(name, rough=rough, **kw)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
    r = ramp(nt, n.outputs["Fac"], [(0.3, c0), (0.7, c1)])
    nt.links.new(r.outputs["Color"], b.inputs["Base Color"])
    bp = nt.nodes.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = bump
    nt.links.new(n.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    b.inputs["Coat Weight"].default_value = coat
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = estr
    return m


def glow(name, colr, strength=4.0, alpha=1.0, rim=False):
    """Pure light. rim=True makes it brighter at grazing angles and see-through face on: a soft cloud or shell."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*colr, 1)
    em.inputs["Strength"].default_value = strength
    if alpha >= 1.0 and not rim:
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        return m
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    if rim:
        lw = nt.nodes.new("ShaderNodeLayerWeight")
        lw.inputs["Blend"].default_value = 0.35
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = 'MULTIPLY'
        mul.inputs[1].default_value = alpha
        nt.links.new(lw.outputs["Facing"], mul.inputs[0])
        nt.links.new(mul.outputs[0], mix.inputs["Fac"])
    else:
        mix.inputs["Fac"].default_value = alpha
    nt.links.new(tr.outputs["BSDF"], mix.inputs[1])
    nt.links.new(em.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    m.surface_render_method = 'BLENDED'
    return m


def obj(name, bm, material=None, smooth=True, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.location = loc
    if material:
        me.materials.append(material)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return o


def sphere(name, r, material, loc=(0, 0, 0), scale=(1, 1, 1), seg=24):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=r)
    o = obj(name, bm, material, loc=loc)
    o.scale = scale
    return o


def rock(name, r, material, loc, seed, rough=0.35):
    """A lumpy ball: a crumb, a grain."""
    rr = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r)
    offs = [Vector((rr.uniform(-1, 1), rr.uniform(-1, 1), rr.uniform(-1, 1))).normalized() for _ in range(7)]
    for v in bm.verts:
        d = v.co.normalized()
        k = 1.0 + rough * sum(max(0.0, d.dot(o)) ** 3 * (1 if i % 2 else -0.7) for i, o in enumerate(offs))
        v.co *= k
    o = obj(name, bm, material, loc=loc)
    o.scale = (1.0, rr.uniform(0.7, 1.0), rr.uniform(0.55, 0.85))
    o.rotation_euler = (0, 0, rr.uniform(0, 6.28))
    return o


def lathe(name, profile, material, loc=(0, 0, 0), seg=48):
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z))
              for i in range(seg)] for r, z in profile]
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, material, loc=loc)


def box(name, size, material, loc=(0, 0, 0), bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect='EDGES')
    return obj(name, bm, material, smooth=bool(bevel), loc=loc)


def tube(name, pts, radius, material, cyclic=False):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    sp = cu.splines.new('NURBS')
    sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        p.co = (*c, 1.0)
    sp.use_endpoint_u = True
    sp.use_cyclic_u = cyclic
    sp.order_u = 4
    cu.bevel_depth = radius
    cu.bevel_resolution = 4
    cu.resolution_u = 8
    cu.use_fill_caps = True
    o = bpy.data.objects.new(name, cu)
    col.objects.link(o)
    cu.materials.append(material)
    return o


def stick(name, p, q, r, material):
    """A cylinder from p to q."""
    p, q = Vector(p), Vector(q)
    d = q - p
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=r, radius2=r, depth=d.length)
    o = obj(name, bm, material, loc=(p + q) / 2)
    o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return o


def group(name, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    col.objects.link(e)
    e.location = loc
    return e


def area(name, loc, look, energy, size, colr=(1, 1, 1)):
    l = bpy.data.objects.new(name, bpy.data.lights.new(name, 'AREA'))
    col.objects.link(l)
    l.data.energy, l.data.size, l.data.color = energy, size, colr
    l.location = loc
    l.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return l


class Set:
    """root grows with the shot; rig (lights, backdrop) does not."""
    def __init__(self, i):
        self.i = i
        self.root = group(f"root{i}")
        self.rig = group(f"rig{i}")

    def add(self, *objs):
        for o in objs:
            o.parent = self.root
        return objs[0]

    def light(self, *objs):
        for o in objs:
            o.parent = self.rig
        return objs[0]

    def backdrop(self, top, bottom, strength=1.0):
        m = bpy.data.materials.new(f"bg{self.i}")
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Strength"].default_value = strength
        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
        r = ramp(nt, sep.outputs["Z"], [(0.35, bottom), (0.75, top)])
        nt.links.new(r.outputs["Color"], em.inputs["Color"])
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        s = sphere(f"bgs{self.i}", 400.0, m, seg=24)
        s.visible_shadow = False
        self.light(s)
        return s


SETS = [Set(i) for i in range(11)]   # shot 11 (the loop) reuses set 0


def wood_mat(name, sx, rough=0.42, coat=0.25):
    m, nt, b = mat(name, rough=rough)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (sx * 0.12, sx, sx * 0.5)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 3.0
    n.inputs["Detail"].default_value = 10.0
    n.inputs["Distortion"].default_value = 1.6
    nt.links.new(mp.outputs["Vector"], n.inputs["Vector"])
    r = ramp(nt, n.outputs["Fac"], [(0.25, (0.16, 0.08, 0.035)), (0.5, (0.40, 0.23, 0.10)), (0.62, (0.27, 0.14, 0.06)),
                                    (0.8, (0.52, 0.32, 0.16))])
    nt.links.new(r.outputs["Color"], b.inputs["Base Color"])
    bp = nt.nodes.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = 0.5
    nt.links.new(n.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    b.inputs["Coat Weight"].default_value = coat
    return m


def ground(s, material, size=160.0):
    return s.add(box(f"ground{s.i}", (size, size, 0.2), material, loc=(0, 0, -0.1)))


def mug(s, h, loc, yaw=0.0):
    """A ceramic mug h tall."""
    r = h * 0.42
    body_m = noisy(f"mug{s.i}", (0.02, 0.22, 0.42), (0.03, 0.34, 0.60), 60.0 / h, rough=0.16, bump=0.03, coat=0.8)
    body = lathe(f"mugb{s.i}", [(0.0, 0.0), (r * 0.86, 0.0), (r * 0.93, h * 0.03), (r, h * 0.12), (r, h * 0.97), (r * 0.985, h),
                               (r * 0.93, h * 0.99), (r * 0.92, h * 0.10), (0.0, h * 0.08)], body_m, loc=loc, seg=64)
    cof_m, _, cb = mat(f"coffee{s.i}", base=(0.10, 0.045, 0.015), rough=0.06)
    cof = lathe(f"cof{s.i}", [(0.0, h * 0.86), (r * 0.925, h * 0.86), (0.0, h * 0.861)], cof_m, loc=loc)
    hpts = [(r * 0.98, 0, h * 0.78), (r * 1.5, 0, h * 0.80), (r * 1.62, 0, h * 0.5), (r * 1.4, 0, h * 0.24), (r * 0.98, 0, h * 0.26)]
    handle = tube(f"mugh{s.i}", hpts, h * 0.055, body_m)
    handle.location = loc
    for o in (body, handle, cof):
        o.rotation_euler.z = yaw
    s.add(body, cof, handle)
    return body


# ================================================================== set 0: kitchen counter (you are 20 cm)
s = SETS[0]
ground(s, wood_mat("wood0", 0.55))
mug(s, 0.5, (0.62, 0.25, 0.0), yaw=2.4)
sug_m = noisy("sugar", (0.80, 0.78, 0.72), (1.0, 0.98, 0.94), 90.0, rough=0.6, bump=0.9)
for k, (x, y, rz) in enumerate([(-0.55, 0.30, 0.3), (-0.42, 0.52, 1.1), (-0.60, 0.48, 2.0)]):
    c = box(f"sug{k}", (0.085, 0.085, 0.085), sug_m, loc=(x, y, 0.0425 + (0.085 if k == 2 else 0)), bevel=0.006)
    c.rotation_euler.z = rz
    s.add(c)
tile_m = noisy("tile", (0.10, 0.30, 0.28), (0.22, 0.50, 0.46), 3.0, rough=0.12, bump=0.05, coat=0.6)
for ix in range(-7, 8):
    for iz in range(0, 7):
        s.add(box(f"tile{ix}_{iz}", (0.96, 0.08, 0.96), tile_m, loc=(ix * 1.0, 7.5, 0.5 + iz * 1.0), bevel=0.03))
s.backdrop((0.55, 0.50, 0.42), (0.16, 0.12, 0.09), 1.0)
s.light(area("key0", (-3.0, -3.5, 5.0), (0, 0, 0.6), 900, 3.0, (1.0, 0.93, 0.82)))
s.light(area("rim0", (3.5, 3.0, 3.0), (0, 0, 0.8), 500, 2.0, (0.75, 0.86, 1.0)))

# ================================================================== set 1: the mug is a tower (5 cm)
s = SETS[1]
ground(s, wood_mat("wood1", 0.14, 0.5, 0.1))
mug(s, 2.0, (1.15, 1.15, 0.0), yaw=2.2)
s.backdrop((0.60, 0.52, 0.40), (0.14, 0.10, 0.07), 1.0)
s.light(area("key1", (-4.0, -4.0, 6.0), (0.5, 0.5, 1.5), 1600, 4.0, (1.0, 0.92, 0.80)))
s.light(area("rim1", (5.0, 2.0, 7.0), (1.0, 1.0, 2.0), 1200, 3.0, (0.72, 0.85, 1.0)))

# ================================================================== set 2: crumbs are boulders (6 mm)
s = SETS[2]
ground(s, wood_mat("wood2", 0.05, 0.62, 0.0))
crumb_m = noisy("crumb", (0.50, 0.28, 0.08), (0.92, 0.70, 0.36), 9.0, rough=0.85, bump=1.0, detail=10.0)
crust_m = noisy("crust", (0.24, 0.11, 0.03), (0.50, 0.27, 0.08), 7.0, rough=0.8, bump=1.0, detail=10.0)
CRUMBS = [(1.0, 0.9, 0.55), (-1.1, 0.6, 0.42), (0.4, 2.0, 0.8), (-0.6, 2.4, 0.6), (2.1, 2.2, 1.0), (-2.2, 1.6, 0.85),
          (1.9, -0.3, 0.35), (-1.7, -0.5, 0.3), (0.0, 4.2, 1.3), (3.4, 0.9, 0.7), (-3.3, 3.3, 1.1), (0.9, -1.3, 0.22)]
for k, (x, y, r) in enumerate(CRUMBS):
    s.add(rock(f"crumb{k}", r, crust_m if k % 3 == 0 else crumb_m, (x, y, r * 0.55), seed=20 + k, rough=0.45))
s.backdrop((0.62, 0.50, 0.34), (0.15, 0.10, 0.06), 1.0)
s.light(area("key2", (-4.0, -3.0, 5.0), (0, 1.0, 0.5), 1500, 3.0, (1.0, 0.90, 0.76)))
s.light(area("rim2", (4.0, 4.0, 4.0), (0, 1.0, 0.6), 900, 3.0, (0.75, 0.86, 1.0)))

# ================================================================== set 3: the ant (2 mm)
s = SETS[3]
ground(s, wood_mat("wood3", 0.035, 0.62, 0.0))
ant_m = noisy("ant", (0.03, 0.008, 0.004), (0.16, 0.035, 0.012), 14.0, rough=0.22, bump=0.25, coat=0.7)
eye_m, _, _ = mat("anteye", base=(0.004, 0.004, 0.004), rough=0.05)
ant = group("ant")
s.add(ant)
ANT_L = 2.6
aparts = [sphere("ant_ab", 0.52, ant_m, loc=(-0.98, 0, 0.62), scale=(1.35, 0.9, 0.85), seg=32),
          sphere("ant_th", 0.30, ant_m, loc=(-0.12, 0, 0.60), scale=(1.5, 0.8, 0.8), seg=24),
          sphere("ant_pe", 0.13, ant_m, loc=(-0.50, 0, 0.56), seg=16),
          sphere("ant_hd", 0.33, ant_m, loc=(0.62, 0, 0.66), scale=(1.0, 0.95, 0.8), seg=24)]
for sg in (-1, 1):
    aparts.append(sphere(f"ant_eye{sg}", 0.085, eye_m, loc=(0.74, sg * 0.24, 0.76), seg=12))
    aparts.append(tube(f"ant_md{sg}", [(0.86, sg * 0.12, 0.58), (1.05, sg * 0.20, 0.52), (1.16, sg * 0.05, 0.50)], 0.035, ant_m))
ANT_LEGS, ANT_FEEL = [], []
for sg in (-1, 1):
    for k, x in enumerate((0.12, -0.12, -0.34)):
        hip = group(f"ant_hip{sg}{k}", (x, sg * 0.16, 0.56))
        leg = tube(f"ant_leg{sg}{k}", [(0, 0, 0), (0.10 * (1 - k), sg * 0.42, 0.34), (0.22 * (1 - k), sg * 0.80, -0.10),
                                         (0.30 * (1 - k), sg * 0.98, -0.56)], 0.03, ant_m)
        leg.parent = hip
        aparts.append(hip)
        ANT_LEGS.append((hip, sg, k))
    fr = group(f"ant_fr{sg}", (0.80, sg * 0.14, 0.86))
    f = tube(f"ant_feel{sg}", [(0, 0, 0), (0.30, sg * 0.14, 0.30), (0.62, sg * 0.30, 0.18), (0.86, sg * 0.36, -0.05)], 0.018, ant_m)
    f.parent = fr
    aparts.append(fr)
    ANT_FEEL.append((fr, sg))
for o in aparts:
    o.parent = ant
s.add(rock("crumb3", 0.5, crumb_m, (-1.6, 1.6, 0.25), seed=77, rough=0.45))
s.backdrop((0.60, 0.48, 0.32), (0.13, 0.09, 0.06), 1.0)
s.light(area("key3", (-3.5, -4.0, 5.0), (1.0, 0.5, 0.8), 1700, 3.0, (1.0, 0.90, 0.76)))
s.light(area("rim3", (6.0, 3.0, 4.0), (1.5, 0.5, 1.0), 1500, 3.0, (0.70, 0.84, 1.0)))

# ================================================================== set 4: falling like dust (1 mm)
s = SETS[4]
s.add(box("edge4", (60, 30, 4.0), wood_mat("wood4", 0.02), loc=(0, 22.0, 13.0)))
floor_m = noisy("floor4", (0.45, 0.30, 0.18), (0.75, 0.55, 0.36), 0.03, rough=0.6, bump=0.3)

dust_m = glow("dust", (1.0, 0.86, 0.60), 3.0)
DUST = []
for k in range(70):
    d = sphere(f"dust{k}", R.uniform(0.012, 0.05), dust_m, seg=8)
    DUST.append((d, R.uniform(-4, 4), R.uniform(-1.5, 5), R.uniform(-5, 5), R.uniform(0.6, 1.4)))
    s.light(d)
s.backdrop((0.80, 0.62, 0.38), (0.20, 0.13, 0.08), 1.1)
s.light(area("key4", (-3.0, -3.0, 5.0), (0, 0, 0.5), 1400, 3.0, (1.0, 0.88, 0.70)))
s.light(area("rim4", (3.0, 4.0, 1.0), (0, 0, 0.5), 900, 2.0, (1.0, 0.75, 0.5)))

# ================================================================== set 5: the water drop (0.5 mm)
s = SETS[5]
ground(s, noisy("floor5", (0.05, 0.07, 0.09), (0.14, 0.18, 0.22), 0.8, rough=0.6, bump=0.5))
wat_m, wnt, wb = mat("water", base=(0.55, 0.85, 1.0), rough=0.02)
wb.inputs["Transmission Weight"].default_value = 1.0
wb.inputs["IOR"].default_value = 1.33
wb.inputs["Alpha"].default_value = 0.42
wb.inputs["Coat Weight"].default_value = 1.0
wat_m.surface_render_method = 'BLENDED'
DROP_C = Vector((2.9, 2.2, 0.0))
drop = sphere("drop", 3.0, wat_m, loc=DROP_C, scale=(1, 1, 0.72), seg=64)
core = sphere("dropcore", 2.6, glow("dropglow", (0.15, 0.55, 1.0), 0.9, 0.25, rim=True), loc=DROP_C, scale=(1, 1, 0.72), seg=32)
s.add(drop, core)
s.backdrop((0.20, 0.42, 0.62), (0.04, 0.07, 0.11), 1.0)
s.light(area("key5", (-4.0, -4.0, 6.0), (1.5, 1.0, 1.0), 1000, 3.0, (1.0, 0.95, 0.90)))
s.light(area("rim5", (7.0, 6.0, 6.0), (2.9, 2.2, 1.5), 2600, 2.0, (0.55, 0.80, 1.0)))

# ================================================================== set 6: a hair is a tree trunk (50 um)
s = SETS[6]
ground(s, noisy("skin6", (0.42, 0.24, 0.17), (0.72, 0.48, 0.36), 0.7, rough=0.6, bump=1.0, detail=8.0))
hair_m, hnt, hb = mat("hair", rough=0.35)
htc = hnt.nodes.new("ShaderNodeTexCoord")
hw = hnt.nodes.new("ShaderNodeTexWave")
hw.inputs["Scale"].default_value = 5.0
hw.inputs["Distortion"].default_value = 2.5
hw.bands_direction = 'Z'
hnt.links.new(htc.outputs["Object"], hw.inputs["Vector"])
hr = ramp(hnt, hw.outputs["Fac"], [(0.2, (0.09, 0.045, 0.02)), (0.9, (0.19, 0.105, 0.05))])
hnt.links.new(hr.outputs["Color"], hb.inputs["Base Color"])
hbp = hnt.nodes.new("ShaderNodeBump")
hbp.inputs["Strength"].default_value = 1.0
hnt.links.new(hw.outputs["Fac"], hbp.inputs["Height"])
hnt.links.new(hbp.outputs["Normal"], hb.inputs["Normal"])
hb.inputs["Coat Weight"].default_value = 0.5
for k, (x, y, lean, r) in enumerate([(1.6, 1.4, 0.10, 0.70), (-2.4, 3.6, -0.16, 0.62), (4.2, 5.0, 0.2, 0.66), (-5.5, 1.2, 0.1, 0.6),
                                     (0.5, 8.0, -0.1, 0.7), (7.0, 1.0, -0.2, 0.6)]):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=r, radius2=r * 0.92, depth=60.0)
    for v in bm.verts:
        v.co.z += 30.0
    h = obj(f"hair{k}", bm, hair_m, loc=(x, y, -1.0))
    h.rotation_euler = (lean, lean * 0.6, k)
    s.add(h)
s.backdrop((0.70, 0.52, 0.42), (0.16, 0.09, 0.07), 1.0)
s.light(area("key6", (-4.0, -4.0, 6.0), (0.8, 0.8, 1.5), 2200, 3.0, (1.0, 0.90, 0.80)))
s.light(area("rim6", (6.0, 4.0, 8.0), (1.6, 1.4, 3.0), 2000, 3.0, (1.0, 0.70, 0.55)))

# ================================================================== set 7: bacteria like whales (0.3 um)
s = SETS[7]
bac_m = noisy("bac", (0.02, 0.30, 0.22), (0.10, 0.85, 0.55), 1.2, rough=0.35, bump=0.6, coat=0.6,
              emit=(0.05, 0.9, 0.5), estr=0.5)
flag_m = glow("flag", (0.35, 1.0, 0.75), 2.2)
BACS = []
for k, (x, y, z, L, yaw) in enumerate([(5.0, 6.0, 1.8, 8.0, 2.6), (-6.0, 7.0, 4.0, 7.0, 0.4), (2.0, 12.0, -3.0, 9.0, 1.4),
                                       (-9.0, 14.0, -1.0, 8.0, 2.0), (9.0, 16.0, 5.0, 7.5, 0.9)]):
    g = group(f"bac{k}", (x, y, z))
    rr = L * 0.16
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=rr)
    for v in bm.verts:
        v.co.x += (L / 2 - rr) * (1 if v.co.x > 0 else -1)
    body = obj(f"bacb{k}", bm, bac_m)
    body.parent = g
    fl = tube(f"bacf{k}", [(-L / 2 - i * 0.55, 0.45 * math.sin(i * 1.1) * min(1, i / 2), 0.45 * math.cos(i * 1.1) * min(1, i / 2))
                           for i in range(14)], 0.07, flag_m)
    fl.parent = g
    g.rotation_euler = (0.2 * k, 0.15 * (k - 2), yaw)
    s.add(g)
    BACS.append((g, fl, Vector((x, y, z)), yaw))
SPECK = []
speck_m = glow("speck", (0.5, 1.0, 0.9), 2.5)
for k in range(60):
    d = sphere(f"speck{k}", R.uniform(0.02, 0.07), speck_m, seg=8)
    SPECK.append((d, Vector((R.uniform(-7, 7), R.uniform(-2, 12), R.uniform(-6, 7))), R.uniform(0, 6.28)))
    s.light(d)
s.backdrop((0.02, 0.22, 0.26), (0.0, 0.03, 0.06), 1.0)
s.light(area("key7", (-4.0, -4.0, 6.0), (0, 0, 0.5), 1500, 3.0, (0.6, 1.0, 0.9)))
s.light(area("rim7", (6.0, 8.0, 2.0), (4.5, 4.0, 1.5), 4000, 4.0, (0.3, 1.0, 0.7)))

# ================================================================== set 8: smaller than light (0.1 um)
s = SETS[8]
WAVES = []
for k, (colr, lam, z, y) in enumerate([((1.0, 0.08, 0.05), 7.0, 2.4, 2.0), ((0.1, 1.0, 0.2), 5.3, 0.5, 2.6), ((0.25, 0.2, 1.0), 4.0, -1.3, 3.2)]):
    pts = [(x * 0.25 - 40, 0.0, 1.3 * math.sin(2 * math.pi * x * 0.25 / lam)) for x in range(0, 320)]
    w = tube(f"wave{k}", pts, 0.16, glow(f"wavem{k}", colr, 9.0))
    w.location = (0, y, z)
    s.add(w)
    halo = tube(f"waveh{k}", pts, 0.34, glow(f"wavehm{k}", colr, 1.6, 0.35, rim=True))
    halo.parent = w
    WAVES.append((w, lam, z, y))
s.backdrop((0.012, 0.012, 0.03), (0.0, 0.0, 0.004), 1.0)
day8 = sphere("day8", 380.0, glow("day8m", (0.02, 0.30, 0.34), 1.0), seg=24)
day8.visible_shadow = False
s.light(day8)
s.light(area("key8", (-3.0, -4.0, 4.0), (0, 0, 0.5), 260, 2.0, (0.6, 0.7, 1.0)))
s.light(area("rim8", (3.0, 4.0, 2.0), (0, 0, 0.6), 2600, 2.0, (0.6, 0.4, 1.0)))

# ================================================================== set 9: your own DNA (1 nm)
s = SETS[9]
dna = group("dna", (3.2, 3.6, 0.0))
s.add(dna)
A_M = noisy("dnaA", (0.0, 0.12, 0.6), (0.0, 0.5, 0.9), 2.0, rough=0.2, bump=0.4, coat=1.0, emit=(0.0, 0.5, 1.0), estr=0.45)
B_M = noisy("dnaB", (0.5, 0.0, 0.25), (0.9, 0.05, 0.5), 2.0, rough=0.2, bump=0.4, coat=1.0, emit=(1.0, 0.05, 0.5), estr=0.45)
RUNG = [glow("rung0", (1.0, 0.7, 0.1), 1.1), glow("rung1", (0.2, 1.0, 0.3), 1.1)]
HR, PITCH = 2.6, 9.0
for k in range(-36, 84):
    z = k * 0.45
    a = 2 * math.pi * z / PITCH
    p = Vector((HR * math.cos(a), HR * math.sin(a), z))
    q = Vector((HR * math.cos(a + 2.5), HR * math.sin(a + 2.5), z))
    o1 = sphere(f"da{k}", 0.46, A_M, loc=p, seg=16)
    o2 = sphere(f"db{k}", 0.46, B_M, loc=q, seg=16)
    o1.parent = o2.parent = dna
    if k % 2 == 0:
        mid = (p + q) / 2
        r1 = stick(f"ra{k}", p, mid, 0.16, RUNG[(k // 2) % 2])
        r2 = stick(f"rb{k}", mid, q, 0.16, RUNG[(k // 2 + 1) % 2])
        r1.parent = r2.parent = dna
s.backdrop((0.10, 0.02, 0.22), (0.0, 0.0, 0.03), 1.0)
s.light(area("key9", (-4.0, -4.0, 5.0), (0, 0, 0.5), 1200, 3.0, (0.8, 0.8, 1.0)))
s.light(area("rim9", (8.0, 2.0, 8.0), (3.2, 3.6, 3.0), 5000, 4.0, (1.0, 0.5, 0.9)))

# ================================================================== set 10: smaller than an atom (50 pm)
s = SETS[10]
ATOM_C = Vector((0.0, 9.0, 1.0))
nuc = group("nucleus", ATOM_C)
s.add(nuc)
PRO, NEU = glow("proton", (1.0, 0.2, 0.05), 5.0), glow("neutron", (0.1, 0.4, 1.0), 5.0)
for k in range(14):
    d = Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-1, 1))).normalized() * R.uniform(0.0, 0.34)
    n = sphere(f"nuc{k}", 0.2, PRO if k % 2 else NEU, loc=d, seg=12)
    n.parent = nuc
SHELLS = []
for k, (r, colr, a) in enumerate([(2.2, (0.3, 0.9, 1.0), 0.75), (4.2, (0.2, 0.5, 1.0), 0.6), (6.6, (0.5, 0.3, 1.0), 0.5)]):
    sh = sphere(f"shell{k}", r, glow(f"shellm{k}", colr, 0.9, a, rim=True), loc=ATOM_C, seg=48)
    sh.visible_shadow = False
    s.add(sh)
    SHELLS.append(sh)
ELEC = []
elec_m = glow("elec", (0.6, 1.0, 1.0), 12.0)
for k, r in enumerate((2.2, 4.2, 4.2, 6.6, 6.6)):
    e = sphere(f"elec{k}", 0.09, elec_m, seg=10)
    s.add(e)
    ELEC.append((e, r, k))
s.backdrop((0.03, 0.02, 0.10), (0.0, 0.0, 0.01), 1.0)
s.light(area("key10", (-3.0, -4.0, 4.0), (0, 0, 0.5), 700, 2.0, (0.7, 0.8, 1.0)))
s.light(area("rim10", (0.0, 5.0, 1.0), (0, 0, 0.5), 1500, 3.0, (0.4, 0.8, 1.0)))

for st in SETS:
    st.root.location = st.rig.location = (0, 0, -FAR - 2000 * st.i)

# ------------------------------------------------------------------ you
pivot = group("you_pivot", (0, 0, 0.5))
you = library.model(col, "person_adult_m_01", loc=(0, 0, 0), height=1.0, name="you")
you.parent = pivot
you.location = (0, 0, -0.5)
YOU_S = tuple(you.scale)

library.hdri(scene, "studio_small_08", strength=0.22, rotation_deg=40, visible=False, background=(0.0, 0.0, 0.0))
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
col.objects.link(cam)
scene.camera = cam
cam.data.sensor_width = 36
cam.data.dof.use_dof = True
cam.data.clip_start = 0.02
cam.data.clip_end = 3000.0

scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in
    bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
scene.render.resolution_x, scene.render.resolution_y = 1080, 1920
scene.render.resolution_percentage = SCALE
scene.render.fps = TL.FPS
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 93
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
ee = scene.eevee
for k, v in (("taa_render_samples", int(arg("--samples", "16"))), ("use_raytracing", arg("--rt", "0") == "1"), ("use_shadows", True)):
    try:
        setattr(ee, k, v)
    except Exception:
        pass


def ease(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def lerp(a, b, u):
    return Vector(a) + (Vector(b) - Vector(a)) * u


# per shot: growth of the set over the shot, camera from/to, look-at from/to, lens, f-stop
CAMS = {
    0:  (3.4, (0.75, -2.5, 0.95), (-0.45, -2.0, 0.62), (0.22, 0, 0.56), (0.12, 0, 0.56), 30, 4.0),
    1:  (2.6, (-1.2, -2.6, 0.22), (-0.6, -2.0, 0.30), (0.5, 0.5, 1.2), (0.7, 0.7, 2.4), 22, 5.6),
    2:  (2.4, (-2.4, -2.8, 0.7), (1.6, -2.6, 0.45), (0, 0.6, 0.6), (0, 0.8, 0.7), 26, 5.6),
    3:  (2.2, (-0.5, -4.3, 0.6), (0.3, -3.7, 0.42), (0.55, 0.1, 0.75), (0.7, 0.1, 0.95), 24, 5.6),
    4:  (1.0, (-2.0, -2.6, 1.4), (2.0, -2.4, 0.0), (0, 0, 0.5), (0, 0, 0.5), 30, 4.0),
    5:  (2.2, (-2.6, -2.2, 0.5), (-1.6, -2.6, 0.9), (1.2, 0.9, 0.9), (1.5, 1.2, 1.3), 24, 5.6),
    6:  (2.4, (-1.3, -3.7, 0.5), (-0.4, -3.1, 0.35), (0.3, 0.3, 1.0), (0.45, 0.45, 1.9), 22, 5.6),
    7:  (1.8, (-2.2, -3.0, 0.9), (-0.6, -3.2, 0.3), (1.2, 1.2, 0.8), (1.6, 1.6, 0.9), 26, 5.6),
    8:  (1.5, (1.6, -3.4, 0.9), (0.4, -3.0, 0.5), (0, 0.4, 0.6), (0, 0.6, 0.6), 30, 4.0),
    9:  (1.9, (-2.6, -2.2, 0.0), (-1.4, -2.6, 1.4), (1.2, 1.4, 1.2), (1.6, 1.8, 2.6), 21, 5.6),
    10: (1.0, (0.4, -3.2, 0.9), (0.9, -5.5, 1.6), (0, 0.5, 0.6), (0, 3.0, 0.8), 28, 5.6),
    11: (2.0, (1.4, -3.6, 1.5), (0.75, -2.5, 0.95), (0.22, 0, 0.56), (0.22, 0, 0.56), 30, 4.0),
}
_c = CAMS[0]
CAMS[11] = (CAMS[11][0], CAMS[11][1], tuple(lerp(_c[1], _c[2], 0.06)), CAMS[11][3], tuple(lerp(_c[3], _c[4], 0.06)), 30, 4.0)
EV = TL.EV


def pose(t):
    sh = TL.shot_at(t)
    i = sh["i"]
    si = 0 if i == 11 else i
    u = (t - sh["a"]) / max(sh["b"] - sh["a"], 1e-6)
    grow, c0, c1, l0, l1, lens, fstop = CAMS[i]
    k = grow ** u
    if i == 11:
        k = 1.0 / (grow ** (1 - u))        # the loop shot ends exactly where frame 0 starts
    for st in SETS:
        on = st.i == si
        st.root.location = st.rig.location = (0, 0, 0) if on else (0, 0, -FAR - 2000 * st.i)
        st.root.scale = (k, k, k) if on else (1, 1, 1)
    ue = (0.06 + 0.88 * ease(u)) if i != 11 else 1 - (1 - u) ** 2
    c, l = lerp(c0, c1, ue), lerp(l0, l1, ue)
    c += Vector((0.012 * math.sin(t * 1.9), 0.0, 0.010 * math.sin(t * 2.6)))
    cam.location = c
    cam.rotation_euler = (l - c).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    cam.data.dof.focus_distance = (Vector((0, 0, 0.6)) - c).length
    cam.data.dof.aperture_fstop = fstop

    # ---- you
    w = t * 9.0
    pivot.location = (0, 0, 0.5)
    pivot.rotation_euler = (0, 0, 0)
    pivot.scale = (1, 1, 1)
    arms_down, arms, legs, head = 1.0, (0.0, 0.0), (0.0, 0.0), 0.0
    step = 1.0 - 0.06 * abs(math.sin(t * math.pi * 2))      # a small squash on every "half"
    if i in (0, 11):
        arms_down, arms = 0.35, (0.9 + 0.3 * math.sin(w), 0.9 - 0.3 * math.sin(w))
        head = 0.5 * math.sin(t * 4)
        legs = (0.15 * math.sin(w), -0.15 * math.sin(w))
        pivot.scale = (1, 1, step)
    elif i == 1:
        pivot.rotation_euler = (-0.12, 0, -0.75)
        arms_down, arms = 0.2, (1.4, 1.4)
        legs = (-0.3 * math.sin(w * 0.6), 0.3 * math.sin(w * 0.6))
        pivot.location = (-0.25 * u, -0.25 * u, 0.5)
    elif i == 2:
        pivot.rotation_euler = (0.1, 0, -1.2 + 0.9 * math.sin(t * 1.4))
        arms, legs = (-0.9 * math.sin(w * 1.6), 0.9 * math.sin(w * 1.6)), (0.8 * math.sin(w * 1.6), -0.8 * math.sin(w * 1.6))
    elif i == 3:
        back = ease(u * 1.3)
        pivot.location = (-0.35 * back, -0.1 * back, 0.5)
        pivot.rotation_euler = (-0.15 * back, 0, -1.45)
        arms_down, arms = 0.3, (1.2, 1.2)
        legs = (-0.5 * math.sin(w), 0.5 * math.sin(w))
        ax = (3.6 - 1.7 * ease(u * 1.25)) / k
        ant.location = (ax, 0.15 / k, 0)
        ant.rotation_euler = (0, 0, math.pi + 0.06 * math.sin(t * 5))
        ant.scale = (1, 1, 1)
        for hip, sg, kk in ANT_LEGS:
            ph = t * 16 + (kk + (0 if sg > 0 else 1)) * math.pi
            hip.rotation_euler = (0, 0, 0.32 * math.sin(ph))
        for fr, sg in ANT_FEEL:
            fr.rotation_euler = (0.25 * math.sin(t * 7 + sg), 0.3 * math.sin(t * 9 + sg * 2), 0)
    elif i == 4:
        arms_down, arms = 0.0, (0.5 * math.sin(t * 3), 0.5 * math.cos(t * 3))
        legs = (0.6 * math.sin(t * 4), 0.6 * math.cos(t * 3.3))
        pivot.rotation_euler = (0.9 * math.sin(t * 1.3) + 0.5, t * 1.6, 0.6 * math.sin(t * 0.9))
        pivot.location = (0.25 * math.sin(t * 1.1), 0, 0.5 + 0.15 * math.sin(t * 2.0))
        for d, x, y, z, sp in DUST:
            zz = ((z + (t - sh["a"]) * 2.2 * sp + 5) % 10) - 5
            d.location = (x + 0.3 * math.sin(t * sp + z), y, zz + 0.5)
        SETS[4].root.location = (0, 0, (t - sh["a"]) * 9.0)      # the counter edge flies up and away
    elif i == 5:
        pull = ease((t - EV["swallow"] + 0.25) / 0.8)
        to = Vector((DROP_C.x, DROP_C.y, 0)).normalized()
        pivot.rotation_euler = (0.25 * pull, 0, math.atan2(-to.x, to.y) + math.pi)
        arms_down, arms = 0.2, (1.3, 1.3 + 0.2 * math.sin(w))
        legs = (0.3 * math.sin(w * 0.7) * (1 - pull), -0.3 * math.sin(w * 0.7) * (1 - pull))
        reach = k * 0.28 + pull * 0.9
        pivot.location = (to.x * reach, to.y * reach, 0.5 + 0.3 * pull)
        wob = 1.0 + 0.03 * math.sin(t * 11) + 0.05 * pull * math.sin(t * 20)
        drop.scale = (wob, wob, 0.72 / wob)
    elif i == 6:
        pivot.rotation_euler = (-0.2, 0, -0.9)
        head = 0.4 * math.sin(t * 2)
        arms_down = 0.6
        arms, legs = (-0.4 * math.sin(w), 0.4 * math.sin(w)), (0.5 * math.sin(w), -0.5 * math.sin(w))
    elif i >= 7:
        arms_down, arms = 0.15, (0.3 * math.sin(t * 2.2), 0.3 * math.cos(t * 2.0))
        legs = (0.35 * math.sin(t * 2.6), 0.35 * math.cos(t * 2.3))
        pivot.rotation_euler = (0.35 * math.sin(t * 0.9), 0.4 * math.sin(t * 0.7) + (t - sh["a"]) * 0.5, -0.6 + 0.3 * math.sin(t * 0.5))
        pivot.location = (0, 0, 0.5 + 0.08 * math.sin(t * 1.7))
        if i == 7:
            for g, fl, p0, yaw in BACS:
                d = Vector((math.cos(yaw), math.sin(yaw), 0.05))
                g.location = p0 + d * ((t - sh["a"]) * 0.9 - 1.0)
                fl.rotation_euler = (t * 14, 0, 0)
            for d, p0, ph in SPECK:
                d.location = p0 + Vector((0.15 * math.sin(t * 1.3 + ph), 0.15 * math.cos(t * 1.1 + ph), 0.1 * math.sin(t + ph)))
        if i == 8:
            on = ease((t - EV["smaller_light"] + 0.35) / 0.5)
            for wv, lam, z, y in WAVES:
                wv.location = (((t * 6.0) % lam), y, z)
                wv.scale = (max(0.001, on),) * 3
            day8.location = (0, 0, 0) if t < EV["lights_out"] else (0, 0, -5000)
        if i == 9:
            dna.rotation_euler = (0.18, 0.0, t * 0.5)
        if i == 10:
            fall = ease(u)
            sc = 1.0 - 0.93 * fall
            pivot.scale = (sc, sc, sc)
            pivot.location = (0, 2.2 * fall, 0.5 + 0.3 * fall)
            nuc.rotation_euler = (t * 0.8, t * 1.1, 0)
            for e, r, q in ELEC:
                a1, a2 = t * (9 - q) + q * 2.1, q * 1.3 + t * 0.7
                e.location = ATOM_C + Vector((r * math.cos(a1) * math.cos(a2), r * math.sin(a1), r * math.cos(a1) * math.sin(a2)))
            for q, shl in enumerate(SHELLS):
                b = 1.0 + 0.04 * math.sin(t * (3 + q) + q)
                shl.scale = (b, b, b)
    library.pose_person(you, arms_down=arms_down, arms=arms, legs=legs, head_yaw=head)


ANCH_PTS = {"you": (0, 0, 1.08)}
os.makedirs(OUT, exist_ok=True)
frames = FRAMES if FRAMES else list(range(*(RANGE if RANGE else (0, TL.NFRAMES))))
tag = f"_{frames[0]}" if RANGE else ""
anch_path = os.path.join(OUT, f"anchors{tag}.json")
anchors = {}
for f in frames:
    pose(f / TL.FPS)
    bpy.context.view_layer.update()
    v = world_to_camera_view(scene, cam, pivot.matrix_world @ Vector((0, 0, 0.58)))
    anchors[str(f)] = {"you": [round(v.x, 4), round(1 - v.y, 4), v.z > 0]}
json.dump(anchors, open(anch_path, "w"))

if FRAMES:
    for f in frames:
        pose(f / TL.FPS)
        scene.render.filepath = os.path.join(OUT, f"f_{f:04d}.jpg")
        bpy.ops.render.render(write_still=True)
else:
    def _pose_frame(sc, *_):
        pose(sc.frame_current / TL.FPS)

    def _progress(sc, *_):
        if sc.frame_current % 50 == 0:
            print("FRAME", sc.frame_current, flush=True)

    bpy.app.handlers.frame_change_pre.append(_pose_frame)
    bpy.app.handlers.render_post.append(_progress)
    scene.frame_start, scene.frame_end = frames[0], frames[-1]
    scene.render.filepath = os.path.join(OUT, "f_")
    scene.render.use_file_extension = True
    scene.render.use_overwrite = False
    bpy.ops.render.render(animation=True)
print("DONE", len(frames))
