"""Render trimmed candidate loops side by side: python render_loops.py out.mp4 name:trim [name:trim ...]"""
import sys, subprocess, numpy as np, mujoco
from pathlib import Path
sys.path.insert(0, "work"); import refsim
action, obs_contract = refsim.load_contracts(); policy = refsim.Policy(Path("work/bundle/policy_fp16.onnx"))
scale = np.asarray(action["action_scale"], np.float32); default = np.asarray(action["default_joint_pos"], np.float32); phase = np.array([0, 1], np.float32); OV = 30
W, H, T = 480, 400, 500
out = sys.argv[1]; specs = [a.split(":") for a in sys.argv[2:]]
streams = []
for name, trim in specs:
    cands = [name, f"work/web2/jogs/clip_{name}.npz", f"work/web2/runs/clip_{name}.npz", f"work/web2/skills/skill_{name}.npz"]
    d = np.load(next(c for c in cands if c.endswith(".npz") and Path(c).exists()))
    code = d["code"][: int(trim)] if trim != "full" else d["code"]; start = d["start_pose"].astype(np.float64); n = len(code)
    sim = refsim.Simulator(action, Path("work/model/g1_29dof_rev_1_0.xml")); sim.set_pose(start[:7], start[7:])
    asm = refsim.ObservationAssembler(obs_contract, action["default_joint_pos"]); asm.reset(); last = np.zeros(29, np.float32)
    r = mujoco.Renderer(sim.model, height=H, width=W); cam = mujoco.MjvCamera(); cam.distance = 3.6; cam.azimuth = 100; cam.elevation = -8; hd = None
    t = k = tn = 0; bl = False; frames = []
    for s in range(T):
        z = code[min(t, n - 1)].copy()
        if not bl and t >= n - OV: bl, tn, k = True, 0, 0
        if bl:
            a = (k + 1) / OV; z = (1 - a) * z + a * code[min(tn, n - 1)]; tn += 1; k += 1
            if k >= OV: t, bl = tn - 1, False
        t += 1
        st = sim.read_state(); obs = asm.assemble(st, np.concatenate([z, phase]), last)
        act = policy(obs).astype(np.float32); last = act.copy(); sim.write_command((default + act * scale).astype(np.float64))
        if s % 2 == 0:
            q = sim.data.qpos; yaw = np.degrees(np.arctan2(2 * (q[3] * q[6] + q[4] * q[5]), 1 - 2 * (q[5] ** 2 + q[6] ** 2)))
            hd = yaw if hd is None else hd + 0.08 * (((yaw - hd + 180) % 360) - 180)
            cam.azimuth = hd + 90; cam.lookat[:] = [q[0], q[1], 0.75]; r.update_scene(sim.data, camera=cam)
            frames.append(r.render().copy())
    r.close(); streams.append(frames)
labels = [Path(n).stem.replace("skill_", "") + ("" if t == "full" else f" {t}") for n, t in specs]
np.savez_compressed(out.replace(".mp4", "_raw.npz"), frames=np.stack([np.concatenate([s[i] for s in streams], axis=1) for i in range(min(len(s) for s in streams))]), labels=np.array(labels), w=W)
print("raw saved"); sys.exit(0)
p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W * len(streams)}x{H}", "-r", "25", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "22", out], stdin=subprocess.PIPE)
for i in range(min(len(s) for s in streams)): p.stdin.write(np.concatenate([s[i] for s in streams], axis=1).tobytes())
p.stdin.close(); p.wait(); print(out)
