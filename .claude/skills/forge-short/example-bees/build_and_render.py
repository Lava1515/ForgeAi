"""Bee short: a garden breakfast table, built in code, rendered frame by frame from timeline.py.

blender -b --factory-startup -P src/build_and_render.py -- --out <frames dir> [--frames 5,160] [--scale 50] [--step 1]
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
random.seed(4)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection
A = TL.A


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


def noise_bump(nt, b, scale=40.0, strength=0.2, detail=6.0, distortion=0.0, vec=None):
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Distortion"].default_value = distortion
    if vec is not None:
        nt.links.new(vec, n.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    nt.links.new(n.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return n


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
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    o = obj(name, bm, material, loc=loc)
    o.scale = scale
    return o


def lathe(name, profile, material, loc=(0, 0, 0), seg=48):
    """Turn a list of (radius, z) points around the z axis."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z))
                      for i in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(rings[0][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, material, loc=loc)


def box(name, size, material, loc=(0, 0, 0), bevel=0.0, smooth=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=3, affect='EDGES')
    return obj(name, bm, material, smooth=smooth or bool(bevel), loc=loc)


def group(name, loc):
    e = bpy.data.objects.new(name, None)
    col.objects.link(e)
    e.location = loc
    return e


def parent(children, root):
    for c in children:
        c.parent = root


# ------------------------------------------------------------------ materials
def wood_mat():
    m, nt, b = mat("wood", rough=0.55)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.2, 14.0, 6.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 3.0
    n.inputs["Detail"].default_value = 10.0
    n.inputs["Distortion"].default_value = 1.6
    nt.links.new(mp.outputs["Vector"], n.inputs["Vector"])
    r = ramp(nt, n.outputs["Fac"], [(0.25, (0.20, 0.10, 0.045)), (0.5, (0.42, 0.24, 0.11)), (0.62, (0.30, 0.16, 0.07)),
                                    (0.8, (0.55, 0.34, 0.17))])
    nt.links.new(r.outputs["Color"], b.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    nt.links.new(n.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    rr = ramp(nt, n.outputs["Fac"], [(0.3, (0.38, 0.38, 0.38)), (0.8, (0.62, 0.62, 0.62))])
    nt.links.new(rr.outputs["Color"], b.inputs["Roughness"])
    return m


def linen_mat():
    m, nt, b = mat("linen", base=(0.60, 0.55, 0.44), rough=0.9)
    b.inputs["Sheen Weight"].default_value = 0.4
    tc = nt.nodes.new("ShaderNodeTexCoord")
    w1 = nt.nodes.new("ShaderNodeTexWave")
    w1.inputs["Scale"].default_value = 110.0
    w1.inputs["Distortion"].default_value = 0.6
    w2 = nt.nodes.new("ShaderNodeTexWave")
    w2.bands_direction = 'Y'
    w2.inputs["Scale"].default_value = 110.0
    w2.inputs["Distortion"].default_value = 0.6
    for w in (w1, w2):
        nt.links.new(tc.outputs["Object"], w.inputs["Vector"])
    mx = nt.nodes.new("ShaderNodeMath")
    mx.operation = 'MAXIMUM'
    nt.links.new(w1.outputs["Fac"], mx.inputs[0])
    nt.links.new(w2.outputs["Fac"], mx.inputs[1])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.9
    nt.links.new(mx.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    r = ramp(nt, mx.outputs[0], [(0.0, (0.30, 0.27, 0.20)), (1.0, (0.62, 0.57, 0.45))])
    nt.links.new(r.outputs["Color"], b.inputs["Base Color"])
    return m


def ceramic_mat(name, base, speck=True):
    m, nt, b = mat(name, base=base, rough=0.22)
    b.inputs["Coat Weight"].default_value = 0.6
    if speck:
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = 180.0
        r = ramp(nt, n.outputs["Fac"], [(0.62, base), (0.72, tuple(c * 0.45 for c in base))])
        nt.links.new(r.outputs["Color"], b.inputs["Base Color"])
    return m


def skin_mat(name, c0, c1, scale, rough=0.35, bump=0.15, coat=0.0, sss=0.0):
    m, nt, b = mat(name, rough=rough)
    n = noise_bump(nt, b, scale=scale, strength=bump)
    r = ramp(nt, n.outputs["Fac"], [(0.3, c0), (0.7, c1)])
    nt.links.new(r.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Coat Weight"].default_value = coat
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.02, 0.008, 0.004)
        b.inputs["Subsurface Scale"].default_value = 0.2
    return m


# ------------------------------------------------------------------ the set
WOOD, LINEN = wood_mat(), linen_mat()
for i in range(7):  # table planks
    p = box(f"plank{i}", (0.238, 1.5, 0.04), WOOD, loc=(-0.72 + i * 0.24, 0.0, -0.02), bevel=0.004)
    p.rotation_euler.z = random.uniform(-0.004, 0.004)
runner = box("runner", (1.05, 0.46, 0.003), LINEN, loc=(0.0, 0.03, 0.0015))
gm, gnt, gb = mat("grass", rough=0.9)
gn = noise_bump(gnt, gb, scale=9.0, strength=0.6)
gr = ramp(gnt, gn.outputs["Fac"], [(0.3, (0.05, 0.16, 0.03)), (0.55, (0.13, 0.33, 0.06)), (0.8, (0.30, 0.46, 0.10))])
gnt.links.new(gr.outputs["Color"], gb.inputs["Base Color"])
ground = box("ground", (40, 40, 0.02), gm, loc=(0, 0, -0.78))

ITEMS = {}  # name -> list of (object, base scale, vanish order 0..1 or None)

# vase and flower
WHITE = ceramic_mat("cer_white", (0.62, 0.60, 0.54))
BLUE = ceramic_mat("cer_blue", (0.16, 0.30, 0.50))
vase = lathe("vase", [(0.0, 0.0), (0.034, 0.0), (0.045, 0.03), (0.04, 0.085), (0.022, 0.12), (0.026, 0.14), (0.02, 0.14),
                      (0.0, 0.13)], BLUE, loc=(A["flower"][0] + 0.05, A["flower"][1] + 0.05, 0.0))
stem_m, _, _ = mat("stem", base=(0.10, 0.30, 0.06), rough=0.5)
head = group("flower_head", A["flower"])
tilt = Matrix.Rotation(math.radians(52), 4, 'X') @ Matrix.Rotation(math.radians(-18), 4, 'Y')
head.matrix_world = Matrix.Translation(A["flower"]) @ tilt
disc_m = skin_mat("disc", (0.30, 0.16, 0.02), (0.85, 0.52, 0.05), 420.0, rough=0.8, bump=1.0)
disc = sphere("disc", 0.024, disc_m, scale=(1, 1, 0.38), seg=32)
pet_m, pnt, pb = mat("petal", rough=0.45)
ptc = pnt.nodes.new("ShaderNodeTexCoord")
pw = pnt.nodes.new("ShaderNodeTexWave")
pw.inputs["Scale"].default_value = 22.0
pw.bands_direction = 'Y'
pnt.links.new(ptc.outputs["Object"], pw.inputs["Vector"])
pr = ramp(pnt, pw.outputs["Fac"], [(0.0, (0.80, 0.42, 0.01)), (1.0, (0.95, 0.62, 0.03))])
pnt.links.new(pr.outputs["Color"], pb.inputs["Base Color"])
pb.inputs["Subsurface Weight"].default_value = 0.12
pb.inputs["Subsurface Radius"].default_value = (0.02, 0.012, 0.002)
petals = []
for i in range(21):
    a = 2 * math.pi * i / 21
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
    p = obj(f"petal{i}", bm, pet_m)
    p.scale = (0.030, 0.0085, 0.0018)
    p.rotation_euler = (0.0, -0.22 + random.uniform(-0.08, 0.08), a)
    p.location = (0.046 * math.cos(a), 0.046 * math.sin(a), 0.004)
    petals.append(p)
parent([disc] + petals, head)
# stem: from vase mouth to the back of the head
v0 = Vector((A["flower"][0] + 0.05, A["flower"][1] + 0.05, 0.13))
v1 = Vector(A["flower"]) - (tilt.to_3x3() @ Vector((0, 0, 0.004)))
cu = bpy.data.curves.new("stemc", 'CURVE')
cu.dimensions = '3D'
sp = cu.splines.new('BEZIER')
sp.bezier_points.add(1)
sp.bezier_points[0].co, sp.bezier_points[1].co = v0, v1
sp.bezier_points[0].handle_right = v0 + Vector((0, 0, 0.09))
sp.bezier_points[0].handle_left = v0 - Vector((0, 0, 0.05))
sp.bezier_points[1].handle_left = v1 - (tilt.to_3x3() @ Vector((0, 0, 0.07)))
sp.bezier_points[1].handle_right = v1
cu.bevel_depth = 0.0032
stem = bpy.data.objects.new("stem", cu)
col.objects.link(stem)
cu.materials.append(stem_m)

# the bee, sitting on the disc (local +z of the head is "up" from the flower)
bee = group("bee", (0, 0, 0))
bee.parent = head
bee.location = (0.004, -0.002, 0.0125)
fuzz_m = skin_mat("bee_fuzz", (0.55, 0.30, 0.02), (1.0, 0.66, 0.06), 900.0, rough=0.95, bump=1.0)
dark_m = skin_mat("bee_dark", (0.015, 0.012, 0.01), (0.07, 0.05, 0.03), 700.0, rough=0.5, bump=0.6)
ab_m, ant, abb = mat("bee_ab", rough=0.6)
atc = ant.nodes.new("ShaderNodeTexCoord")
aw = ant.nodes.new("ShaderNodeTexWave")
aw.inputs["Scale"].default_value = 230.0
aw.bands_direction = 'X'
ant.links.new(atc.outputs["Object"], aw.inputs["Vector"])
ar = ramp(ant, aw.outputs["Fac"], [(0.45, (0.02, 0.015, 0.01)), (0.55, (1.0, 0.60, 0.03))])
ant.links.new(ar.outputs["Color"], abb.inputs["Base Color"])
noise_bump(ant, abb, scale=900.0, strength=0.8)
wing_m, wnt, wb = mat("wing", base=(0.9, 0.95, 1.0), rough=0.15)
wb.inputs["Alpha"].default_value = 0.16
wing_m.surface_render_method = 'BLENDED'
thorax = sphere("thorax", 0.0042, fuzz_m, loc=(0, 0, 0.0045))
abdomen = sphere("abdomen", 0.0048, ab_m, loc=(-0.0075, 0, 0.0042), scale=(1.45, 1, 0.95))
bhead = sphere("bhead", 0.003, dark_m, loc=(0.0056, 0, 0.004))
eyes = [sphere(f"eye{s}", 0.0014, dark_m, loc=(0.0066, s * 0.0019, 0.0048)) for s in (-1, 1)]
wings = []
for s in (-1, 1):
    w = sphere(f"wing{s}", 1.0, wing_m, loc=(-0.003, s * 0.005, 0.0085), scale=(0.0062, 0.0024, 0.00015), seg=16)
    w.rotation_euler = (s * -0.35, 0.0, s * 0.6)
    wings.append(w)
legs = []
for s in (-1, 1):
    for k, x in enumerate((0.003, 0.0, -0.003)):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.00035, radius2=0.00035, depth=0.006)
        l = obj(f"leg{s}{k}", bm, dark_m, loc=(x, s * 0.0042, 0.002))
        l.rotation_euler = (s * 0.9, 0.0, (k - 1) * 0.35)
        legs.append(l)
parent([thorax, abdomen, bhead] + eyes + wings + legs, bee)
bee.scale = (1.6, 1.6, 1.6)

# honey jar
glass_m, _, glb = mat("glass", base=(1, 1, 1), rough=0.03)
glb.inputs["Transmission Weight"].default_value = 1.0
glb.inputs["IOR"].default_value = 1.45
glb.inputs["Alpha"].default_value = 0.34
glass_m.surface_render_method = 'BLENDED'
honey_m, hnt, hb = mat("honey", base=(0.42, 0.14, 0.004), rough=0.08)
hb.inputs["Subsurface Weight"].default_value = 0.35
hb.inputs["Subsurface Radius"].default_value = (0.05, 0.016, 0.002)
hb.inputs["Subsurface Scale"].default_value = 0.5
hb.inputs["Emission Color"].default_value = (1.0, 0.45, 0.03, 1)
hb.inputs["Emission Strength"].default_value = 0.03
hb.inputs["Coat Weight"].default_value = 1.0
hx, hy = A["honey"][0], A["honey"][1]
jar = lathe("jar", [(0.0, 0.0), (0.046, 0.0), (0.05, 0.008), (0.05, 0.095), (0.04, 0.108), (0.04, 0.122), (0.043, 0.124)],
            glass_m, loc=(hx, hy, 0.0))
honey = lathe("honey_in", [(0.0, 0.003), (0.045, 0.003), (0.0465, 0.01), (0.0465, 0.092), (0.039, 0.106), (0.0, 0.107)], honey_m,
              loc=(hx, hy, 0.0))
lid_m = skin_mat("cork", (0.45, 0.30, 0.16), (0.72, 0.55, 0.34), 260.0, rough=0.9, bump=0.6)
lid = lathe("lid", [(0.0, 0.0), (0.044, 0.0), (0.046, 0.004), (0.046, 0.016), (0.0, 0.018)], lid_m,
            loc=(hx, hy, 0.117))
dip_m = skin_mat("dipwood", (0.55, 0.36, 0.17), (0.78, 0.58, 0.32), 40.0, rough=0.6, bump=0.3)
dipper = lathe("dipper", [(0.0, 0.0), (0.012, 0.004), (0.006, 0.008), (0.014, 0.012), (0.006, 0.016), (0.014, 0.02),
                          (0.006, 0.024), (0.013, 0.028), (0.004, 0.034), (0.0035, 0.15), (0.005, 0.156), (0.0, 0.158)],
               dip_m, loc=(hx - 0.16, hy - 0.10, 0.018), seg=20)
dipper.rotation_euler = (1.5708, 0.0, 0.9)
tag_m, _, _ = mat("tag", base=(0.93, 0.90, 0.80), rough=0.85)

# bowls
def bowl(name, loc, material, r=0.085, h=0.045):
    return lathe(name, [(0.0, 0.004), (r * 0.5, 0.0), (r * 0.62, 0.004), (r, h), (r * 1.02, h + 0.003), (r * 0.94, h),
                        (r * 0.56, 0.012), (0.0, 0.01)], material, loc=loc)


def pile(name, n, loc, make, r=0.055, z0=0.014, layers=2, keep=0):
    out = []
    for i in range(n):
        layer = i * layers // n
        rr = r * (1.0 - 0.33 * layer) * math.sqrt(random.random())
        a = random.uniform(0, 2 * math.pi)
        o = make(i)
        o.location = (loc[0] + rr * math.cos(a), loc[1] + rr * math.sin(a), loc[2] + z0 + layer * 0.011)
        o.rotation_euler = (random.uniform(-0.5, 0.5), random.uniform(-0.5, 0.5), random.uniform(0, 6.28))
        out.append(o)
    return out


alm_m = skin_mat("almond", (0.16, 0.07, 0.025), (0.36, 0.18, 0.07), 90.0, rough=0.7, bump=0.9)
bowl("bowl_alm", (A["almonds"][0], A["almonds"][1], 0.003), WHITE)
alms = pile("alm", 46, (A["almonds"][0], A["almonds"][1], 0.003),
            lambda i: sphere(f"alm{i}", 0.011, alm_m, scale=(1.15, 0.56, 0.36), seg=14), layers=3)
ITEMS["almonds"] = [(o, tuple(o.scale), None if i in (3, 17, 30) else random.random()) for i, o in enumerate(alms)]

blue_m = skin_mat("blueb", (0.012, 0.02, 0.09), (0.08, 0.11, 0.30), 60.0, rough=0.55, bump=0.25)
bowl("bowl_blue", (A["blue"][0], A["blue"][1], 0.003), BLUE)
blues = pile("blue", 70, (A["blue"][0], A["blue"][1], 0.003),
             lambda i: sphere(f"blue{i}", random.uniform(0.0075, 0.0095), blue_m, scale=(1, 1, 0.88), seg=14), layers=3)
ITEMS["blue"] = [(o, tuple(o.scale), None if i % 12 == 0 else random.random()) for i, o in enumerate(blues)]

cher_m, cnt, cb = mat("cherry", base=(0.42, 0.01, 0.03), rough=0.12)
cb.inputs["Coat Weight"].default_value = 1.0
cb.inputs["Subsurface Weight"].default_value = 0.3
cb.inputs["Subsurface Radius"].default_value = (0.03, 0.004, 0.003)
plate = lathe("plate", [(0.0, 0.004), (0.05, 0.0), (0.085, 0.01), (0.087, 0.012), (0.05, 0.006), (0.0, 0.006)], WHITE,
              loc=(A["cherry"][0], A["cherry"][1], 0.003))
chers = []
for i in range(13):
    a, rr = random.uniform(0, 6.28), 0.05 * math.sqrt(random.random())
    c = sphere(f"cher{i}", 0.0115, cher_m, loc=(A["cherry"][0] + rr * math.cos(a), A["cherry"][1] + rr * math.sin(a),
                                                 0.021), scale=(1, 1, 0.92), seg=18)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.0007, radius2=0.0007, depth=0.035)
    s = obj(f"cstem{i}", bm, stem_m)
    s.parent = c
    s.location = (0.004, 0, 0.026)
    s.rotation_euler = (random.uniform(-0.5, 0.5), random.uniform(0.1, 0.6), 0)
    chers.append(c)
ITEMS["cherry"] = [(o, tuple(o.scale), None if i in (2, 9) else random.random()) for i, o in enumerate(chers)]

apples = []
for i, (dx, dy, yaw, hgt) in enumerate([(-0.06, 0.0, 20, 0.078), (0.045, 0.03, 140, 0.082), (0.0, -0.085, 250, 0.074)]):
    ap = library.model(col, "food_apple_01", loc=(A["apples"][0] + dx, A["apples"][1] + dy, 0.003), height=hgt,
                       yaw_deg=yaw, name=f"apple{i}")
    apples.append(ap)
ITEMS["apples"] = [(apples[0], tuple(apples[0].scale), 0.2), (apples[1], tuple(apples[1].scale), 0.7),
                   (apples[2], tuple(apples[2].scale), "small")]

# bread, croissant, cereal, chocolate
board = box("board", (0.36, 0.24, 0.016), wood_mat(), loc=(A["bread"][0], A["bread"][1], 0.011), bevel=0.006)
crust, cnt2, cb2 = mat("crust", rough=0.7)
ctc = cnt2.nodes.new("ShaderNodeTexCoord")
cw = cnt2.nodes.new("ShaderNodeTexWave")
cw.inputs["Scale"].default_value = 5.0
cw.inputs["Distortion"].default_value = 1.2
cw.bands_direction = 'DIAGONAL'
cnt2.links.new(ctc.outputs["Object"], cw.inputs["Vector"])
cr = ramp(cnt2, cw.outputs["Fac"], [(0.0, (0.40, 0.19, 0.05)), (0.80, (0.55, 0.29, 0.08)), (0.94, (0.62, 0.36, 0.12)), (1.0, (0.86, 0.74, 0.52))])
cnt2.links.new(cr.outputs["Color"], cb2.inputs["Base Color"])
cbump = cnt2.nodes.new("ShaderNodeBump")
cbump.inputs["Strength"].default_value = 0.5
cnt2.links.new(cw.outputs["Fac"], cbump.inputs["Height"])
cnt2.links.new(cbump.outputs["Normal"], cb2.inputs["Normal"])
loaf = sphere("loaf", 0.06, crust, loc=(A["bread"][0] - 0.03, A["bread"][1] + 0.02, 0.062), scale=(1.9, 0.95, 0.72), seg=40)
loaf.rotation_euler.z = 0.5
crois = library.model(col, "croissant", loc=(A["bread"][0] + 0.09, A["bread"][1] - 0.07, 0.019), height=0.058, yaw_deg=35)
bowl("bowl_cer", (A["cereal"][0], A["cereal"][1], 0.003), WHITE, r=0.09, h=0.05)
milk_m, _, mb = mat("milk", base=(0.95, 0.93, 0.88), rough=0.2)
mb.inputs["Subsurface Weight"].default_value = 0.6
lathe("milk", [(0.0, 0.03), (0.07, 0.03), (0.071, 0.032), (0.0, 0.033)], milk_m, loc=(A["cereal"][0], A["cereal"][1], 0.003))
flake = skin_mat("flake", (0.62, 0.36, 0.10), (0.92, 0.66, 0.24), 300.0, rough=0.65, bump=0.8)
pile("flake", 60, (A["cereal"][0], A["cereal"][1], 0.022),
     lambda i: sphere(f"fl{i}", 0.0095, flake, scale=(1, random.uniform(0.6, 1), 0.22), seg=10), r=0.06, layers=1)
foil_m, fnt, fb = mat("foil", base=(0.82, 0.82, 0.84), rough=0.28, Metallic=1.0)
noise_bump(fnt, fb, scale=60.0, strength=0.7, detail=8.0)
foil = box("foil", (0.20, 0.11, 0.002), foil_m, loc=(A["choc"][0], A["choc"][1], 0.004))
foil.rotation_euler.z = -0.3
choc_m = skin_mat("choc", (0.09, 0.04, 0.02), (0.17, 0.08, 0.04), 30.0, rough=0.3, bump=0.05, coat=0.4)
cg = group("chocbar", (A["choc"][0], A["choc"][1], 0.006))
cg.rotation_euler.z = -0.3
sq = []
for ix in range(5):
    for iy in range(3):
        if ix == 4 and iy == 2:
            continue  # one square already eaten
        s = box(f"sq{ix}{iy}", (0.030, 0.030, 0.009), choc_m, loc=((ix - 2) * 0.032, (iy - 1) * 0.032, 0.0045),
                bevel=0.004)
        sq.append(s)
parent(sq, cg)
# a cup of tea for the far corner (plain dressing)
cup = lathe("cup", [(0.0, 0.004), (0.026, 0.0), (0.03, 0.004), (0.042, 0.07), (0.043, 0.072), (0.039, 0.07), (0.027, 0.01),
                    (0.0, 0.008)], WHITE, loc=(0.44, -0.02, 0.003))
tea_m, _, tb = mat("tea", base=(0.30, 0.12, 0.03), rough=0.05)
lathe("tea", [(0.0, 0.058), (0.039, 0.058), (0.0, 0.0585)], tea_m, loc=(0.44, -0.02, 0.003))

# ------------------------------------------------------------------ light and camera
library.hdri(scene, "meadow_2", strength=0.9, rotation_deg=205, visible=True)
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", 'SUN'))
col.objects.link(sun)
sun.data.energy = 2.3
sun.data.angle = math.radians(3.0)
sun.data.color = (1.0, 0.93, 0.80)
sun.rotation_euler = (math.radians(52), math.radians(8), math.radians(140))
fill = bpy.data.objects.new("fill", bpy.data.lights.new("fill", 'AREA'))
col.objects.link(fill)
fill.data.energy = 14
fill.data.size = 1.2
fill.data.color = (0.75, 0.86, 1.0)
fill.location = (-0.9, -1.0, 0.8)
fill.rotation_euler = (math.radians(55), 0, math.radians(-40))

for pid, px, py, ph in (("potted_plant_02", -1.0, 1.7, 1.25), ("potted_plant_04", 0.95, 2.0, 1.4), ("potted_plant_01", 0.1, 2.6, 1.3)):
    library.model(col, pid, loc=(px, py, -0.77), height=ph)
library.model(col, "jacaranda_tree", loc=(-2.5, 7.0, -0.77), height=6.0)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
col.objects.link(cam)
scene.camera = cam
cam.data.sensor_width = 36
cam.data.dof.use_dof = True
cam.data.clip_start = 0.01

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
for k, v in (("taa_render_samples", int(arg("--samples", "32"))), ("use_raytracing", True), ("use_shadows", True)):
    try:
        setattr(ee, k, v)
    except Exception:
        pass


def ease(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def lerp(a, b, u):
    return Vector(a) + (Vector(b) - Vector(a)) * u


def vanish(t, t0, order, dur=1.1):
    """Scale factor of a thing that goes at t0 (+ its own small delay): a short swell, then nothing."""
    ts = t0 + order * dur
    if t < ts:
        return 1.0
    u = (t - ts) / 0.22
    if u >= 1.0:
        return 0.0
    return (1.0 + 0.25 * math.sin(u * math.pi)) * (1.0 - u * u)


GO = {"almonds": TL.EV["almonds_go"], "apples": TL.EV["apples_go"], "blue": TL.EV["blue_go"], "cherry": TL.EV["cherry_go"]}
ANCH = {"flower": A["flower"], "honey": (hx, hy, 0.13), "almonds": A["almonds"], "apples": (A["apples"][0], A["apples"][1], 0.09),
        "blue": A["blue"], "cherry": A["cherry"], "bread": (A["bread"][0], A["bread"][1], 0.13),
        "cereal": (A["cereal"][0], A["cereal"][1], 0.07), "choc": A["choc"], "centre": A["centre"]}


def pose(t):
    s = TL.shot_at(t)
    u = ease((t - s["a"]) / max(s["b"] - s["a"], 1e-6))
    u = 0.08 + 0.84 * u if s["b"] - s["a"] > 2.0 else u  # never fully stop inside a shot
    c, l = lerp(s["c0"], s["c1"], u), lerp(s["l0"], s["l1"], u)
    c += Vector((0.0015 * math.sin(t * 1.7), 0.0, 0.0012 * math.sin(t * 2.3)))  # a hand-held breath
    cam.location = c
    cam.rotation_euler = (l - c).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = s["lens"]
    cam.data.dof.focus_distance = (l - c).length
    cam.data.dof.aperture_fstop = s["fstop"]
    # the bee: wings beat, body bobs, then it is gone
    g = TL.EV["bee_gone"]
    k = vanish(t, g, 0.0)
    if t > S12:
        k = 0.0
    bee.scale = (1.6 * k,) * 3
    bee.rotation_euler = (0.0, 0.04 * math.sin(t * 9), 0.5 + 0.25 * math.sin(t * 1.3))
    for i, w in enumerate(wings):
        sgn = -1 if i == 0 else 1
        w.rotation_euler = (sgn * (-0.35 + 0.5 * math.sin(t * 95)), 0.0, sgn * 0.6)
    # the flower nods when the bee leaves
    nod = 0.07 * math.exp(-(t - g) * 2.5) * math.sin((t - g) * 14) if t >= g else 0.0
    head.matrix_world = Matrix.Translation(A["flower"]) @ tilt @ Matrix.Rotation(nod, 4, 'X')
    for name, items in ITEMS.items():
        for o, base, order in items:
            if order is None:
                k = 1.0
            elif order == "small":
                k = 1.0 - 0.3 * ease((t - GO[name] - 0.6) / 0.8)
            else:
                k = vanish(t, GO[name], order)
            o.scale = tuple(b * k for b in base)
    # the sun drifts a little with the days, so the shadows move
    d = TL.day_at(t) / 365.0
    sun.rotation_euler = (math.radians(52 - 6 * d), math.radians(8), math.radians(140 + 26 * d))


S12 = TL.S(12)
os.makedirs(OUT, exist_ok=True)
frames = FRAMES if FRAMES else list(range(*(RANGE if RANGE else (0, TL.NFRAMES))))
anch_path = os.path.join(OUT, "anchors.json")
anchors = json.load(open(anch_path)) if os.path.exists(anch_path) else {}
for f in frames:
    t = f / TL.FPS
    pose(t)
    bpy.context.view_layer.update()
    rec = {}
    for name, p in ANCH.items():
        v = world_to_camera_view(scene, cam, Vector(p))
        rec[name] = [round(v.x, 4), round(1 - v.y, 4), v.z > 0]
    anchors[str(f)] = rec
json.dump(anchors, open(anch_path, "w"))

if FRAMES:
    # A few loose test frames: one still each.
    for f in frames:
        pose(f / TL.FPS)
        scene.render.filepath = os.path.join(OUT, f"f_{f:04d}.jpg")
        bpy.ops.render.render(write_still=True)
else:
    # A range: ONE animation render. Blender keeps the scene on the card between frames, which measured about
    # twice as fast as a still per frame with the same picture (2026-11-21, 976 frames compared). pose(t) runs
    # before every frame. A frame already on disk is skipped, so a stopped range resumes by running it again.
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
