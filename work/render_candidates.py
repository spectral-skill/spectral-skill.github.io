"""Render candidate walking bases with the tracker policy in the noise-free deployment simulator, for visual inspection."""
import json, subprocess, sys, numpy as np, mujoco
from pathlib import Path
sys.path.insert(0, "work"); import refsim
ROOT = Path("work"); OUT = ROOT / "renders"; OUT.mkdir(exist_ok=True)
action, obs_contract = refsim.load_contracts()
rows = json.loads(Path("assets/demo/data/rows.json").read_text())
cands = {
    "current_walk_forward_stop_A042": (np.fromfile("assets/demo/data/base_walk.f32", np.float32).reshape(-1, 64), np.array(rows["bases"]["walk"]["start_pose"], np.float64)),
    "A_walk_forward_loop_003_A037": (np.load(ROOT / "web2/base_walkA.npz")["code"], np.load(ROOT / "web2/base_walkA.npz")["start_pose"].astype(np.float64)),
    "B_walk_forward_loop_001_A030": (np.load(ROOT / "web2/base_walkB.npz")["code"], np.load(ROOT / "web2/base_walkB.npz")["start_pose"].astype(np.float64)),
}
W, Hh, FPS_DIV = 640, 480, 2
policy = refsim.Policy(ROOT / "bundle/policy.onnx")
scale = np.asarray(action["action_scale"], np.float32); default = np.asarray(action["default_joint_pos"], np.float32)
for name, (code, start) in cands.items():
    sim = refsim.Simulator(action, ROOT / "model/g1_29dof_rev_1_0.xml")
    sim.set_pose(start[:7], start[7:])
    renderer = mujoco.Renderer(sim.model, height=Hh, width=W)
    cam = mujoco.MjvCamera(); cam.type = mujoco.mjtCamera.mjCAMERA_FREE; cam.distance = 3.0; cam.azimuth = 135; cam.elevation = -14
    asm = refsim.ObservationAssembler(obs_contract, action["default_joint_pos"]); asm.reset(); last = np.zeros(29, np.float32); phase = np.array([0, 1], np.float32)
    frames = []; fell = False; minh = 9
    for t in range(len(code)):
        st = sim.read_state(); obs = asm.assemble(st, np.concatenate([code[t], phase]), last)
        a = policy(obs).astype(np.float32); last = a.copy(); sim.write_command((default + a * scale).astype(np.float64))
        minh = min(minh, sim.base_height); fell |= sim.base_height < 0.22
        if t % FPS_DIV == 0:
            cam.lookat[:] = [sim.data.qpos[0], sim.data.qpos[1], 0.8]; renderer.update_scene(sim.data, camera=cam); frames.append(renderer.render().copy())
    out = OUT / f"{name}.mp4"
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{Hh}", "-r", str(50 // FPS_DIV), "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", str(out)], stdin=subprocess.PIPE)
    for f in frames: p.stdin.write(f.tobytes())
    p.stdin.close(); p.wait()
    print(f"{name}: {len(code)} ticks ({len(code)/50:.1f} s), fell={fell}, min pelvis {minh:.3f} m -> {out}")
    renderer.close()
# side by side of the three (pad to the longest)
names = list(cands)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(OUT / f"{names[0]}.mp4"), "-i", str(OUT / f"{names[1]}.mp4"), "-i", str(OUT / f"{names[2]}.mp4"),
                "-filter_complex", "[0:v]tpad=stop_mode=clone:stop_duration=6[a];[2:v]tpad=stop_mode=clone:stop_duration=3[c];[a][1:v][c]hstack=inputs=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", str(OUT / "walk_candidates_side_by_side.mp4")], check=True)
print("side by side written")
