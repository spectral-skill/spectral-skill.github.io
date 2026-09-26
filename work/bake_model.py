"""Bake the deployment simulator's MuJoCo settings into the MJCF so the browser needs no model changes.

Mirrors the deployment runtime's MuJoCo backend setup: implicitfast @ 0.005 s, position servos
(gainprm[0]=kp, biasprm=[0,-kp,-kd]), force limits = effort limits, no ctrl
limits, armature from the contract, zero joint damping/frictionloss, stiff
joint limits (solref -10000 -10, solimp 0.9 0.95 0.001 0.5 2).
"""
import json, re, sys
import numpy as np, mujoco
import xml.etree.ElementTree as ET
from pathlib import Path
sys.path.insert(0, "work")
import refsim

W = Path("work"); OUT = Path("assets/demo/model/g1_29dof.xml")
action = json.loads((W / "bundle/action_contract.json").read_text())
names = action["isaac_joint_names"]
tree = ET.parse(W / "model/g1_29dof_rev_1_0.xml"); root = tree.getroot()
compiler = root.find("compiler")
opt = ET.Element("option", {"timestep": "0.005", "integrator": "implicitfast"})
root.insert(list(root).index(compiler) + 1, opt)
n_j = 0
for j in root.iter("joint"):
    n = j.get("name")
    if n in names:
        i = names.index(n)
        j.set("armature", repr(float(action["armature"][i]))); j.set("damping", "0"); j.set("frictionloss", "0")
        j.set("solreflimit", "-10000 -10"); j.set("solimplimit", "0.9 0.95 0.001 0.5 2"); n_j += 1
assert n_j == 29, n_j
act = root.find("actuator")
for m in list(act):
    assert m.tag == "motor", m.tag
    jn = m.get("joint"); i = names.index(jn); kp = float(action["stiffness"][i]); kd = float(action["damping"][i]); e = float(action["effort_limit"][i])
    g = ET.Element("general", {"name": m.get("name"), "joint": jn, "gaintype": "fixed", "biastype": "affine",
                               "gainprm": repr(kp), "biasprm": f"0 {-kp!r} {-kd!r}", "forcelimited": "true", "forcerange": f"{-e!r} {e!r}", "ctrllimited": "false"})
    act.remove(m); act.append(g)
ET.indent(tree, space="  ")
tree.write(OUT, encoding="unicode")
txt = OUT.read_text(); print("wrote", OUT, len(txt), "bytes;", txt.count("<general"), "general actuators")

# --- validation 1: model parameters equal to the programmatic simulator
p_ref = refsim.Simulator(action, W / "model/g1_29dof_rev_1_0.xml")
m_bake = mujoco.MjModel.from_xml_path(str(OUT))
m_ref = p_ref.model
checks = {
  "timestep": (m_bake.opt.timestep, m_ref.opt.timestep), "integrator": (m_bake.opt.integrator, m_ref.opt.integrator),
  "gainprm": (np.abs(m_bake.actuator_gainprm - m_ref.actuator_gainprm).max(), 0), "biasprm": (np.abs(m_bake.actuator_biasprm - m_ref.actuator_biasprm).max(), 0),
  "forcerange": (np.abs(m_bake.actuator_forcerange - m_ref.actuator_forcerange).max(), 0), "forcelimited": (np.abs(m_bake.actuator_forcelimited.astype(int) - m_ref.actuator_forcelimited.astype(int)).max(), 0),
  "ctrllimited": (np.abs(m_bake.actuator_ctrllimited.astype(int) - m_ref.actuator_ctrllimited.astype(int)).max(), 0), "gaintype": (np.abs(m_bake.actuator_gaintype - m_ref.actuator_gaintype).max(), 0), "biastype": (np.abs(m_bake.actuator_biastype - m_ref.actuator_biastype).max(), 0),
  "dof_armature": (np.abs(m_bake.dof_armature - m_ref.dof_armature).max(), 0), "dof_damping": (np.abs(m_bake.dof_damping - m_ref.dof_damping).max(), 0), "dof_frictionloss": (np.abs(m_bake.dof_frictionloss - m_ref.dof_frictionloss).max(), 0),
  "jnt_solref": (np.abs(m_bake.jnt_solref - m_ref.jnt_solref).max(), 0), "jnt_solimp": (np.abs(m_bake.jnt_solimp - m_ref.jnt_solimp).max(), 0),
}
for k, (a, b) in checks.items(): print(f"  {k:16s} {a} vs {b} {'OK' if np.allclose(a, b) else 'MISMATCH'}")

# --- validation 2: rollout on the baked model with no programmatic changes equals the reference rollout
class BakedSimulator(refsim.Simulator):
    def __init__(self, action, model_xml):
        self.action = action; self.model = mujoco.MjModel.from_xml_path(str(model_xml)); self.data = mujoco.MjData(self.model); self.decimation = 4
        n = action["width"]; self.act_to_isaac = np.empty(n, np.int64); self.qposadr = np.empty(n, np.int64); self.dofadr = np.empty(n, np.int64)
        for a in range(self.model.nu):
            jid = self.model.actuator_trnid[a, 0]; name = mujoco.mj_id2name(self.model, mujoco.mjtObj.mjOBJ_JOINT, jid); i = names.index(name)
            self.act_to_isaac[a] = i; self.qposadr[a] = self.model.jnt_qposadr[jid]; self.dofadr[a] = self.model.jnt_dofadr[jid]
        self.pelvis = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_BODY, "pelvis"); self.reset()
refsim.Simulator = BakedSimulator
ref = np.load(W / "rehearse/ref_rollout_walk.npz"); base = np.load(W / "web/base_walk.npz")["code"].astype(np.float32)
start = np.concatenate([ref["start_anchor_pos"], ref["start_anchor_quat_xyzw"], ref["start_joint"]]).astype(np.float64)
res = refsim.rollout(base, start, model_xml=OUT)
n = min(len(res["joint_pos"]), len(ref["joint_pos"])); dj = np.abs(res["joint_pos"][:n] - ref["joint_pos"][:n])
print("baked-xml rollout:", res["status"], n, "ticks; max joint diff vs the reference rollout over all ticks:", float(dj.max()))

# --- validation 3: the row tables equal base + schedule (piecewise-linear keyframes) * spectral direction
knobs = np.load(W / "web/knobs_v1.npz"); rows = json.loads((W / "web/rows.json").read_text())
def sched(keys, T):
    ks = np.array(keys, float); out = np.zeros(T)
    for t in range(T):
        if t <= ks[0, 0]: out[t] = 0.0 if t < ks[0, 0] else ks[0, 1]
        elif t >= ks[-1, 0]: out[t] = ks[-1, 1]
        else: out[t] = np.interp(t, ks[:, 0], ks[:, 1])
    return out
for key, r in rows.items():
    row = np.load(W / f"web/row_{key}.npz")["code"]; b = np.load(W / f"web/base_{r['base']}.npz")["code"]; T = b.shape[0]
    z = b.copy()
    for k, keys in r["schedule"].items(): z += sched(keys, T)[:, None] * knobs[k][None, :]
    print(f"  row {key}: max |row - (base + schedule*direction)| = {float(np.abs(row - z).max()):.2e}")
