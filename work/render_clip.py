"""Render an encoded clip tracked by the policy in the noise-free deployment simulator: python render_clip.py clip.npz [passes]"""
import sys, subprocess, numpy as np, mujoco
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); import refsim
src = Path(sys.argv[1]); passes = int(sys.argv[2]) if len(sys.argv) > 2 else 1
d = np.load(src); code = d["code"]; start = d["start_pose"].astype(np.float64); ref = d["ref_qpos"]; name = str(d["motion"])
action, obs_contract = refsim.load_contracts(); policy = refsim.Policy(Path("work/bundle/policy.onnx"))
scale = np.asarray(action["action_scale"], np.float32); default = np.asarray(action["default_joint_pos"], np.float32); phase = np.array([0, 1], np.float32)
W, Hh, OV = 640, 480, 30
sim = refsim.Simulator(action, Path("work/model/g1_29dof_rev_1_0.xml")); sim.set_pose(start[:7], start[7:])
asm = refsim.ObservationAssembler(obs_contract, action["default_joint_pos"]); asm.reset(); last = np.zeros(29, np.float32)
n = len(code); T = n * passes; frames = []; minh = 9; fell = None
renderer = mujoco.Renderer(sim.model, height=Hh, width=W); cam = mujoco.MjvCamera(); cam.distance = 3.2; cam.azimuth = 120; cam.elevation = -14
t_clip = 0; k = 0; blending = False; tn = 0
for t in range(T):
    z = code[min(t_clip, n - 1)].copy()
    if passes > 1:
        if not blending and t_clip >= n - OV: blending = True; tn = 0; k = 0
        if blending:
            a = (k + 1) / OV; z = (1 - a) * z + a * code[min(tn, n - 1)]; tn += 1; k += 1
            if k >= OV: t_clip = tn - 1; blending = False
    t_clip += 1
    st = sim.read_state(); obs = asm.assemble(st, np.concatenate([z, phase]), last)
    act = policy(obs).astype(np.float32); last = act.copy(); sim.write_command((default + act * scale).astype(np.float64))
    minh = min(minh, sim.base_height)
    if fell is None and (sim.base_height < 0.22 or -st["projected_gravity"][2] < 0.3): fell = t
    if t % 2 == 0:
        cam.lookat[:] = [sim.data.qpos[0], sim.data.qpos[1], 0.8]; renderer.update_scene(sim.data, camera=cam); frames.append(renderer.render().copy())
renderer.close()
out = Path("work/renders") / (f"{name}.mp4" if passes == 1 else f"{name}_looped{passes}.mp4")
p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{Hh}", "-r", "25", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", str(out)], stdin=subprocess.PIPE)
for f in frames: p.stdin.write(f.tobytes())
p.stdin.close(); p.wait()
pp = ref[:, :3]; q = ref[:, 3:7]; yaw = np.unwrap(np.arctan2(2*(q[:,3]*q[:,2]+q[:,0]*q[:,1]), 1-2*(q[:,1]**2+q[:,2]**2)))
print(f"{name}: {T} ticks ({T/50:.1f} s), fell={'no' if fell is None else 'tick %d' % fell}, min pelvis {minh:.3f} m | reference {n} frames, travel {np.linalg.norm(pp[-1,:2]-pp[0,:2]):.2f} m, net yaw {np.degrees(yaw[-1]-yaw[0]):.0f} deg -> {out}")
