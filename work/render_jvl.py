"""Replay saved joint-vs-latent traces (work/jvl/*.npz) into labelled 640x480 clips and side-by-side composites."""
import sys, os, subprocess, numpy as np, mujoco
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
try: FONT = ImageFont.truetype(os.environ.get("LABEL_FONT", "DejaVuSans.ttf"), 24)  # any TrueType font; set LABEL_FONT to choose one
except OSError: FONT = ImageFont.load_default(size=24)
class _P: pass
sim = _P(); sim.model = mujoco.MjModel.from_xml_path("work/model/g1_29dof_rev_1_0.xml"); sim.data = mujoco.MjData(sim.model)
W, H = 640, 480; SRC = Path(os.environ.get("JVL_OUT", "work/jvl")); OUT = Path(os.environ.get("JVL_RENDERS", "work/renders/jvl")); OUT.mkdir(parents=True, exist_ok=True)
renderer = mujoco.Renderer(sim.model, height=H, width=W); cam = mujoco.MjvCamera(); cam.distance = 3.2; cam.azimuth = 120; cam.elevation = -14

def render(cond, label):
    d = np.load(SRC / f"{cond}.npz"); qpos = d["qpos"]; fell = int(d["fell"]); out = OUT / f"{cond}.mp4"
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "25", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", str(out)], stdin=subprocess.PIPE)
    for t in range(0, 700, 2):
        if t < len(qpos):
            sim.data.qpos[:] = qpos[t]; mujoco.mj_forward(sim.model, sim.data)
        cam.lookat[:] = [sim.data.qpos[0], sim.data.qpos[1], 0.8]; renderer.update_scene(sim.data, camera=cam); f = renderer.render().copy()
        r = min(max((t - 100) / 25, 0), 1); status = "base skill" if t < 100 else (f"ramping in {r:.2f}" if t < 125 else ("FELL" if 0 <= fell <= t else "holding"))
        im = Image.fromarray(f); dr = ImageDraw.Draw(im); dr.rectangle([0, 0, W, 44], fill=(20, 20, 20))
        dr.text((12, 9), label, fill=(240, 240, 240), font=FONT); dr.text((W - 12, 9), status, fill=(255, 190, 80) if t < 125 else (160, 220, 160), font=FONT, anchor="ra"); f = np.asarray(im)
        p.stdin.write(f.tobytes())
    p.stdin.close(); p.wait(); return out

def hstack(name, conds):
    ins = sum([["-i", str(OUT / f"{c}.mp4")] for c in conds], []); out = OUT / f"{name}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", f"hstack=inputs={len(conds)}", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", str(out)], check=True); return out

labels = {
    "base": "walk, base skill", "latent_1.8": "spectral direction  rarm +1.8", "latent_3.0": "spectral direction  rarm +3.0",
    "target_1.5": "joint targets  +1.5 x dq", "action_1.0": "policy action  +1.0 x dq", "armup_step": "joint targets  arm straight up (step)",
    "latent_height_-1.2": "spectral direction  height -1.2", "crouch_target_1.0": "joint targets  crouch", "crouch_action_1.0": "policy action  crouch",
}
for c, l in labels.items(): render(c, l)
print(hstack("cmp_arm_latent_vs_joint", ["latent_1.8", "target_1.5", "action_1.0"]))
print(hstack("cmp_arm_up", ["latent_3.0", "armup_step"]))
print(hstack("cmp_legs", ["latent_height_-1.2", "crouch_target_1.0", "crouch_action_1.0"]))
