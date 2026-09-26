"""Roll out candidate jog loops with the tracker, looped as the demo loops them; rank speed, steadiness, drift."""
import sys, glob, numpy as np
from pathlib import Path
sys.path.insert(0, "work"); import refsim
action, obs_contract = refsim.load_contracts(); policy = refsim.Policy(Path("work/bundle/policy_fp16.onnx"))
scale = np.asarray(action["action_scale"], np.float32); default = np.asarray(action["default_joint_pos"], np.float32); phase = np.array([0, 1], np.float32); OV = 30
def loop_point(ref, n):
    j = ref[:, 7:].astype(np.float64); jv = np.diff(j, axis=0) * 50
    lo, hi = int(0.3 * n), n - OV
    d = np.linalg.norm(j[lo:hi] - j[0], axis=1) + 0.05 * np.linalg.norm(jv[lo:hi] - jv[0], axis=1)
    return lo + int(np.argmin(d)), float(d.min())
def rollout(code, start, T=650):
    n = len(code); sim = refsim.Simulator(action, Path("assets/demo/model/g1_29dof.xml")); sim.set_pose(start[:7], start[7:])
    asm = refsim.ObservationAssembler(obs_contract, action["default_joint_pos"]); asm.reset(); last = np.zeros(29, np.float32)
    t = k = tn = 0; bl = False; P, Y, JV = [], [], []; fell = None
    for s in range(T):
        z = code[min(t, n - 1)].copy()
        if not bl and t >= n - OV: bl, tn, k = True, 0, 0
        if bl:
            a = (k + 1) / OV; z = (1 - a) * z + a * code[min(tn, n - 1)]; tn += 1; k += 1
            if k >= OV: t, bl = tn - 1, False
        t += 1
        st = sim.read_state(); obs = asm.assemble(st, np.concatenate([z, phase]), last)
        act = policy(obs).astype(np.float32); last = act.copy(); sim.write_command((default + act * scale).astype(np.float64))
        q = sim.data.qpos; P.append(q[:2].copy()); Y.append(np.arctan2(2 * (q[3] * q[6] + q[4] * q[5]), 1 - 2 * (q[5] ** 2 + q[6] ** 2))); JV.append(st["joint_vel"].copy())
        if fell is None and (sim.base_height < 0.22 or -st["projected_gravity"][2] < 0.3): fell = s; break
    P, Y = np.array(P), np.unwrap(np.array(Y)); h = slice(100, len(P))
    if fell is not None or len(P) < 200: return dict(fell=fell)
    v = np.linalg.norm(np.diff(P[h], axis=0), axis=1) * 50
    vb = np.convolve(v, np.ones(25) / 25, mode="valid")
    return dict(fell=None, v=v.mean(), cv=vb.std() / vb.mean(), vmin=vb.min(), drift=np.degrees(Y[-1] - Y[100]), jv=np.abs(np.diff(np.array(JV[100:]), axis=0)).max(axis=1).mean())
def main(pattern="work/web2/jogs/clip_*.npz"):
  rows = []
  for f in sorted(glob.glob(pattern)):
      d = np.load(f); code, start, ref = d["code"], d["start_pose"].astype(np.float64), d["ref_qpos"]; n = len(code)
      kk, gap = loop_point(ref, n)
      for label, c in (("full", code), (f"trim{kk + OV}", code[: kk + OV])):
          r = rollout(c, start); r.update(name=str(d["motion"]), var=label, n=len(c), gap=gap); rows.append(r)
          if r["fell"] is not None: print(f"{r['name']:34s} {label:8s} FELL@{r['fell']}", flush=True)
          else: print(f"{r['name']:34s} {label:8s} n={len(c):3d} v={r['v']:.2f} m/s  cv={r['cv']:.3f}  vmin={r['vmin']:.2f}  drift={r['drift']:+5.0f} deg  jerk={r['jv']:.2f}  gap={gap:.2f}", flush=True)
if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "work/web2/jogs/clip_*.npz")
