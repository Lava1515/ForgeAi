"""Kids demo, 5 seconds: three balls drop into three matching cups on a toy table, counted one, two, three.
Everything is built in code except the rubber duck and the light (both CC0, from the ForgeAi asset library).

blender -b --factory-startup -P build_and_render.py -- --out <frames dir> [--frames 0,30] [--range 0,149] [--scale 50] [--engine cycles|eevee] [--samples 96] [--threshold 0.03]
The worked example of the kids route's toy-table look (kids.md section 5). Copy its structure, not its toys or story.
claude-pro · claude-fable-5-2, 2026-12-04.
"""
import bpy, bmesh, sys, os, math, json, random
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, "C:/code/ForgeAi")
import timeline as TL
from blender_worker.codebuilt import library

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = arg("--out", os.path.join(TL.HERE, "frames"))
SCALE = int(arg("--scale", "100"))
ENGINE = arg("--engine", "cycles")
SAMPLES = int(arg("--samples", "96"))
THRESHOLD = float(arg("--threshold", "0.03"))
FRAMES = [int(x) for x in arg("--frames").split(",")] if arg("--frames") else None
RANGE = [int(x) for x in arg("--range").split(",")] if arg("--range") else None
FPS, N = TL.FPS, TL.N
random.seed(11)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

# ------------------------------------------------------------------ the story, in seconds
LAND = TL.LAND                      # when each ball lands in its cup: on its spoken number
PARTY = TL.PARTY                    # confetti, everybody hops
CUP_X = [-0.19, 0.0, 0.19]
COLOURS = [(0.95, 0.10, 0.12), (1.0, 0.72, 0.03), (0.06, 0.38, 0.95)]   # red, yellow, blue
BALL_R, REST_Z, DROP_Z = 0.046, 0.054, 0.80


# ------------------------------------------------------------------ helpers
def mat(name, base, rough=0.3, coat=0.0, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.08
    for k, v in kw.items():
        b.inputs[k].default_value = v
    return m


def plastic(name, base):
    m = mat(name, base, rough=0.22, coat=0.6)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Subsurface Weight"].default_value = 0.08
    b.inputs["Subsurface Radius"].default_value = (0.02, 0.02, 0.02)
    return m


def obj(name, bm, material, smooth=True, parent=None, bevel=0.0, subsurf=0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    for m in (material if isinstance(material, (list, tuple)) else [material]):
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    if parent:
        o.parent = parent
    if bevel:
        mod = o.modifiers.new("bevel", 'BEVEL')
        mod.width, mod.segments, mod.limit_method, mod.angle_limit = bevel, 4, 'ANGLE', math.radians(40)
    if subsurf:
        mod = o.modifiers.new("sub", 'SUBSURF')
        mod.levels = mod.render_levels = subsurf
    return o


def lathe(profile, steps=64):
    """Spin a list of (radius, z) points round Z into a closed surface."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / steps), r * math.sin(2 * math.pi * i / steps), z)) for i in range(steps)])
    for a, b in zip(rings, rings[1:]):
        for i in range(steps):
            j = (i + 1) % steps
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[i], b[0], a[j]))
            else:
                bm.faces.new((a[i], b[i], b[j], a[j]))
    return bm


def sphere(radius, scale=(1, 1, 1), loc=(0, 0, 0), seg=32):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=radius, matrix=Matrix.Translation(loc) @ Matrix.Diagonal((*scale, 1)))
    return bm


def box(size, loc=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(loc) @ Matrix.Diagonal((*size, 1)))
    return bm


def torus(R, r, loc=(0, 0, 0), seg=48, tseg=16, arc=(0.0, 360.0), plane='XY'):
    bm = bmesh.new()
    closed = arc[1] - arc[0] >= 359.9
    n = seg if closed else seg + 1
    loops = []
    for i in range(n):
        a = math.radians(arc[0] + (arc[1] - arc[0]) * i / seg)
        loop = []
        for j in range(tseg):
            b = 2 * math.pi * j / tseg
            x, y, z = (R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)
            p = Vector((x, y, z)) if plane == 'XY' else Vector((x, z, y))
            loop.append(bm.verts.new(p + Vector(loc)))
        loops.append(loop)
    for i in range(n if closed else n - 1):
        A, B = loops[i], loops[(i + 1) % n]
        for j in range(tseg):
            bm.faces.new((A[j], B[j], B[(j + 1) % tseg], A[(j + 1) % tseg]))
    return bm


# ------------------------------------------------------------------ materials
def wood():
    m = mat("wood", (0.8, 0.6, 0.38), rough=0.42, coat=0.25)
    nt, b = m.node_tree, m.node_tree.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.0, 6.0, 1.0)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.0
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Distortion"].default_value = 0.3
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 1.1
    wave.inputs["Distortion"].default_value = 1.4
    wave.inputs["Detail"].default_value = 3.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.2, (0.74, 0.53, 0.31, 1)
    e[1].position, e[1].color = 0.85, (0.90, 0.72, 0.49, 1)
    mix = nt.nodes.new("ShaderNodeMath")
    mix.operation = 'ADD'
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = 0.5
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], wave.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], mix.inputs[0])
    nt.links.new(wave.outputs["Fac"], mix.inputs[1])
    nt.links.new(mix.outputs[0], mul.inputs[0])
    nt.links.new(mul.outputs[0], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(mul.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def wall_mat():
    """Sky blue at the bottom to soft lilac at the top, a little lighter than the toys so they stand out."""
    m = mat("wall", (0.45, 0.8, 1.0), rough=0.9)
    nt, b = m.node_tree, m.node_tree.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = 0.0, 1.6
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.30, 0.74, 1.0, 1)
    e[1].position, e[1].color = 1.0, (0.78, 0.66, 1.0, 1)
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    return m


M_DARK = mat("eye", (0.01, 0.01, 0.015), rough=0.08, coat=1.0)
M_WHITE = mat("white", (1, 1, 1), rough=0.2, **{"Emission Color": (1, 1, 1, 1), "Emission Strength": 0.6})
M_CHEEK = mat("cheek", (1.0, 0.45, 0.55), rough=0.6)

# ------------------------------------------------------------------ the set
table = obj("table", lathe([(0, -0.05), (0.84, -0.05), (0.86, -0.03), (0.86, -0.012), (0.848, 0.0), (0, 0.0)], steps=96), wood())
wall = obj("wall", box((6.0, 0.05, 4.0), loc=(0, 1.9, 1.2)), wall_mat())
floor = obj("floor", box((6.0, 6.0, 0.05), loc=(0, 0, -0.8)), mat("floor", (0.35, 0.72, 0.95), rough=0.8))
# Soft shapes on the wall, out of focus: depth without anything to read.
for i, (x, z, r, c) in enumerate([(-0.75, 1.15, 0.30, (1.0, 0.78, 0.25)), (0.7, 1.5, 0.22, (1.0, 0.55, 0.7)), (0.35, 0.72, 0.16, (0.55, 0.95, 0.6)),
                                  (-0.3, 1.75, 0.14, (1.0, 1.0, 1.0)), (-0.95, 0.55, 0.12, (1.0, 0.55, 0.7)), (1.05, 0.9, 0.18, (1.0, 0.9, 0.4))]):
    obj(f"dot{i}", sphere(r, scale=(1, 0.12, 1), loc=(x, 1.84, z)), mat(f"dot{i}", c, rough=0.7))

# Toys at the back of the table, for a lived-in playroom: a ring stacker and a block pile.
peg = obj("peg", lathe([(0, 0), (0.016, 0), (0.016, 0.21), (0.012, 0.225), (0, 0.228)], 32), mat("peg", (0.95, 0.85, 0.6), rough=0.4), bevel=0.002)
peg.location = (0.44, 0.42, 0)
for i, c in enumerate([(0.6, 0.25, 0.9), (0.1, 0.75, 0.45), (1.0, 0.5, 0.1), (1.0, 0.25, 0.5)]):
    ring = obj(f"ring{i}", torus(0.075 - i * 0.012, 0.022, loc=(0, 0, 0.024 + i * 0.044)), plastic(f"ring{i}", c), parent=peg)
for i, (x, y, z, rot, c) in enumerate([(-0.5, 0.40, 0.045, 12, (0.1, 0.75, 0.45)), (-0.40, 0.44, 0.045, -20, (1.0, 0.5, 0.1)),
                                       (-0.46, 0.42, 0.135, 30, (0.6, 0.25, 0.9)), (-0.62, 0.3, 0.045, 50, (1.0, 0.25, 0.5))]):
    b = obj(f"block{i}", box((0.09, 0.09, 0.09)), plastic(f"block{i}", c), smooth=False, bevel=0.009)
    b.location, b.rotation_euler = (x, y, z), (0, 0, math.radians(rot))


# ------------------------------------------------------------------ cups with faces, and their balls
def make_cup(i):
    c = COLOURS[i]
    root = bpy.data.objects.new(f"cup{i}", None)
    col.objects.link(root)
    root.location = (CUP_X[i], 0, 0)
    body = obj(f"cup{i}.body", lathe([(0, 0), (0.05, 0), (0.058, 0.004), (0.072, 0.068), (0.072, 0.074), (0.066, 0.074), (0.054, 0.012), (0, 0.008)], 64),
               plastic(f"cup{i}", c), parent=root, bevel=0.0015)
    eyes = []
    for s in (-1, 1):
        e = bpy.data.objects.new(f"cup{i}.eye{s}", None)
        col.objects.link(e)
        e.parent = root
        e.location = (s * 0.026, -0.0655, 0.043)
        obj(f"cup{i}.eye{s}.m", sphere(0.0115, scale=(1, 0.5, 1.12)), M_DARK, parent=e)
        obj(f"cup{i}.eye{s}.h", sphere(0.0036, loc=(-0.0035, -0.0055, 0.0045), seg=16), M_WHITE, parent=e)
        ck = obj(f"cup{i}.cheek{s}", sphere(0.0095, scale=(1.15, 0.2, 0.8)), M_CHEEK, parent=root)
        ck.location = (s * 0.046, -0.0575, 0.027)
        ck.rotation_euler = (0, 0, s * math.radians(38))
        eyes.append(e)
    mouth = obj(f"cup{i}.mouth", torus(0.011, 0.0026, arc=(200, 340), plane='XZ', seg=20, tseg=10), M_DARK, parent=root)
    mouth.location = (0, -0.0635, 0.031)
    ball = obj(f"ball{i}", sphere(BALL_R, seg=48), plastic(f"ball{i}", c))
    return {"root": root, "eyes": eyes, "mouth": mouth, "ball": ball}

CUPS = [make_cup(i) for i in range(3)]

duck = library.model(col, "rubber_duck_toy", loc=(0.13, -0.30, 0), height=0.105, yaw_deg=float(arg("--duck-yaw", "330")))
DUCK_AT = Vector((0.13, -0.30, 0))
DUCK_YAW = duck.rotation_euler.z

# confetti: small bright cards that fly up from behind the cups at the party
CONF = []
PAL = COLOURS + [(0.1, 0.75, 0.45), (1.0, 0.3, 0.6), (0.6, 0.25, 0.9), (1.0, 1.0, 1.0)]
for i in range(90):
    c = PAL[i % len(PAL)]
    o = obj(f"conf{i}", box((0.022, 0.014, 0.0012)), mat(f"conf{i}", c, rough=0.4, **{"Emission Color": (*c, 1), "Emission Strength": 0.35}), smooth=False)
    CONF.append((o, Vector((random.uniform(-0.3, 0.3), random.uniform(0.02, 0.2), 0.02)),
                 Vector((random.uniform(-0.75, 0.75), random.uniform(-0.45, 0.2), random.uniform(2.2, 3.6))),
                 Vector((random.uniform(-9, 9), random.uniform(-9, 9), random.uniform(-9, 9))), random.uniform(0.0, 0.22)))

# ------------------------------------------------------------------ light and camera
library.hdri(scene, "studio_small_08", strength=0.45, rotation_deg=40, visible=False, background=(0.45, 0.8, 1.0))


def area(name, loc, target, energy, size, colour=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA')
    l.energy, l.size, l.color = energy, size, colour
    o = bpy.data.objects.new(name, l)
    o.location = loc
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y')
    col.objects.link(o)

area("key", (-0.9, -1.0, 1.5), (0, 0, 0.05), 16, 1.1, (1.0, 0.96, 0.9))
area("fill", (1.2, -0.9, 0.7), (0, 0, 0.1), 4, 1.4, (0.85, 0.92, 1.0))
area("rim", (0.3, 1.2, 1.1), (0, 0, 0.08), 10, 0.8, (1.0, 0.95, 1.0))
area("wall", (0, 0.4, 2.2), (0, 1.9, 1.0), 22, 2.5)

cam_d = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_d)
col.objects.link(cam)
scene.camera = cam
cam_d.lens, cam_d.sensor_fit, cam_d.sensor_height, cam_d.sensor_width = 38, 'VERTICAL', 36, 36
cam_d.dof.use_dof, cam_d.dof.aperture_fstop = True, 7.0
cam.rotation_mode = 'QUATERNION'

r = scene.render
r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps = 1080, 1920, SCALE, FPS
r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.compression = 'PNG', 'RGB', 15
scene.view_settings.view_transform, scene.view_settings.look = 'Standard', 'None'
if ENGINE == "cycles":
    r.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                break
        except TypeError:
            continue
    scene.cycles.device = 'GPU'
    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling, scene.cycles.adaptive_threshold = True, THRESHOLD
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.glossy_bounces = 6, 3, 4
    r.use_persistent_data = True
else:
    r.engine = 'BLENDER_EEVEE'
    scene.eevee.taa_render_samples = 48
    try:
        scene.eevee.use_raytracing = True
    except AttributeError:
        pass


# ------------------------------------------------------------------ pose(t): everything is a pure function of time
def ease(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def ball_state(i, t):
    """(z of the ball's centre above the cup base, squash in z) with no cup motion added."""
    L = LAND[i]
    t0 = L - 0.62
    if t < t0:
        return DROP_Z + 0.4, 1.0
    if t < L:
        u = (t - t0) / (L - t0)
        return REST_Z + (DROP_Z - REST_Z) * (1 - u * u), 1.0 + 0.16 * u
    tau = t - L
    z = REST_Z
    if tau < 0.30:
        v = tau / 0.30
        z += 0.105 * 4 * v * (1 - v)
    elif tau < 0.48:
        v = (tau - 0.30) / 0.18
        z += 0.03 * 4 * v * (1 - v)
    squash = 1.0 - 0.34 * math.exp(-tau / 0.035) - (0.14 * math.exp(-(tau - 0.30) / 0.03) if tau >= 0.30 else 0.0)
    return z, squash


def party_hop(i, t):
    """Everybody hops in a wave once the third ball is in."""
    tau = t - PARTY - i * 0.09
    if tau < 0:
        return 0.0
    return 0.07 * abs(math.sin(tau * math.pi / 0.36)) * math.exp(-tau * 0.55)


ANCHORS = {}

def pose(f):
    t = f / FPS
    # camera: a slow push in and a small drift to the right, then a tiny lift at the party
    k = ease(t / 5.0)
    pos = Vector((-0.10 + 0.16 * k, -1.08 + 0.12 * k, 0.56 - 0.05 * k + 0.02 * ease((t - PARTY) / 0.5)))
    look = Vector((0.02, 0.0, 0.19 - 0.03 * k))
    cam.location = pos
    cam.rotation_quaternion = (look - pos).to_track_quat('-Z', 'Y')
    cam_d.dof.focus_distance = (Vector((0, -0.05, 0.06)) - pos).length

    for i, c in enumerate(CUPS):
        L = LAND[i]
        tau = t - L
        hop = party_hop(i, t)
        # the cup: a jelly wobble when its ball lands
        wob = 0.13 * math.exp(-tau * 7.0) * math.cos(tau * 2 * math.pi * 3.4) if tau >= 0 else 0.0
        sz = 1.0 - wob
        sxy = 1.0 / math.sqrt(sz)
        c["root"].scale = (sxy, sxy, sz)
        c["root"].location = (CUP_X[i], 0, hop)
        # the face: wide eyes while the ball comes, happy squint after it lands and at the party
        wide = ease((t - (L - 0.55)) / 0.2) * (1 - ease((t - L) / 0.05)) if t < L + 0.1 else 0.0
        happy = max(ease(tau / 0.06) * (1 - ease((tau - 0.55) / 0.2)) if tau >= 0 else 0.0, ease((t - PARTY) / 0.1))
        for e in c["eyes"]:
            s = 1.0 + 0.3 * wide
            e.scale = (s * (1 + 0.15 * happy), s, s * (1 - 0.68 * happy))
            e.location.z = 0.043 + 0.004 * wide
        m = 1.0 + 0.9 * happy
        c["mouth"].scale = (m, 1, m)
        # the ball
        z, sq = ball_state(i, t)
        if t >= L:
            z += hop * 1.5
        c["ball"].location = (CUP_X[i], 0, z)
        bxy = 1.0 / math.sqrt(max(sq, 0.3))
        c["ball"].scale = (bxy, bxy, sq)

    # the duck: a small hop each time a ball lands, a big hop and a spin at the party
    dz, yaw = 0.0, 0.0
    for L in LAND:
        tau = t - L - 0.05
        if 0 <= tau < 0.3:
            dz += 0.035 * 4 * (tau / 0.3) * (1 - tau / 0.3)
    tau = t - PARTY
    if tau >= 0:
        v = min(1.0, tau / 0.7)
        dz += 0.07 * 4 * v * (1 - v)
        yaw = 2 * math.pi * ease(v)
        tau2 = tau - 0.7
        if tau2 >= 0:
            dz += 0.04 * abs(math.sin(tau2 * math.pi / 0.3)) * math.exp(-tau2 * 2.0)
    duck.location = DUCK_AT + Vector((0, 0, dz))
    duck.rotation_euler.z = DUCK_YAW + yaw

    for o, p0, v0, spin, delay in CONF:
        tau = t - PARTY - delay
        if tau < 0:
            o.scale = (0, 0, 0)
            continue
        o.scale = (1, 1, 1)
        drag = (1 - math.exp(-1.6 * tau)) / 1.6
        p = p0 + v0 * drag + Vector((0.05 * math.sin(tau * 5 + spin.x), 0, -0.55 * tau * tau))
        o.location = p
        o.rotation_euler = (spin.x * tau, spin.y * tau, spin.z * tau)

    bpy.context.view_layer.update()
    pts = {}
    for i in range(3):
        w = Vector((CUP_X[i], 0.0, 0.335))
        v = world_to_camera_view(scene, cam, w)
        pts[f"num{i}"] = [round(v.x, 5), round(1 - v.y, 5)]
    ANCHORS[f] = pts


frames = FRAMES if FRAMES else list(range(RANGE[0], RANGE[1] + 1)) if RANGE else list(range(N))
os.makedirs(OUT, exist_ok=True)
if FRAMES or "--no-render" in argv:
    # Loose test frames: one still each.
    for f in frames:
        scene.frame_set(f)
        pose(f)
        if "--no-render" in argv:
            continue
        r.filepath = os.path.join(OUT, f"f_{f:04d}.png")
        bpy.ops.render.render(write_still=True)
else:
    # A range: ONE animation render (SKILL.md section 9). pose(f) runs before every frame and saves the number
    # points as it goes. A frame already on disk is skipped, so a stopped range resumes by running it again.
    def _pose_frame(sc, *_):
        pose(sc.frame_current)

    bpy.app.handlers.frame_change_pre.append(_pose_frame)
    scene.frame_start, scene.frame_end = frames[0], frames[-1]
    r.filepath = os.path.join(OUT, "f_")
    r.use_file_extension = True
    r.use_overwrite = False
    bpy.ops.render.render(animation=True)
    bpy.app.handlers.frame_change_pre.remove(_pose_frame)
    for f in frames:                    # a frame skipped on a resumed run still needs its points
        if f not in ANCHORS:
            scene.frame_set(f)
            pose(f)
anch = os.path.join(OUT, "anchors.json")
old = json.load(open(anch)) if os.path.exists(anch) else {}
old.update({str(k): v for k, v in ANCHORS.items()})
json.dump(old, open(anch, "w"))
print("RENDERED", len(frames), "frames to", OUT)