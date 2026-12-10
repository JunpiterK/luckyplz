"""Bridge to the Blender foreground renderer (bl_scene.py)."""
import json
import os
import subprocess
import time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER = "C:/tools/blender-4.2.5-windows-x64/blender.exe"
WORK_ROOT = os.path.join(os.path.dirname(HERE), "out", "work", "sky")


def workdir(sid):
    d = os.path.join(WORK_ROOT, sid)
    os.makedirs(d, exist_ok=True)
    return d


def save_mesh(path, P, col=None, aux=None):
    kw = dict(P=P.astype(np.float32))
    if col is not None:
        kw["col"] = col.astype(np.float32)
    if aux is not None:
        kw["aux"] = aux.astype(np.float32)
    np.savez(path, **kw)


def render(sid, cfg, tag="fg", retries=2):
    """cfg: dict for bl_scene.py (plate_sharp/plate_soft are arrays (H,W,3) and get written here).
    returns rgba (H,W,4) premultiplied linear, depth (H,W) metres"""
    wd = workdir(sid)
    for k in ("plate_sharp", "plate_soft"):
        p = os.path.join(wd, "%s_%s.npy" % (tag, k))
        np.save(p, np.ascontiguousarray(cfg[k], dtype=np.float32))
        cfg[k] = p
    cfg["out"] = os.path.join(wd, tag).replace("\\", "/")
    for m in cfg.get("meshes", []):
        m["file"] = m["file"].replace("\\", "/")
    cp = os.path.join(wd, tag + "_cfg.json")
    json.dump(cfg, open(cp, "w"))
    for a in ("rgba", "depth"):
        q = os.path.join(wd, "%s_%s.npy" % (tag, a))
        if os.path.exists(q):
            os.remove(q)
    for attempt in range(retries):
        t0 = time.time()
        r = subprocess.run([BLENDER, "-b", "-P", os.path.join(HERE, "bl_scene.py"), "--", cp],
                           capture_output=True, text=True)
        log = r.stdout + r.stderr
        open(os.path.join(wd, tag + "_blender.log"), "w", encoding="utf8").write(log)
        ok = os.path.exists(os.path.join(wd, tag + "_rgba.npy"))
        print("  blender %s attempt %d: %.0fs ok=%s" % (tag, attempt, time.time() - t0, ok), flush=True)
        if ok:
            break
        print("\n".join(log.splitlines()[-12:]))
    rgba = np.load(os.path.join(wd, tag + "_rgba.npy"))
    depth = np.load(os.path.join(wd, tag + "_depth.npy"))
    return rgba, depth


def render_clouds(sid, cfg, tag="cl", retries=2):
    wd = workdir(sid)
    cfg["out"] = os.path.join(wd, tag).replace("\\", "/")
    cp = os.path.join(wd, tag + "_cfg.json")
    json.dump(cfg, open(cp, "w"))
    q = os.path.join(wd, tag + "_rgba.npy")
    if os.path.exists(q):
        os.remove(q)
    for attempt in range(retries):
        t0 = time.time()
        r = subprocess.run([BLENDER, "-b", "-P", os.path.join(HERE, "bl_clouds.py"), "--", cp], capture_output=True, text=True)
        log = r.stdout + r.stderr
        open(os.path.join(wd, tag + "_blender.log"), "w", encoding="utf8").write(log)
        ok = os.path.exists(q)
        print("  blender clouds %s attempt %d: %.0fs ok=%s" % (tag, attempt, time.time() - t0, ok), flush=True)
        if ok:
            break
        print("\n".join(log.splitlines()[-12:]))
    return np.load(q)
