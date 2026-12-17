/**
 * Interactive skill composition: the frozen G1 tracker (ONNX Runtime Web)
 * driving a Unitree G1 in MuJoCo (WebAssembly), steered by latent knobs.
 *
 * One robot follows the clip's recorded skill stream plus the knob edits,
 * z[t] + sum_k a_k u_k, with a_k swept by the row's schedule until the visitor
 * takes a slider, after which the slider value holds.
 *
 * The tick loop is a line-for-line port of the deployment runtime
 * (simulation backend, observation assembly, latent publisher at hold 1,
 * low-level tracker). The Python port in work/refsim.py reproduces the
 * runtime's reference rollout exactly and is the oracle this file is checked
 * against.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const MUJOCO_URL = 'https://cdn.jsdelivr.net/npm/@mujoco/mujoco@3.13.0/mujoco.js';
const ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort.wasm.min.mjs';
const ORT_WASM_DIR = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/';

const DATA = new URL('./data/', import.meta.url);
const MODEL = new URL('./model/', import.meta.url);
// Data and model files carry the script's version, so a new ?v= in index.html
// also refreshes every table, the policy and the meshes in returning browsers.
const VERSION = new URL(import.meta.url).searchParams.get('v') || '';
const GAME_MODE = new URLSearchParams(location.search).get('game') === '1';
const CAPTURE_MODE = GAME_MODE && new URLSearchParams(location.search).get('capture') === '1';
const versioned = (path, base) => { const u = new URL(path, base); if (VERSION) u.searchParams.set('v', VERSION); return u; };
const MESH_FILES = [
  'head_link', 'left_ankle_pitch_link', 'left_ankle_roll_link', 'left_elbow_link', 'left_hip_pitch_link',
  'left_hip_roll_link', 'left_hip_yaw_link', 'left_knee_link', 'left_rubber_hand', 'left_shoulder_pitch_link',
  'left_shoulder_roll_link', 'left_shoulder_yaw_link', 'left_wrist_pitch_link', 'left_wrist_roll_link',
  'left_wrist_yaw_link', 'logo_link', 'pelvis', 'pelvis_contour_link', 'right_ankle_pitch_link',
  'right_ankle_roll_link', 'right_elbow_link', 'right_hip_pitch_link', 'right_hip_roll_link', 'right_hip_yaw_link',
  'right_knee_link', 'right_rubber_hand', 'right_shoulder_pitch_link', 'right_shoulder_roll_link',
  'right_shoulder_yaw_link', 'right_wrist_pitch_link', 'right_wrist_roll_link', 'right_wrist_yaw_link',
  'torso_link_rev_1_0', 'waist_roll_link_rev_1_0', 'waist_yaw_link_rev_1_0',
].map((n) => n + '.STL');

const KNOB_LABELS = {
  rarm: ['Right arm', '+ raise, − lower'],
  larm: ['Left arm', '+ raise, − lower'],
  both: ['Both arms', '+ forward-up, − back'],
  turn: ['Turn', '+ left, − right'],
  speed: ['Speed', '+ faster, − slower'],
  height: ['Root height', '+ higher, − lower'],
  clearance: ['Foot clearance', '+ higher swing, − lower'],
  arms_out: ['Arms out', '+ out, − tucked in'],
  lateral: ['Sideways drift', '+ left, − right'],
  stand: ['Stand', '+ fade locomotion out'],
};
const KNOB_ORDER = ['rarm', 'larm', 'both', 'turn', 'speed', 'height', 'clearance', 'arms_out', 'lateral', 'stand'];
// Either a very low pelvis or a tipped torso marks a fall. A deep squat
// alone takes the pelvis to about 0.3 m while staying upright.
const FALL_HEIGHT = 0.22;
const FALL_UPRIGHT = 0.3;
const RESTART_AFTER_FALL_TICKS = 60;

// ---------------------------------------------------------------- utilities
const $ = (id) => document.getElementById(id);

async function fetchWithProgress(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  if (!res.body || !onBytes) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onBytes(value.length);
  }
  const out = new Uint8Array(received);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

function quatXyzwToMat(q, out) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  const x = q[0] / n, y = q[1] / n, z = q[2] / n, w = q[3] / n;
  out[0] = 1 - 2 * (y * y + z * z); out[1] = 2 * (x * y - z * w); out[2] = 2 * (x * z + y * w);
  out[3] = 2 * (x * y + z * w); out[4] = 1 - 2 * (x * x + z * z); out[5] = 2 * (y * z - x * w);
  out[6] = 2 * (x * z - y * w); out[7] = 2 * (y * z + x * w); out[8] = 1 - 2 * (x * x + y * y);
  return out;
}

// piecewise-linear schedule: keys [[tick, value], ...], zero before the first key
function scheduleValue(keys, t) {
  if (!keys || keys.length === 0) return 0;
  if (t < keys[0][0]) return 0;
  if (t >= keys[keys.length - 1][0]) return keys[keys.length - 1][1];
  for (let i = 0; i + 1 < keys.length; i++) {
    const [t0, v0] = keys[i];
    const [t1, v1] = keys[i + 1];
    if (t >= t0 && t <= t1) return t1 === t0 ? v1 : v0 + (v1 - v0) * (t - t0) / (t1 - t0);
  }
  return 0;
}

// ---------------------------------------------------------------- plant
class Plant {
  constructor(mujoco, model, bundle) {
    this.mujoco = mujoco;
    this.model = model;
    this.action = bundle.action;
    this.decimation = bundle.rates.decimation;
    this.data = new mujoco.MjData(model);
    const names = this.action.isaac_joint_names;
    const nu = model.nu;
    if (nu !== this.action.width) throw new Error(`model has ${nu} actuators, contract ${this.action.width}`);
    this.actToIsaac = new Int32Array(nu);
    this.qposAdr = new Int32Array(nu);
    this.dofAdr = new Int32Array(nu);
    const trnid = model.actuator_trnid;
    const jntQposAdr = model.jnt_qposadr;
    const jntDofAdr = model.jnt_dofadr;
    const JOINT = mujoco.mjtObj.mjOBJ_JOINT.value;
    for (let a = 0; a < nu; a++) {
      const jid = trnid[2 * a];
      const name = mujoco.mj_id2name(model, JOINT, jid);
      const i = names.indexOf(name);
      if (i < 0) throw new Error(`model joint ${name} is not in the action contract`);
      this.actToIsaac[a] = i;
      this.qposAdr[a] = jntQposAdr[jid];
      this.dofAdr[a] = jntDofAdr[jid];
    }
    this.pelvis = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY.value, 'pelvis');
    this.state = {
      jointPos: new Float32Array(nu), jointVel: new Float32Array(nu),
      gravity: new Float32Array(3), angVel: new Float32Array(3),
      anchorPos: new Float32Array(3), anchorQuat: new Float32Array(4),
    };
    this._q = new Float64Array(4);
    this._R = new Float64Array(9);
    this.reset();
  }

  /** Apply the runtime-settable plant parameters the deployment runtime writes after compiling. */
  static configureModel(mujoco, model, action) {
    const names = action.isaac_joint_names;
    const JOINT = mujoco.mjtObj.mjOBJ_JOINT.value;
    const trnid = model.actuator_trnid, jntDofAdr = model.jnt_dofadr;
    const armature = model.dof_armature, damping = model.dof_damping, friction = model.dof_frictionloss;
    const solref = model.jnt_solref, solimp = model.jnt_solimp;
    const gain = model.actuator_gainprm, bias = model.actuator_biasprm;
    const NG = gain.length / model.nu, NB = bias.length / model.nu;
    for (let a = 0; a < model.nu; a++) {
      const jid = trnid[2 * a];
      const i = names.indexOf(mujoco.mj_id2name(model, JOINT, jid));
      const dof = jntDofAdr[jid];
      armature[dof] = action.armature[i];
      damping[dof] = 0.0;
      friction[dof] = 0.0;
      solref[2 * jid] = -10000.0; solref[2 * jid + 1] = -10.0;
      const s = [0.9, 0.95, 0.001, 0.5, 2.0];
      for (let k = 0; k < 5; k++) solimp[5 * jid + k] = s[k];
      for (let k = 0; k < NG; k++) gain[NG * a + k] = 0.0;
      for (let k = 0; k < NB; k++) bias[NB * a + k] = 0.0;
      gain[NG * a] = action.stiffness[i];
      bias[NB * a + 1] = -action.stiffness[i];
      bias[NB * a + 2] = -action.damping[i];
    }
  }

  reset() {
    const { qpos, qvel, ctrl, model } = this;
    qpos.fill(0); qvel.fill(0);
    qpos[2] = 0.76; qpos[3] = 1.0;
    const dj = this.action.default_joint_pos;
    for (let a = 0; a < model.nu; a++) {
      qpos[this.qposAdr[a]] = dj[this.actToIsaac[a]];
      ctrl[a] = dj[this.actToIsaac[a]];
    }
    this.mujoco.mj_forward(model, this.data);
    this.data.time = 0;
  }

  /** pose36 = root pos (3), root quat XYZW (4), 29 joints in Isaac order */
  setPose(pose36) {
    const { qpos, qvel, ctrl, model } = this;
    qpos[0] = pose36[0]; qpos[1] = pose36[1]; qpos[2] = pose36[2];
    qpos[3] = pose36[6]; qpos[4] = pose36[3]; qpos[5] = pose36[4]; qpos[6] = pose36[5];
    for (let a = 0; a < model.nu; a++) {
      const v = pose36[7 + this.actToIsaac[a]];
      qpos[this.qposAdr[a]] = v;
      ctrl[a] = v;
    }
    qvel.fill(0);
    this.mujoco.mj_forward(model, this.data);
  }

  readState() {
    const s = this.state, { qpos, qvel, model } = this;
    for (let a = 0; a < model.nu; a++) {
      s.jointPos[this.actToIsaac[a]] = qpos[this.qposAdr[a]];
      s.jointVel[this.actToIsaac[a]] = qvel[this.dofAdr[a]];
    }
    // root quaternion WXYZ -> XYZW, gravity in the base frame = R^T [0,0,-1]
    this._q[0] = qpos[4]; this._q[1] = qpos[5]; this._q[2] = qpos[6]; this._q[3] = qpos[3];
    const R = quatXyzwToMat(this._q, this._R);
    s.gravity[0] = -R[6]; s.gravity[1] = -R[7]; s.gravity[2] = -R[8];
    s.angVel[0] = qvel[3]; s.angVel[1] = qvel[4]; s.angVel[2] = qvel[5];
    const p = this.pelvis;
    s.anchorPos[0] = this.xpos[3 * p]; s.anchorPos[1] = this.xpos[3 * p + 1]; s.anchorPos[2] = this.xpos[3 * p + 2];
    s.anchorQuat[0] = this.xquat[4 * p + 1]; s.anchorQuat[1] = this.xquat[4 * p + 2];
    s.anchorQuat[2] = this.xquat[4 * p + 3]; s.anchorQuat[3] = this.xquat[4 * p];
    return s;
  }

  /** Add a velocity impulse to the root, (dx, dy) in the robot's heading frame, mag in m/s. */
  push(dx, dy, mag) {
    const { qpos, qvel } = this;
    const w = qpos[3], x = qpos[4], y = qpos[5], z = qpos[6];
    const yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    qvel[0] += mag * (c * dx - s * dy);
    qvel[1] += mag * (s * dx + c * dy);
  }

  writeCommand(qTarget) {
    const { ctrl, model } = this;
    for (let a = 0; a < model.nu; a++) ctrl[a] = qTarget[this.actToIsaac[a]];
    for (let k = 0; k < this.decimation; k++) this.mujoco.mj_step(model, this.data);
  }

  // Views into the WASM heap are re-fetched on every use: the heap can grow
  // (another MjData, a bigger arena) and growth detaches every earlier view.
  get qpos() { return this.data.qpos; }
  get qvel() { return this.data.qvel; }
  get ctrl() { return this.data.ctrl; }
  get xpos() { return this.data.xpos; }
  get xquat() { return this.data.xquat; }
  get geomXpos() { return this.data.geom_xpos; }
  get geomXmat() { return this.data.geom_xmat; }

  get baseHeight() { return this.data.qpos[2]; }

  dispose() { this.data.delete(); }
}

// ---------------------------------------------------------------- observation
class ObservationAssembler {
  constructor(contract, defaultJointPos) {
    this.terms = contract.terms;
    this.total = contract.total_width;
    this.buffer = new Float32Array(this.total);
    this.default = Float32Array.from(defaultJointPos);
    this.slots = {};
    let cursor = 0;
    for (const t of this.terms) {
      const flat = t.width * t.history_length;
      const span = 1 + (t.history_length - 1) * t.history_stride;
      this.slots[t.name] = { start: cursor, history: new Float32Array(span * t.width), span, cursor: 0, init: false };
      cursor += flat;
    }
    if (cursor !== this.total) throw new Error('observation contract width mismatch');
    this._scratch = new Float32Array(66);
  }

  reset() {
    for (const t of this.terms) { const s = this.slots[t.name]; s.history.fill(0); s.cursor = 0; s.init = false; }
  }

  assemble(state, command, lastAction) {
    const jointRel = this._jointRel || (this._jointRel = new Float32Array(this.default.length));
    for (let i = 0; i < jointRel.length; i++) jointRel[i] = state.jointPos[i] - this.default[i];
    const values = {
      latent_command: command,
      projected_gravity: state.gravity,
      base_ang_vel: state.angVel,
      joint_pos_rel: jointRel,
      joint_vel_rel: state.jointVel,
      last_action: lastAction,
    };
    for (const t of this.terms) {
      const v = values[t.name];
      if (!v || v.length !== t.width) throw new Error(`observation term ${t.name} width`);
      const s = this.slots[t.name];
      const w = t.width;
      let cur;
      if (!s.init) {
        if (t.reset_fill === 'repeat_first') { for (let r = 0; r < s.span; r++) s.history.set(v, r * w); }
        else { s.history.fill(0); s.history.set(v, 0); }
        cur = 0; s.init = true;
      } else {
        cur = (s.cursor + 1) % s.span;
        s.history.set(v, cur * w);
      }
      s.cursor = cur;
      const L = t.history_length;
      for (let o = 0; o < L; o++) {
        const hi = t.history_order === 'newest_first' ? o : L - 1 - o;
        let src = (cur - hi * t.history_stride) % s.span;
        if (src < 0) src += s.span;
        this.buffer.set(s.history.subarray(src * w, src * w + w), s.start + o * w);
      }
    }
    return this.buffer;
  }
}

// ---------------------------------------------------------------- tracker
class Tracker {
  constructor(session, ort, bundle) {
    this.session = session;
    this.ort = ort;
    this.inputName = bundle.policy.input;
    this.width = bundle.obs.total_width;
    this.assembler = new ObservationAssembler(bundle.obs, bundle.action.default_joint_pos);
    this.lastAction = new Float32Array(bundle.action.width);
    this.scale = Float32Array.from(bundle.action.action_scale);
    this.default = Float32Array.from(bundle.action.default_joint_pos);
    this.clip = bundle.raw_action_clip;
    this.qTarget = new Float64Array(bundle.action.width);
    this.action = new Float32Array(bundle.action.width);
    this.obsCopy = new Float32Array(this.width);
  }

  reset() { this.assembler.reset(); this.lastAction.fill(0); }

  async step(state, command) {
    const obs = this.assembler.assemble(state, command, this.lastAction);
    this.obsCopy.set(obs);
    const feeds = { [this.inputName]: new this.ort.Tensor('float32', this.obsCopy, [1, this.width]) };
    const out = await this.session.run(feeds);
    const a = out[Object.keys(out)[0]].data;
    for (let i = 0; i < a.length; i++) {
      let v = a[i];
      if (this.clip != null) v = Math.max(-this.clip, Math.min(this.clip, v));
      this.action[i] = v;
      this.qTarget[i] = this.default[i] + v * this.scale[i];
    }
    this.lastAction.set(this.action);
    return this.qTarget;
  }
}

// ---------------------------------------------------------------- simulation
class Sim {
  constructor({ mujoco, model, ort, session, bundle, rowsSpec, knobs, tables, skillsSpec, skillTables }) {
    this.mujoco = mujoco;
    this.model = model;
    this.bundle = bundle;
    this.rowsSpec = rowsSpec;
    this.knobs = knobs;
    this.tables = tables;
    this.skillsSpec = skillsSpec;
    this.skillTables = skillTables;
    this.zDim = bundle.command.z_dim;
    this.robot = new Plant(mujoco, model, bundle);
    this.tracker = new Tracker(session, ort, bundle);
    this.cmd = new Float32Array(this.zDim + 2);
    this.cmd[this.zDim + 1] = 1; // phase [sin 0, cos 0] = [0, 1] at hold 1
    this.knobValue = Object.fromEntries(KNOB_ORDER.map((k) => [k, 0]));
    this.manual = Object.fromEntries(KNOB_ORDER.map((k) => [k, null])); // null = follow the sweep
    this.sweep = true;
    this.mode = 'knobs';
    this.overlap = skillsSpec.default_overlap;
    this.tick = 0;
    this.fell = false;
    this.restartAt = null;
    this.autoRestart = !GAME_MODE;
    this.restartCount = 0;
    this.trace = [];
    this.setRow(rowsSpec.rows[0].id);
  }

  // ---- knob mode
  setRow(id) {
    const row = this.rowsSpec.rows.find((r) => r.id === id);
    if (!row) throw new Error(`unknown row ${id}`);
    this.mode = 'knobs';
    this.row = row;
    this.baseSpec = this.rowsSpec.bases[row.base];
    this.code = this.tables[row.base].code;
    this.ticks = this.baseSpec.ticks;
    this.limits = row.limits || this.rowsSpec.knob_limits;
    this.primary = Object.keys(row.schedule);
    this.loop = !!this.baseSpec.loop;
    for (const k of KNOB_ORDER) this.manual[k] = null;
    this.sweep = true;
    this.rateLimit = Math.max(...this.primary.map((k) => this.limits[k] ?? 1.8)) / this.rowsSpec.ramp_ticks;
    this.restart();
  }

  /** One clip's code at its cursor, written into out; looping clips blend their end into their start. */
  loopCode(a, na, s, out, loop = true) {
    const z = this.zDim;
    const ta = Math.min(s.t, na - 1);
    out.set(a.subarray(z * ta, z * ta + z), 0);
    if (!loop) { s.t += 1; return; }
    if (!s.blending && s.t >= na - this.overlap) { s.blending = true; s.tn = 0; s.k = 0; }
    if (s.blending) {
      const tb = Math.min(s.tn, na - 1);
      const alpha = (s.k + 1) / this.overlap;
      for (let i = 0; i < z; i++) out[i] = (1 - alpha) * out[i] + alpha * a[z * tb + i];
      s.tn += 1; s.k += 1;
      if (s.k >= this.overlap) { s.t = s.tn; s.blending = false; s.tn = 0; s.k = 0; return; }
    }
    s.t += 1;
  }

  /** Knob mode: the base clip's code for this tick. */
  baseCode() { this.loopCode(this.code, this.ticks, this.ls, this.cmd, this.loop); }

  // ---- mix mode: a convex mixture of up to three looping skill codes
  setMix(names, weights) {
    this.mode = 'mix';
    const used = names.filter((n) => n && this.skillTables[n]);
    this.mix = { names: used, w: weights ? weights.slice(0, used.length) : used.map(() => 1 / used.length), loops: used.map(() => ({ t: 0, k: 0, tn: 0, blending: false })) };
    this._mixZ = this._mixZ || [];
    while (this._mixZ.length < used.length) this._mixZ.push(new Float32Array(this.zDim));
    this.restart();
  }

  setMixWeights(w) {
    if (this.mode !== 'mix') return;
    const n = this.mix.names.length;
    const sum = w.slice(0, n).reduce((a, b) => a + Math.max(0, b), 0) || 1;
    this.mix.w = w.slice(0, n).map((x) => Math.max(0, x) / sum);
  }

  mixCode() {
    const m = this.mix, S = this.skillsSpec.skills, T = this.skillTables, z = this.zDim;
    this.cmd.fill(0, 0, z);
    for (let j = 0; j < m.names.length; j++) {
      const out = this._mixZ[j];
      this.loopCode(T[m.names[j]].code, S[m.names[j]].ticks, m.loops[j], out);
      const w = m.w[j];
      for (let i = 0; i < z; i++) this.cmd[i] += w * out[i];
    }
  }

  /** Position inside the clip, which the knob schedule follows on every pass. */
  get clipTick() { return this.mode === 'knobs' ? Math.min(this.ls.t, this.ticks - 1) : this.tick; }

  /** Where the row's schedule reads: the clip position, or row time modulo the row's period for short loops. */
  get schedTick() { return this.mode === 'knobs' && this.row && this.row.period ? this.tick % this.row.period : this.clipTick; }

  // ---- chain mode
  setChain(first) {
    this.mode = 'chain';
    this.chain = { cur: first || this.skillsSpec.default_skill, t: 0, nxt: null, tn: 0, k: 0, queue: [], history: [], pos: 0 };
    this.chain.history.push(this.chain.cur);
    this.restart();
  }

  /** Append a skill: it starts blending in as soon as the current blend (if any) is done. */
  enqueue(name) {
    if (this.mode !== 'chain' || !this.skillTables[name]) return;
    this.chain.queue.push(name);
  }

  chainCode() {
    const c = this.chain, S = this.skillsSpec.skills, T = this.skillTables;
    const a = T[c.cur].code, na = S[c.cur].ticks;
    const ta = Math.min(c.t, na - 1);
    this.cmd.set(a.subarray(this.zDim * ta, this.zDim * ta + this.zDim), 0);
    if (c.nxt == null && c.queue.length) { c.nxt = c.queue.shift(); c.tn = 0; c.k = 0; c.history.push(c.nxt); c.pos = c.history.length - 1; }
    if (c.nxt == null && c.t >= na - this.overlap) {
      // end of the clip: loop it, or, when the visitor asked for it, cycle through the sequence so far
      if (this.loopSequence && c.history.length > 1) { c.pos = (c.pos + 1) % c.history.length; c.nxt = c.history[c.pos]; }
      else c.nxt = c.cur;
      c.tn = 0; c.k = 0;
    }
    if (c.nxt != null) {
      const b = T[c.nxt].code, nb = S[c.nxt].ticks;
      const tb = Math.min(c.tn, nb - 1);
      const alpha = (c.k + 1) / this.overlap;
      for (let i = 0; i < this.zDim; i++) this.cmd[i] = (1 - alpha) * this.cmd[i] + alpha * b[this.zDim * tb + i];
      c.tn += 1; c.k += 1;
      if (c.k >= this.overlap) { c.cur = c.nxt; c.t = c.tn; c.nxt = null; c.tn = 0; c.k = 0; return; }
    }
    c.t += 1;
  }

  get chainLabel() {
    if (this.mode !== 'chain') return '';
    const c = this.chain, S = this.skillsSpec.skills;
    return c.nxt != null && c.nxt !== c.cur ? `${S[c.cur].label} → ${S[c.nxt].label} (${c.k}/${this.overlap})` : S[c.cur].label;
  }

  restart() {
    this.restartCount++;
    this.resetCommandTransform?.();
    if (this.mode === 'chain') {
      const c = this.chain;
      c.t = 0; c.nxt = null; c.tn = 0; c.k = 0; c.queue = []; c.pos = c.history.length - 1;
      this.robot.setPose(Float32Array.from(this.skillsSpec.skills[c.cur].start_pose));
    } else if (this.mode === 'mix') {
      const m = this.mix;
      m.loops = m.names.map(() => ({ t: 0, k: 0, tn: 0, blending: false }));
      this.robot.setPose(Float32Array.from(this.skillsSpec.skills[m.names[0]].start_pose));
    } else {
      this.robot.setPose(Float32Array.from(this.baseSpec.start_pose));
    }
    this.tracker.reset();
    for (const k of KNOB_ORDER) this.knobValue[k] = 0;
    this.ls = { t: 0, k: 0, tn: 0, blending: false };
    this.tick = 0;
    this.fell = false;
    this.restartAt = null;
    this.lastPush = null;
    this.trace = [];
  }

  /** The amplitude a knob is heading to: the slider if the visitor moved it, else the row's sweep. */
  targetKnob(k) {
    if (this.mode !== 'knobs') return GAME_MODE ? (this.manual[k] ?? 0) : 0;
    if (this.manual[k] != null) return this.manual[k];
    if (!this.sweep) return 0;
    return scheduleValue(this.row.schedule[k], this.schedTick);
  }

  /** Advance one 50 Hz control tick. */
  async step() {
    const t = this.tick;
    if (this.mode === 'knobs' && !this.loop && this.ls.t >= this.ticks) { this.restart(); return; }
    // amplitudes move toward their targets at the ramp rate, so a slider jump is a 0.5 s ramp
    for (const k of KNOB_ORDER) {
      const target = this.targetKnob(k);
      const cur = this.knobValue[k];
      const d = Math.max(-this.rateLimit, Math.min(this.rateLimit, target - cur));
      this.knobValue[k] = Math.abs(target - cur) <= this.rateLimit ? target : cur + d;
    }
    // Game mode installs commandSource (game-compose.js): one live mixture that CHAIN/MIX/STEER all edit.
    if (this.commandSource) this.commandSource(this.cmd);
    else if (this.mode === 'chain') this.chainCode(); else if (this.mode === 'mix') this.mixCode(); else this.baseCode();
    this.commandTransform?.(this.cmd);
    for (const k of KNOB_ORDER) {
      const a = this.knobValue[k];
      if (a === 0) continue;
      const u = this.knobs[k];
      for (let i = 0; i < this.zDim; i++) this.cmd[i] += a * u[i];
    }
    const s = this.robot.readState();
    if (this.trace.length < 400) this.trace.push(Float32Array.from(s.jointPos));
    const q = await this.tracker.step(s, this.cmd);
    if (!this.fell) this.robot.writeCommand(q);
    // upright cosine = pelvis z axis · world z = -gravity_z in the base frame
    if (this.robot.baseHeight < FALL_HEIGHT || -s.gravity[2] < FALL_UPRIGHT) this.fell = true;
    if (this.fell && this.restartAt == null) this.restartAt = t + RESTART_AFTER_FALL_TICKS;
    this.tick = t + 1;
    if (this.autoRestart && this.restartAt != null && this.tick >= this.restartAt) {
      if (this.mode === 'chain') this.setChain(this.skillsSpec.default_skill); else this.restart();
    }
  }

  /** A shove on the pelvis: from the left means the robot is pushed toward its right, and so on. */
  push(from, mag) {
    if (this.fell) return;
    const d = { back: [1, 0], front: [-1, 0], left: [0, -1], right: [0, 1] }[from];
    if (d) { this.robot.push(d[0], d[1], mag); this.lastPush = { from, at: this.tick }; }
  }
}

// ---------------------------------------------------------------- renderer
class RobotView {
  /**
   * The G1's visual mesh geoms with their MJCF colours (white shells, dark
   * joints), as clear-coated plastic. One material per distinct colour.
   */
  constructor(mujoco, model, scene, palette) {
    this.model = model;
    this.group = new THREE.Group();
    this.meshes = [];
    this.materials = new Map();
    const MESH = mujoco.mjtGeom.mjGEOM_MESH.value;
    const type = model.geom_type, group = model.geom_group, dataid = model.geom_dataid, rgba = model.geom_rgba;
    const vertadr = model.mesh_vertadr, vertnum = model.mesh_vertnum, faceadr = model.mesh_faceadr, facenum = model.mesh_facenum;
    const vert = model.mesh_vert, face = model.mesh_face;
    for (let g = 0; g < model.ngeom; g++) {
      if (type[g] !== MESH || group[g] !== 1) continue;
      const key = `${rgba[4 * g].toFixed(2)},${rgba[4 * g + 1].toFixed(2)},${rgba[4 * g + 2].toFixed(2)}`;
      let material = this.materials.get(key);
      if (!material) {
        const shade = rgba[4 * g]; // 0.7 = white shell, 0.2 = dark joint in the vendor MJCF
        material = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(rgba[4 * g], rgba[4 * g + 1], rgba[4 * g + 2]),
          roughness: shade > 0.5 ? 0.42 : 0.55,
          metalness: shade > 0.5 ? 0.02 : 0.15,
          clearcoat: shade > 0.5 ? 0.35 : 0.1,
          clearcoatRoughness: 0.35,
          envMapIntensity: 1.0,
        });
        material.userData.shade = shade;
        this.materials.set(key, material);
      }
      const m = dataid[g];
      const va = vertadr[m], vn = vertnum[m], fa = faceadr[m], fn = facenum[m];
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(vert.subarray(3 * va, 3 * (va + vn))), 3));
      geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(face.subarray(3 * fa, 3 * (fa + fn))), 1));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.geom = g;
      this.group.add(mesh);
      this.meshes.push(mesh);
    }
    scene.add(this.group);
    this._m = new THREE.Matrix4();
    this.setPalette(palette);
  }

  setPalette(p) {
    for (const material of this.materials.values()) {
      const shade = material.userData.shade;
      // lift the shells a little so the robot reads as white plastic on both backdrops
      const c = shade > 0.5 ? p.shell : p.joint;
      material.color.set(c);
      material.envMapIntensity = p.envIntensity;
      material.needsUpdate = true;
    }
  }

  update(geomXpos, geomXmat) {
    const M = this._m;
    for (const mesh of this.meshes) {
      const g = mesh.userData.geom;
      const p = 3 * g, r = 9 * g;
      M.set(
        geomXmat[r], geomXmat[r + 1], geomXmat[r + 2], geomXpos[p],
        geomXmat[r + 3], geomXmat[r + 4], geomXmat[r + 5], geomXpos[p + 1],
        geomXmat[r + 6], geomXmat[r + 7], geomXmat[r + 8], geomXpos[p + 2],
        0, 0, 0, 1,
      );
      mesh.matrix.copy(M);
      mesh.matrixWorldNeedsUpdate = true;
    }
  }
}

class Viewer {
  constructor(canvas, mujoco, model, palette) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0); // the backdrop is a CSS gradient behind the canvas
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    // image-based lighting from a neutral room, so the plastic picks up soft highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(30, 16 / 10, 0.05, 80);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(2.55, -2.3, 1.3);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 10;
    this.controls.enablePan = false;
    this.controls.target.set(0, 0, 0.85);
    this.follow = new THREE.Vector3(0, 0, 0.85);

    // key light with filtered shadows, a cool fill from the opposite side, a faint rim
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(2.5, -3.0, 5.0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 0.5; key.shadow.camera.far = 20;
    key.shadow.camera.left = -3.5; key.shadow.camera.right = 3.5; key.shadow.camera.top = 3.5; key.shadow.camera.bottom = -3.5;
    key.shadow.radius = 3;
    key.shadow.bias = -0.00015;
    key.shadow.normalBias = 0.02;
    this.key = key;
    this.scene.add(key);
    this.scene.add(key.target);
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.5);
    fill.position.set(-3.0, 2.0, 2.0);
    this.fill = fill;
    this.scene.add(fill);
    this.scene.add(fill.target);
    const rim = new THREE.DirectionalLight(0xffffff, 0.6);
    rim.position.set(-1.5, -3.5, 3.0);
    this.rim = rim;
    this.scene.add(rim);
    this.scene.add(rim.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x9aa39e, 0.35);
    this.scene.add(this.hemi);

    // a floor that only shows shadows, so it dissolves into the gradient backdrop
    this.floorMat = new THREE.ShadowMaterial({ color: 0x000000, opacity: palette.shadowOpacity, transparent: true });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), this.floorMat);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // a soft contact disc under the pelvis, for grounding when the key shadow falls away
    const disc = document.createElement('canvas');
    disc.width = disc.height = 256;
    const ctx = disc.getContext('2d');
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(0.55, 'rgba(0,0,0,0.18)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 256, 256);
    this.contactMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(disc), transparent: true, depthWrite: false, opacity: palette.contactOpacity });
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), this.contactMat);
    this.contact.position.z = 0.003;
    this.contact.renderOrder = 1;
    this.scene.add(this.contact);

    this.robot = new RobotView(mujoco, model, this.scene, palette);
    this.setPalette(palette);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement);
    this.resize();
  }

  setPalette(p) {
    this.floorMat.opacity = p.shadowOpacity;
    this.contactMat.opacity = p.contactOpacity;
    this.key.intensity = p.keyIntensity;
    this.hemi.intensity = p.hemiIntensity;
    this.renderer.toneMappingExposure = p.exposure;
    this.robot.setPalette(p);
  }

  resize() {
    const el = this.canvas.parentElement;
    const w = el.clientWidth, h = el.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(sim, dtOverride) {
    this.robot.update(sim.robot.geomXpos, sim.robot.geomXmat);
    const p = sim.robot.pelvis, xpos = sim.robot.xpos;
    this.follow.set(xpos[3 * p], xpos[3 * p + 1], 0.85);
    // frame-rate independent follow (time constant 0.16 s); snap on a teleport such as a restart
    const now = performance.now(), dt = dtOverride ?? Math.min((now - (this.lastRender ?? now)) / 1000, 0.25);
    this.lastRender = now;
    const delta = this.follow.clone().sub(this.controls.target);
    const k = delta.length() > 1.5 ? 1 : 1 - Math.exp(-dt / 0.16);
    this.controls.target.add(delta.multiplyScalar(k));
    this.camera.position.add(delta);
    const t = this.controls.target;
    this.key.position.set(t.x + 2.5, t.y - 3.0, 5.0); this.key.target.position.set(t.x, t.y, 0);
    this.fill.position.set(t.x - 3.0, t.y + 2.0, 2.0); this.fill.target.position.set(t.x, t.y, 0.8);
    this.rim.position.set(t.x - 1.5, t.y - 3.5, 3.0); this.rim.target.position.set(t.x, t.y, 0.8);
    this.contact.position.set(xpos[3 * p], xpos[3 * p + 1], 0.003);
    this.controls.update();
    this.beforeRender?.(sim, dt);
    this.renderer.render(this.scene, this.camera);
    this.afterRender?.(sim, dt); // game mode: picture-in-picture source replays
  }
}

// ---------------------------------------------------------------- theme
function readPalette() {
  const dark = document.documentElement.dataset.theme === 'dark'
    || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  return dark
    ? { shell: '#d6dadd', joint: '#262b2f', envIntensity: 0.55, keyIntensity: 1.9, hemiIntensity: 0.25, exposure: 0.95, shadowOpacity: 0.55, contactOpacity: 0.7 }
    : { shell: '#e3e6e9', joint: '#2f343a', envIntensity: 0.75, keyIntensity: 2.1, hemiIntensity: 0.3, exposure: 0.98, shadowOpacity: 0.3, contactOpacity: 0.5 };
}

function syncThemeFromParent() {
  try {
    if (window.parent === window) return;
    const apply = () => {
      const t = window.parent.document.documentElement.dataset.theme;
      if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    };
    apply();
    new MutationObserver(apply).observe(window.parent.document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (e) { /* cross-origin parent: keep our own theme */ }
}

// ---------------------------------------------------------------- app
async function main() {
  syncThemeFromParent();
  const status = $('status'), overlay = $('overlay'), overlayText = $('overlay-text'), progress = $('progress');
  const fail = (err) => {
    console.error(err);
    overlay.classList.add('is-error');
    overlayText.textContent = `The demo could not start: ${err.message || err}`;
    status.textContent = 'error';
  };
  try {
    // ---- downloads with one progress bar
    const expected = 20.4e6 + 10.2e6 + 11e6 + 3.1e6 + 2.2e6; // policy + mujoco wasm + ort wasm + meshes + tables
    let received = 0;
    const onBytes = (n) => { received += n; progress.style.width = `${Math.min(100, 100 * received / expected).toFixed(1)}%`; };
    const text = async (u) => new TextDecoder().decode(await fetchWithProgress(u, onBytes));
    const json = async (u) => JSON.parse(await text(u));
    overlayText.textContent = 'Fetching the robot model and skill tables…';
    const [bundle, rowsSpec, knobsJson, xml] = await Promise.all([
      json(versioned('bundle.json', DATA)), json(versioned('rows.json', DATA)), json(versioned('knobs.json', DATA)),
      text(versioned('g1_29dof.xml', MODEL)),
    ]);
    const meshBytes = await Promise.all(MESH_FILES.map((f) => fetchWithProgress(versioned('meshes/' + f, MODEL), onBytes)));
    const tables = {};
    for (const [name, spec] of Object.entries(rowsSpec.bases)) {
      const code = await fetchWithProgress(versioned(spec.code, DATA), onBytes);
      tables[name] = { code: new Float32Array(code.buffer, code.byteOffset, code.byteLength / 4) };
      if (tables[name].code.length !== spec.ticks * bundle.command.z_dim) throw new Error(`table ${name} has the wrong length`);
    }
    const knobs = Object.fromEntries(Object.entries(knobsJson.knobs).map(([k, v]) => [k, Float32Array.from(v)]));
    const skillsSpec = await json(versioned('skills.json', DATA));
    const skillTables = {};
    for (const [name, spec] of Object.entries(skillsSpec.skills)) {
      const code = await fetchWithProgress(versioned(spec.code, DATA), onBytes);
      skillTables[name] = { code: new Float32Array(code.buffer, code.byteOffset, code.byteLength / 4) };
      if (skillTables[name].code.length !== spec.ticks * bundle.command.z_dim) throw new Error(`skill ${name} has the wrong length`);
    }

    overlayText.textContent = 'Fetching the tracker policy (20 MB) and the simulator…';
    // The policy may ship in parts (hosts that cap a single file's size); they concatenate back.
    const fetchPolicy = async () => {
      if (!bundle.policy.parts) return fetchWithProgress(versioned(bundle.policy.file, DATA), onBytes);
      const chunks = await Promise.all(bundle.policy.parts.map((part) => fetchWithProgress(versioned(part, DATA), onBytes)));
      const whole = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const c of chunks) { whole.set(c, at); at += c.length; }
      return whole;
    };
    const [policyBytes, mujoco, ort] = await Promise.all([
      fetchPolicy(),
      import(MUJOCO_URL).then((m) => m.default()).then((mod) => { onBytes(10.2e6); return mod; }),
      import(ORT_URL),
    ]);

    // ---- policy session (single-threaded WASM: GitHub Pages cannot send the COOP/COEP headers)
    overlayText.textContent = 'Starting the policy…';
    ort.env.wasm.wasmPaths = ORT_WASM_DIR;
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
    const session = await ort.InferenceSession.create(policyBytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    onBytes(11e6);

    // ---- model
    overlayText.textContent = 'Compiling the robot model…';
    mujoco.FS.mkdir('/work'); mujoco.FS.mkdir('/work/meshes');
    mujoco.FS.writeFile('/work/g1.xml', xml);
    MESH_FILES.forEach((f, i) => mujoco.FS.writeFile('/work/meshes/' + f, meshBytes[i]));
    const model = mujoco.MjModel.from_xml_path('/work/g1.xml');
    Plant.configureModel(mujoco, model, bundle.action);
    model.opt.timestep = bundle.rates.physics_dt;
    model.opt.integrator = mujoco.mjtIntegrator.mjINT_IMPLICITFAST.value;

    const sim = new Sim({ mujoco, model, ort, session, bundle, rowsSpec, knobs, tables, skillsSpec, skillTables });
    const viewer = new Viewer($('view'), mujoco, model, readPalette());
    new MutationObserver(() => viewer.setPalette(readPalette())).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => viewer.setPalette(readPalette()));

    // ---- UI
    const names = bundle.action.isaac_joint_names;
    const rsp = names.indexOf('right_shoulder_pitch_joint');
    const modeKnobs = $('mode-knobs'), modeMix = $('mode-mix'), modeChain = $('mode-chain');
    const rowsEl = $('rows'), blurbEl = $('row-blurb');
    const panelKnobs = $('panel-knobs'), panelMix = $('panel-mix'), panelChain = $('panel-chain');
    const paletteEl = $('palette'), historyEl = $('chain-history');
    // composition picker in two tiers: the base skill, then the compositions on that base
    const basesEl = $('bases');
    const groups = rowsSpec.groups || {};
    const baseOrder = Object.keys(groups).filter((b) => rowsSpec.rows.some((r) => r.base === b));
    const rowsOf = (base) => rowsSpec.rows.filter((r) => r.base === base);
    const pickRow = (id) => { sim.setRow(id); buildKnobs(); markRow(); };
    for (const base of baseOrder) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'seg-btn'; b.dataset.base = base; b.textContent = groups[base];
      b.setAttribute('role', 'radio');
      b.addEventListener('click', () => { if (sim.row.base !== base) pickRow(rowsOf(base)[0].id); });
      basesEl.appendChild(b);
    }
    function buildChips() {
      rowsEl.innerHTML = '';
      for (const row of rowsOf(sim.row.base)) {
        const c = document.createElement('button');
        c.type = 'button'; c.className = 'chip-btn'; c.dataset.row = row.id; c.textContent = row.short || row.title; c.title = row.blurb;
        c.setAttribute('role', 'radio');
        c.addEventListener('click', () => { if (sim.row.id !== row.id) pickRow(row.id); });
        rowsEl.appendChild(c);
      }
    }
    const markRow = () => {
      if (!rowsEl.querySelector(`[data-row="${sim.row.id}"]`)) buildChips();
      for (const b of basesEl.children) { const on = b.dataset.base === sim.row.base; b.classList.toggle('is-active', on); b.setAttribute('aria-checked', on); }
      for (const c of rowsEl.children) { const on = c.dataset.row === sim.row.id; c.classList.toggle('is-active', on); c.setAttribute('aria-checked', on); }
      blurbEl.textContent = sim.row.blurb;
    };
    const primaryEl = $('knobs-primary'), moreEl = $('knobs-more');
    const knobUi = {};
    const sweepChk = $('sweep');
    function knobRow(k, big) {
      const lim = sim.limits[k] ?? 1.8;
      const wrap = document.createElement('div');
      wrap.className = 'knob' + (big ? ' knob-primary' : '');
      const [title, hint] = KNOB_LABELS[k];
      wrap.innerHTML = `<div class="knob-head"><span class="knob-title">${title}</span><span class="knob-hint">${hint}</span><span class="knob-value">0.00</span></div>`
        + `<div class="knob-track"><span class="knob-min">−${lim}</span><input type="range" min="${-lim}" max="${lim}" step="0.05" value="0" aria-label="${title} amplitude"><span class="knob-max">+${lim}</span></div>`;
      const input = wrap.querySelector('input'), value = wrap.querySelector('.knob-value');
      const take = () => { sim.manual[k] = parseFloat(input.value); wrap.classList.add('is-manual'); };
      input.addEventListener('input', take);
      input.addEventListener('pointerdown', take);
      knobUi[k] = { wrap, input, value };
      return wrap;
    }
    function buildKnobs() {
      primaryEl.innerHTML = ''; moreEl.innerHTML = '';
      for (const k of KNOB_ORDER) delete knobUi[k];
      for (const k of sim.primary) primaryEl.appendChild(knobRow(k, true));
      for (const k of KNOB_ORDER) if (!sim.primary.includes(k)) moreEl.appendChild(knobRow(k, false));
      sweepChk.checked = true;
    }
    const resumeSweep = () => {
      sim.sweep = true;
      for (const k of KNOB_ORDER) { sim.manual[k] = null; knobUi[k]?.wrap.classList.remove('is-manual'); }
    };
    sweepChk.addEventListener('change', () => { if (sweepChk.checked) resumeSweep(); else sim.sweep = false; });

    // chain palette
    for (const key of skillsSpec.order) {
      const sk = skillsSpec.skills[key];
      const b = document.createElement('button');
      b.className = 'skill-btn'; b.dataset.skill = key; b.title = sk.blurb; b.type = 'button';
      b.innerHTML = `<span class="skill-name">${sk.label}</span><span class="skill-len">${(sk.ticks / bundle.rates.control_hz).toFixed(1)} s</span>`;
      b.addEventListener('click', () => { sim.enqueue(key); renderHistory(); });
      paletteEl.appendChild(b);
    }
    // switch overlap as a slider (2 ticks is a hard cut, 60 ticks a slow cross-fade) and a loop toggle
    const overlapIn = $('overlap-range'), overlapOut = $('overlap-value');
    overlapIn.value = skillsSpec.default_overlap;
    const showOverlap = () => { overlapOut.textContent = `${overlapIn.value} ticks (${(overlapIn.value / bundle.rates.control_hz).toFixed(2)} s)`; };
    overlapIn.addEventListener('input', () => { sim.overlap = parseInt(overlapIn.value, 10); showOverlap(); });
    showOverlap();
    $('loop-seq').addEventListener('change', (e) => { sim.loopSequence = e.target.checked; });
    $('cut-now').addEventListener('click', () => { overlapIn.value = 2; sim.overlap = 2; showOverlap(); });
    $('chain-clear').addEventListener('click', () => { const cur = sim.chain.cur; sim.setChain(cur); renderHistory(); });

    // ---- mix panel: up to three skills on a triangle pad, or two on a slider
    const mixSel = [$('mix-a'), $('mix-b'), $('mix-c')], pad = $('mix-pad'), padCtx = pad.getContext('2d'), mixOut = $('mix-weights'), mixSlider = $('mix-slider'), mixSliderWrap = $('mix-slider-wrap'), presetsEl = $('mix-presets');
    for (const [i, sel] of mixSel.entries()) {
      if (i === 2) { const o = document.createElement('option'); o.value = ''; o.textContent = '(none: two-way slider)'; sel.appendChild(o); }
      for (const key of skillsSpec.order) { const o = document.createElement('option'); o.value = key; o.textContent = skillsSpec.skills[key].label; sel.appendChild(o); }
      sel.addEventListener('change', () => applyMix());
    }
    const corners = () => { const W = pad.width, H = pad.height, m = 22; return [[W / 2, m], [m + 10, H - m], [W - m - 10, H - m]]; };
    function bary(px, py) {
      const [[ax, ay], [bx, by], [cx, cy]] = corners();
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      let wa = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / det, wb = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / det, wc = 1 - wa - wb;
      wa = Math.max(0, wa); wb = Math.max(0, wb); wc = Math.max(0, wc); const s = wa + wb + wc || 1;
      return [wa / s, wb / s, wc / s];
    }
    function drawPad() {
      if (sim.mode !== 'mix' || pad.hidden) return;
      const W = pad.width, H = pad.height, cs = corners();
      const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
      padCtx.clearRect(0, 0, W, H);
      padCtx.beginPath(); padCtx.moveTo(...cs[0]); padCtx.lineTo(...cs[1]); padCtx.lineTo(...cs[2]); padCtx.closePath();
      padCtx.fillStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)'; padCtx.fill();
      padCtx.strokeStyle = dark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)'; padCtx.lineWidth = 1; padCtx.stroke();
      const w = sim.mix.w;
      const px = w[0] * cs[0][0] + w[1] * cs[1][0] + (w[2] || 0) * cs[2][0], py = w[0] * cs[0][1] + w[1] * cs[1][1] + (w[2] || 0) * cs[2][1];
      padCtx.beginPath(); padCtx.arc(px, py, 8, 0, 2 * Math.PI); padCtx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2f6fd6'; padCtx.fill();
      padCtx.fillStyle = dark ? '#ddd' : '#111'; padCtx.font = '12px ui-monospace, Menlo, monospace';
      const labels = mixSel.map((s) => (s.value && skillsSpec.skills[s.value]) ? skillsSpec.skills[s.value].label : '');
      padCtx.textAlign = 'center'; padCtx.fillText(labels[0], cs[0][0], cs[0][1] - 8);
      padCtx.textAlign = 'left'; padCtx.fillText(labels[1], cs[1][0] - 14, cs[1][1] + 16);
      padCtx.textAlign = 'right'; padCtx.fillText(labels[2], cs[2][0] + 14, cs[2][1] + 16);
    }
    function showWeights() {
      if (sim.mode !== 'mix') return;
      mixOut.textContent = sim.mix.names.map((n, i) => `${(100 * sim.mix.w[i]).toFixed(0)} % ${skillsSpec.skills[n].label}`).join('  ·  ');
      drawPad();
    }
    function applyMix(weights) {
      const names = mixSel.map((s) => s.value || null);
      const three = !!names[2];
      pad.hidden = !three; mixSliderWrap.hidden = three;
      sim.setMix(names, weights);
      if (!three && !weights) sim.setMixWeights([1 - mixSlider.value / 100, mixSlider.value / 100]);
      showWeights();
    }
    mixSlider.addEventListener('input', () => { sim.setMixWeights([1 - mixSlider.value / 100, mixSlider.value / 100]); showWeights(); });
    const padDrag = (e) => {
      const r = pad.getBoundingClientRect();
      const px = (e.clientX - r.left) * pad.width / r.width, py = (e.clientY - r.top) * pad.height / r.height;
      sim.setMixWeights(bary(px, py)); showWeights();
    };
    pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); padDrag(e); });
    pad.addEventListener('pointermove', (e) => { if (e.buttons & 1) padDrag(e); });
    for (const preset of (rowsSpec.mix?.presets || [])) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip is-button';
      b.textContent = preset.filter(Boolean).map((k) => skillsSpec.skills[k].label).join(' + ');
      b.addEventListener('click', () => { mixSel.forEach((s, i) => { s.value = preset[i] || ''; }); mixSlider.value = 50; applyMix(); });
      presetsEl.appendChild(b);
    }
    const mixDefault = rowsSpec.mix?.default || ['walk', 'jog', 'turn'];
    mixSel.forEach((s, i) => { s.value = mixDefault[i] || ''; });

    // ---- push
    const pushMag = $('push-mag'), pushOut = $('push-value');
    const pushSpec = rowsSpec.push || { min: 0.3, max: 2.0, default: 1.0 };
    pushMag.min = pushSpec.min; pushMag.max = pushSpec.max; pushMag.step = 0.1; pushMag.value = pushSpec.default;
    const showPush = () => { pushOut.textContent = `${parseFloat(pushMag.value).toFixed(1)} m/s`; };
    pushMag.addEventListener('input', showPush); showPush();
    for (const b of document.querySelectorAll('.push-btn')) b.addEventListener('click', () => sim.push(b.dataset.from, parseFloat(pushMag.value)));

    // ---- phrases: a few words steer the knobs, pick a composition, or queue a skill
    const phraseIn = $('phrase'), phraseOut = $('phrase-out');
    function sayPhrase(text) {
      const q = text.trim().toLowerCase();
      if (!q) return;
      const P = rowsSpec.phrases || { knobs: {}, rows: {} };
      const hit = (keys) => keys.split('|').some((k) => q.includes(k));
      if (sim.mode === 'chain') {
        const key = skillsSpec.order.find((k) => q.includes(skillsSpec.skills[k].label.toLowerCase()) || q.includes(k));
        if (key) { sim.enqueue(key); renderHistory(); phraseOut.textContent = `queued ${skillsSpec.skills[key].label}`; return; }
      }
      if (sim.mode !== 'knobs') setMode('knobs');
      for (const [keys, rowId] of Object.entries(P.rows)) {
        if (hit(keys) && sim.row.id !== rowId && rowsSpec.rows.some((r) => r.id === rowId)) { sim.setRow(rowId); buildKnobs(); markRow(); break; }
      }
      const set = [];
      for (const [keys, knobs] of Object.entries(P.knobs)) {
        if (!hit(keys)) continue;
        if (Object.keys(knobs).length === 0) { resumeSweep(); sweepChk.checked = true; set.push('back to the schedule'); continue; }
        for (const [k, v] of Object.entries(knobs)) {
          const lim = sim.limits[k] ?? 1.8, val = Math.max(-lim, Math.min(lim, v));
          sim.manual[k] = val; sim.sweep = false; sweepChk.checked = false;
          if (knobUi[k]) { knobUi[k].input.value = val; knobUi[k].wrap.classList.add('is-manual'); }
          set.push(`${KNOB_LABELS[k][0]} ${val >= 0 ? '+' : ''}${val}`);
        }
      }
      phraseOut.textContent = set.length ? set.join(', ') : `no direction for “${text.trim()}”`;
    }
    $('phrase-go').addEventListener('click', () => sayPhrase(phraseIn.value));
    phraseIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') sayPhrase(phraseIn.value); });
    for (const b of document.querySelectorAll('.phrase-eg')) b.addEventListener('click', () => { phraseIn.value = b.textContent; sayPhrase(b.textContent); });
    function renderHistory() {
      if (sim.mode !== 'chain') return;
      const c = sim.chain, S = skillsSpec.skills;
      const past = c.history.slice(-8);
      const chips = past.map((k, i) => `<span class="chip${i === past.length - 1 && c.nxt == null ? ' is-current' : ''}${i === past.length - 1 && c.nxt != null && c.nxt !== c.cur ? ' is-incoming' : ''}">${S[k].label}</span>`)
        .concat(c.queue.map((k) => `<span class="chip is-queued">${S[k].label}</span>`));
      historyEl.innerHTML = chips.join('<span class="chip-arrow">→</span>');
      paletteEl.querySelectorAll('.skill-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.skill === c.cur));
    }
    function setMode(mode) {
      const chain = mode === 'chain', mix = mode === 'mix', knobs = !chain && !mix;
      modeKnobs.classList.toggle('is-active', knobs); modeMix.classList.toggle('is-active', mix); modeChain.classList.toggle('is-active', chain);
      panelKnobs.hidden = !knobs; panelMix.hidden = !mix; panelChain.hidden = !chain;
      for (const [b, on] of [[modeKnobs, knobs], [modeMix, mix], [modeChain, chain]]) b.setAttribute('aria-selected', on);
      document.querySelector('.panel-body').scrollTop = 0;
      if (chain) { sim.loopSequence = $('loop-seq').checked; sim.setChain(skillsSpec.default_skill); renderHistory(); }
      else if (mix) applyMix();
      else { sim.setRow(sim.row.id); buildKnobs(); markRow(); }
    }
    modeKnobs.addEventListener('click', () => setMode('knobs'));
    modeMix.addEventListener('click', () => setMode('mix'));
    modeChain.addEventListener('click', () => setMode('chain'));
    buildKnobs(); markRow(); setMode('knobs');
    const playBtn = $('play'), resetBtn = $('reset'), slowChk = $('slow');
    let playing = !CAPTURE_MODE;
    playBtn.disabled = false; resetBtn.disabled = false;
    playBtn.addEventListener('click', () => { playing = !playing; playBtn.textContent = playing ? 'Pause' : 'Play'; });
    resetBtn.addEventListener('click', () => { if (sim.mode === 'chain') { sim.setChain(skillsSpec.default_skill); renderHistory(); } else sim.restart(); });
    new MutationObserver(() => drawPad()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    overlay.classList.add('is-hidden');
    status.textContent = 'ready';

    // The embedding page reports whether the iframe is on screen; off screen we stop stepping.
    let visible = true;
    window.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'spectral-demo-visibility') visible = !!e.data.visible;
    });

    // ---- loop: real-time pacing at 50 Hz, at most two ticks per animation frame
    const hud = $('hud');
    const tickDt = 1000 / bundle.rates.control_hz;
    let last = performance.now(), acc = 0, stepping = false, fps = 0, frames = 0, fpsAt = last, tickMs = 0;
    async function frame(now) {
      const speed = slowChk.checked ? 0.5 : 1;
      acc += Math.min(100, now - last) * speed; last = now;
      if (playing && visible && !stepping) {
        stepping = true;
        let n = 0;
        while (playing && acc >= tickDt && n < 2) {
          const t0 = performance.now();
          api.beforeStep?.(sim);
          await sim.step();
          api.afterStep?.(sim);
          if (GAME_MODE && sim.fell) playing = false;
          tickMs = 0.9 * tickMs + 0.1 * (performance.now() - t0);
          acc -= tickDt; n++;
        }
        if (acc > 2 * tickDt) acc = 0; // fell behind: drop time instead of spiralling
        stepping = false;
      } else if (!playing || !visible) { acc = 0; }
      renderFrame();
      requestAnimationFrame(frame);
    }
    function renderFrame(dtOverride) {
      const now = performance.now();
      viewer.render(sim, dtOverride);
      frames++;
      if (now - fpsAt > 500) { fps = frames * 1000 / (now - fpsAt); frames = 0; fpsAt = now; }
      for (const k of KNOB_ORDER) {
        const ui = knobUi[k];
        if (!ui) continue;
        const v = sim.knobValue[k];
        ui.value.textContent = (v >= 0 ? '+' : '') + v.toFixed(2);
        if (sim.manual[k] == null) ui.input.value = v.toFixed(2);
      }
      if (sim.mode === 'chain' && frames % 6 === 0) renderHistory();
      const sp = sim.robot.state.jointPos[rsp] * 180 / Math.PI;
      hud.innerHTML = `<span>time</span><b>${(sim.tick / bundle.rates.control_hz).toFixed(1)} s</b>`
        + (sim.mode === 'chain' ? `<span>skill</span><b>${sim.chainLabel}</b>` : sim.mode === 'mix' ? `<span>mix</span><b>${sim.mix.w.map((w) => `${(100 * w).toFixed(0)}%`).join(' / ')}</b>` : `<span>r. shoulder pitch</span><b>${sp.toFixed(0)}°</b>`)
        + (sim.lastPush && sim.tick - sim.lastPush.at < 50 ? `<span>push</span><b>from the ${sim.lastPush.from}</b>` : '')
        + `<span>pelvis</span><b>${sim.fell ? 'fell, restarting' : sim.robot.baseHeight.toFixed(2) + ' m'}</b>`
        + `<span>tick</span><b>${tickMs.toFixed(1)} ms · ${fps.toFixed(0)} fps</b>`;
      status.textContent = !playing ? 'paused' : sim.mode === 'chain' ? `chaining: ${sim.chainLabel}` : sim.mode === 'mix' ? 'mixing skills' : (sim.sweep && !sim.primary.some((k) => sim.manual[k] != null) ? 'sweeping the row’s schedule' : 'your slider setting');
      api.onRender?.(sim);
    }
    const api = window.spectralDemo = {
      sim, viewer, bundle, skillsSpec, rowsSpec, setMode, sayPhrase, applyMix,
      get trace() { return sim.trace; },
      get playing() { return playing; },
      async pause() {
        playing = false;
        while (stepping) await new Promise((resolve) => setTimeout(resolve, 0));
        acc = 0;
      },
      play() {
        if (CAPTURE_MODE) throw new Error('Capture mode advances by simulation ticks.');
        if (sim.fell) throw new Error('Reset explicitly before continuing after a fall.');
        playing = true; last = performance.now(); acc = 0;
      },
      render: renderFrame,
      async advance(ticks) {
        if (playing || stepping) throw new Error('Pause before advancing; only one tick loop may run.');
        if (!Number.isInteger(ticks) || ticks < 0 || ticks > 5000) throw new Error('Invalid tick count.');
        stepping = true;
        try {
          for (let i = 0; i < ticks; i++) {
            if (sim.fell) throw new Error(`Fall retained at tick ${sim.tick}; reset explicitly.`);
            api.beforeStep?.(sim);
            await sim.step();
            api.afterStep?.(sim);
          }
        } finally {
          stepping = false;
          renderFrame(ticks / bundle.rates.control_hz);
        }
      },
    };
    if (GAME_MODE) {
      // game.js loads game-compose.js (the unified command) itself; game-motions.js is superseded.
      const game = await import(versioned('./game.js', import.meta.url));
      await game.mountGame(api);
    }
    renderFrame(0);
    if (!CAPTURE_MODE) requestAnimationFrame(frame);
  } catch (err) {
    fail(err);
  }
}

main();
