/** Motion buttons compose commands before the unchanged browser tracker runs. */
export async function loadGameMotions(sim) {
  const version = new URL(import.meta.url).search;
  const url = (name) => { const u = new URL(`./data/${name}`, import.meta.url); u.search = version; return u; };
  async function fetchChecked(name) {
    const response = await fetch(url(name));
    if (!response.ok) throw new Error(`Motion asset ${name}: HTTP ${response.status}`);
    return response;
  }
  const manifest = await (await fetchChecked('game-motions.json')).json();
  if (manifest.z_dim !== sim.zDim || manifest.control_hz !== sim.bundle.rates.control_hz) throw new Error('Motion interface mismatch');
  const entries = await Promise.all(Object.entries(manifest.motions).map(async ([id, spec]) => {
    const code = new Float32Array(await (await fetchChecked(spec.code)).arrayBuffer());
    if (code.length !== spec.ticks * sim.zDim || !code.every(Number.isFinite)) throw new Error(`Invalid motion stream: ${id}`);
    if (!['layer', 'mix', 'base', 'oneshot'].includes(spec.kind)
      || !Number.isInteger(spec.fade_ticks) || spec.fade_ticks < 1
      || !Number.isFinite(spec.default_strength) || spec.default_strength <= 0
      || (spec.kind !== 'layer' && spec.default_strength > 1)
      || typeof spec.loop !== 'boolean') throw new Error(`Invalid motion metadata: ${id}`);
    return {id, ...spec, strength: spec.default_strength, code, out: new Float32Array(sim.zDim)};
  }));
  const byId = Object.fromEntries(entries.map((m) => [m.id, m]));
  const blankCursor = () => ({t: 0, k: 0, tn: 0, blending: false});
  let oneshot = null;
  function reset() {
    oneshot = null;
    for (const m of entries) { m.target = 0; m.applied = 0; m.cursor = blankCursor(); }
  }
  reset();
  function get(id) { if (!byId[id]) throw new Error(`Unknown motion: ${id}`); return byId[id]; }
  function toggle(id, on) {
    const m = get(id);
    if (m.kind === 'oneshot') return activate(id);
    const enabled = on ?? m.target === 0;
    if (enabled) {
      for (const other of entries) {
        if (other !== m && ((m.kind === 'base' && other.kind === 'base') || (m.exclusive_group && other.exclusive_group === m.exclusive_group))) other.target = 0;
      }
      if (m.applied === 0) m.cursor = blankCursor();
    }
    m.target = enabled ? m.strength : 0;
  }
  function activate(id) {
    const m = get(id);
    if (m.kind !== 'oneshot') return toggle(id, true);
    if (oneshot) return;
    m.cursor = blankCursor(); m.target = m.strength; oneshot = id;
  }
  function transform(cmd) {
    for (const m of entries) {
      if (m.kind === 'oneshot' && m.cursor.t >= m.ticks) m.target = 0;
      const step = m.strength / m.fade_ticks;
      m.applied += Math.max(-step, Math.min(step, m.target - m.applied));
      if (m.applied < 1e-7 && m.target === 0) m.applied = 0;
      if (m.applied > 0) sim.loopCode(m.code, m.ticks, m.cursor, m.out, m.loop);
      if (oneshot === m.id && m.applied === 0 && m.target === 0) oneshot = null;
    }
    const bases = entries.filter((m) => m.kind === 'base' && m.applied > 0);
    const weight = bases.reduce((sum, m) => sum + m.applied, 0);
    for (let i = 0; i < sim.zDim; i++) {
      let value = cmd[i] * (1 - Math.min(1, weight));
      for (const m of bases) value += m.out[i] * m.applied / Math.max(1, weight);
      cmd[i] = value;
    }
    for (const m of entries.filter((m) => m.kind === 'mix' && m.applied > 0)) {
      for (let i = 0; i < sim.zDim; i++) cmd[i] = (1 - m.applied) * cmd[i] + m.applied * m.out[i];
    }
    for (const m of entries.filter((m) => m.kind === 'layer' && m.applied > 0)) {
      for (let i = 0; i < sim.zDim; i++) cmd[i] += m.applied * m.out[i];
    }
    if (oneshot) {
      const m = byId[oneshot];
      for (let i = 0; i < sim.zDim; i++) cmd[i] = (1 - m.applied) * cmd[i] + m.applied * m.out[i];
    }
  }
  function state() {
    const bow = oneshot ? byId[oneshot].applied : 0;
    const base = entries.find((m) => m.kind === 'base' && m.target > 0);
    return {baseLabel: base?.label ?? null, oneshot, motions: entries.map((m) => {
      const applied = m.applied * (m.kind === 'oneshot' ? 1 : 1 - bow);
      return {id: m.id, label: m.label, kind: m.kind, strength: m.strength, target: m.target, applied, active: applied > 1e-7};
    })};
  }
  sim.commandTransform = transform;
  sim.resetCommandTransform = reset;
  return {available: entries.map(({code, out, cursor, ...m}) => m), toggle, activate, reset, state};
}
