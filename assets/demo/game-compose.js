/**
 * One live command for the game mode (?game=1): CHAIN, MIX and STEER all edit
 * the same 64-d skill code every control tick, and none of them resets the robot.
 *
 *   base    = normalized weighted mixture over skill streams that keep looping on
 *             their own clocks (the 15 website skills plus the cached game bases);
 *             CHAIN  = crossfade the weight vector to one skill over `fade` ticks
 *                      (the website's 30-tick switch overlap by default);
 *             MIX    = hold intermediate weights (two or three skills);
 *   + layer = additive arm-projected delta streams (boxing, airplane, wave), eased;
 *   + oneshot = a whole-body clip played once (bow), convex, returning to the base;
 *   + steer = the spectral directions in knobs.json (turn, speed, arms_out, ...),
 *             eased with a smoothstep ramp; the simulation adds a_k u_k after this.
 *
 * The tracker, observation assembly, physics and fall handling are unchanged.
 * Codex's game-motions.js semantics are a special case of this engine: confident
 * and tired are base streams, crouch is the website crouch skill in the mixture.
 */
export async function loadGameCompose(sim) {
  const version = new URL(import.meta.url).search;
  const url = (name) => { const u = new URL(`./data/${name}`, import.meta.url); u.search = version; return u; };
  async function fetchChecked(name) {
    const response = await fetch(url(name));
    if (!response.ok) throw new Error(`Game asset ${name}: HTTP ${response.status}`);
    return response;
  }
  const z = sim.zDim, hz = sim.bundle.rates.control_hz;
  const manifest = await (await fetchChecked('game-motions.json')).json();
  if (manifest.z_dim !== z || manifest.control_hz !== hz) throw new Error('Game motion interface mismatch');
  const blank = () => ({ t: 0, k: 0, tn: 0, blending: false });
  const S = sim.skillsSpec.skills, T = sim.skillTables;
  const streams = [];
  for (const id of sim.skillsSpec.order) {
    streams.push({ id, label: S[id].label, kind: 'base', code: T[id].code, ticks: S[id].ticks, loop: true, fade: 30, strength: 1, startPose: S[id].start_pose });
  }
  for (const [id, spec] of Object.entries(manifest.motions)) {
    if (spec.kind === 'mix') continue; // the website crouch skill is already a base stream
    if (!['layer', 'base', 'oneshot'].includes(spec.kind)) throw new Error(`Invalid motion kind: ${id}`);
    const code = new Float32Array(await (await fetchChecked(spec.code)).arrayBuffer());
    if (code.length !== spec.ticks * z || !code.every(Number.isFinite)) throw new Error(`Invalid motion stream: ${id}`);
    const label = spec.label.charAt(0) + spec.label.slice(1).toLowerCase();
    streams.push({ id, label, kind: spec.kind, code, ticks: spec.ticks, loop: !!spec.loop, fade: spec.fade_ticks || 20, strength: spec.default_strength || 1, exclusive: spec.exclusive_group || null, startPose: spec.start_pose || null });
  }
  for (const m of streams) { m.out = new Float32Array(z); m.cursor = blank(); m.target = 0; m.applied = 0; m.step = 0; }
  const byId = {};
  for (const m of streams) { if (byId[m.id]) throw new Error(`Duplicate stream id: ${m.id}`); byId[m.id] = m; }
  const bases = streams.filter((m) => m.kind === 'base'), layers = streams.filter((m) => m.kind === 'layer'), shots = streams.filter((m) => m.kind === 'oneshot');
  const KNOBS = Object.keys(sim.knobs);
  const knobs = {};
  let oneshot = null, lastOp = null, startSkill = 'stand';
  const get = (id) => { if (!byId[id]) throw new Error(`Unknown stream: ${id}`); return byId[id]; };
  const smooth = (s) => s <= 0 ? 0 : s >= 1 ? 1 : s * s * (3 - 2 * s);

  /** Put every weight back to one skill; the physical reset itself is the game's job. */
  function reset(start = startSkill) {
    startSkill = start; oneshot = null; lastOp = null;
    for (const m of streams) { m.cursor = blank(); m.target = m.applied = (m.kind === 'base' && m.id === start) ? 1 : 0; m.step = 0; m.out.fill(0); }
    for (const k of KNOBS) { knobs[k] = { from: 0, to: 0, at: sim.tick, ramp: 1 }; sim.manual[k] = 0; }
    sim.rateLimit = 10; // the ramps below are the only easing; the simulation tracks them exactly
  }

  /** CHAIN: crossfade the base weights to one skill. restart=true starts that clip at its first frame. */
  function chain(to, { fade = manifest.overlap_ticks || 30, restart = true } = {}) {
    const m = get(to); if (m.kind !== 'base') throw new Error(`${to} is not a base skill`);
    fade = Math.max(1, Math.round(fade));
    for (const b of bases) { b.target = b === m ? 1 : 0; b.step = Math.max(Math.abs(b.target - b.applied), 1e-9) / fade; }
    if (restart && m.applied === 0) m.cursor = blank();
    lastOp = { type: 'chain', to, fade };
  }

  /** MIX: move the base weights to the given mixture (normalized) over `fade` ticks, all clocks running. */
  function mix(weights, { fade = 30, restart = false } = {}) {
    let sum = 0; for (const [id, w] of Object.entries(weights)) { if (get(id).kind !== 'base') throw new Error(`${id} is not a base skill`); sum += Math.max(0, w); }
    if (!(sum > 0)) throw new Error('Mixture weights must be positive');
    fade = Math.max(1, Math.round(fade));
    for (const b of bases) {
      b.target = Math.max(0, weights[b.id] || 0) / sum; b.step = Math.max(Math.abs(b.target - b.applied), 1e-9) / fade;
      if (restart && b.target > 0 && b.applied === 0) b.cursor = blank();
    }
    lastOp = { type: 'mix', weights: Object.fromEntries(bases.filter((b) => b.target > 0).map((b) => [b.id, b.target])), fade };
  }

  /** Arm layer on or off, eased over its fade; arm layers are exclusive among themselves. */
  function layer(id, on = true, { strength, fade } = {}) {
    const m = get(id); if (m.kind !== 'layer') throw new Error(`${id} is not a layer`);
    const s = strength ?? m.strength;
    if (on) for (const o of layers) if (o !== m && o.exclusive && o.exclusive === m.exclusive) { o.target = 0; o.step = o.strength / o.fade; }
    if (on && m.applied === 0) m.cursor = blank();
    m.target = on ? s : 0; m.step = Math.max(Math.abs(m.target - m.applied), 1e-9) / Math.max(1, fade ?? m.fade);
    lastOp = { type: 'layer', id, on, strength: s };
  }

  /** Whole-body one-shot: fades in, plays once, holds its last frame while fading back to the live base. */
  function shot(id, { strength } = {}) {
    const m = get(id); if (m.kind !== 'oneshot') throw new Error(`${id} is not a one-shot`);
    if (oneshot) return;
    const s = Math.min(1, strength ?? m.strength);
    m.cursor = blank(); m.target = s; m.step = s / m.fade; oneshot = id;
    lastOp = { type: 'oneshot', id, strength: s };
  }

  /** STEER: ease a spectral direction's amplitude to `value` over `ramp` ticks (smoothstep). */
  function steer(knob, value, { ramp = hz } = {}) {
    if (!(knob in sim.knobs)) throw new Error(`Unknown direction: ${knob}`);
    const cur = knobValue(knob);
    knobs[knob] = { from: cur, to: value, at: sim.tick, ramp: Math.max(1, Math.round(ramp)) };
    lastOp = { type: 'steer', knob, value, ramp };
  }
  function knobValue(k) { const q = knobs[k]; return q.from + (q.to - q.from) * smooth((sim.tick - q.at) / q.ramp); }

  /** Called before each control tick: the eased directions become the simulation's manual amplitudes. */
  function beforeStep() { for (const k of KNOBS) sim.manual[k] = knobValue(k); }

  const advance = (m) => { m.applied += Math.max(-m.step, Math.min(m.step, m.target - m.applied)); if (m.applied < 1e-7 && m.target === 0) m.applied = 0; };
  /** The base command for this tick (installed as sim.commandSource; the simulation adds the directions after). */
  function source(cmd) {
    let sum = 0;
    for (const b of bases) { advance(b); sim.loopCode(b.code, b.ticks, b.cursor, b.out, true); sum += b.applied; }
    if (sum > 0) { for (let i = 0; i < z; i++) { let v = 0; for (const b of bases) if (b.applied > 0) v += b.applied * b.out[i]; cmd[i] = v / sum; } }
    for (const m of shots) {
      if (oneshot === m.id && m.cursor.t >= m.ticks) m.target = 0;
      advance(m);
      if (m.applied > 0) { sim.loopCode(m.code, m.ticks, m.cursor, m.out, false); const a = m.applied; for (let i = 0; i < z; i++) cmd[i] = (1 - a) * cmd[i] + a * m.out[i]; }
      if (oneshot === m.id && m.applied === 0 && m.target === 0) oneshot = null;
    }
    for (const m of layers) {
      advance(m);
      if (m.applied > 0) { sim.loopCode(m.code, m.ticks, m.cursor, m.out, m.loop); const a = m.applied; for (let i = 0; i < z; i++) cmd[i] += a * m.out[i]; }
    }
  }

  /** What the live command is made of right now, for the HUD and the capture trace. */
  function state() {
    const sum = bases.reduce((s, b) => s + b.applied, 0) || 1;
    const shotWeight = oneshot ? byId[oneshot].applied : 0;
    return {
      bases: bases.filter((b) => b.applied > 0.004).map((b) => ({ id: b.id, label: b.label, w: b.applied / sum, target: b.target, t: b.cursor.t })),
      layers: layers.filter((m) => m.applied > 1e-6).map((m) => ({ id: m.id, label: m.label, a: m.applied, target: m.target })),
      oneshot: oneshot ? { id: oneshot, label: byId[oneshot].label, a: shotWeight, t: byId[oneshot].cursor.t, ticks: byId[oneshot].ticks } : null,
      knobs: Object.fromEntries(KNOBS.map((k) => [k, { value: sim.knobValue[k], target: knobs[k].to }])),
      lastOp,
    };
  }

  /** Reference qpos streams (pose36 per tick, frame-aligned with the skill tables) for the source insets. */
  const references = manifest.references?.streams || {};
  async function loadReference(id) {
    const spec = references[id]; if (!spec) return null;
    const data = new Float32Array(await (await fetchChecked(spec.file)).arrayBuffer());
    if (data.length !== spec.ticks * 36 || !data.every(Number.isFinite)) throw new Error(`Invalid reference stream: ${id}`);
    return { id, ticks: spec.ticks, data };
  }
  reset('stand');
  sim.commandSource = source;
  return {
    references, loadReference,
    streams: streams.map(({ code, out, cursor, ...m }) => m),
    bases: bases.map((b) => b.id), layers: layers.map((m) => m.id), oneshots: shots.map((m) => m.id), knobs: KNOBS,
    startPose: (id) => byId[id]?.startPose || null,
    reset, chain, mix, layer, shot, steer, beforeStep, state,
  };
}
