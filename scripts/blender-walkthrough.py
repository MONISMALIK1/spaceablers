# Spaceablers walkthrough: a visitor walks in off the street, through the glass entrance and into the space,
# with a camera following at eye level. Runs on a .blend made by scripts/blender-build.py.
#
#   Blender --background blender/office-modern.blend --python scripts/blender-walkthrough.py -- \
#       blender/office-modern.json blender/office-walkthrough.mp4 [--stills 1,120,240]
#
# --stills renders only those frames as PNGs (quick check); otherwise renders the whole film.
import bpy, bmesh, json, math, os, sys
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index('--') + 1:]
S = json.load(open(ARGS[0])); OUT = os.path.abspath(ARGS[1])
STILLS = [int(x) for x in ARGS[ARGS.index('--stills') + 1].split(',')] if '--stills' in ARGS else None
W, D, H = S['W'], S['D'], 2.8
FPS, SPEED, STRIDE = 24, 1.25, 0.68       # m/s and metres per step
scn = bpy.context.scene
def P(x, y, z=0.0): return Vector((x, -y, z))
def col(name):
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if c.name not in scn.collection.children: scn.collection.children.link(c)
    return c
def lin(h):
    h = h.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v] + [1]
def mat(name, color, rough=0.6, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = lin(color); b.inputs['Roughness'].default_value = rough
    if emit: b.inputs['Emission Color'].default_value = lin(color); b.inputs['Emission Strength'].default_value = emit
    return m
def mesh(name, build, m, parent=None, loc=(0, 0, 0), collection='Visitor'):
    bm = bmesh.new(); build(bm); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m)
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); o.location = loc; o.parent = parent; col(collection).objects.link(o); return o
def empty(name, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, None); o.empty_display_size = 0.08; o.location = loc; o.parent = parent
    col('Visitor').objects.link(o); return o
def cyl(r1, r2, h, z):  # tapered limb, centred at z
    def f(bm):
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=r1, radius2=r2, depth=h)
        bmesh.ops.translate(bm, vec=(0, 0, z), verts=r['verts'])
    return f
def ball(r, z=0.0, sx=1, sy=1, sz=1, y=0.0):
    def f(bm):
        res = bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r)
        bmesh.ops.transform(bm, matrix=Matrix.Translation((0, y, z)) @ Matrix.Diagonal((sx, sy, sz, 1)), verts=res['verts'])
    return f
def cube(sx, sy, sz, x=0, y=0, z=0):
    def f(bm):
        res = bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.transform(bm, matrix=Matrix.Translation((x, y, z)) @ Matrix.Diagonal((sx, sy, sz, 1)), verts=res['verts'])
        bmesh.ops.bevel(bm, geom=res['verts'], offset=min(sx, sy, sz) * 0.3, segments=2, affect='VERTICES')
    return f

# ---------------------------------------------------------------- the visitor: a simple jointed figure, 1.8 m, facing local +Y
shirt, trousers, skin = mat('Shirt', '#2f4a6d', 0.8), mat('Trousers', '#2b2d31', 0.8), mat('Skin', '#c99b78', 0.5)
shoes, hair, bag = mat('Shoes', '#1b1b1d', 0.4), mat('Hair', '#2a1f1a', 0.9), mat('Folio', '#6e4b2e', 0.5)
root = empty('Visitor')
hips = empty('Hips', root, (0, 0, 0.95))
mesh('Pelvis', cube(0.33, 0.2, 0.2, z=0.0), trousers, hips)
mesh('Torso', cyl(0.165, 0.2, 0.52, 0.3), shirt, hips).scale = (1, 0.62, 1)
mesh('Neck', cyl(0.05, 0.048, 0.1, 0.6), skin, hips)
mesh('Head', ball(0.1, 0.75, sz=1.12, sy=1.0), skin, hips)
mesh('Hair', ball(0.104, 0.785, sz=0.85, y=-0.012), hair, hips)
LIMB = {}
for side, sx in (('L', 1), ('R', -1)):
    th = empty('Thigh.' + side, hips, (0.095 * sx, 0, -0.02)); LIMB['thigh' + side] = th
    mesh('Thigh mesh.' + side, cyl(0.06, 0.078, 0.45, -0.22), trousers, th)
    kn = empty('Knee.' + side, th, (0, 0, -0.44)); LIMB['knee' + side] = kn
    mesh('Shin mesh.' + side, cyl(0.045, 0.058, 0.42, -0.21), trousers, kn)
    mesh('Shoe.' + side, cube(0.1, 0.27, 0.07, y=0.055, z=-0.455), shoes, kn)
    sh = empty('Shoulder.' + side, hips, (0.21 * sx, 0, 0.53)); LIMB['shoulder' + side] = sh
    mesh('Upper arm.' + side, cyl(0.042, 0.05, 0.29, -0.145), shirt, sh)
    el = empty('Elbow.' + side, sh, (0, 0, -0.29)); LIMB['elbow' + side] = el
    mesh('Forearm.' + side, cyl(0.036, 0.042, 0.26, -0.13), skin, el)
    mesh('Hand.' + side, ball(0.045, -0.3, sy=0.6), skin, el)
mesh('Folio', cube(0.025, 0.26, 0.34, x=-0.06, y=0.0, z=-0.33), bag, LIMB['elbowR'])  # a document folio in the right hand

# ---------------------------------------------------------------- the route: in off the street, through the entrance, into the space
ent = next(w for w in S['walls'] for o in w['openings'] if o.get('name') == 'Entrance')
eo = next(o for o in ent['openings'] if o.get('name') == 'Entrance'); ex = ent['start'][0] + eo['along']
side = -1 if ex > W / 2 else 1                     # turn towards the middle of the unit after the door
route = [(ex, D + 8), (ex, D + 3), (ex, D - 0.8), (ex + side * 1.0, D - 1.25), (ex + side * 3.2, D - 2.0),
         (W * 0.5 - side * 1.0, D * 0.72), (W * 0.5 + side * 0.5, D * 0.7)]  # keeps heading the same way to the stop
pts = [P(x, y) for x, y in route]
for _ in range(4):  # Chaikin smoothing keeps the ends and rounds the corners
    q = [pts[0]]
    for a, b in zip(pts, pts[1:]): q += [a.lerp(b, 0.25), a.lerp(b, 0.75)]
    pts = q + [pts[-1]]
cum = [0.0]
for a, b in zip(pts, pts[1:]): cum.append(cum[-1] + (b - a).length)
LEN = cum[-1]
def at(s):
    s = max(0.0, min(LEN, s))
    for i in range(len(cum) - 1):
        if cum[i + 1] >= s: return pts[i].lerp(pts[i + 1], (s - cum[i]) / max(1e-9, cum[i + 1] - cum[i]))
    return pts[-1]
def heading(s): d = at(s + 0.35) - at(s - 0.35); return math.atan2(d.y, d.x)

CAM_GAP = 2.7                                     # the camera follows this far back along the same route
S0, S1 = CAM_GAP + 0.3, LEN - 0.2
walk_t = (S1 - S0) / SPEED; EASE = 1.4            # seconds, with an ease-out to a stop
FRAMES = int((walk_t + EASE * 0.5 + 1.8) * FPS)
def s_of(t):  # distance along the route at time t, constant pace then easing to a stop
    tc = walk_t - EASE * 0.5
    if t <= tc: return S0 + SPEED * t
    u = min(1.0, (t - tc) / EASE); return S0 + SPEED * tc + SPEED * EASE * (u - u * u / 2)

# ---------------------------------------------------------------- automatic entrance doors
leaves = [o for o in bpy.data.objects if o.name.startswith(('Entrance · leaf', 'Entrance · rail'))]
mid = P(ex, D); s_door = min(range(int(LEN * 20)), key=lambda k: (at(k / 20) - mid).length) / 20
open_f = max(1, int(((s_door - 3.0) - S0) / SPEED * FPS))
for sgn in (-1, 1):
    hinge = empty('Entrance hinge %+d' % sgn, None, mid + Vector((sgn * eo['width'] / 2, 0, 0)))
    for o in [o for o in leaves if (o.location.x - mid.x) * sgn > 0]:
        mw = o.matrix_world.copy(); o.parent = hinge; o.matrix_parent_inverse = hinge.matrix_world.inverted(); o.matrix_world = mw
    for f, ang in ((open_f, 0.0), (open_f + 20, -sgn * math.radians(88))):
        hinge.rotation_euler.z = ang; hinge.keyframe_insert('rotation_euler', index=2, frame=f)

# ---------------------------------------------------------------- street outside the shopfront
def ground():
    m = bpy.data.materials.new('Paving'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes.get('Principled BSDF')
    t = nt.nodes.new('ShaderNodeTexBrick'); tc = nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'], t.inputs['Vector'])
    t.inputs['Scale'].default_value = 1.0; t.inputs['Brick Width'].default_value = 0.6; t.inputs['Row Height'].default_value = 0.3
    t.inputs['Color1'].default_value = lin('#b9b5ad'); t.inputs['Color2'].default_value = lin('#a9a49b'); t.inputs['Mortar'].default_value = lin('#8d8880')
    t.inputs['Mortar Size'].default_value = 0.006; nt.links.new(t.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.85
    return m
mesh('Street paving', cube(W + 40, D + 40, 0.02, x=W / 2, y=-D / 2, z=-0.03), ground(), None, collection='Exterior')
mesh('Kerb', cube(W + 40, 0.3, 0.15, x=W / 2, y=-(D + 7.5), z=0.0), mat('Kerb', '#8f8b84', 0.8), None, collection='Exterior')
mesh('Road', cube(W + 40, 12, 0.02, x=W / 2, y=-(D + 13.6), z=-0.06), mat('Asphalt', '#3a3c3f', 0.9), None, collection='Exterior')
mesh('Fascia', cube(W + 0.3, 0.12, 0.42, x=W / 2, y=-(D + 0.19), z=2.62), mat('Fascia', '#1d2124', 0.4), None, collection='Exterior')
cu = bpy.data.curves.new('Sign', 'FONT'); cu.body = 'SPACEABLERS'; cu.size = 0.26; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = 0.01
sign = bpy.data.objects.new('Sign', cu); sign.location = P(W / 2, D + 0.26, 2.62); sign.rotation_euler = (math.radians(90), 0, 0)
cu.materials.append(mat('Sign light', '#f3e7d3', 0.3, 4)); col('Exterior').objects.link(sign)

# ---------------------------------------------------------------- animate the visitor and the camera, one key per frame
cd = bpy.data.cameras.new('Walkthrough'); cd.lens = 20; cd.clip_start = 0.05
cam = bpy.data.objects.new('Camera · Walkthrough', cd); col('Cameras').objects.link(cam); scn.camera = cam
prev_e, dist = None, 0.0
look = None
for f in range(1, FRAMES + 1):
    t = (f - 1) / FPS; s = s_of(t); s_prev = s_of(max(0, t - 1 / FPS)); v = (s - s_prev) * FPS / SPEED  # 0..1 of full pace
    dist = s - S0; ph = math.pi * dist / STRIDE; amp = min(1.0, v * 1.15)
    root.location = at(s); root.rotation_euler.z = heading(s) - math.pi / 2
    root.keyframe_insert('location', frame=f); root.keyframe_insert('rotation_euler', index=2, frame=f)
    hips.location.z = 0.95 + 0.025 * amp * abs(math.cos(ph)) - 0.012 * amp; hips.rotation_euler.z = 0.06 * amp * math.sin(ph)
    hips.keyframe_insert('location', index=2, frame=f); hips.keyframe_insert('rotation_euler', index=2, frame=f)
    for sd, sg in (('L', 1), ('R', -1)):
        sw = sg * math.sin(ph)
        LIMB['thigh' + sd].rotation_euler.x = math.radians(26) * amp * sw
        LIMB['knee' + sd].rotation_euler.x = -math.radians(4 + 38 * max(0.0, sg * math.cos(ph))) * amp - math.radians(3)  # bends while the leg swings through
        LIMB['shoulder' + sd].rotation_euler.x = -math.radians(20) * amp * sw * (0.5 if sd == 'R' else 1.0)
        LIMB['elbow' + sd].rotation_euler.x = math.radians(12 + (20 if sd == 'R' else 8 * amp))
        for k in ('thigh', 'knee', 'shoulder', 'elbow'): LIMB[k + sd].keyframe_insert('rotation_euler', index=0, frame=f)
    # camera: eye level, trailing along the route, aimed a little ahead of the visitor; ends with a slow rise
    end_u = max(0.0, min(1.0, (t - walk_t) / 2.0))
    cpos = at(s - CAM_GAP + 0.6 * end_u) + Vector((0, 0, 1.62 + 0.25 * end_u))
    d_in = cpos.y + D                               # metres past the shopfront; ease away from the door jamb once inside
    if d_in > 0: cpos.y += min(0.5, d_in * 0.8)
    tgt = at(s + 1.4) + Vector((0, 0, 1.3))
    look = tgt if look is None else look.lerp(tgt, 0.12)
    cam.location = cpos; e = (look - cpos).to_track_quat('-Z', 'Y').to_euler('XYZ', prev_e) if prev_e else (look - cpos).to_track_quat('-Z', 'Y').to_euler()
    cam.rotation_euler = e; prev_e = e
    cam.keyframe_insert('location', frame=f); cam.keyframe_insert('rotation_euler', frame=f)
for o in bpy.data.objects:
    if o.animation_data and o.animation_data.action:
        for fc in getattr(o.animation_data.action, 'fcurves', []):
            for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
for o in col('Ceiling').objects: o.hide_render = False
bg = scn.world.node_tree.nodes.get('Background'); bg.inputs[0].default_value = (0.42, 0.58, 0.82, 1); bg.inputs[1].default_value = 0.55

# ---------------------------------------------------------------- render
scn.frame_start, scn.frame_end = 1, FRAMES; scn.render.fps = FPS
scn.render.resolution_x, scn.render.resolution_y, scn.render.resolution_percentage = 1280, 720, 100
if hasattr(scn.eevee, 'taa_render_samples'): scn.eevee.taa_render_samples = 24
scn.render.use_motion_blur = True
bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(OUT)[0] + '.blend')
print('WALK frames', FRAMES, 'route %.1f m' % LEN, 'door opens at frame', open_f)
if STILLS:
    for f in STILLS:
        scn.frame_set(f); scn.render.filepath = os.path.splitext(OUT)[0] + '-f%03d.png' % f
        bpy.ops.render.render(write_still=True); print('STILL', scn.render.filepath)
else:
    ims = scn.render.image_settings
    if hasattr(ims, 'media_type'): ims.media_type = 'VIDEO'
    ims.file_format = 'FFMPEG'
    ff = scn.render.ffmpeg; ff.format = 'MPEG4'; ff.codec = 'H264'; ff.constant_rate_factor = 'HIGH'; ff.ffmpeg_preset = 'GOOD'
    ff.gopsize = 12; ff.audio_codec = 'NONE'
    scn.render.filepath = OUT
    bpy.ops.render.render(animation=True); print('FILM', OUT)
