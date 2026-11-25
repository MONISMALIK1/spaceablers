# Spaceablers -> Blender: builds a lit, furnished commercial interior from a scene file
# written by scripts/blender-export.mjs, saves it as a .blend and (optionally) renders previews.
#
#   Blender --background --python scripts/blender-build.py -- blender/cafe-industrial.json blender/cafe-industrial.blend --render
#
# Can also run inside an open Blender (MCP execute_code): set SPACE_ARGS = [json, blend] in globals.
# Plan x -> Blender X, plan y (0 = back wall) -> Blender -Y, height -> Z. Metres.
import bpy, bmesh, json, math, os, sys
from mathutils import Vector, Matrix

ARGS = globals().get('SPACE_ARGS') or (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
SRC, OUT = ARGS[0], ARGS[1]
RENDER = '--render' in ARGS
S = json.load(open(SRC))
W, D, H = S['W'], S['D'], 2.8
C = S['style']['c']
WARM = (1.0, 0.84, 0.68)  # about 3500 K

# ---------------------------------------------------------------- scene, collections
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
for blk in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.curves):
    for b in list(blk):
        if b.users == 0: blk.remove(b)
scn = bpy.context.scene
for c in list(scn.collection.children): scn.collection.children.unlink(c)
COLS = {}
def col(name):
    if name not in COLS:
        c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
        if c.name not in scn.collection.children: scn.collection.children.link(c)
        COLS[name] = c
    return COLS[name]
for n in ('Shell', 'Floors', 'Ceiling', 'Openings', 'Furniture', 'Lighting', 'Cameras'): col(n)

# ---------------------------------------------------------------- materials
def lin(h):
    h = h.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v] + [1]
MATS = {}
def mat(name, color, rough=0.7, metal=0.0, alpha=1.0, emit=0.0, noise=0.0):
    key = (name, color, round(rough, 2), round(metal, 2), round(alpha, 2), emit, noise)
    if key in MATS: return MATS[key]
    m = bpy.data.materials.new(name.capitalize())
    m.use_nodes = True
    nt = m.node_tree; b = nt.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = lin(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        try: m.surface_render_method = 'BLENDED'
        except Exception: m.blend_method = 'BLEND'
    if emit:
        b.inputs['Emission Color'].default_value = lin(color)
        b.inputs['Emission Strength'].default_value = emit
    if noise:  # subtle mottling so floors read as concrete, timber or stone rather than flat paint
        tc = nt.nodes.new('ShaderNodeTexCoord'); nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = 3.0; nz.inputs['Detail'].default_value = 8
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = noise
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
        nt.links.new(nz.outputs['Fac'], mix.inputs[7])
        mix.inputs[6].default_value = lin(color)
        nt.links.new(mix.outputs[2], b.inputs['Base Color'])
        bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.05
        nt.links.new(nz.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    m.diffuse_color = lin(color)[:3] + [alpha]
    MATS[key] = m
    return m

# ---------------------------------------------------------------- mesh helpers
def obj_from(bm, name, mats, collection, loc=(0, 0, 0), rot=0.0):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new(name, me); o.location = loc; o.rotation_euler.z = rot
    col(collection).objects.link(o)
    return o
def add_box(bm, size, center, mi=0, rotz=0.0):
    r = bmesh.ops.create_cube(bm, size=1.0)
    M = Matrix.Translation(center) @ Matrix.Rotation(rotz, 4, 'Z') @ Matrix.Diagonal((*size, 1))
    bmesh.ops.transform(bm, matrix=M, verts=r['verts'])
    for f in {f for v in r['verts'] for f in v.link_faces}: f.material_index = mi
def box(name, size, center, m, collection, rotz=0.0):
    bm = bmesh.new(); add_box(bm, size, (0, 0, 0)); return obj_from(bm, name, [m], collection, center, rotz)
def P(x, y, z=0.0): return Vector((x, -y, z))  # plan -> Blender

# ---------------------------------------------------------------- floors and ceiling
fm = lambda colr, cat: mat('floor ' + cat, colr, 0.35 if cat in ('public', 'work') else 0.6, 0, 1, 0, 0.12)
box('Slab', (W + 0.5, D + 0.5, 0.2), P(W / 2, D / 2, -0.11), mat('slab', C['service'], 0.8), 'Floors')
for r in S['rooms']:
    box('Floor · ' + r['name'], (r['w'], r['h'], 0.02), P(r['x'] + r['w'] / 2, r['y'] + r['h'] / 2, -0.01 + 0.0005 * (r['cat'] != 'public')),
        fm(r['color'], r['cat']), 'Floors')
dark_ceiling = 'dark' in S['style']['ceiling'].lower() or 'exposed' in S['style']['ceiling'].lower()
box('Ceiling', (W + 0.25, D + 0.25, 0.08), P(W / 2, D / 2, H + 0.04), mat('ceiling', '#2b2d30' if dark_ceiling else '#f2f1ee', 0.9), 'Ceiling')

# ---------------------------------------------------------------- walls with openings
wall_m = mat('wall', C['wall'], 0.85)
frame_m = mat('frame', C['metal'], 0.35, 0.6)
glass_m = mat('glass', '#dce9ec', 0.03, 0.0, 0.18)
for k, w in enumerate(S['walls']):
    (x1, y1), (x2, y2) = w['start'], w['end']
    a, b = P(x1, y1), P(x2, y2); L = (b - a).length; t = w['thickness']
    u = (b - a).normalized(); ang = math.atan2(u.y, u.x)
    seg = lambda s0, s1, z0, z1: (s1 - s0, z0, z1, s0)
    pieces, cur = [], -t / 2  # extend past both ends by half a thickness so corners close
    for o in sorted(w['openings'], key=lambda o: o['along']):
        o0, o1 = o['along'] - o['width'] / 2, o['along'] + o['width'] / 2
        if o0 > cur + 0.01: pieces.append((cur, o0, 0, H))
        if o.get('sill', 0) > 0: pieces.append((o0, o1, 0, o['sill']))
        top = o.get('sill', 0) + o['height']
        if top < H - 0.01: pieces.append((o0, o1, top, H))
        cur = o1
        # ---- what fills the opening
        mid = a + u * o['along']; nm = o.get('name', o['kind'])
        if o['kind'] == 'window':
            z0 = o['sill']; zc = z0 + o['height'] / 2
            box(nm + ' · glass', (o['width'], 0.012, o['height']), mid + Vector((0, 0, zc)), glass_m, 'Openings', ang)
            for dz in (z0 + 0.025, z0 + o['height'] - 0.025):
                box(nm + ' · frame', (o['width'], t + 0.02, 0.05), mid + Vector((0, 0, dz)), frame_m, 'Openings', ang)
            for ds in (-o['width'] / 2 + 0.025, o['width'] / 2 - 0.025, 0):
                box(nm + ' · mullion', (0.05, t + 0.02, o['height']), mid + u * ds + Vector((0, 0, zc)), frame_m, 'Openings', ang)
        else:
            hh = o['height']
            for ds in (-o['width'] / 2 - 0.03, o['width'] / 2 + 0.03):  # casing
                box(nm + ' · casing', (0.06, t + 0.04, hh + 0.06), mid + u * ds + Vector((0, 0, (hh + 0.06) / 2)), frame_m, 'Openings', ang)
            box(nm + ' · head', (o['width'] + 0.12, t + 0.04, 0.06), mid + Vector((0, 0, hh + 0.03)), frame_m, 'Openings', ang)
            if nm == 'Entrance':  # double glass doors standing slightly open
                for sgn in (-1, 1):
                    lw = o['width'] / 2 - 0.02
                    box(nm + ' · leaf', (lw, 0.02, hh - 0.02), mid + u * (sgn * lw / 2) + Vector((0, 0, hh / 2)), glass_m, 'Openings', ang)
                    box(nm + ' · rail', (lw, 0.045, 0.1), mid + u * (sgn * lw / 2) + Vector((0, 0, 0.05)), frame_m, 'Openings', ang)
            elif nm == 'Emergency exit':
                box(nm + ' · leaf', (o['width'] - 0.04, 0.05, hh - 0.02), mid + Vector((0, 0, hh / 2)), mat('exit door', '#5b6066', 0.4, 0.5), 'Openings', ang)
                box('EXIT sign', (0.36, 0.04, 0.14), mid + Vector((0, 0, hh + 0.2)), mat('exit sign', '#2fbf5a', 0.3, 0, 1, 6), 'Openings', ang)
    if L + t / 2 > cur + 0.01: pieces.append((cur, L + t / 2, 0, H))
    bm = bmesh.new()
    for s0, s1, z0, z1 in pieces:
        c = a + u * ((s0 + s1) / 2); add_box(bm, (s1 - s0, t, z1 - z0), Vector((c.x, c.y, (z0 + z1) / 2)), 0, ang)
    obj_from(bm, 'Wall %02d%s' % (k, ' (exterior)' if w['thickness'] > 0.2 else ''), [wall_m], 'Shell')
    # skirting along both faces
    bm = bmesh.new()
    for s0, s1, z0, z1 in pieces:
        if z0 > 0: continue
        c = a + u * ((s0 + s1) / 2); add_box(bm, (s1 - s0, t + 0.03, 0.1), Vector((c.x, c.y, 0.05)), 0, ang)
    obj_from(bm, 'Skirting %02d' % k, [mat('skirting', C['wood'], 0.6)], 'Shell')

# ---------------------------------------------------------------- feature wall in the main room (brick-slip, timber or stone by style)
def feature_mat():
    key = S['style']['key']; m = bpy.data.materials.new('Feature wall'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes.get('Principled BSDF'); b.inputs['Roughness'].default_value = 0.85
    tc = nt.nodes.new('ShaderNodeTexCoord'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); mp = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(tc.outputs['Object'], sp.inputs[0])  # the panel faces X, so its pattern runs along Y (across) and Z (up)
    nt.links.new(sp.outputs['Y'], mp.inputs['X']); nt.links.new(sp.outputs['Z'], mp.inputs['Y'])
    if key == 'industrial':
        t = nt.nodes.new('ShaderNodeTexBrick'); t.inputs['Scale'].default_value = 1.0
        t.inputs['Color1'].default_value = lin(C['accent']); t.inputs['Color2'].default_value = lin('#7a4630')
        t.inputs['Mortar'].default_value = lin('#c9c3b8'); t.inputs['Mortar Size'].default_value = 0.012
        t.inputs['Brick Width'].default_value = 0.215; t.inputs['Row Height'].default_value = 0.065
    else:
        t = nt.nodes.new('ShaderNodeTexWave'); t.inputs['Scale'].default_value = 2.5
        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].color = lin(C['wood']); cr.color_ramp.elements[1].color = lin(C['accent'])
    nt.links.new(mp.outputs[0], t.inputs['Vector'])
    if key == 'industrial': nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    else: nt.links.new(t.outputs['Fac'], cr.inputs['Fac']); nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    return m
mr = S['rooms'][0]
side = [w for w in S['walls'] if w['thickness'] > 0.2 and w['start'][0] == w['end'][0]
        and min(w['start'][1], w['end'][1]) <= mr['y'] + 0.1 and max(w['start'][1], w['end'][1]) >= mr['y'] + mr['h'] - 0.1]
side.sort(key=lambda w: len(w['openings']))
if side:
    w = side[0]; xw = w['start'][0]; inward = 1 if xw < W / 2 else -1
    y0, y1 = mr['y'] + 0.15, mr['y'] + mr['h'] - 0.15
    obs = [o for o in w['openings'] if y0 < min(w['start'][1], w['end'][1]) + o['along'] < y1]
    if not obs:
        box('Feature wall', (0.03, y1 - y0, H - 0.12), P(xw + inward * (w['thickness'] / 2 + 0.015), (y0 + y1) / 2, 0.12 + (H - 0.12) / 2),
            feature_mat(), 'Shell')

# ---------------------------------------------------------------- furniture: one object per piece
def build_item(it):
    bm = bmesh.new(); mats, idx = [], {}
    for p in it['parts']:
        m = p['mat']; key = (m['name'], m['color'], m['roughness'], m['metalness'], m['opacity'])
        if key not in idx:
            idx[key] = len(mats); mats.append(mat(m['name'], m['color'], m['roughness'], m['metalness'], m['opacity']))
        mi = idx[key]; px, py, pz = p['pos']; ctr = Vector((px, -pz, py))  # three.js local -> Blender local
        if p['t'] == 'box':
            w_, h_, d_ = p['a'][:3]; add_box(bm, (w_, d_, h_), ctr, mi)
        else:
            if p['t'] == 'cyl':
                rt, rb, h_ = p['a'][:3]; r = bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=rb, radius2=rt, depth=h_)
            else:
                r = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=p['a'][0])
            bmesh.ops.translate(bm, vec=ctr, verts=r['verts'])
            for f in {f for v in r['verts'] for f in v.link_faces}: f.material_index = mi
    x, _, z = it['position']
    o = obj_from(bm, it['name'], mats, 'Furniture', P(x, z), math.radians(it['rotation']))
    o['category'] = it['category']
    for poly in o.data.polygons: poly.use_smooth = False
    return o
for it in S['items']: build_item(it)

# ---------------------------------------------------------------- office kit: a monitor on every desk
scr_m = mat('monitor', '#15181a', 0.25, 0.3); glow_m = mat('monitor screen', '#9fc3d8', 0.2, 0, 1, 1.5)
for it in S['items']:
    if it['category'] != 'desk': continue
    x, _, z = it['position']; rot = math.radians(it['rotation'])
    xs = [p['pos'][0] + p['a'][0] / 2 for p in it['parts'] if p['t'] == 'box']
    zs = [abs(p['pos'][2]) + p['a'][2] / 2 for p in it['parts'] if p['t'] == 'box']
    dw, dd = 2 * max(xs), 2 * max(zs)  # desk footprint from its own parts
    bm = bmesh.new()
    add_box(bm, (0.6, 0.02, 0.36), Vector((0, dd / 2 - 0.12, 0.75 + 0.14 + 0.18)), 0)   # screen body, at the back edge
    add_box(bm, (0.04, 0.04, 0.14), Vector((0, dd / 2 - 0.1, 0.75 + 0.07)), 0)          # stand
    add_box(bm, (0.22, 0.16, 0.012), Vector((0, dd / 2 - 0.12, 0.756)), 0)             # foot
    add_box(bm, (0.56, 0.004, 0.32), Vector((0, dd / 2 - 0.131, 0.75 + 0.14 + 0.18)), 1)  # lit panel facing the seat
    add_box(bm, (0.44, 0.14, 0.015), Vector((0, dd / 2 - 0.42, 0.758)), 0)             # keyboard
    obj_from(bm, 'Monitor · ' + it['name'], [scr_m, glow_m], 'Furniture', P(x, z), rot)

# ---------------------------------------------------------------- lighting
def light(name, kind, loc, energy, size=0.5, color=WARM, rot=(0, 0, 0)):
    ld = bpy.data.lights.new(name, kind); ld.energy = energy; ld.color = color
    if kind == 'AREA': ld.shape = 'RECTANGLE'; ld.size, ld.size_y = size if isinstance(size, tuple) else (size, size)
    elif kind != 'SUN': ld.shadow_soft_size = size
    if kind == 'POINT': ld.use_shadow = False  # many small pendants: soft fill without filling the shadow pool
    o = bpy.data.objects.new(name, ld); o.location = loc; o.rotation_euler = rot
    col('Lighting').objects.link(o); return o
for r in S['rooms']:  # a soft ceiling panel per room, about 4 W/m2
    a = r['w'] * r['h']
    light('Ceiling light · ' + r['name'], 'AREA', P(r['x'] + r['w'] / 2, r['y'] + r['h'] / 2, H - 0.02), 4 * a + 25, (r['w'] * 0.7, r['h'] * 0.7))
pend_m = mat('pendant', C['metal'], 0.35, 0.7); bulb_m = mat('bulb', '#ffd9a8', 0.3, 0, 1, 12)
n_pend = 0
for it in S['items']:  # pendants over tables and counters
    if it['category'] not in ('table', 'counter'): continue
    x, _, z = it['position']; c = P(x, z)
    box('Pendant cord', (0.008, 0.008, 0.62), c + Vector((0, 0, H - 0.31)), pend_m, 'Lighting')
    bm = bmesh.new(); r = bmesh.ops.create_cone(bm, cap_ends=False, segments=24, radius1=0.17, radius2=0.04, depth=0.18)
    obj_from(bm, 'Pendant shade', [pend_m], 'Lighting', c + Vector((0, 0, H - 0.71)))
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.045)
    obj_from(bm, 'Pendant bulb', [bulb_m], 'Lighting', c + Vector((0, 0, H - 0.78)))
    light('Pendant light', 'POINT', c + Vector((0, 0, H - 0.82)), 30, 0.05); n_pend += 1
for it in S['items']:  # linear suspended lights over desks
    if it['category'] != 'desk': continue
    x, _, z = it['position']; c = P(x, z); rot = math.radians(it['rotation'])
    box('Linear light', (1.2, 0.07, 0.05), c + Vector((0, 0, 2.45)), pend_m, 'Lighting', rot)
    box('Linear light diffuser', (1.16, 0.05, 0.005), c + Vector((0, 0, 2.422)), mat('diffuser', '#fff4e6', 0.4, 0, 1, 4), 'Lighting', rot)
    box('Linear light cable', (0.006, 0.006, H - 2.475), c + Vector((0, 0, (H + 2.475) / 2)), pend_m, 'Lighting')
    l = light('Linear light', 'AREA', c + Vector((0, 0, 2.41)), 40, (1.1, 0.06), color=(1.0, 0.93, 0.85)); l.rotation_euler.z = rot; l.data.use_shadow = False
light('Daylight', 'SUN', (0, 0, 10), 2.5, color=(1, 0.96, 0.9), rot=(math.radians(55), 0, math.radians(200)))
world = scn.world or bpy.data.worlds.new('World'); scn.world = world; world.use_nodes = True
bg = world.node_tree.nodes.get('Background'); bg.inputs[0].default_value = (0.62, 0.7, 0.8, 1); bg.inputs[1].default_value = 0.35

# ---------------------------------------------------------------- cameras
def camera(name, loc, target, lens):
    cd = bpy.data.cameras.new(name); cd.lens = lens; cd.clip_end = 200
    o = bpy.data.objects.new(name, cd); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    col('Cameras').objects.link(o); return o
ent = next((w for w in S['walls'] for o in w['openings'] if o.get('name') == 'Entrance'), None)
ex = (ent['start'][0] + next(o for o in ent['openings'] if o.get('name') == 'Entrance')['along']) if ent else W / 2
eye = camera('Camera · Eye level from entrance', P(ex, D - 0.6, 1.6), P(W * 0.5, D * 0.3, 1.25), 16)
over = camera('Camera · Overview', P(W * 0.5 - W * 0.05, D + D * 0.85, max(W, D) * 1.05), P(W / 2, D * 0.5, 0), 28)
scn.camera = eye

# ---------------------------------------------------------------- render settings, save
for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
    try: scn.render.engine = eng; break
    except TypeError: pass
ee = scn.eevee
for a, v in (('use_raytracing', True), ('use_shadows', True), ('taa_render_samples', 64), ('use_gtao', True)):
    if hasattr(ee, a): setattr(ee, a, v)
if hasattr(ee, 'shadow_pool_size'): ee.shadow_pool_size = '1024'
scn.render.resolution_x, scn.render.resolution_y = 1600, 1000
scn.view_settings.view_transform = 'AgX'
for look in ('AgX - Medium High Contrast', 'Medium High Contrast'):
    try: scn.view_settings.look = look; break
    except TypeError: pass
scn.view_settings.exposure = -0.3
scn.unit_settings.system = 'METRIC'
scn['spaceablers'] = json.dumps({'name': S['name'], 'brief': S['brief'], 'style': S['style']['label'], 'life': S.get('life')})
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT))
print('SAVED', OUT, '| objects', len(bpy.data.objects), '| pendants', n_pend)

if RENDER:
    base = os.path.splitext(os.path.abspath(OUT))[0]
    for cam, tag, hide_ceiling in ((eye, 'eye', False), (over, 'overview', True)):
        scn.camera = cam
        for o in col('Ceiling').objects: o.hide_render = hide_ceiling
        scn.render.filepath = base + '-' + tag + '.png'
        bpy.ops.render.render(write_still=True)
        print('RENDERED', scn.render.filepath)
    for o in col('Ceiling').objects: o.hide_render = False
    scn.camera = eye
