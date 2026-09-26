"""Steering along a spectral direction vs. direct joint-space drive on the walking loop.

Conditions (all on base walk_forward_loop_001_A030, looped with a 30-tick self-blend):
  base            : no intervention
  latent:a        : z' = z + a * u_rarm (the demo's right-arm spectral direction)
  target:m        : q_target[right arm] += m * dq   (servo target only; policy sees the arm move through joint_pos)
  action:m        : action[right arm] += m * dq/scale (policy also sees it in last_action)
  pitch:d         : q_target[right_shoulder_pitch] += d (a plain 'lift the arm' offset)
dq is the arm-pose change the spectral direction actually produces (measured from latent:1.8).
Each intervention ramps in over 25 ticks from tick T0 and holds. Prints a table, saves qpos traces for rendering.
"""
import sys, os, json, numpy as np
from pathlib import Path
sys.path.insert(0, "work"); import refsim
W = Path("work/web2"); OUT = Path(os.environ.get("JVL_OUT", "work/jvl")); OUT.mkdir(exist_ok=True)
BASE_NPZ = Path(os.environ.get("JVL_BASE", "work/web2/req/clip_walk_ff_loop_180_R_002_A256_M.npz"))
action, obs_contract = refsim.load_contracts(); names = action["isaac_joint_names"]
policy = refsim.Policy(Path("work/bundle/policy.onnx"))
scale = np.asarray(action["action_scale"], np.float32); default = np.asarray(action["default_joint_pos"], np.float32); phase = np.array([0, 1], np.float32)
knobs = json.load(open("assets/demo/data/knobs.json"))["knobs"]; u_rarm = np.asarray(knobs["rarm"], np.float32)
base = np.load(BASE_NPZ); print("base:", str(base["motion"]), len(base["code"]), "ticks"); code = base["code"].astype(np.float32); start = base["start_pose"].astype(np.float64); n = len(code)
RARM = [12, 16, 20, 22]; RSP = 12
LEGS = [i for i, x in enumerate(names) if any(k in x for k in ("hip", "knee", "ankle"))]
T, T0, RAMP, OV = 700, 100, 25, 30
def ramp(t): return float(np.clip((t - T0) / RAMP, 0, 1))
def loop_code(t_clip, k, tn, blending):
    z = code[min(t_clip, n - 1)].copy()
    if not blending and t_clip >= n - OV: blending, tn, k = True, 0, 0
    if blending:
        a = (k + 1) / OV; z = (1 - a) * z + a * code[min(tn, n - 1)]; tn += 1; k += 1
        if k >= OV: t_clip, blending = tn - 1, False
    return z, t_clip + 1, k, tn, blending

def run(label, dz=None, dq_target=None, dq_action=None, pose=None, ramp_len=RAMP):
    sim = refsim.Simulator(action, Path("work/model/g1_29dof_rev_1_0.xml")); sim.set_pose(start[:7], start[7:])
    asm = refsim.ObservationAssembler(obs_contract, action["default_joint_pos"]); asm.reset(); last = np.zeros(29, np.float32)
    t_clip = k = tn = 0; blending = False; fell = None; minh = 9
    L = {k_: [] for k_ in ("qpos", "joint_pos", "action", "root", "force", "grav")}
    for t in range(T):
        z, t_clip, k, tn, blending = loop_code(t_clip, k, tn, blending); r = float(np.clip((t - T0) / ramp_len, 0, 1))
        if dz is not None: z = z + r * dz
        st = sim.read_state(); obs = asm.assemble(st, np.concatenate([z, phase]), last)
        a = policy(obs).astype(np.float32)
        if dq_action is not None: a = a + r * dq_action / scale
        last = a.copy(); q = default + a * scale
        if dq_target is not None: q = q + r * dq_target
        if pose is not None:
            for j, v in pose.items(): q[j] = (1 - r) * q[j] + r * v
        sim.write_command(q.astype(np.float64))
        L["qpos"].append(sim.data.qpos.copy()); L["joint_pos"].append(st["joint_pos"].copy()); L["action"].append(a); L["root"].append(sim.data.qpos[:7].copy())
        L["force"].append(np.abs(sim.data.actuator_force).copy()); L["grav"].append(st["projected_gravity"].copy())
        minh = min(minh, sim.base_height)
        if fell is None and (sim.base_height < 0.22 or -st["projected_gravity"][2] < 0.3): fell = t; break
    R = {k_: np.stack(v) for k_, v in L.items()}; R["fell"] = -1 if fell is None else fell; R["minh"] = minh
    np.savez(OUT / f"{label}.npz", **R); return R

def report(label, R, B):
    h = slice(T0 + RAMP, T); m = min(len(R["joint_pos"]), T)
    if R["fell"] >= 0: h = slice(T0 + RAMP, m)
    jp, bp = R["joint_pos"][h], B["joint_pos"][h]; k = min(len(jp), len(bp)); jp, bp = jp[:k], bp[:k]
    leg = np.abs(jp[:, LEGS] - bp[:, LEGS]).mean() if k else np.nan
    arm = (jp[:, RARM] - bp[:, RARM]).mean(0) if k else np.full(4, np.nan)
    root = R["root"]; dist = np.linalg.norm(root[-1, :2] - root[T0, :2]) if len(root) > T0 else 0; dur = (len(root) - T0) / 50
    sat = (R["force"][h][:, :] >= 24.9)[:, [sim_act_index(j) for j in RARM]].mean() if k else np.nan
    tilt = np.degrees(np.arccos(np.clip(-R["grav"][h][:, 2], -1, 1))).mean() if k else np.nan
    pa = R["action"][h][:, RSP].mean() if k else np.nan
    print(f"{label:14s} {'FELL@%d' % R['fell'] if R['fell'] >= 0 else 'ok     ':8s} minh {R['minh']:.2f}  speed {dist / dur:.2f} m/s  leg|dq| {leg:.3f}  tilt {tilt:4.1f}deg  rarm dq(pitch,roll,yaw,elb) {np.array2string(arm, precision=2)}  sat {sat:.2f}  a_sp {pa:+.2f}")

_sim = refsim.Simulator(action, Path("work/model/g1_29dof_rev_1_0.xml")); _a2i = list(_sim.act_to_isaac)
def sim_act_index(j): return _a2i.index(j)

def round1():
    wave = np.load(W / "skills" / "skill_wave.npz")["ref_qpos"][:, 7:]; print("wave right shoulder pitch/roll mean:", wave[:, RSP].mean().round(2), wave[:, 16].mean().round(2), "| walk:", base["ref_qpos"][:, 7 + RSP].mean().round(2), base["ref_qpos"][:, 7 + 16].mean().round(2))
    global B
    B = run("base"); report("base", B, B)
    lat = {}
    for a in (1.0, 1.8):
        lat[a] = run(f"latent_{a}", dz=a * u_rarm); report(f"latent:{a}", lat[a], B)
    h = slice(T0 + RAMP, T); dq_full = np.zeros(29, np.float32); dq_full[RARM] = (lat[1.8]["joint_pos"][h][:, RARM] - B["joint_pos"][h][:, RARM]).mean(0)
    print("dq from latent 1.8 (pitch, roll, yaw, elbow):", dq_full[RARM].round(3)); np.save(OUT / "dq.npy", dq_full)
    for m in (0.5, 1.0, 1.5, 2.0):
        report(f"target:{m}", run(f"target_{m}", dq_target=m * dq_full), B)
    for m in (0.5, 1.0, 1.5, 2.0):
        report(f"action:{m}", run(f"action_{m}", dq_action=m * dq_full), B)
    for d in (-0.5, -1.0, -1.5, -2.0):
        dq = np.zeros(29, np.float32); dq[RSP] = d; report(f"pitch:{d}", run(f"pitch_{d}", dq_target=dq), B)

LARM = [11, 15, 19, 21]
def idx(*keys): return [i for i, x in enumerate(names) if all(k in x for k in keys)]
def round2():
    global B
    B = np.load(OUT / "base.npz") if (OUT / "base.npz").exists() else run("base")
    dq = np.load(OUT / "dq.npy").astype(np.float32); print("dq:", dq[RARM].round(3))
    print("--- latent beyond the demo limit, and both arms")
    for a in (2.5, 3.0): report(f"latent:{a}", run(f"latent_{a}", dz=a * u_rarm), B)
    report("latent_both:1.8", run("latent_both_1.8", dz=1.8 * np.asarray(knobs["both"], np.float32)), B)
    print("--- joint space: step instead of ramp, arm straight up, both arms")
    report("target_step:2", run("target_step_2.0", dq_target=2.0 * dq, ramp_len=1), B)
    up = {RSP: -2.6, 16: 0.25, 20: 0.0, 22: 0.2}
    report("armup_ramp", run("armup_ramp", pose=up), B)
    report("armup_step", run("armup_step", pose=up, ramp_len=1), B)
    both = dq.copy(); both[LARM] = dq[RARM] * np.array([1, -1, -1, 1], np.float32)
    report("both_target:1.5", run("both_target_1.5", dq_target=1.5 * both), B)
    report("both_action:1.5", run("both_action_1.5", dq_action=1.5 * both), B)
    print("--- legs: height direction vs a joint-space crouch")
    for a in (-1.2, 1.2): report(f"latent_height:{a}", run(f"latent_height_{a}", dz=a * np.asarray(knobs["height"], np.float32)), B)
    crouch = np.zeros(29, np.float32)
    for j in idx("hip_pitch"): crouch[j] = -0.3
    for j in idx("knee"): crouch[j] = 0.6
    for j in idx("ankle_pitch"): crouch[j] = -0.3
    for m in (0.5, 1.0): report(f"crouch_target:{m}", run(f"crouch_target_{m}", dq_target=m * crouch), B)
    report("crouch_action:1", run("crouch_action_1.0", dq_action=crouch), B)

if __name__ == "__main__":
    (round2 if len(sys.argv) > 1 and sys.argv[1] == "2" else round1)()
