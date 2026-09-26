"""Check a jog candidate against every use in the demo: steering rows, chain transitions, mixes."""
import sys, json, numpy as np
from pathlib import Path
sys.path.insert(0, "work"); import refsim
D = Path("assets/demo/data"); kv = json.load(open(D / "knobs.json"))["knobs"]
action, obs_contract = refsim.load_contracts(); policy = refsim.Policy(Path("work/bundle/policy_fp16.onnx"))
scale = np.asarray(action["action_scale"], np.float32); default = np.asarray(action["default_joint_pos"], np.float32); phase = np.array([0, 1], np.float32)
skills = {p.stem[6:]: np.load(p) for p in sorted(Path("work/web2/skills").glob("skill_*.npz"))}
KEY = sys.argv[1] if len(sys.argv) > 1 else "jog"
def tab(k): return {"code": skills[k]["code"], "start_pose": skills[k]["start_pose"]}
name = str(skills[KEY]["motion"]); trim = len(skills[KEY]["code"])
class Stream:
    def __init__(self, first, ov): self.cur, self.t, self.nxt, self.tn, self.k, self.ov = first, 0, None, 0, 0, ov
    def switch(self, n):
        if self.nxt is None: self.nxt, self.tn, self.k = n, 0, 0
    def __call__(self):
        a = tab(self.cur)["code"]; z = a[min(self.t, len(a) - 1)].copy()
        if self.nxt is None and self.t >= len(a) - self.ov: self.switch(self.cur)
        if self.nxt is not None:
            b = tab(self.nxt)["code"]; al = (self.k + 1) / self.ov; z = (1 - al) * z + al * b[min(self.tn, len(b) - 1)]; self.tn += 1; self.k += 1
            if self.k >= self.ov: self.cur, self.t, self.nxt = self.nxt, self.tn, None; self.tn = 0; return z
        self.t += 1; return z
def run(label, seq, ov=30, each=200, knobs=None, mix=None, T=None):
    first = seq[0] if seq else mix[0][0]
    sp = tab(first)["start_pose"].astype(np.float64)
    sim = refsim.Simulator(action, Path("assets/demo/model/g1_29dof.xml")); sim.set_pose(sp[:7], sp[7:])
    asm = refsim.ObservationAssembler(obs_contract, action["default_joint_pos"]); asm.reset(); last = np.zeros(29, np.float32)
    streams = [(Stream(n, 30), w) for n, w in mix] if mix else None; ch = Stream(seq[0], ov) if seq else None
    T = T or each * len(seq); fell = None; minh = 9
    for t in range(T):
        if ch is not None and t > 0 and t % each == 0: ch.switch(seq[t // each])
        z = sum(w * s() for s, w in streams) if streams else ch()
        if knobs:
            for k, v in knobs.items(): z = z + min(1.0, max(0.0, (t - 25) / 25)) * v * np.asarray(kv[k], np.float32)
        st = sim.read_state(); obs = asm.assemble(st, np.concatenate([z, phase]), last)
        a = policy(obs).astype(np.float32); last = a.copy(); sim.write_command((default + a * scale).astype(np.float64))
        minh = min(minh, sim.base_height)
        if sim.base_height < 0.22 or -st["projected_gravity"][2] < 0.3: fell = t; break
    ok = "ok" if fell is None else f"FELL@{fell}"
    print(f"  {label:40s} {ok:9s} min pelvis {minh:.2f}", flush=True); return fell is None
print(name, trim)
res = [run(f"{KEY} + {k} {v:+.1f}", [KEY], each=600, knobs={k: v}) for k, v in (("speed", 1.2), ("speed", -1.2), ("turn", 1.2), ("turn", -1.2), ("rarm", 1.8), ("rarm", -1.8), ("arms_out", 3.0), ("height", -1.2), ("clearance", 1.5))]
res += [run(f"walk > {KEY} > walk, overlap {ov}", ["walk", KEY, "walk"], ov=ov) for ov in (2, 5, 15, 30, 60)]
res += [run(f"jog > {KEY} > jog, overlap {ov}", ["jog", KEY, "jog"], ov=ov) for ov in (5, 30)] if KEY != "jog" else []
res += [run("run + arms_out 2 + speed 1", ["run"], each=600, knobs={"arms_out": 2.0, "speed": 1.0})] if KEY == "run" else []
res += [run("jog > run > sprint > jog", ["jog", "run", "sprint", "jog"]), run("stand > jog > squat > jog", ["stand", "jog", "squat", "jog"]), run("jog > wave > turn > jog", ["jog", "wave", "turn", "jog"])]
res += [run("mix walk/jog 50/50", None, mix=[("walk", 0.5), ("jog", 0.5)], T=600), run("mix walk/jog/turn thirds", None, mix=[("walk", 1/3), ("jog", 1/3), ("turn", 1/3)], T=600), run("mix jog/run/wave thirds", None, mix=[("jog", 1/3), ("run", 1/3), ("wave", 1/3)], T=600)]
print(f"  => {sum(res)}/{len(res)} passed")
