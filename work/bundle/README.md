# Tracker bundle

G1 tracker bundle behind the interactive demo and `work/refsim.py`: hold 1,
64-D affine spectral skill plus a sin/cos phase (`combo_v3` observation layout).

- Checkpoint: 89.5B cumulative environment frames. Provenance (checkpoint
  paths and hashes, training commit, export command) is kept with the
  authors' records and withheld here for double-blind review.
- Encoder anchor mode: robot_heading (live anchor from leg kinematics by default).
- Isaac evaluation (4,096 motions, clean setting, single seed): SR 0.9666 / MPJPE-L 22.13 mm / MPJPE-G 107.3 mm / joint-limit guard fraction 0.0002 at 89.0B (nearest scored checkpoint; this bundle is 89.5B).
- Deployment simulator (43 motions, asynchronous, measured sensor noise): clean 37/43, MPJPE-L 23.06 mm, ankle target dither 0.0188, anchor error 0.235 m.

Only the JSON contracts, the manifest and this note are tracked; the policy
and encoder files stay local.
