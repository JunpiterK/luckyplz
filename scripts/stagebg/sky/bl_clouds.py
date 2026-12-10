# -*- coding: utf-8 -*-
"""Cycles volumetric cloud deck, seen from above.  run: blender -b -P bl_clouds.py -- cfg.json
Procedural density in object space: coverage mask (km) x billow body (km..100 m) x height-dependent threshold
(flat bases, rounded towers) minus a fine erosion noise near the edges.  Lit by one sun lamp (the moon) and a sky
gradient; film is transparent so the caller composites over its own sky plate.
Output: <out>_rgba.npy (H,W,4 linear premultiplied)."""
import sys
import json
import math
import os
import time
import numpy as np
import bpy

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
cy.samples = cfg.get("samples", 64)
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.02
cy.use_denoising = True
try:
    cy.denoiser = "OPENIMAGEDENOISE"
except Exception:
    pass
cy.max_bounces = 10
cy.volume_bounces = int(cfg.get("vol_bounces", 6))
cy.volume_step_rate = cfg.get("step_rate", 1.0)
cy.volume_max_steps = 1024
cy.sample_clamp_indirect = 6.0
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.render.resolution_percentage = 100
sc.render.film_transparent = True
sc.view_settings.view_transform = "Standard"
sc.render.image_settings.file_format = "OPEN_EXR"
sc.render.image_settings.color_depth = "32"
sc.render.image_settings.color_mode = "RGBA"

# camera
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
cd = cam.data
cd.sensor_fit = "VERTICAL"
cd.sensor_height = 24.0
cd.lens = cfg["f"] / H * 24.0
cd.clip_start = 1.0
cd.clip_end = 600000.0
pitch = math.radians(cfg.get("pitch", 0.0))
cam.location = (0.0, 0.0, cfg["cam_h"])
cam.rotation_euler = (math.pi / 2 + pitch, 0.0, 0.0)
sc.camera = cam

# world: sky gradient (zenith blue -> horizon peach)
world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()
N, L = nt.nodes.new, nt.links.new
tc = N("ShaderNodeTexCoord")
sep = N("ShaderNodeSeparateXYZ")
L(tc.outputs["Generated"], sep.inputs[0])
cr = N("ShaderNodeValToRGB")
zen, mid, hor = cfg["sky_zenith"], cfg["sky_mid"], cfg["sky_horizon"]
cr.color_ramp.elements[0].position = 0.0
cr.color_ramp.elements[0].color = tuple(hor) + (1,)
cr.color_ramp.elements[1].position = 1.0
cr.color_ramp.elements[1].color = tuple(zen) + (1,)
e = cr.color_ramp.elements.new(0.25)
e.color = tuple(mid) + (1,)
mr = N("ShaderNodeMapRange")
mr.inputs["From Min"].default_value = -0.05
mr.inputs["From Max"].default_value = 0.8
L(sep.outputs["Z"], mr.inputs["Value"])
L(mr.outputs[0], cr.inputs["Fac"])
bg = N("ShaderNodeBackground")
bg.inputs["Strength"].default_value = cfg.get("sky_gain", 1.0)
L(cr.outputs["Color"], bg.inputs["Color"])
wo = N("ShaderNodeOutputWorld")
L(bg.outputs[0], wo.inputs["Surface"])

# sun = moon
sd = cfg["sun"]
ld = bpy.data.lights.new("moon", "SUN")
ld.energy = sd["strength"]
ld.color = sd["color"]
ld.angle = math.radians(sd.get("angle", 1.0))
lo = bpy.data.objects.new("moon", ld)
bpy.context.collection.objects.link(lo)
import mathutils
v = mathutils.Vector(sd["dir"]).normalized()
lo.rotation_euler = v.to_track_quat("Z", "Y").to_euler()

# volume box
vb = cfg["box"]  # x0,x1,y0,y1,z0,z1
bpy.ops.mesh.primitive_cube_add()
box = bpy.context.object
box.location = ((vb[0] + vb[1]) / 2, (vb[2] + vb[3]) / 2, (vb[4] + vb[5]) / 2)
box.scale = ((vb[1] - vb[0]) / 2, (vb[3] - vb[2]) / 2, (vb[5] - vb[4]) / 2)
bpy.ops.object.transform_apply(scale=True, location=False)

m = bpy.data.materials.new("cloud")
m.use_nodes = True
t = m.node_tree
t.nodes.clear()
n_, l_ = t.nodes.new, t.links.new
out = n_("ShaderNodeOutputMaterial")
pv = n_("ShaderNodeVolumePrincipled")
pv.inputs["Color"].default_value = (0.96, 0.97, 1.0, 1.0)
pv.inputs["Anisotropy"].default_value = cfg.get("aniso", 0.55)
l_(pv.outputs[0], out.inputs["Volume"])
texc = n_("ShaderNodeTexCoord")
sepp = n_("ShaderNodeSeparateXYZ")
l_(texc.outputs["Object"], sepp.inputs[0])


def math_(op, a=None, b=None, clamp=False):
    n = n_("ShaderNodeMath")
    n.operation = op
    n.use_clamp = clamp
    if a is not None:
        if isinstance(a, (int, float)):
            n.inputs[0].default_value = a
        else:
            l_(a, n.inputs[0])
    if b is not None:
        if isinstance(b, (int, float)):
            n.inputs[1].default_value = b
        else:
            l_(b, n.inputs[1])
    return n.outputs[0]


def noise(scale, detail, rough, dist=0.0, offs=(0, 0, 0), sq=(1.0, 1.0, 1.0), lac=2.0):
    mp = n_("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = sq
    mp.inputs["Location"].default_value = offs
    l_(texc.outputs["Object"], mp.inputs[0])
    nz = n_("ShaderNodeTexNoise")
    nz.noise_dimensions = "3D"
    nz.inputs["Scale"].default_value = scale
    nz.inputs["Detail"].default_value = detail
    nz.inputs["Roughness"].default_value = rough
    nz.inputs["Lacunarity"].default_value = lac
    nz.inputs["Distortion"].default_value = dist
    l_(mp.outputs[0], nz.inputs["Vector"])
    return nz.outputs["Fac"]


z0, z1 = cfg["z0"], cfg["z1"]
hn = math_("DIVIDE", math_("SUBTRACT", sepp.outputs["Z"], z0), z1 - z0, clamp=True)       # 0 base .. 1 top
cov = noise(cfg["cov_scale"], 3.0, 0.5, 0.2, offs=(11, 7, 3))                              # km-scale coverage / tower heights
body = noise(cfg["body_scale"], cfg.get("body_detail", 9.0), cfg.get("body_rough", 0.58), cfg.get("body_dist", 0.7),
             offs=(3, 5, 9), sq=(1.0, 1.0, cfg.get("squash", 1.5)))
fine = noise(cfg["fine_scale"], 6.0, 0.55, 0.3, offs=(17, 1, 5))
# raw field
if cfg.get("billow", 0):
    # cumulus lobes from warped Voronoi bubbles at two scales + a little fbm
    wn = n_("ShaderNodeTexNoise"); wn.noise_dimensions = "3D"
    wn.inputs["Scale"].default_value = cfg.get("warp_scale", 1 / 1500.0); wn.inputs["Detail"].default_value = 3.0
    wn.inputs["Roughness"].default_value = 0.55
    l_(texc.outputs["Object"], wn.inputs["Vector"])
    vs = n_("ShaderNodeVectorMath"); vs.operation = "SUBTRACT"; vs.inputs[1].default_value = (0.5, 0.5, 0.5)
    l_(wn.outputs["Color"], vs.inputs[0])
    vm = n_("ShaderNodeVectorMath"); vm.operation = "SCALE"; vm.inputs["Scale"].default_value = cfg.get("warp_amp", 900.0)
    l_(vs.outputs[0], vm.inputs[0])
    va = n_("ShaderNodeVectorMath"); va.operation = "ADD"
    l_(texc.outputs["Object"], va.inputs[0]); l_(vm.outputs[0], va.inputs[1])

    def vor(scale, sq):
        mp = n_("ShaderNodeMapping"); mp.inputs["Scale"].default_value = sq
        l_(va.outputs[0], mp.inputs[0])
        v = n_("ShaderNodeTexVoronoi"); v.voronoi_dimensions = "3D"; v.feature = "F1"
        v.inputs["Scale"].default_value = scale
        v.inputs["Randomness"].default_value = 1.0
        l_(mp.outputs[0], v.inputs["Vector"])
        return math_("SUBTRACT", 1.0, math_("MULTIPLY", v.outputs["Distance"], 1.15), clamp=True)
    sqz = (1.0, 1.0, cfg.get("squash", 1.5))
    b1 = vor(cfg.get("v1_scale", 1 / 2200.0), sqz)
    b2 = vor(cfg.get("v2_scale", 1 / 650.0), sqz)
    b3 = vor(cfg.get("v3_scale", 1 / 240.0), sqz)
    bill = math_("ADD", math_("ADD", math_("MULTIPLY", b1, 0.40), math_("MULTIPLY", b2, 0.27)),
                 math_("ADD", math_("MULTIPLY", b3, 0.20), math_("MULTIPLY", body, 0.13)))
    raw = math_("ADD", bill, math_("MULTIPLY", math_("SUBTRACT", cov, 0.5), cfg.get("cov_gain", 0.9)))
else:
    raw = math_("ADD", math_("MULTIPLY", body, 1.0), math_("MULTIPLY", math_("SUBTRACT", cov, 0.5), cfg.get("cov_gain", 0.9)))
# threshold rises with height: flat bases, rounded tops that only the strongest billows reach
thr = math_("ADD", cfg.get("thr0", 0.40), math_("MULTIPLY", math_("POWER", hn, cfg.get("thr_pow", 0.8)), cfg.get("thr_h", 0.34)))
thr = math_("ADD", thr, math_("MULTIPLY", math_("SUBTRACT", fine, 0.5), cfg.get("erode", 0.16)))
d0 = math_("SUBTRACT", raw, thr)
dens = math_("MULTIPLY", math_("MAXIMUM", d0, 0.0), cfg.get("dens_gain", 9.0))
dens = math_("MINIMUM", dens, 1.0)
base_fade = math_("MULTIPLY", dens, math_("MINIMUM", math_("DIVIDE", hn, 0.05), 1.0))
dens_final = math_("MULTIPLY", base_fade, cfg["sigma"])
l_(dens_final, pv.inputs["Density"])
box.data.materials.append(m)

if cfg.get("floor"):
    bpy.ops.mesh.primitive_cube_add()
    fb = bpy.context.object
    fb.location = ((vb[0] + vb[1]) / 2, (vb[2] + vb[3]) / 2, 55.0)
    fb.scale = ((vb[1] - vb[0]) / 2, (vb[3] - vb[2]) / 2, 55.0)
    bpy.ops.object.transform_apply(scale=True, location=False)
    fm = bpy.data.materials.new("floor")
    fm.use_nodes = True
    ft = fm.node_tree
    ft.nodes.clear()
    fo = ft.nodes.new("ShaderNodeOutputMaterial")
    fv = ft.nodes.new("ShaderNodeVolumePrincipled")
    fv.inputs["Color"].default_value = (0.80, 0.85, 1.0, 1.0)
    fv.inputs["Density"].default_value = 0.05
    fv.inputs["Anisotropy"].default_value = 0.3
    ft.links.new(fv.outputs[0], fo.inputs["Volume"])
    fb.data.materials.append(fm)

t1 = time.time()
sc.render.filepath = os.path.join(os.path.dirname(cfg["out"]), os.path.basename(cfg["out"]) + "_cl.exr")
bpy.ops.render.render(write_still=True)
print("BL_RENDER_SECONDS", round(time.time() - t1, 1), flush=True)
im = bpy.data.images.load(sc.render.filepath)
im.colorspace_settings.name = "Non-Color"
w, h = im.size
buf = np.zeros(w * h * 4, np.float32)
im.pixels.foreach_get(buf)
a = np.flipud(buf.reshape(h, w, 4)).copy()
np.save(cfg["out"] + "_rgba.npy", a)
print("BL_DONE", flush=True)
