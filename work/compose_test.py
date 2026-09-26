"""Rehearse new compositions in the noise-free deployment simulator: steering rows on other base skills, convex skill mixes, and pushes."""
import json, sys, numpy as np
from pathlib import Path
sys.path.insert(0, "work"); import refsim
D = Path("assets/demo/data"); r = json.load(open(D / "rows.json")); S = json.load(open(D / "skills.json"))
kv = json.load(open(D / "knobs.json"))["knobs"]; kv2 = np.load("work/web2/knobs_v2.npz")
for k in kv2.files: kv.setdefault(k, [float(x) for x in kv2[k]])
action, obs_contract = refsim.load_contracts(); policy = refsim.Policy(Path("work/bundle/policy_fp16.onnx"))
scale = np.asarray(action["action_scale"], np.float32); default = np.asarray(action["default_joint_pos"], np.float32); phase = np.array([0, 1], np.float32); OV = 30
def table(name):
    if name in r["bases"]: b = r["bases"][name]; return np.fromfile(D / b["code"], np.float32).reshape(b["ticks"], 64), np.asarray(b["start_pose"], np.float64)
    s = S["skills"][name]; return np.fromfile(D / s["code"], np.float32).reshape(s["ticks"], 64), np.asarray(s["start_pose"], np.float64)
class Loop:
    def __init__(self, code): self.c = code; self.n = len(code); self.t = 0; self.k = 0; self.tn = 0; self.b = False
    def __call__(self, t=None):
        z = self.c[min(self.t, self.n - 1)].copy()
        if not self.b and self.t >= self.n - OV: self.b, self.tn, self.k = True, 0, 0
        if self.b:
            a = (self.k + 1) / OV; z = (1 - a) * z + a * self.c[min(self.tn, self.n - 1)]; self.tn += 1; self.k += 1
            if self.k >= OV: self.t, self.b = self.tn - 1, False
        self.t += 1; return z
def sched(keys, t):
    if t <= keys[0][0]: return 0.0
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t0 <= t <= t1: return v0 + (v1 - v0) * (t - t0) / max(t1 - t0, 1)
    return keys[-1][1]
def run(label, code_fn, start, T, knobs=None, push=None):
    sim = refsim.Simulator(action, Path("assets/demo/model/g1_29dof.xml")); sim.set_pose(start[:7], start[7:])
    asm = refsim.ObservationAssembler(obs_contract, action["default_joint_pos"]); asm.reset(); last = np.zeros(29, np.float32); minh = 9; fell = None; p0 = None
    for t in range(T):
        z = code_fn(t)
        if knobs:
            for name, keys in knobs.items(): z = z + sched(keys, t) * np.asarray(kv[name], np.float32)
        if push and t in push:
            yaw = np.arctan2(2 * (sim.data.qpos[3] * sim.data.qpos[6] + sim.data.qpos[4] * sim.data.qpos[5]), 1 - 2 * (sim.data.qpos[5] ** 2 + sim.data.qpos[6] ** 2))
            dx, dy, mag = push[t]; c, s_ = np.cos(yaw), np.sin(yaw); sim.data.qvel[0] += mag * (c * dx - s_ * dy); sim.data.qvel[1] += mag * (s_ * dx + c * dy)
        st = sim.read_state(); obs = asm.assemble(st, np.concatenate([z, phase]), last)
        act = policy(obs).astype(np.float32); last = act.copy(); sim.write_command((default + act * scale).astype(np.float64))
        minh = min(minh, sim.base_height)
        if t == 50: p0 = sim.data.qpos[:2].copy()
        if fell is None and (sim.base_height < 0.22 or -st["projected_gravity"][2] < 0.3): fell = t; break
    d = np.linalg.norm(sim.data.qpos[:2] - p0) if p0 is not None else 0
    print(f"{label:44s} {'FELL@%d' % fell if fell is not None else 'ok':8s} min pelvis {minh:.2f}  travel {d:5.1f} m / {(T-50)/50:.0f} s", flush=True)
    return fell
what = sys.argv[1] if len(sys.argv) > 1 else "rows"
if what == "rows":
    for base, knob, lims in [("jog", "speed", (1.2, -1.2)), ("run", "speed", (1.0, -1.2)), ("jog", "turn", (1.2, -1.2)), ("backward", "turn", (1.2, -1.2)), ("walk", "lateral", (1.2, -1.2)), ("walk", "lateral_orth", (1.2, -1.2)), ("walk", "stand", (1.5, -1.0)), ("run", "arms_out", (2.5, -2.5)), ("squat", "height", (1.2, -1.2)), ("squat", "both", (1.5, -1.5)), ("carry", "both", (1.5, -1.5)), ("carry", "turn", (1.2, -1.2)), ("jog", "rarm", (1.8, -1.8)), ("stand", "rarm", (1.8, -1.8)), ("stand", "both", (1.8, -1.8)), ("stand", "height", (1.2, -1.2))]:
        code, start = table(base)
        for lim in lims: run(f"{base} + {knob} {lim:+.1f}", Loop(code), start, 2 * len(code), knobs={knob: [[25, 0], [50, lim]]})
    code, start = table("walk")
    run("walk + height -1.2 + clearance +1.2", Loop(code), start, 600, knobs={"height": [[25, 0], [50, -1.2]], "clearance": [[25, 0], [50, 1.2]]})
    run("walk + height +1.2 + clearance -1.2", Loop(code), start, 600, knobs={"height": [[25, 0], [50, 1.2]], "clearance": [[25, 0], [50, -1.2]]})
    run("walk + turn -1.2 + rarm +1.8 + speed +1.0", Loop(code), start, 600, knobs={"turn": [[25, 0], [50, -1.2]], "rarm": [[25, 0], [50, 1.8]], "speed": [[25, 0], [50, 1.0]]})
    code, start = table("run"); run("run + arms_out +2 + speed +1", Loop(code), start, 600, knobs={"arms_out": [[25, 0], [50, 2.0]], "speed": [[25, 0], [50, 1.0]]})
    code, start = table("squat"); run("squat + height -1.0 + both +1.5", Loop(code), start, 800, knobs={"height": [[25, 0], [50, -1.0]], "both": [[25, 0], [50, 1.5]]})
elif what == "mix":
    def mix(names, w):
        loops = [Loop(table(n)[0]) for n in names]
        return lambda t: sum(wi * L() for wi, L in zip(w, loops))
    for names, ws in [(("walk", "jog"), [(0.75, 0.25), (0.5, 0.5), (0.25, 0.75)]), (("walk", "sidestep"), [(0.5, 0.5)]), (("stand", "wave"), [(0.3, 0.7), (0.6, 0.4)]), (("walk", "wave"), [(0.5, 0.5)]), (("jog", "run"), [(0.5, 0.5)]), (("walk", "turn"), [(0.5, 0.5)]), (("walk", "jog", "turn"), [(1/3, 1/3, 1/3)]), (("walk", "squat"), [(0.5, 0.5)]), (("walk", "backward"), [(0.5, 0.5)]), (("stand", "squat"), [(0.5, 0.5)]), (("walk", "clap"), [(0.5, 0.5)]), (("run", "wave"), [(0.5, 0.5)])]:
        for w in ws: run(f"mix {' + '.join(f'{wi:.2f} {n}' for n, wi in zip(names, w))}", mix(names, w), table(names[0])[1], 600)
elif what == "push":
    code, start = table("walk")
    for mag in (0.5, 0.8, 1.2, 1.6):
        for name, (dx, dy) in {"back": (1, 0), "front": (-1, 0), "left": (0, -1), "right": (0, 1)}.items():
            run(f"walk, push from {name} {mag:.1f} m/s at t=150,350", Loop(code), start, 600, push={150: (dx, dy, mag), 350: (dx, dy, mag)})
    code, start = table("stand")
    for mag in (0.5, 0.8, 1.2): run(f"stand, push from left {mag:.1f} m/s", Loop(code), start, 500, push={150: (0, -1, mag), 350: (0, 1, mag)})
