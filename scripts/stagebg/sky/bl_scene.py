# -*- coding: utf-8 -*-
"""Generic Blender/Cycles foreground renderer for the sky family.

run:  blender.exe -b -P bl_scene.py -- <cfg.json>
The config is written by sky/blrun.py.  Everything numeric comes in through .npz / .npy files:

  plate_sharp / plate_soft : (H,W,3) float32 linear sky images in camera space (row 0 = top of the picture)
  meshes[i].file           : npz with P (R,C,3) float32 and optional attributes col (R,C,3), aux (R,C,3)
  out                      : prefix for  <out>_rgba.npy (H,W,4 linear, premultiplied) and <out>_depth.npy (H,W)

The world is the sky plate seen through the same pinhole camera (pitch p): diffuse rays see the blurred plate,
glossy / camera rays the sharp one, so lake reflections contain the real aurora / stars.
Coordinates: X right, Y forward (north), Z up, metres.  Camera looks along +Y pitched up by `pitch`.
"""
import sys
import json
import math
import os
import time
import numpy as np
import bpy
import mathutils

cfg = json.load(open(sys.argv[sys.argv.index("--") + 1]))
W, H = cfg["size"]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
cy = sc.cycles
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "CUDA"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "CUDA"
    cy.device = "GPU"
except Exception as e:  # noqa
    print("GPU setup failed", e)
cy.samples = cfg.get("samples", 96)
cy.use_adaptive_sampling = True
cy.adaptive_threshold = cfg.get("adaptive", 0.01)
cy.use_denoising = cfg.get("denoise", True)
try:
    cy.denoiser = "OPENIMAGEDENOISE"
    cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
except Exception as e:  # noqa
    print("denoiser setup", e)
cy.max_bounces = cfg.get("bounces", 6)
cy.diffuse_bounces = cfg.get("bounces", 6)
cy.glossy_bounces = 4
cy.transmission_bounces = 4
cy.sample_clamp_indirect = cfg.get("clamp_indirect", 4.0)
cy.sample_clamp_direct = cfg.get("clamp_direct", 0.0)
cy.caustics_reflective = False
cy.caustics_refractive = False
cy.film_filter_type = "BLACKMAN_HARRIS"
cy.filter_width = 1.2
cy.texture_limit_render = "OFF"
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.render.resolution_percentage = 100
sc.render.film_transparent = cfg.get("transparent", True)
sc.view_settings.view_transform = "Standard"
sc.view_settings.look = "None"
sc.display_settings.display_device = "sRGB"
sc.render.image_settings.file_format = "OPEN_EXR"
sc.render.image_settings.color_depth = "32"
sc.render.image_settings.color_mode = "RGBA"
sc.unit_settings.system = "METRIC"


def np_image(name, arr):
    """arr (H,W,C) row 0 = top  ->  linear float blender image"""
    h, w, c = arr.shape
    img = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :c] = arr
    img.pixels.foreach_set(np.ascontiguousarray(np.flipud(rgba)).reshape(-1))
    img.pack()
    return img


# ---------------------------------------------------------------- camera
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
cd = cam.data
cd.sensor_fit = "VERTICAL"
cd.sensor_height = 24.0
f_px = cfg["f"]
cd.lens = f_px / H * 24.0
cd.clip_start = 0.5
cd.clip_end = 400000.0
pitch = math.radians(cfg.get("pitch", 0.0))
cam.location = (0.0, 0.0, cfg.get("cam_h", 2.0))
cam.rotation_euler = (math.pi / 2 + pitch, 0.0, math.radians(cfg.get("yaw", 0.0)))
sc.camera = cam
assert abs(cfg.get("yaw", 0.0)) < 1e-6, "world lookup assumes yaw 0"

# ---------------------------------------------------------------- world = sky plate
world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()
N = nt.nodes.new
L = nt.links.new


def vmath(op, a=None, b=None):
    n = N("ShaderNodeVectorMath")
    n.operation = op
    if b is not None:
        n.inputs[1].default_value = b
    return n


tc = N("ShaderNodeTexCoord")
sp, cp = math.sin(pitch), math.cos(pitch)
# optional reflection cheat: glossy rays see the sky with elevations stretched by refl_k (so a lake can mirror arcs
# that stand high in the sky); camera / diffuse rays are untouched
sep0 = N("ShaderNodeSeparateXYZ")
L(tc.outputs["Generated"], sep0.inputs[0])
lp0 = N("ShaderNodeLightPath")
kmul = N("ShaderNodeMath"); kmul.operation = "MULTIPLY_ADD"
kmul.inputs[1].default_value = cfg.get("refl_k", 1.0) - 1.0; kmul.inputs[2].default_value = 1.0
L(lp0.outputs["Is Glossy Ray"], kmul.inputs[0])
zk = N("ShaderNodeMath"); zk.operation = "MULTIPLY"
L(sep0.outputs["Z"], zk.inputs[0]); L(kmul.outputs[0], zk.inputs[1])
vk = N("ShaderNodeCombineXYZ")
L(sep0.outputs["X"], vk.inputs["X"]); L(sep0.outputs["Y"], vk.inputs["Y"]); L(zk.outputs[0], vk.inputs["Z"])
dfw = vmath("DOT_PRODUCT", None, (0.0, cp, sp))
duw = vmath("DOT_PRODUCT", None, (0.0, -sp, cp))
L(vk.outputs[0], dfw.inputs[0])
L(vk.outputs[0], duw.inputs[0])
sepw = N("ShaderNodeSeparateXYZ")
L(vk.outputs[0], sepw.inputs[0])
dfc = N("ShaderNodeMath")
dfc.operation = "MAXIMUM"
dfc.inputs[1].default_value = 0.02
L(dfw.outputs["Value"], dfc.inputs[0])
qx = N("ShaderNodeMath"); qx.operation = "DIVIDE"
L(sepw.outputs["X"], qx.inputs[0]); L(dfc.outputs[0], qx.inputs[1])
qy = N("ShaderNodeMath"); qy.operation = "DIVIDE"
L(duw.outputs["Value"], qy.inputs[0]); L(dfc.outputs[0], qy.inputs[1])
ux = N("ShaderNodeMath"); ux.operation = "MULTIPLY_ADD"
ux.inputs[1].default_value = f_px / W; ux.inputs[2].default_value = 0.5
L(qx.outputs[0], ux.inputs[0])
uy = N("ShaderNodeMath"); uy.operation = "MULTIPLY_ADD"
uy.inputs[1].default_value = f_px / H; uy.inputs[2].default_value = 0.5
L(qy.outputs[0], uy.inputs[0])
uv = N("ShaderNodeCombineXYZ")
L(ux.outputs[0], uv.inputs["X"]); L(uy.outputs[0], uv.inputs["Y"])


def plate_tex(path, name):
    a = np.load(path).astype(np.float32)
    im = np_image(name, a)
    t = N("ShaderNodeTexImage")
    t.image = im
    t.extension = "EXTEND"
    t.interpolation = "Linear"
    L(uv.outputs[0], t.inputs["Vector"])
    return t


t_sharp = plate_tex(cfg["plate_sharp"], "sharp")
t_soft = plate_tex(cfg["plate_soft"], "soft")
lp = N("ShaderNodeLightPath")
# diffuse rays -> soft, everything else -> sharp
mixc = N("ShaderNodeMix")
mixc.data_type = "RGBA"
L(lp.outputs["Is Diffuse Ray"], mixc.inputs["Factor"])
L(t_sharp.outputs["Color"], mixc.inputs[6])
dg = cfg.get("diffuse_gain", 1.0)
gsoft = N("ShaderNodeMix")
gsoft.data_type = "RGBA"
gsoft.blend_type = "MULTIPLY"
gsoft.inputs["Factor"].default_value = 1.0
L(t_soft.outputs["Color"], gsoft.inputs[6])
gsoft.inputs[7].default_value = (dg, dg, dg, 1.0)
L(gsoft.outputs[2], mixc.inputs[7])
mask = N("ShaderNodeMath"); mask.operation = "GREATER_THAN"
mask.inputs[1].default_value = 0.03
L(dfw.outputs["Value"], mask.inputs[0])
skyc = N("ShaderNodeMix")
skyc.data_type = "RGBA"
skyc.inputs[6].default_value = (0, 0, 0, 1)
L(mask.outputs[0], skyc.inputs["Factor"])
L(mixc.outputs[2], skyc.inputs[7])
# below horizon (dy<0) the real world is ground: keep the sky out of there so the lake does not mirror it twice
amb = cfg.get("ambient", [0.0, 0.0, 0.0])
add = N("ShaderNodeMix")
add.data_type = "RGBA"
add.blend_type = "ADD"
add.inputs["Factor"].default_value = 1.0
L(skyc.outputs[2], add.inputs[6])
add.inputs[7].default_value = (amb[0], amb[1], amb[2], 1.0)
bg = N("ShaderNodeBackground")
bg.inputs["Strength"].default_value = cfg.get("env_gain", 1.0)
L(add.outputs[2], bg.inputs["Color"])
wo = N("ShaderNodeOutputWorld")
L(bg.outputs[0], wo.inputs["Surface"])
world.cycles.sampling_method = "MANUAL"
world.cycles.sample_map_resolution = 1024
world.cycles.max_bounces = 4

# ---------------------------------------------------------------- lights
for i, lt in enumerate(cfg.get("suns", [])):
    ld = bpy.data.lights.new("sun%d" % i, "SUN")
    ld.energy = lt["strength"]
    ld.color = lt["color"]
    ld.angle = math.radians(lt.get("angle", 0.5))
    lo = bpy.data.objects.new("sun%d" % i, ld)
    bpy.context.collection.objects.link(lo)
    v = mathutils.Vector(lt["dir"]).normalized()
    lo.rotation_euler = v.to_track_quat("Z", "Y").to_euler()


# ---------------------------------------------------------------- materials
def mat_terrain(spec):
    m = bpy.data.materials.new("terrain")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    n_ = t.nodes.new
    l_ = t.links.new
    out = n_("ShaderNodeOutputMaterial")
    pb = n_("ShaderNodeBsdfPrincipled")
    l_(pb.outputs[0], out.inputs["Surface"])
    ac = n_("ShaderNodeAttribute"); ac.attribute_name = "col"
    aa = n_("ShaderNodeAttribute"); aa.attribute_name = "aux"
    sa = n_("ShaderNodeSeparateColor")
    l_(aa.outputs["Color"], sa.inputs[0])
    # multi-scale bump so that nothing is smooth
    tcb = n_("ShaderNodeTexCoord")
    bump_in = None
    last = None
    for k, bsp in enumerate(spec.get("bumps", [(0.8, 0.25), (6.0, 0.35), (40.0, 0.25)])):
        sc_, st = bsp[0], bsp[1]
        bdist = bsp[2] if len(bsp) > 2 else spec.get("bump_dist", 0.1) / max(sc_, 0.2) * 3.0
        nz = n_("ShaderNodeTexNoise")
        nz.inputs["Scale"].default_value = sc_
        nz.inputs["Detail"].default_value = 6.0
        nz.inputs["Roughness"].default_value = 0.62
        l_(tcb.outputs["Object"], nz.inputs["Vector"])
        bp = n_("ShaderNodeBump")
        bp.inputs["Strength"].default_value = st
        bp.inputs["Distance"].default_value = bdist
        l_(nz.outputs["Fac"], bp.inputs["Height"])
        if last is not None:
            l_(last.outputs["Normal"], bp.inputs["Normal"])
        last = bp
    if spec.get("wave"):
        wsc, wdist, wst = spec["wave"]
        wv = n_("ShaderNodeTexWave")
        wv.wave_type = "BANDS"
        wv.bands_direction = "Y"
        wv.wave_profile = "SAW"
        wv.inputs["Scale"].default_value = wsc
        wv.inputs["Distortion"].default_value = wdist
        wv.inputs["Detail"].default_value = 3.0
        wv.inputs["Detail Scale"].default_value = 2.0
        l_(tcb.outputs["Object"], wv.inputs["Vector"])
        bw = n_("ShaderNodeBump")
        bw.inputs["Strength"].default_value = wst
        bw.inputs["Distance"].default_value = 0.02
        l_(wv.outputs["Fac"], bw.inputs["Height"])
        if last is not None:
            l_(last.outputs["Normal"], bw.inputs["Normal"])
        last = bw
    l_(ac.outputs["Color"], pb.inputs["Base Color"])
    l_(sa.outputs["Red"], pb.inputs["Roughness"])
    l_(sa.outputs["Green"], pb.inputs["Specular IOR Level"])
    pb.inputs["Sheen Weight"].default_value = spec.get("sheen", 0.0)
    pb.inputs["Subsurface Weight"].default_value = spec.get("sss", 0.0)
    if spec.get("sss", 0.0) > 0:
        pb.inputs["Subsurface Radius"].default_value = tuple(spec.get("sss_radius", (1.0, 0.6, 0.4)))
        pb.inputs["Subsurface Scale"].default_value = spec.get("sss_scale", 0.2)
    if last is not None:
        l_(last.outputs["Normal"], pb.inputs["Normal"])
    return m


def mat_water(spec):
    m = bpy.data.materials.new("water")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    n_ = t.nodes.new
    l_ = t.links.new
    out = n_("ShaderNodeOutputMaterial")
    pb = n_("ShaderNodeBsdfPrincipled")
    pb.inputs["Base Color"].default_value = tuple(spec.get("color", (0.004, 0.008, 0.012))) + (1,)
    pb.inputs["Roughness"].default_value = spec.get("roughness", 0.03)
    pb.inputs["IOR"].default_value = 1.33
    pb.inputs["Specular IOR Level"].default_value = 0.5
    l_(pb.outputs[0], out.inputs["Surface"])
    tcw = n_("ShaderNodeTexCoord")
    # ripples: crests run along X, so the normal tilts in Y and the reflection smears vertically
    last = None
    for (sx, sy, st, det) in spec.get("ripples", [(0.05, 0.35, 0.25, 4), (0.6, 5.0, 0.12, 5), (3.0, 40.0, 0.05, 3)]):
        mp = n_("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (sx, sy, 1.0)
        l_(tcw.outputs["Object"], mp.inputs[0])
        nz = n_("ShaderNodeTexNoise")
        nz.inputs["Scale"].default_value = 1.0
        nz.inputs["Detail"].default_value = det
        nz.inputs["Roughness"].default_value = 0.55
        l_(mp.outputs[0], nz.inputs["Vector"])
        # strength fades with distance (far ripples alias)
        bp = n_("ShaderNodeBump")
        bp.inputs["Strength"].default_value = st * spec.get("ripple_gain", 1.0)
        bp.inputs["Distance"].default_value = 0.05
        l_(nz.outputs["Fac"], bp.inputs["Height"])
        if last is not None:
            l_(last.outputs["Normal"], bp.inputs["Normal"])
        last = bp
    if last is not None:
        l_(last.outputs["Normal"], pb.inputs["Normal"])
    return m


def mat_generic(spec):
    m = bpy.data.materials.new("gen")
    m.use_nodes = True
    pb = m.node_tree.nodes["Principled BSDF"]
    for k, v in spec.get("inputs", {}).items():
        pb.inputs[k].default_value = tuple(v) if isinstance(v, list) else v
    return m


MATS = {"terrain": mat_terrain, "water": mat_water, "generic": mat_generic}


def build_mesh(name, P, col=None, aux=None, flip=False):
    R, C, _ = P.shape
    me = bpy.data.meshes.new(name)
    nv = R * C
    me.vertices.add(nv)
    me.vertices.foreach_set("co", P.reshape(-1).astype(np.float32))
    idx = np.arange(nv, dtype=np.int32).reshape(R, C)
    a, b, c, d = idx[:-1, :-1].ravel(), idx[:-1, 1:].ravel(), idx[1:, 1:].ravel(), idx[1:, :-1].ravel()
    # orientation: make the first quad's normal point up (+Z)
    q0 = [P.reshape(-1, 3)[i] for i in (a[0], b[0], c[0])]
    nz_ = np.cross(q0[1] - q0[0], q0[2] - q0[0])[2]
    if (nz_ < 0) != flip:
        b, d = d, b
    tris = np.stack([np.stack([a, b, c], 1), np.stack([a, c, d], 1)], 1).reshape(-1, 3)
    nt_ = len(tris)
    me.loops.add(nt_ * 3)
    me.loops.foreach_set("vertex_index", tris.reshape(-1))
    me.polygons.add(nt_)
    me.polygons.foreach_set("loop_start", np.arange(nt_, dtype=np.int32) * 3)
    me.polygons.foreach_set("loop_total", np.full(nt_, 3, np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(nt_, bool))
    me.update(calc_edges=False)
    for nm, arr in (("col", col), ("aux", aux)):
        if arr is None:
            continue
        ca = me.color_attributes.new(name=nm, type="FLOAT_COLOR", domain="POINT")
        rgba = np.ones((nv, 4), np.float32)
        rgba[:, :3] = arr.reshape(-1, 3)
        ca.data.foreach_set("color", rgba.ravel())
    return me


t0 = time.time()
for i, ms in enumerate(cfg.get("meshes", [])):
    z = np.load(ms["file"])
    me = build_mesh("m%d" % i, z["P"].astype(np.float32), z["col"] if "col" in z.files else None,
                    z["aux"] if "aux" in z.files else None, ms.get("flip", False))
    ob = bpy.data.objects.new("m%d" % i, me)
    bpy.context.collection.objects.link(ob)
    mat = MATS[ms.get("mat", "terrain")](ms.get("spec", {}))
    ob.data.materials.append(mat)
    if ms.get("no_shadow"):
        ob.visible_shadow = False
    print("mesh", i, z["P"].shape, round(time.time() - t0, 1), "s", flush=True)

# water plane
if cfg.get("water"):
    ws = cfg["water"]
    x0, x1, y0, y1 = ws["x0"], ws["x1"], ws["y0"], ws["y1"]
    me = bpy.data.meshes.new("water")
    me.from_pydata([(x0, y0, ws["z"]), (x1, y0, ws["z"]), (x1, y1, ws["z"]), (x0, y1, ws["z"])], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new("water", me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat_water(ws))
    for p in me.polygons:
        p.use_smooth = True

# ---------------------------------------------------------------- compositor outputs
sc.use_nodes = True
ct = sc.node_tree
ct.nodes.clear()
rl = ct.nodes.new("CompositorNodeRLayers")
sc.view_layers[0].use_pass_z = True
outdir = os.path.dirname(cfg["out"])
base = os.path.basename(cfg["out"])
fo = ct.nodes.new("CompositorNodeOutputFile")
fo.base_path = outdir
fo.format.file_format = "OPEN_EXR"
fo.format.color_depth = "32"
fo.format.color_mode = "RGBA"
fo.file_slots[0].path = base + "_rgba_"
ct.links.new(rl.outputs["Image"], fo.inputs[0])
fo.file_slots.new(base + "_depth_")
fo.format.color_mode = "RGBA"
ct.links.new(rl.outputs["Depth"], fo.inputs[1])
comp = ct.nodes.new("CompositorNodeComposite")
ct.links.new(rl.outputs["Image"], comp.inputs[0])

t1 = time.time()
sc.frame_set(1)
sc.render.filepath = os.path.join(outdir, base + "_main.exr")
bpy.ops.render.render(write_still=True)
print("BL_RENDER_SECONDS", round(time.time() - t1, 1), flush=True)


def load_exr(p):
    im = bpy.data.images.load(p)
    im.colorspace_settings.name = "Non-Color"
    w, h = im.size
    buf = np.zeros(w * h * 4, np.float32)
    im.pixels.foreach_get(buf)
    return np.flipud(buf.reshape(h, w, 4)).copy()


for suffix, key in (("_rgba_", "rgba"), ("_depth_", "depth")):
    p = os.path.join(outdir, "%s%s%04d.exr" % (base, suffix, 1))
    a = load_exr(p)
    if key == "depth":
        a = a[..., 0]
    np.save(os.path.join(outdir, "%s_%s.npy" % (base, key)), a)
    os.remove(p)
print("BL_DONE", flush=True)
