"""Python port of the deployment simulator + tracker tick loop, used to validate the JS demo.

Mirrors the deployment runtime, line for line where it matters:
  - its MuJoCo backend (actuator rewrite, integrator, limits,
    reset / set_pose, read_state, write_command)
  - its observation assembler
  - its skill publisher, streaming a recorded skill sequence at hold 1
    (phase = [0, 1])
  - its low-level tracker (decode, last action)

The policy is the bundle's policy.onnx through onnxruntime. Normalization is
inside the ONNX graph, so the observation is fed raw.
"""
from __future__ import annotations

import json
from pathlib import Path

import mujoco
import numpy as np
import onnxruntime as ort

ROOT = Path(__file__).resolve().parent
BUNDLE = ROOT / "bundle"


def load_contracts(bundle: Path = BUNDLE):
    action = json.loads((bundle / "action_contract.json").read_text())
    obs = json.loads((bundle / "obs_contract.json").read_text())
    return action, obs


# ----------------------------------------------------------------------------- maths (XYZW)
def quat_to_mat_xyzw(q):
    x, y, z, w = q / np.linalg.norm(q)
    return np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ],
        dtype=np.float64,
    )


def rotate_inverse_xyzw(q, v):
    return quat_to_mat_xyzw(np.asarray(q, np.float64)).T @ np.asarray(v, np.float64)


# ----------------------------------------------------------------------------- deployment simulator
class Simulator:
    def __init__(self, action: dict, model_xml: Path, timestep=0.005, decimation=4):
        self.action = action
        self.model = mujoco.MjModel.from_xml_path(str(model_xml))
        self.data = mujoco.MjData(self.model)
        self.decimation = decimation
        self.model.opt.timestep = timestep
        self.model.opt.integrator = mujoco.mjtIntegrator.mjINT_IMPLICITFAST
        names = action["isaac_joint_names"]
        n = action["width"]
        assert self.model.nu == n
        self.act_to_isaac = np.empty(n, np.int64)
        self.qposadr = np.empty(n, np.int64)
        self.dofadr = np.empty(n, np.int64)
        for a in range(self.model.nu):
            jid = self.model.actuator_trnid[a, 0]
            name = mujoco.mj_id2name(self.model, mujoco.mjtObj.mjOBJ_JOINT, jid)
            i = names.index(name)
            self.act_to_isaac[a] = i
            self.qposadr[a] = self.model.jnt_qposadr[jid]
            dof = self.model.jnt_dofadr[jid]
            self.dofadr[a] = dof
            self.model.dof_armature[dof] = action["armature"][i]
            self.model.dof_damping[dof] = 0.0
            self.model.dof_frictionloss[dof] = 0.0
            self.model.jnt_solref[jid] = [-10000.0, -10.0]
            self.model.jnt_solimp[jid] = [0.9, 0.95, 0.001, 0.5, 2.0]
            self.model.actuator_forcelimited[a] = 1
            e = action["effort_limit"][i]
            self.model.actuator_forcerange[a] = [-e, e]
            self.model.actuator_ctrllimited[a] = 0
            self.model.actuator_gaintype[a] = mujoco.mjtGain.mjGAIN_FIXED
            self.model.actuator_biastype[a] = mujoco.mjtBias.mjBIAS_AFFINE
            self.model.actuator_gainprm[a, :] = 0.0
            self.model.actuator_biasprm[a, :] = 0.0
            self.model.actuator_gainprm[a, 0] = action["stiffness"][i]
            self.model.actuator_biasprm[a, 1] = -action["stiffness"][i]
            self.model.actuator_biasprm[a, 2] = -action["damping"][i]
        self.pelvis = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_BODY, "pelvis")
        self.reset()

    def reset(self):
        d, m = self.data, self.model
        d.qpos[:] = 0.0
        d.qvel[:] = 0.0
        d.qpos[0:3] = [0.0, 0.0, 0.76]
        d.qpos[3:7] = [1.0, 0.0, 0.0, 0.0]
        dj = self.action["default_joint_pos"]
        for a in range(m.nu):
            d.qpos[self.qposadr[a]] = dj[self.act_to_isaac[a]]
            d.ctrl[a] = dj[self.act_to_isaac[a]]
        mujoco.mj_forward(m, d)
        d.time = 0.0

    def set_pose(self, root_pose_xyzw, joint_pos):
        d, m = self.data, self.model
        d.qpos[0:3] = root_pose_xyzw[0:3]
        x, y, z, w = root_pose_xyzw[3:7]
        d.qpos[3:7] = [w, x, y, z]
        for a in range(m.nu):
            d.qpos[self.qposadr[a]] = joint_pos[self.act_to_isaac[a]]
            d.ctrl[a] = joint_pos[self.act_to_isaac[a]]
        d.qvel[:] = 0.0
        mujoco.mj_forward(m, d)

    def read_state(self):
        d, m = self.data, self.model
        n = m.nu
        jp = np.empty(n, np.float32)
        jv = np.empty(n, np.float32)
        for a in range(n):
            jp[self.act_to_isaac[a]] = d.qpos[self.qposadr[a]]
            jv[self.act_to_isaac[a]] = d.qvel[self.dofadr[a]]
        w, x, y, z = d.qpos[3:7]
        q_xyzw = np.array([x, y, z, w], np.float32)
        gravity = rotate_inverse_xyzw(q_xyzw, [0.0, 0.0, -1.0]).astype(np.float32)
        pw, px, py, pz = d.xquat[self.pelvis]
        return {
            "joint_pos": jp,
            "joint_vel": jv,
            "projected_gravity": gravity,
            "base_ang_vel": np.asarray(d.qvel[3:6], np.float32),
            "anchor_pos_w": np.asarray(d.xpos[self.pelvis], np.float32),
            "anchor_quat_w": np.array([px, py, pz, pw], np.float32),
        }

    def write_command(self, q_target):
        d, m = self.data, self.model
        for a in range(m.nu):
            d.ctrl[a] = q_target[self.act_to_isaac[a]]
        for _ in range(self.decimation):
            mujoco.mj_step(m, d)

    @property
    def base_height(self):
        return float(self.data.qpos[2])


# ----------------------------------------------------------------------------- observation
class ObservationAssembler:
    def __init__(self, contract: dict, default_joint_pos):
        self.terms = contract["terms"]
        self.total = contract["total_width"]
        self.buffer = np.empty(self.total, np.float32)
        self.default = np.asarray(default_joint_pos, np.float32)
        self.slices = {}
        self.history = {}
        self.cursor = {}
        self.init = {}
        c = 0
        for t in self.terms:
            flat = t["width"] * t["history_length"]
            self.slices[t["name"]] = slice(c, c + flat)
            c += flat
            span = 1 + (t["history_length"] - 1) * t["history_stride"]
            self.history[t["name"]] = np.zeros((span, t["width"]), np.float32)
            self.cursor[t["name"]] = 0
            self.init[t["name"]] = False
        assert c == self.total

    def reset(self):
        for t in self.terms:
            self.history[t["name"]].fill(0.0)
            self.cursor[t["name"]] = 0
            self.init[t["name"]] = False

    def assemble(self, state, command_vector, last_action):
        values = {
            "projected_gravity": state["projected_gravity"],
            "base_ang_vel": state["base_ang_vel"],
            "joint_pos_rel": state["joint_pos"] - self.default,
            "joint_vel_rel": state["joint_vel"],
            "last_action": last_action,
            "latent_command": command_vector,
        }
        for t in self.terms:
            name = t["name"]
            v = np.asarray(values[name], np.float32).reshape(-1)
            assert v.shape == (t["width"],), (name, v.shape)
            h = self.history[name]
            if not self.init[name]:
                if t["reset_fill"] == "repeat_first":
                    h[:] = v
                else:
                    h.fill(0.0)
                    h[0] = v
                cur = 0
                self.init[name] = True
            else:
                cur = (self.cursor[name] + 1) % len(h)
                h[cur] = v
            self.cursor[name] = cur
            L = t["history_length"]
            offsets = range(L - 1, -1, -1) if t["history_order"] == "oldest_first" else range(L)
            dest = self.buffer[self.slices[name]].reshape(L, t["width"])
            for out_i, hi in enumerate(offsets):
                dest[out_i] = h[(cur - hi * t["history_stride"]) % len(h)]
        return self.buffer


# ----------------------------------------------------------------------------- rollout
class Policy:
    def __init__(self, path: Path):
        self.sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        self.name = self.sess.get_inputs()[0].name

    def __call__(self, obs):
        return self.sess.run(None, {self.name: obs.reshape(1, -1).astype(np.float32)})[0][0]


def rollout(
    z_stream: np.ndarray,
    start_pose_xyzw36: np.ndarray | None,
    *,
    policy_path: Path = BUNDLE / "policy.onnx",
    model_xml: Path = ROOT / "model" / "g1_29dof_rev_1_0.xml",
    max_steps: int | None = None,
    fall_height: float = 0.4,
    record_obs: bool = False,
):
    """Drive the tracker with z_stream[t] (+ phase [0, 1]) each tick, hold 1.

    Returns dict with joint_pos [T,29], root_pose_xyzw [T,7], action [T,29],
    base_height [T], status, and obs [T,996] when record_obs.
    """
    action, obs_contract = load_contracts()
    sim = Simulator(action, model_xml)
    if start_pose_xyzw36 is not None:
        sim.set_pose(np.asarray(start_pose_xyzw36[:7], np.float64), np.asarray(start_pose_xyzw36[7:], np.float64))
    policy = Policy(policy_path)
    assembler = ObservationAssembler(obs_contract, action["default_joint_pos"])
    assembler.reset()
    last_action = np.zeros(action["width"], np.float32)
    scale = np.asarray(action["action_scale"], np.float32)
    default = np.asarray(action["default_joint_pos"], np.float32)
    clip = action.get("raw_action_clip")
    T = len(z_stream) if max_steps is None else min(max_steps, len(z_stream))
    logs = {k: [] for k in ("joint_pos", "root_pose_xyzw", "action", "base_height", "obs")}
    status = "completed"
    phase = np.array([0.0, 1.0], np.float32)
    for t in range(T):
        state = sim.read_state()
        logs["joint_pos"].append(state["joint_pos"].copy())
        logs["root_pose_xyzw"].append(np.concatenate([state["anchor_pos_w"], state["anchor_quat_w"]]))
        logs["base_height"].append(sim.base_height)
        cmd = np.concatenate([np.asarray(z_stream[t], np.float32), phase])
        obs = assembler.assemble(state, cmd, last_action)
        if record_obs:
            logs["obs"].append(obs.copy())
        a = policy(obs).astype(np.float32)
        if clip is not None:
            a = np.clip(a, -clip, clip)
        q_target = default + a * scale
        last_action = a.copy()
        logs["action"].append(a)
        sim.write_command(q_target.astype(np.float64))
        if sim.base_height < fall_height:
            status = "fell"
            break
    out = {k: (np.stack(v) if v else np.zeros((0,))) for k, v in logs.items()}
    out["status"] = status
    return out


if __name__ == "__main__":
    import sys

    web = ROOT / "web"
    base = np.load(web / "base_walk.npz")["code"].astype(np.float32)
    ref = np.load(ROOT / "rehearse" / "ref_rollout_walk.npz")
    start = np.concatenate([ref["start_anchor_pos"], ref["start_anchor_quat_xyzw"], ref["start_joint"]]).astype(np.float64)
    res = rollout(base, start, record_obs=True)
    print("status", res["status"], "steps", len(res["joint_pos"]), "min height", float(res["base_height"].min()))
    n = min(len(res["joint_pos"]), len(ref["joint_pos"]))
    dj = np.abs(res["joint_pos"][:n] - ref["joint_pos"][:n])
    da = np.abs(res["action"][:n] - ref["action"][:n])
    dobs0 = np.abs(res["obs"][0] - ref["obs"][0]).max()
    print("obs[0] max diff", dobs0, "action[0] max diff", float(da[0].max()))
    for k in (1, 5, 10, 25, 50, 100, 200, n - 1):
        if k < n:
            print(f"tick {k:4d}: joint max|d| {dj[k].max():.5f} mean {dj[k].mean():.5f}  action max|d| {da[k].max():.5f}")
    np.savez(ROOT / "rehearse" / "py_rollout_walk.npz", **{k: v for k, v in res.items() if k != "status"})
