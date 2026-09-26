"""Chain skills by blending skill streams over an overlap, exactly as the demo does, and check which chains fall."""
import json, sys, numpy as np
from pathlib import Path
sys.path.insert(0, "work"); import refsim
W = Path("work/web2/skills"); action, obs_contract = refsim.load_contracts()
skills = {p.stem[6:]: np.load(p) for p in sorted(W.glob("skill_*.npz"))}
policy = refsim.Policy(Path("work/bundle/policy_fp16.onnx"))
scale = np.asarray(action["action_scale"], np.float32); default = np.asarray(action["default_joint_pos"], np.float32); phase = np.array([0, 1], np.float32)

class Chain:
    """Stream generator: current skill plays from its cursor; a switch blends into the next skill from tick 0 over `overlap` ticks; clips loop with a self-blend."""
    def __init__(self, first, overlap=30):
        self.cur = first; self.t = 0; self.overlap = overlap; self.nxt = None; self.tn = 0; self.k = 0
    def switch(self, name):
        if self.nxt is None: self.nxt, self.tn, self.k = name, 0, 0
    def code(self):
        a = skills[self.cur]["code"]; z = a[min(self.t, len(a) - 1)]
        if self.nxt is None and self.t >= len(a) - self.overlap: self.switch(self.cur)  # loop with a self-blend
        if self.nxt is not None:
            b = skills[self.nxt]["code"]; alpha = (self.k + 1) / self.overlap; z = (1 - alpha) * z + alpha * b[min(self.tn, len(b) - 1)]
            self.tn += 1; self.k += 1
            if self.k >= self.overlap: self.cur, self.t, self.nxt = self.nxt, self.tn, None; self.tn = 0; return z
        self.t += 1
        return z

def run(sequence, overlap, ticks_each=150):
    sim = refsim.Simulator(action, Path("assets/demo/model/g1_29dof.xml")); sp = skills[sequence[0]]["start_pose"].astype(np.float64); sim.set_pose(sp[:7], sp[7:])
    asm = refsim.ObservationAssembler(obs_contract, action["default_joint_pos"]); asm.reset(); last = np.zeros(29, np.float32)
    chain = Chain(sequence[0], overlap); minh = 9; fell_at = None; T = ticks_each * len(sequence)
    for t in range(T):
        if t > 0 and t % ticks_each == 0: chain.switch(sequence[t // ticks_each])
        st = sim.read_state(); obs = asm.assemble(st, np.concatenate([chain.code(), phase]), last)
        a = policy(obs).astype(np.float32); last = a.copy(); sim.write_command((default + a * scale).astype(np.float64))
        minh = min(minh, sim.base_height); up = -st["projected_gravity"][2]
        if sim.base_height < 0.22 or up < 0.3: fell_at = t; break
    return fell_at, minh

tests = [
    (["walk", "wave", "walk", "turn", "jog", "walk"], 30), (["walk", "squat", "walk", "backward", "walk"], 30), (["stand", "salute", "clap", "reach", "stand"], 30),
    (["walk", "sidestep", "walk", "crouch", "walk"], 30), (["jog", "run", "sprint", "jog", "carry", "walk"], 30), (["walk", "wave", "turn", "jog", "squat", "walk"], 5), (["walk", "wave", "turn", "jog", "squat", "walk"], 15),
]
for seq, ov in tests:
    fell, minh = run(seq, ov); print(f"overlap {ov:2d}  {' > '.join(seq):55s} {'FELL at tick %d (%s)' % (fell, seq[min(fell // 150, len(seq)-1)]) if fell is not None else 'ok'}  min pelvis {minh:.2f}")
# every skill as a single loop from its own start, and every skill entered from walking
print("--- solo loops and entry from walking, overlap 30")
for name in skills:
    f1, h1 = run([name, name], 30); f2, h2 = run(["walk", name, "walk"], 30)
    print(f"{name:9s} solo {'ok' if f1 is None else 'FELL@%d' % f1} (min {h1:.2f})   walk>{name}>walk {'ok' if f2 is None else 'FELL@%d' % f2} (min {h2:.2f})")
