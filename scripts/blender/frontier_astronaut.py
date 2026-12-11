"""Space-Z: Galaxy Frontier - helmeted astronaut bust, 9 colour variants.

Self-contained Blender 4.2 scene script (bpy only, no external assets).

  C:/tools/blender-4.2.5-windows-x64/blender.exe -b -P scripts/blender/frontier_astronaut.py -- \
      --out scripts/frontier/cast_src/_astro [--only pilot-a] [--size 768] [--samples 96] [--save-blend x.blend]

Output: <out>/astro-<id>.png  (RGBA, transparent film, View Transform = Standard)

Original design - no real agency/company suit details.
Reflections in the visor come from a small procedural 'world' made of
glossy-only emissive geometry (star dome, planet limb, softboxes) that the
camera and diffuse rays cannot see, so the film stays transparent.
"""
import sys
import math
import os
import bpy
import bmesh
from mathutils import Vector, Quaternion

# ------------------------------------------------------------------ args
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None, cast=str):
    if name in argv:
        i = argv.index(name)
        if i + 1 < len(argv):
            return cast(argv[i + 1])
    return default


HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = arg("--out", os.path.join(REPO, "scripts", "frontier", "cast_src", "_astro"))
ONLY = arg("--only", None)
SIZE = arg("--size", 768, int)
SAMPLES = arg("--samples", 96, int)
SAVE_BLEND = arg("--save-blend", None)

# id -> (accent hex, trim multiplier, visor facing colour, visor grazing colour)
GOLD = (0.95, 0.66, 0.22)
TEAL = (0.08, 0.72, 0.66)
VARIANTS = {
    "pilot-a": ("#4DA3FF", 1.0, GOLD, TEAL),
    "pilot-b": ("#38E8C8", 1.0, (0.20, 0.80, 0.70), (0.45, 0.25, 0.85)),
    "control": ("#B48CFF", 1.0, (0.80, 0.55, 0.30), (0.30, 0.45, 0.80)),
    "colony": ("#FFC24D", 1.0, GOLD, TEAL),
    "commons": ("#4DA3FF", 0.45, (0.45, 0.60, 0.78), (0.12, 0.30, 0.55)),
    "league": ("#FF9A3C", 1.0, (0.95, 0.55, 0.18), (0.10, 0.55, 0.60)),
    "assembly": ("#7BE08A", 1.0, GOLD, TEAL),
    "choir": ("#E070C0", 1.0, (0.85, 0.50, 0.40), (0.30, 0.30, 0.75)),
    "guest": ("#9AA6B8", 1.0, (0.62, 0.64, 0.68), (0.18, 0.40, 0.45)),
}


def hex_lin(h, mult=1.0):
    h = h.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        c = c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
        out.append(c * mult)
    return (out[0], out[1], out[2], 1.0)


# ------------------------------------------------------------------ helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def new_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    return m


def nodes_of(m):
    return m.node_tree.nodes, m.node_tree.links


def principled(nt_nodes, **kw):
    p = nt_nodes.new("ShaderNodeBsdfPrincipled")
    for k, v in kw.items():
        if k in p.inputs:
            p.inputs[k].default_value = v
    return p


def out_node(nodes, links, shader):
    o = nodes.new("ShaderNodeOutputMaterial")
    links.new(shader.outputs[0], o.inputs["Surface"])
    return o


def simple_mat(name, color, rough=0.5, metal=0.0, emit=None, emit_strength=0.0, **kw):
    m = new_mat(name)
    n, l = nodes_of(m)
    p = principled(n, **{"Base Color": color, "Roughness": rough, "Metallic": metal})
    for k, v in kw.items():
        if k in p.inputs:
            p.inputs[k].default_value = v
    if emit is not None:
        p.inputs["Emission Color"].default_value = emit
        p.inputs["Emission Strength"].default_value = emit_strength
    out_node(n, l, p)
    return m


def link_obj(o, parent=None):
    if o.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(o)
    if parent is not None:
        o.parent = parent
    return o


def ellipsoid(name, loc, sc, mat, parent=None, seg=96, rings=48, tilt=None):
    """UV sphere with the scale baked into the vertices (so Object texture
    coordinates are in real units relative to the object origin)."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    for v in bm.verts:
        v.co.x *= sc[0]
        v.co.y *= sc[1]
        v.co.z *= sc[2]
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    o.location = loc
    if tilt:
        o.rotation_euler = tilt
    o.data.materials.append(mat)
    return link_obj(o, parent)


def active_new(op_result_obj, name, mat, parent=None):
    o = bpy.context.active_object
    o.name = name
    if mat:
        o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    if parent is not None:
        o.parent = parent
    return o


def torus(name, loc, major, minor, mat, parent=None, scale=(1, 1, 1), maj_seg=96, min_seg=24):
    bpy.ops.mesh.primitive_torus_add(location=loc, major_radius=major, minor_radius=minor,
                                     major_segments=maj_seg, minor_segments=min_seg)
    o = active_new(None, name, mat, parent)
    o.scale = scale
    return o


def cylinder(name, loc, r, depth, mat, parent=None, rot=(0, 0, 0), verts=48):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    return active_new(None, name, mat, parent)


def rbox(name, loc, size, mat, parent=None, rot=(0, 0, 0), bevel=0.02):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.location = loc
    o.rotation_euler = rot
    bv = o.modifiers.new("bevel", "BEVEL")
    bv.width = bevel
    bv.segments = 4
    bv.limit_method = "ANGLE"
    o.data.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    link_obj(o, parent)
    return o


def ell_surface(c, s, d):
    """point on ellipsoid centre c, semi axes s, along unit direction d."""
    d = Vector(d).normalized()
    return Vector((c[0] + s[0] * d.x, c[1] + s[1] * d.y, c[2] + s[2] * d.z))


def ell_normal(s, d):
    d = Vector(d).normalized()
    n = Vector((d.x / s[0], d.y / s[1], d.z / s[2]))
    return n.normalized()


# ------------------------------------------------------------------ materials
def bump_chain(nodes, links, coord_out, strength=0.6, vlines=True):
    """panel seams (ping-pong lines in X and Z) + fine weave -> Bump node, plus seam mask."""
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coord_out, sep.inputs["Vector"])

    def line(axis, freq, off, width):
        m = nodes.new("ShaderNodeMath")
        m.operation = "MULTIPLY_ADD"
        m.inputs[1].default_value = freq
        m.inputs[2].default_value = off
        links.new(axis, m.inputs[0])
        pp = nodes.new("ShaderNodeMath")
        pp.operation = "PINGPONG"
        pp.inputs[1].default_value = 1.0
        links.new(m.outputs[0], pp.inputs[0])
        r = nodes.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value = 0.0
        r.inputs["From Max"].default_value = width
        r.inputs["To Min"].default_value = 1.0
        r.inputs["To Max"].default_value = 0.0
        r.clamp = True
        links.new(pp.outputs[0], r.inputs["Value"])
        return r.outputs["Result"]

    lx = line(sep.outputs["X"], 1.5, 0.0, 0.07 if vlines else 0.0001)
    lz = line(sep.outputs["Z"], 1.9, 0.0, 0.07)
    sm = nodes.new("ShaderNodeMath")
    sm.operation = "MAXIMUM"
    links.new(lx, sm.inputs[0])
    links.new(lz, sm.inputs[1])
    # weave
    wave = nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.inputs["Scale"].default_value = 260.0
    wave.inputs["Distortion"].default_value = 0.4
    wave.inputs["Detail"].default_value = 0.0
    links.new(coord_out, wave.inputs["Vector"])
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 420.0
    noise.inputs["Detail"].default_value = 2.0
    links.new(coord_out, noise.inputs["Vector"])
    w1 = nodes.new("ShaderNodeMath")
    w1.operation = "MULTIPLY_ADD"
    w1.inputs[1].default_value = 0.10
    links.new(wave.outputs["Fac"], w1.inputs[0])
    links.new(noise.outputs["Fac"], w1.inputs[2])
    # height = weave - seam depth
    inv = nodes.new("ShaderNodeMath")
    inv.operation = "MULTIPLY_ADD"
    inv.inputs[1].default_value = -1.2
    links.new(sm.outputs[0], inv.inputs[0])
    links.new(w1.outputs[0], inv.inputs[2])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = 0.025
    links.new(inv.outputs[0], bump.inputs["Height"])
    return bump, sm.outputs[0]


def suit_material(name, accent, trim_mult, band_z=None, cap_z=None, stripe_x=None, vlines=True):
    """off-white quilted fabric; optional accent band / cap by object-space z."""
    m = new_mat(name)
    n, l = nodes_of(m)
    tc = n.new("ShaderNodeTexCoord")
    sep = n.new("ShaderNodeSeparateXYZ")
    l.new(tc.outputs["Object"], sep.inputs[0]) if False else l.new(tc.outputs["Object"], sep.inputs["Vector"])
    bump, seam_out = bump_chain(n, l, tc.outputs["Object"], 1.0, vlines)
    base = (0.86, 0.87, 0.88, 1.0)
    shade = n.new("ShaderNodeMix")
    shade.data_type = "RGBA"
    shade.inputs["Factor"].default_value = 1.0
    # darken seams slightly
    seamdark = n.new("ShaderNodeMath")
    seamdark.operation = "MULTIPLY_ADD"
    seamdark.inputs[1].default_value = -0.30
    seamdark.inputs[2].default_value = 1.0
    l.new(seam_out, seamdark.inputs[0])
    sc = n.new("ShaderNodeVectorMath")
    sc.operation = "SCALE"
    sc.inputs[0].default_value = base[:3]
    l.new(seamdark.outputs[0], sc.inputs["Scale"])
    color_out = sc.outputs[0]
    acc = hex_lin(accent, trim_mult)

    def band(mask_node_out, color_out_prev):
        mx = n.new("ShaderNodeMix")
        mx.data_type = "RGBA"
        l.new(mask_node_out, mx.inputs["Factor"])
        l.new(color_out_prev, mx.inputs["A"])
        mx.inputs["B"].default_value = acc
        return mx.outputs["Result"]

    def smooth_range(axis_out, lo, hi, soft=0.015):
        # 1 where lo<v<hi
        a = n.new("ShaderNodeMath")
        a.operation = "SUBTRACT"
        a.inputs[1].default_value = (lo + hi) / 2
        l.new(axis_out, a.inputs[0])
        ab = n.new("ShaderNodeMath")
        ab.operation = "ABSOLUTE"
        l.new(a.outputs[0], ab.inputs[0])
        half = (hi - lo) / 2
        r = n.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value = half - soft
        r.inputs["From Max"].default_value = half + soft
        r.inputs["To Min"].default_value = 1.0
        r.inputs["To Max"].default_value = 0.0
        r.clamp = True
        l.new(ab.outputs[0], r.inputs["Value"])
        return r.outputs["Result"]

    if band_z:
        for lo, hi in band_z:
            color_out = band(smooth_range(sep.outputs["Z"], lo, hi), color_out)
    if cap_z is not None:
        r = n.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value = cap_z - 0.02
        r.inputs["From Max"].default_value = cap_z + 0.02
        r.clamp = True
        l.new(sep.outputs["Z"], r.inputs["Value"])
        color_out = band(r.outputs["Result"], color_out)
    if stripe_x:
        for lo, hi in stripe_x:
            color_out = band(smooth_range(sep.outputs["X"], lo, hi, 0.012), color_out)
    p = principled(n, **{"Roughness": 0.62})
    p.inputs["Sheen Weight"].default_value = 0.6
    p.inputs["Sheen Roughness"].default_value = 0.4
    p.inputs["Subsurface Weight"].default_value = 0.08
    p.inputs["Subsurface Radius"].default_value = (0.3, 0.3, 0.3)
    l.new(color_out, p.inputs["Base Color"])
    l.new(bump.outputs["Normal"], p.inputs["Normal"])
    out_node(n, l, p)
    return m


def shell_material():
    m = new_mat("shell")
    n, l = nodes_of(m)
    p = principled(n, **{"Base Color": (0.90, 0.90, 0.89, 1), "Roughness": 0.22})
    p.inputs["Coat Weight"].default_value = 0.6
    p.inputs["Coat Roughness"].default_value = 0.05
    p.inputs["Specular IOR Level"].default_value = 0.6
    out_node(n, l, p)
    return m


def visor_material(c_face, c_edge, accent):
    m = new_mat("visor")
    n, l = nodes_of(m)
    ramp = n.new("ShaderNodeMix")
    ramp.data_type = "RGBA"
    ramp.inputs["A"].default_value = (c_face[0] * 0.85, c_face[1] * 0.85, c_face[2] * 0.85, 1)
    ramp.inputs["B"].default_value = (c_edge[0], c_edge[1], c_edge[2], 1)
    tc = n.new("ShaderNodeTexCoord")
    sep = n.new("ShaderNodeSeparateXYZ")
    l.new(tc.outputs["Object"], sep.inputs["Vector"])
    # gold at the top of the glass -> teal at the bottom
    gr = n.new("ShaderNodeMapRange")
    gr.inputs["From Min"].default_value = 0.45
    gr.inputs["From Max"].default_value = -0.50
    gr.clamp = True
    l.new(sep.outputs["Z"], gr.inputs["Value"])
    l.new(gr.outputs["Result"], ramp.inputs["Factor"])
    # head silhouette in object space (x,z): soft ellipse + darker neck
    ex = n.new("ShaderNodeMath")
    ex.operation = "DIVIDE"
    ex.inputs[1].default_value = 0.42
    l.new(sep.outputs["X"], ex.inputs[0])
    ez = n.new("ShaderNodeMath")
    ez.operation = "DIVIDE"
    ez.inputs[1].default_value = 0.46
    zoff = n.new("ShaderNodeMath")
    zoff.operation = "SUBTRACT"
    zoff.inputs[1].default_value = -0.02
    l.new(sep.outputs["Z"], zoff.inputs[0])
    l.new(zoff.outputs[0], ez.inputs[0])
    sq1 = n.new("ShaderNodeMath")
    sq1.operation = "MULTIPLY"
    l.new(ex.outputs[0], sq1.inputs[0])
    l.new(ex.outputs[0], sq1.inputs[1])
    sq2 = n.new("ShaderNodeMath")
    sq2.operation = "MULTIPLY"
    l.new(ez.outputs[0], sq2.inputs[0])
    l.new(ez.outputs[0], sq2.inputs[1])
    s = n.new("ShaderNodeMath")
    s.operation = "ADD"
    l.new(sq1.outputs[0], s.inputs[0])
    l.new(sq2.outputs[0], s.inputs[1])
    mask = n.new("ShaderNodeMapRange")
    mask.inputs["From Min"].default_value = 0.55
    mask.inputs["From Max"].default_value = 1.0
    mask.inputs["To Min"].default_value = 1.0
    mask.inputs["To Max"].default_value = 0.0
    mask.clamp = True
    l.new(s.outputs[0], mask.inputs["Value"])
    # inner glow colour: deep navy-teal with accent whisper
    glow = n.new("ShaderNodeMix")
    glow.data_type = "RGBA"
    glow.inputs["Factor"].default_value = 0.18
    glow.inputs["A"].default_value = (0.004, 0.012, 0.03, 1)
    glow.inputs["B"].default_value = hex_lin(accent)
    em_strength = n.new("ShaderNodeMath")
    em_strength.operation = "MULTIPLY"
    em_strength.inputs[1].default_value = 0.55
    l.new(mask.outputs["Result"], em_strength.inputs[0])
    p = principled(n, **{"Metallic": 1.0, "Roughness": 0.035, "Alpha": 0.80})
    p.inputs["Coat Weight"].default_value = 0.0
    l.new(ramp.outputs["Result"], p.inputs["Base Color"])
    l.new(glow.outputs["Result"], p.inputs["Emission Color"])
    l.new(em_strength.outputs[0], p.inputs["Emission Strength"])
    out_node(n, l, p)
    return m


def accent_emit(accent, strength=5.0):
    c = hex_lin(accent)
    return simple_mat("accent_emit", c, rough=0.4, emit=c, emit_strength=strength)


# ------------------------------------------------------------------ reflection world
def glossy_only(o):
    o.visible_camera = False
    o.visible_diffuse = False
    o.visible_transmission = False
    o.visible_volume_scatter = False
    o.visible_shadow = False
    o.visible_glossy = True


def build_reflection_world():
    root = []
    # --- star dome (inverted normals not needed; emission has no backface cull in Cycles)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=40, segments=64, ring_count=32, location=(0, 0, 0))
    dome = bpy.context.active_object
    dome.name = "refl_dome"
    m = new_mat("stars")
    n, l = nodes_of(m)
    tc = n.new("ShaderNodeTexCoord")
    mp = n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.1, 0.1, 0.1)
    l.new(tc.outputs["Object"], mp.inputs["Vector"])
    vor = n.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = 4.5
    vor.inputs["Randomness"].default_value = 1.0
    l.new(mp.outputs[0], vor.inputs["Vector"])
    vor2 = n.new("ShaderNodeTexVoronoi")
    vor2.feature = "F1"
    vor2.inputs["Scale"].default_value = 11.0
    l.new(mp.outputs[0], vor2.inputs["Vector"])
    # star = soft dot
    def star(v, lo, hi, gain):
        r = n.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value = lo
        r.inputs["From Max"].default_value = hi
        r.inputs["To Min"].default_value = gain
        r.inputs["To Max"].default_value = 0.0
        r.clamp = True
        l.new(v.outputs["Distance"], r.inputs["Value"])
        return r.outputs["Result"]
    def rnd(v, power):
        sp = n.new("ShaderNodeSeparateColor")
        l.new(v.outputs["Color"], sp.inputs["Color"])
        pw = n.new("ShaderNodeMath")
        pw.operation = "POWER"
        pw.inputs[1].default_value = power
        l.new(sp.outputs["Red"], pw.inputs[0])
        return pw.outputs[0]

    def starm(v, lo, hi, gain, power):
        a_ = star(v, lo, hi, gain)
        mm = n.new("ShaderNodeMath")
        mm.operation = "MULTIPLY"
        l.new(a_, mm.inputs[0])
        l.new(rnd(v, power), mm.inputs[1])
        return mm.outputs[0]
    s1 = starm(vor, 0.0, 0.16, 90.0, 8.0)
    s2 = starm(vor2, 0.0, 0.14, 45.0, 8.0)
    add = n.new("ShaderNodeMath")
    add.operation = "ADD"
    l.new(s1, add.inputs[0])
    l.new(s2, add.inputs[1])
    # milky band
    noise = n.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.5
    noise.inputs["Detail"].default_value = 6
    l.new(mp.outputs[0], noise.inputs["Vector"])
    band = n.new("ShaderNodeMapRange")
    band.inputs["From Min"].default_value = 0.45
    band.inputs["From Max"].default_value = 0.75
    band.inputs["To Min"].default_value = 0.0
    band.inputs["To Max"].default_value = 0.06
    l.new(noise.outputs["Fac"], band.inputs["Value"])
    tint = n.new("ShaderNodeRGB")
    tint.outputs[0].default_value = (0.25, 0.4, 0.9, 1)
    bm_ = n.new("ShaderNodeVectorMath")
    bm_.operation = "SCALE"
    l.new(tint.outputs[0], bm_.inputs[0])
    l.new(band.outputs["Result"], bm_.inputs["Scale"])
    starcol = n.new("ShaderNodeVectorMath")
    starcol.operation = "SCALE"
    starcol.inputs[0].default_value = (1.0, 0.95, 0.9)
    l.new(add.outputs[0], starcol.inputs["Scale"])
    tot = n.new("ShaderNodeVectorMath")
    tot.operation = "ADD"
    l.new(bm_.outputs[0], tot.inputs[0])
    l.new(starcol.outputs[0], tot.inputs[1])
    # soft sky gradient so brushed metal has something to reflect (bright overhead, dark below)
    zsep = n.new("ShaderNodeSeparateXYZ")
    l.new(tc.outputs["Object"], zsep.inputs["Vector"])
    zr = n.new("ShaderNodeMapRange")
    zr.inputs["From Min"].default_value = -30.0
    zr.inputs["From Max"].default_value = 36.0
    l.new(zsep.outputs["Z"], zr.inputs["Value"])
    gr = n.new("ShaderNodeValToRGB")
    gr.color_ramp.elements[0].position = 0.0
    gr.color_ramp.elements[0].color = (0.004, 0.006, 0.014, 1)
    gr.color_ramp.elements[1].position = 1.0
    gr.color_ramp.elements[1].color = (0.30, 0.40, 0.62, 1)
    ge = gr.color_ramp.elements.new(0.55)
    ge.color = (0.05, 0.08, 0.16, 1)
    l.new(zr.outputs["Result"], gr.inputs["Fac"])
    tot2 = n.new("ShaderNodeVectorMath")
    tot2.operation = "ADD"
    l.new(tot.outputs[0], tot2.inputs[0])
    l.new(gr.outputs["Color"], tot2.inputs[1])
    em = n.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    l.new(tot2.outputs[0], em.inputs["Color"])
    out_node(n, l, em)
    dome.data.materials.append(m)
    glossy_only(dome)
    root.append(dome)

    # --- planet with bright limb (large; arcs across the visor)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=28.2, segments=128, ring_count=48, location=(14.5, -16.9, -20.2))
    pl = bpy.context.active_object
    pl.name = "refl_planet"
    for p in pl.data.polygons:
        p.use_smooth = True
    m = new_mat("planet")
    n, l = nodes_of(m)
    geo = n.new("ShaderNodeNewGeometry")
    lw = n.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.5
    # thin bright atmosphere rim: facing^k
    rimr = n.new("ShaderNodeMapRange")
    rimr.inputs["From Min"].default_value = 0.55
    rimr.inputs["From Max"].default_value = 0.9
    l.new(lw.outputs["Fresnel"], rimr.inputs["Value"])
    rim_col = n.new("ShaderNodeVectorMath")
    rim_col.operation = "SCALE"
    rim_col.inputs[0].default_value = (0.35, 0.85, 1.0)
    l.new(rimr.outputs["Result"], rim_col.inputs["Scale"])
    dot = n.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = Vector((-0.45, -0.55, 0.70)).normalized()[:]
    l.new(geo.outputs["Normal"], dot.inputs[0])
    lit = n.new("ShaderNodeMapRange")
    lit.inputs["From Min"].default_value = -0.05
    lit.inputs["From Max"].default_value = 0.6
    l.new(dot.outputs["Value"], lit.inputs["Value"])
    ptc = n.new("ShaderNodeTexCoord")
    pmap = n.new("ShaderNodeMapping")
    pmap.inputs["Scale"].default_value = (0.35, 0.35, 1.1)
    l.new(ptc.outputs["Object"], pmap.inputs["Vector"])
    pno = n.new("ShaderNodeTexNoise")
    pno.inputs["Scale"].default_value = 1.6
    pno.inputs["Detail"].default_value = 7.0
    pno.inputs["Distortion"].default_value = 1.2
    l.new(pmap.outputs[0], pno.inputs["Vector"])
    pmod = n.new("ShaderNodeMapRange")
    pmod.inputs["To Min"].default_value = 0.45
    pmod.inputs["To Max"].default_value = 1.25
    l.new(pno.outputs["Fac"], pmod.inputs["Value"])
    litm = n.new("ShaderNodeMath")
    litm.operation = "MULTIPLY"
    l.new(lit.outputs["Result"], litm.inputs[0])
    l.new(pmod.outputs["Result"], litm.inputs[1])
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.0, 0.003, 0.01, 1)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (0.20, 0.48, 0.70, 1)
    e = ramp.color_ramp.elements.new(0.45)
    e.color = (0.01, 0.06, 0.20, 1)
    l.new(litm.outputs[0], ramp.inputs["Fac"])
    tot = n.new("ShaderNodeVectorMath")
    tot.operation = "ADD"
    l.new(ramp.outputs["Color"], tot.inputs[0])
    l.new(rim_col.outputs[0], tot.inputs[1])
    em = n.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 2.6
    l.new(tot.outputs[0], em.inputs["Color"])
    out_node(n, l, em)
    pl.data.materials.append(m)
    glossy_only(pl)
    root.append(pl)

    # --- softbox windows (warm), seen as soft rectangles in the visor
    def softbox(name, loc, size, strength, color):
        bpy.ops.mesh.primitive_plane_add(size=1, location=loc)
        o = bpy.context.active_object
        o.name = name
        o.scale = (size[0], size[1], 1)
        d = Vector((0, 0, 0.9)) - Vector(loc)
        o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        mm = simple_mat(name + "_m", color, emit=color, emit_strength=strength)
        o.data.materials.append(mm)
        glossy_only(o)
        return o

    root.append(softbox("refl_win1", (-7.5, -9.5, 7.0), (3.0, 1.6), 5.0, (1.0, 0.82, 0.62, 1)))
    root.append(softbox("refl_strip", (8.0, -6.0, 3.0), (0.6, 4.5), 4.0, (0.55, 0.85, 1.0, 1)))
    return root


# ------------------------------------------------------------------ the figure
def build_figure(vid):
    accent, trim_mult, vf, ve = VARIANTS[vid]
    fig = bpy.data.objects.new("fig", None)
    link_obj(fig)
    fig.rotation_euler = (0, 0, math.radians(20))

    white = shell_material()
    metal = simple_mat("brushed", (0.55, 0.57, 0.6, 1), rough=0.32, metal=1.0)
    dark = simple_mat("darkgrey", (0.05, 0.055, 0.065, 1), rough=0.5, metal=0.6)
    emit_acc = accent_emit(accent, 6.0)
    acc_trim = simple_mat("accent_trim", hex_lin(accent, trim_mult), rough=0.4)
    soft_gray = simple_mat("soft_gray", (0.30, 0.32, 0.35, 1), rough=0.45, metal=0.3)
    visor_m = visor_material(vf, ve, accent)
    rim_m = simple_mat("visor_rim", (0.78, 0.80, 0.84, 1), rough=0.28, metal=0.85)

    # ---- helmet shell, rim, visor
    HC = (0, 0, 1.0)
    HS = (0.97, 1.06, 1.0)
    tilt = (math.radians(-3), 0, 0)
    CC = (0.0, -0.40, 1.03)
    CS = (0.75, 0.90, 0.63)

    def boolean(o, other, op):
        bm_ = o.modifiers.new("b_" + other.name, "BOOLEAN")
        bm_.operation = op
        bm_.operand_type = "OBJECT"
        bm_.object = other
        bm_.solver = "EXACT"

    def hidden(o):
        o.hide_render = True
        o.hide_viewport = True
        return o

    helmet = ellipsoid("helmet", HC, HS, white, fig)
    cutter = hidden(ellipsoid("cutter", CC, CS, white, fig, seg=96, rings=48, tilt=tilt))
    boolean(helmet, cutter, "DIFFERENCE")
    # raised lip around the opening: (shell*1.035 AND cutter*1.075) - cutter
    lip = ellipsoid("visor_lip", HC, (HS[0] * 1.03, HS[1] * 1.03, HS[2] * 1.03), rim_m, fig)
    cut_big = hidden(ellipsoid("cutter_big", CC, (CS[0] * 1.085, CS[1] * 1.0, CS[2] * 1.085), white, fig, seg=96, rings=48, tilt=tilt))
    boolean(lip, cut_big, "INTERSECT")
    boolean(lip, cutter, "DIFFERENCE")
    ellipsoid("visor_glass", (CC[0], CC[1] + 0.025, CC[2]), (CS[0] * 0.975, CS[1] * 0.975, CS[2] * 0.975), visor_m, fig, seg=96, rings=48, tilt=tilt)
    # dark cavity behind the glass so no light leaks through the gap
    head_m = new_mat("head")
    hn, hl = nodes_of(head_m)
    hlw = hn.new("ShaderNodeLayerWeight")
    hlw.inputs["Blend"].default_value = 0.5
    hpow = hn.new("ShaderNodeMath")
    hpow.operation = "POWER"
    hpow.inputs[1].default_value = 3.0
    hl.new(hlw.outputs["Facing"], hpow.inputs[0])
    hem = hn.new("ShaderNodeEmission")
    hem.inputs["Color"].default_value = (0.12, 0.55, 0.65, 1)
    hl.new(hpow.outputs[0], hem.inputs["Strength"])
    hdif = hn.new("ShaderNodeBsdfDiffuse")
    hdif.inputs["Color"].default_value = (0.012, 0.02, 0.035, 1)
    hadd = hn.new("ShaderNodeAddShader")
    hl.new(hem.outputs[0], hadd.inputs[0])
    hl.new(hdif.outputs[0], hadd.inputs[1])
    out_node(hn, hl, hadd)
    ellipsoid("visor_head", (0.04, -0.10, 1.0), (0.38, 0.44, 0.50), head_m, fig, seg=64, rings=32)
    ellipsoid("visor_back", (CC[0], CC[1] + 0.12, CC[2]), (CS[0] * 0.9, CS[1] * 0.8, CS[2] * 0.9), dark, fig, seg=64, rings=32, tilt=tilt)

    # helmet band + comm pods
    torus("helmet_band", (0, 0, 0.32), 0.585, 0.06, acc_trim, fig, scale=(1.0, 1.06, 1.0))
    for sx in (-1, 1):
        cylinder("pod%d" % sx, (sx * 0.93, 0.14, 1.0), 0.20, 0.16, soft_gray, fig, rot=(0, math.radians(90), 0))
        cylinder("podcap%d" % sx, (sx * 1.02, 0.14, 1.0), 0.13, 0.05, dark, fig, rot=(0, math.radians(90), 0))
        cylinder("podled%d" % sx, (sx * 1.045, 0.14, 1.0), 0.05, 0.03, emit_acc, fig, rot=(0, math.radians(90), 0), verts=24)
    # short antenna rising from the viewer-left pod, base sunk into the pod
    ang = math.radians(18)
    cylinder("ant", (-0.93 - 0.17 * math.sin(ang), 0.14, 1.20 + 0.17 * math.cos(ang)), 0.017, 0.40, metal, fig,
             rot=(0, -ang, 0), verts=12)
    ellipsoid("ant_tip", (-0.93 - 0.37 * math.sin(ang), 0.14, 1.20 + 0.37 * math.cos(ang)), (0.036, 0.036, 0.036), emit_acc, fig, seg=24, rings=12)
    # top lamp seated on the shell
    ld = (0.40, -0.36, 0.84)
    lp = ell_surface(HC, HS, ld)
    ln_ = ell_normal(HS, ld)
    lq = ln_.to_track_quat("Z", "Y")
    lb = rbox("lamp_base", lp + ln_ * 0.02, (0.26, 0.16, 0.08), soft_gray, fig, bevel=0.03)
    lb.rotation_mode = "QUATERNION"
    lb.rotation_quaternion = lq
    lamp_m = simple_mat("lamp", (1, 0.95, 0.85, 1), emit=(1, 0.95, 0.85, 1), emit_strength=8)
    lens = ellipsoid("lamp_lens", lp + ln_ * 0.062, (0.085, 0.05, 0.02), lamp_m, fig, seg=24, rings=12)
    lens.rotation_mode = "QUATERNION"
    lens.rotation_quaternion = lq

    # ---- neck ring
    torus("neck_ring", (0, 0.0, 0.13), 0.62, 0.115, metal, fig, scale=(1.0, 1.05, 0.85))
    torus("neck_strip", (0, 0.0, 0.205), 0.615, 0.028, emit_acc, fig, scale=(1.0, 1.05, 0.75), maj_seg=128, min_seg=12)
    torus("neck_lower", (0, 0.0, 0.03), 0.68, 0.06, dark, fig, scale=(1.0, 1.05, 0.9))

    # ---- torso: chest + sloping yoke + shoulders + arms
    TC = (0, 0.08, -1.30)
    TS = (1.00, 0.72, 1.35)
    suit_main = suit_material("suit_torso", accent, trim_mult, band_z=[(0.10, 0.24), (0.30, 0.34)])
    ellipsoid("torso", TC, TS, suit_main, fig, seg=96, rings=48)
    yoke = suit_material("suit_yoke", accent, trim_mult)
    ellipsoid("yoke", (0, 0.05, -0.30), (1.42, 0.70, 0.44), yoke, fig, seg=96, rings=40)
    for sx in (-1, 1):
        smat = suit_material("suit_sh%d" % sx, accent, trim_mult, cap_z=-0.06, vlines=False)
        ellipsoid("shoulder%d" % sx, (sx * 1.32, 0.03, -0.50), (0.52, 0.50, 0.44), smat, fig, seg=64, rings=32)
        amat = suit_material("suit_arm%d" % sx, accent, trim_mult, band_z=[(-0.12, 0.02), (0.08, 0.12)], vlines=False)
        ellipsoid("arm%d" % sx, (sx * 1.44, 0.03, -1.52), (0.36, 0.38, 1.00), amat, fig, seg=64, rings=32,
                  tilt=(0, math.radians(-3) * sx, 0))

    # arm cuffs (hardware) - reads as a real suit joint
    for sx in (-1, 1):
        torus("cuff%d" % sx, (sx * 1.45, 0.03, -1.0), 0.315, 0.04, metal, fig, scale=(1.0, 1.04, 1.0), maj_seg=64, min_seg=16)
        torus("cuffs%d" % sx, (sx * 1.45, 0.03, -1.075), 0.325, 0.016, emit_acc, fig, scale=(1.0, 1.05, 1.0), maj_seg=64, min_seg=10)
    # chest ports
    for px_ in (-0.50, -0.30):
        pd_ = (px_, -1.0, 0.40)
        pp_ = ell_surface(TC, TS, pd_)
        pn_ = ell_normal(TS, pd_)
        pq_ = pn_.to_track_quat("Z", "Y")
        c1 = cylinder("port%.2f" % px_, pp_ + pn_ * 0.02, 0.065, 0.07, metal, fig, verts=32)
        c1.rotation_mode = "QUATERNION"
        c1.rotation_quaternion = pq_
        c2 = cylinder("portin%.2f" % px_, pp_ + pn_ * 0.052, 0.036, 0.02, dark, fig, verts=24)
        c2.rotation_mode = "QUATERNION"
        c2.rotation_quaternion = pq_

    # chest control unit
    cu_d = (0.34, -1.0, 0.36)
    cu_p = ell_surface(TC, TS, cu_d)
    cu_n = ell_normal(TS, cu_d)
    q = cu_n.to_track_quat("Z", "Y")
    cu = rbox("cu", cu_p + cu_n * 0.03, (0.50, 0.32, 0.08), soft_gray, fig, bevel=0.025)
    cu.rotation_mode = "QUATERNION"
    cu.rotation_quaternion = q
    face = rbox("cu_face", cu_p + cu_n * 0.072, (0.42, 0.24, 0.02), dark, fig, bevel=0.01)
    face.rotation_mode = "QUATERNION"
    face.rotation_quaternion = q
    xaxis = q @ Vector((1, 0, 0))
    yaxis = q @ Vector((0, 1, 0))
    lamp_cols = [accent, "#FFC24D", "#7BE08A"]
    for i, col in enumerate(lamp_cols):
        pos = cu_p + cu_n * 0.088 + xaxis * (-0.13 + 0.13 * i) + yaxis * 0.045
        cm = accent_emit(col, 9.0)
        led = ellipsoid("led%d" % i, pos, (0.03, 0.03, 0.018), cm, fig, seg=24, rings=12)
        led.rotation_mode = "QUATERNION"
        led.rotation_quaternion = q
    pos = cu_p + cu_n * 0.086 - yaxis * 0.05
    bar = rbox("cu_bar", pos, (0.30, 0.026, 0.012), emit_acc, fig, bevel=0.005)
    bar.rotation_mode = "QUATERNION"
    bar.rotation_quaternion = q


    # shoulder patch with the 'linked beads' emblem, on the nearer (viewer-left) shoulder
    sc_c = (-1.32, 0.03, -0.50)
    sc_s = (0.52, 0.50, 0.44)
    pd = (-0.35, -0.80, 0.55)
    pp = ell_surface(sc_c, sc_s, pd)
    pn = ell_normal(sc_s, pd)
    pq = pn.to_track_quat("Z", "Y")
    patch = cylinder("patch", pp + pn * 0.006, 0.25, 0.04, dark, fig, verts=64)
    patch.rotation_mode = "QUATERNION"
    patch.rotation_quaternion = pq
    ring = torus("patch_ring", pp + pn * 0.02, 0.235, 0.014, acc_trim, fig, maj_seg=64, min_seg=12)
    ring.rotation_mode = "QUATERNION"
    ring.rotation_quaternion = pq
    px = pq @ Vector((1, 0, 0))
    py = pq @ Vector((0, 1, 0))
    pts = [(-0.115, -0.06), (0.0, 0.085), (0.115, -0.06)]
    base = pp + pn * 0.034
    for i in range(3):
        a = pts[i]
        c = base + px * a[0] + py * a[1]
        d = cylinder("bead%d" % i, c, 0.052, 0.014, emit_acc, fig, verts=32)
        d.rotation_mode = "QUATERNION"
        d.rotation_quaternion = pq
    for i in range(2):
        a, b = pts[i], pts[i + 1]
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        ang = math.atan2(b[1] - a[1], b[0] - a[0])
        c = base + px * mid[0] + py * mid[1]
        bx = rbox("link%d" % i, c, (ln, 0.016, 0.010), emit_acc, fig, bevel=0.002)
        bx.rotation_mode = "QUATERNION"
        bx.rotation_quaternion = pq @ Quaternion((0, 0, 1), ang)

    # backpack hint peeking behind the shoulders (gives depth to the rim light)
    rbox("pack", (0, 0.75, -0.55), (1.35, 0.5, 1.3), soft_gray, fig, bevel=0.12)
    return fig


def build_lights():
    def area(name, loc, energy, size, color, target=(0, 0, 0.4), shape="RECTANGLE"):
        d = bpy.data.lights.new(name, "AREA")
        d.energy = energy
        d.size = size
        d.shape = "SQUARE"
        d.color = color
        o = bpy.data.objects.new(name, d)
        o.location = loc
        link_obj(o)
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        # lights should not appear in the film
        o.visible_camera = False
        o.visible_glossy = False
        return o
    # warm soft key front-left, cool cyan rim behind-right, low fill
    area("key", (-6.0, -4.2, 2.8), 520, 3.0, (1.0, 0.86, 0.70))
    area("rim", (4.4, 4.2, 2.6), 3200, 2.2, (0.25, 0.85, 1.0), target=(0, 0, 0.6))
    area("rim2", (-3.6, 3.8, 3.0), 500, 2.0, (0.35, 0.7, 1.0), target=(0, 0, 0.6))
    area("fill", (3.8, -4.5, 0.0), 60, 4.0, (0.70, 0.82, 1.0))


def build_camera():
    cd = bpy.data.cameras.new("cam")
    cd.lens = 110
    cd.sensor_width = 36
    cam = bpy.data.objects.new("cam", cd)
    link_obj(cam)
    target = Vector((0.0, 0.0, 0.18))
    dist = 12.6
    # slightly below eye level, looking up a little
    elev = math.radians(-6.0)
    loc = target + Vector((0, -dist * math.cos(elev), dist * math.sin(elev)))
    cam.location = loc
    cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam
    return cam


def setup_scene(size, samples):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    sc.cycles.max_bounces = 6
    sc.cycles.glossy_bounces = 4
    sc.cycles.transmission_bounces = 2
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.sample_clamp_indirect = 8.0
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.render.resolution_x = size
    sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    sc.render.image_settings.compression = 15
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    sc.display_settings.display_device = "sRGB"
    # world: very dark cool ambient (diffuse only; film is transparent anyway)
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.02, 0.03, 0.06, 1)
    bg.inputs["Strength"].default_value = 0.25
    sc.world = w
    sc.cycles.threads_mode = "AUTO"


_FIG_OBJS = []


def set_variant(vid):
    """tear down the previous figure (every object it created, children included) and rebuild."""
    for o in _FIG_OBJS:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    _FIG_OBJS.clear()
    for coll in (bpy.data.materials, bpy.data.meshes):
        for d in list(coll):
            if d.users == 0:
                coll.remove(d)
    before = set(bpy.data.objects)
    fig = build_figure(vid)
    _FIG_OBJS.extend(o for o in bpy.data.objects if o not in before)
    return fig


def main():
    os.makedirs(OUT, exist_ok=True)
    reset()
    setup_scene(SIZE, SAMPLES)
    build_reflection_world()
    build_lights()
    build_camera()
    ids = [ONLY] if ONLY else list(VARIANTS.keys())
    for vid in ids:
        if vid not in VARIANTS:
            raise SystemExit("unknown variant " + vid)
        set_variant(vid)
        path = os.path.join(OUT, "astro-%s.png" % vid)
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        print("WROTE", path)
        if SAVE_BLEND:
            bpy.ops.wm.save_as_mainfile(filepath=SAVE_BLEND)


main()
