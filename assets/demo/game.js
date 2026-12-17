/**
 * Arcade UI for the browser policy (?game=1). One live command (game-compose.js):
 * CHAIN, MIX and STEER are three ways of editing it; switching between them never
 * resets the robot. A scripted take replays an input log tick by tick, deterministically,
 * so the capture harness can qualify the exact log and then record it frame by frame.
 * The simulation, tracker and observation path are the website's, untouched.
 */
import * as THREE from 'three';
import { loadGameCompose } from './game-compose.js';

// ---------------------------------------------------------------- scene
function installGarden(viewer) {
  // Decorative only: physics stays the website's flat ground. Seeded placement, so captures are reproducible.
  let seed = 0x9e3779b9;
  const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const garden = new THREE.Group(); garden.name = 'game-decorations'; viewer.scene.add(garden);
  viewer.scene.fog = new THREE.Fog(0xe4ecdf, 16, 46);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ color: 0xbfd4a3, roughness: 1 }));
  ground.position.z = -.004; ground.receiveShadow = true; garden.add(ground);
  const grid = new THREE.GridHelper(160, 80, 0xb3c79b, 0xb9cca3);
  grid.rotation.x = Math.PI / 2; grid.position.z = .0015; grid.material.transparent = true; grid.material.opacity = .55; garden.add(grid);
  const trunk = new THREE.CylinderGeometry(.1, .15, 1.1, 7), crown = new THREE.IcosahedronGeometry(.7, 0), pebble = new THREE.IcosahedronGeometry(1, 0), blossom = new THREE.IcosahedronGeometry(.07, 0);
  const flowerMaterials = [0xf6cd69, 0xf2a2bf, 0xc5afe5, 0xffffff].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 1, emissive: color, emissiveIntensity: .25 }));
  const rockMaterial = new THREE.MeshStandardMaterial({ color: 0xaab8ae, roughness: 1, flatShading: true });
  const shrubMaterial = new THREE.MeshStandardMaterial({ color: 0x86b070, roughness: 1, flatShading: true });
    const leafColors = [0x6fa565, 0x8fb874, 0xa8c586, 0x79b07a];
  const rocks = new THREE.InstancedMesh(pebble, rockMaterial, 40), shrubs = new THREE.InstancedMesh(pebble, shrubMaterial, 110);
  const flowers = flowerMaterials.map((material) => new THREE.InstancedMesh(blossom, material, 160));
  for (const mesh of [rocks, shrubs, ...flowers]) { mesh.castShadow = true; mesh.receiveShadow = true; garden.add(mesh); }
  const placement = new THREE.Object3D();
  const trees = [];
  const treeGroups = new THREE.Group(); garden.add(treeGroups);
  const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;
  const segDist = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9; const u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)); return Math.hypot(px - (ax + u * dx), py - (ay + u * dy)); };
  /** Place the garden. With a scenery block ({path:[[x,y]], sight:[[rx,ry,cx,cy]]}) everything hugs the robot's
   *  known route, keeps >= 3 m from it and never sits between the camera and the robot; otherwise a ring at the origin. */
  function build(scenery) {
    seed = 0x9e3779b9;
    for (const t of trees) { treeGroups.remove(t.group); for (const m of t.materials) m.dispose(); }
    trees.length = 0;
    const path = scenery?.path?.length ? scenery.path : [[0, 0]];
    const sight = scenery?.sight || [];
    const clearOfPath = (x, y, r) => path.every(([px, py]) => dist2(x, y, px, py) > r * r);
    const clearOfSight = (x, y, r) => sight.every(([rx, ry, cx, cy]) => segDist(x, y, rx, ry, cx, cy) > r);
    const candidate = (near, far) => { const [px, py] = path[Math.floor(rand() * path.length)]; const r = near + (far - near) * rand(), a = rand() * Math.PI * 2; return [px + r * Math.cos(a), py + r * Math.sin(a)]; };
    const spots = [];
    for (let i = 0; i < 900 && spots.length < 140; i++) {
      const [x, y] = scenery?.path ? candidate(3.2, 16) : (() => { const r = 9 + 34 * Math.pow(rand(), .75), a = rand() * Math.PI * 2; return [r * Math.cos(a), r * Math.sin(a)]; })();
      if (!clearOfPath(x, y, 3.2) || !clearOfSight(x, y, 2.2)) continue;
      if (spots.some(([sx, sy]) => dist2(sx, sy, x, y) < 5.5 * 5.5)) continue;
      spots.push([x, y]);
    }
    for (const [x, y] of spots) {
      const group = new THREE.Group(); group.position.set(x, y, 0); group.rotation.z = rand() * Math.PI * 2;
      const s = .85 + rand() * .55;
      const leaves = new THREE.MeshStandardMaterial({ color: leafColors[Math.floor(rand() * leafColors.length)], roughness: 1, flatShading: true, transparent: true });
      const bark = new THREE.MeshStandardMaterial({ color: 0xb08a60, roughness: 1, transparent: true });
      const stem = new THREE.Mesh(trunk, bark); stem.rotation.x = Math.PI / 2; stem.position.z = .55 * s; stem.scale.setScalar(s); stem.castShadow = true;
      const top = new THREE.Mesh(crown, leaves); top.position.z = 1.55 * s; top.scale.set(.95 * s, .95 * s, 1.35 * s); top.castShadow = true;
      const top2 = new THREE.Mesh(crown, leaves); top2.position.set(.25 * s, -.15 * s, 2.3 * s); top2.scale.set(.6 * s, .6 * s, .8 * s); top2.castShadow = true;
      group.add(stem, top, top2); treeGroups.add(group);
      trees.push({ group, center: new THREE.Vector3(x, y, 1.3 * s), radius: 1.45 * s, materials: [bark, leaves], opacity: 1 });
    }
    let ri = 0, si = 0, fi = 0;
    for (let i = 0; i < 1500 && (ri < 40 || si < 110 || fi < 160); i++) {
      const [x, y] = scenery?.path ? candidate(1.6, 12) : (() => { const r = 3 + 38 * rand(), a = rand() * Math.PI * 2; return [r * Math.cos(a), r * Math.sin(a)]; })();
      const kind = rand();
      if (kind < .15 && ri < 40) { if (!clearOfPath(x, y, 1.6) || !clearOfSight(x, y, .8)) continue; placement.scale.set(.2 + rand() * .15, .16 + rand() * .12, .1 + rand() * .06); placement.position.set(x, y, .1); placement.rotation.z = rand() * 3; placement.updateMatrix(); rocks.setMatrixAt(ri++, placement.matrix); }
      else if (kind < .5 && si < 110) { if (!clearOfPath(x, y, 1.6) || !clearOfSight(x, y, .9)) continue; placement.scale.set(.3 + rand() * .22, .26 + rand() * .18, .18 + rand() * .12); placement.position.set(x, y, .16); placement.rotation.z = rand() * 3; placement.updateMatrix(); shrubs.setMatrixAt(si++, placement.matrix); }
      else if (fi < 160) { if (!clearOfPath(x, y, .9)) continue; placement.scale.set(1, 1, 1); placement.rotation.z = 0; for (let j = 0; j < 3 && fi < 160; j++) { placement.position.set(x + (rand() - .5) * .5, y + (rand() - .5) * .5, .075); placement.updateMatrix(); flowers[fi % flowers.length].setMatrixAt(Math.floor(fi / flowers.length), placement.matrix); fi++; } }
    }
    rocks.count = ri; shrubs.count = si; flowers.forEach((f) => { f.count = Math.floor(fi / flowers.length); });
    for (const mesh of [rocks, shrubs, ...flowers]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
    garden.userData.placed = { trees: trees.length, rocks: ri, shrubs: si, flowers: fi, alongPath: !!scenery?.path };
    first = true;
  }
  let first = true;
  build(null);
  garden.userData.build = build;
  // Foreground trees that would cover the robot's silhouette become translucent (world-fixed scenery, no cuts).
  const bounds = new THREE.Box3(), point = new THREE.Vector3(), forward = new THREE.Vector3(), offset = new THREE.Vector3();
  garden.userData.occlude = (sim, dt) => {
    viewer.camera.updateMatrixWorld(); viewer.robot.group.updateMatrixWorld(true);
    bounds.setFromObject(viewer.robot.group);
    let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const zz of [bounds.min.z, bounds.max.z]) {
      point.set(x, y, zz).project(viewer.camera);
      left = Math.min(left, point.x); right = Math.max(right, point.x); bottom = Math.min(bottom, point.y); top = Math.max(top, point.y);
    }
    viewer.camera.getWorldDirection(forward);
    const robotDepth = offset.copy(viewer.controls.target).sub(viewer.camera.position).dot(forward);
    const focal = 1 / Math.tan(THREE.MathUtils.degToRad(viewer.camera.fov / 2));
    let faded = 0;
    for (const tree of trees) {
      const depth = offset.copy(tree.center).sub(viewer.camera.position).dot(forward);
      point.copy(tree.center).project(viewer.camera);
      const ry = tree.radius * focal / Math.max(.1, depth), rx = ry / viewer.camera.aspect;
      const overlap = depth > 0 && depth - tree.radius < robotDepth && point.x + rx > left - .12 && point.x - rx < right + .12 && point.y + ry > bottom - .12 && point.y - ry < top + .12;
      const target = overlap ? .08 : 1;
      tree.opacity = first || target < tree.opacity ? target : tree.opacity + (target - tree.opacity) * (1 - Math.exp(-dt / .3));
      for (const material of tree.materials) { material.opacity = tree.opacity; material.depthWrite = tree.opacity > .99; }
      if (overlap) faded++;
    }
    garden.userData.occlusion = { trees: trees.length, faded }; first = false;
  };
  return garden;
}

// ---------------------------------------------------------------- source insets
/**
 * Picture-in-picture replays of the skills being mixed: each inset poses a clone of the robot
 * mesh from that skill's reference qpos stream at the stream's own cursor (the frame whose code
 * the mixed command carries this tick), via a separate MjData and mj_forward. Visual only.
 */
function installInsets(api, engine, slots) {
  const { sim, viewer } = api, mujoco = sim.mujoco, model = sim.model;
  const refs = {};
  const insets = slots.map(() => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeaf0e2); scene.environment = viewer.scene.environment;
    const hemi = new THREE.HemisphereLight(0xffffff, 0x9fb08a, .55); scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-2.0, -2.6, 4.0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -1.6; key.shadow.camera.right = 1.6; key.shadow.camera.top = 1.6; key.shadow.camera.bottom = -1.6; key.shadow.camera.near = .5; key.shadow.camera.far = 10; key.shadow.bias = -.0002;
    scene.add(key); scene.add(key.target);
    const fill = new THREE.DirectionalLight(0xdfe8ff, .5); fill.position.set(2.5, 1.5, 2.0); scene.add(fill);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ color: 0x000000, opacity: .25, transparent: true })); floor.receiveShadow = true; scene.add(floor);
    const grid = new THREE.GridHelper(8, 16, 0xbccaa9, 0xc9d6b7); grid.rotation.x = Math.PI / 2; grid.position.z = .001; scene.add(grid);
    const robot = viewer.robot.group.clone(true); robot.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.matrixAutoUpdate = false; } }); scene.add(robot);
    const camera = new THREE.PerspectiveCamera(30, 1.36, .05, 40); camera.up.set(0, 0, 1);
    camera.position.set(-2.05, -2.05, 1.05); camera.lookAt(0, 0, .70);
    const data = new mujoco.MjData(model);
    return { scene, camera, robot, data, id: null, m: new THREE.Matrix4() };
  });
  const pr = () => viewer.renderer.getPixelRatio();
  function pose(inset, ref, t) {
    const q = inset.data.qpos, o = 36 * Math.min(t, ref.ticks - 1), d = ref.data;
    q[0] = 0; q[1] = 0; q[2] = d[o + 2]; q[3] = d[o + 6]; q[4] = d[o + 3]; q[5] = d[o + 4]; q[6] = d[o + 5];
    const plant = sim.robot;
    for (let a = 0; a < model.nu; a++) q[plant.qposAdr[a]] = d[o + 7 + plant.actToIsaac[a]];
    mujoco.mj_forward(model, inset.data);
    const xpos = inset.data.geom_xpos, xmat = inset.data.geom_xmat, M = inset.m;
    inset.robot.traverse((mesh) => {
      if (!mesh.isMesh || mesh.userData.geom == null) return;
      const g = mesh.userData.geom, p = 3 * g, r = 9 * g;
      M.set(xmat[r], xmat[r + 1], xmat[r + 2], xpos[p], xmat[r + 3], xmat[r + 4], xmat[r + 5], xpos[p + 1], xmat[r + 6], xmat[r + 7], xmat[r + 8], xpos[p + 2], 0, 0, 0, 1);
      mesh.matrix.copy(M); mesh.matrixWorldNeedsUpdate = true;
    });
  }
  /** Which sources to show: the bases of the current target mixture when it has two or more skills. */
  function sources() {
    const s = engine.state();
    const targets = s.bases.filter((b) => b.target > 0).sort((a, b) => b.target - a.target);
    return targets.length >= 2 ? targets.slice(0, slots.length) : [];
  }
  let active = [];
  function render() {
    const renderer = viewer.renderer, H = renderer.domElement.height, k = pr();
    active = sources().filter((b) => refs[b.id]);
    if (!active.length) return;
    renderer.setScissorTest(true);
    active.forEach((b, i) => {
      const inset = insets[i], slot = slots[i], ref = refs[b.id];
      pose(inset, ref, b.t);
      renderer.setViewport(slot.x * k, H - (slot.y + slot.h) * k, slot.w * k, slot.h * k);
      renderer.setScissor(slot.x * k, H - (slot.y + slot.h) * k, slot.w * k, slot.h * k);
      inset.camera.aspect = slot.w / slot.h; inset.camera.updateProjectionMatrix();
      renderer.clearDepth(); renderer.render(inset.scene, inset.camera);
    });
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, renderer.domElement.width / k, renderer.domElement.height / k);
  }
  async function load() { for (const id of Object.keys(engine.references)) refs[id] = await engine.loadReference(id); }
  return { load, render, get active() { return active; }, slots };
}

// ---------------------------------------------------------------- game
export async function mountGame(api) {
  if (window.spectralGame) return window.spectralGame;
  const cssUrl = new URL('./game.css', import.meta.url); cssUrl.search = new URL(import.meta.url).search;
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = cssUrl;
  const styled = new Promise((resolve, reject) => { css.onload = resolve; css.onerror = () => reject(new Error('Game stylesheet failed to load')); }); document.head.append(css); await styled;
  await Promise.all([document.fonts.load('16px "Press Start 2P"'), document.fonts.load('20px "VT323"')]);
  document.body.classList.add('spectral-game');
  const { sim, bundle, viewer } = api, hz = bundle.rates.control_hz;
  const capture = new URLSearchParams(location.search).get('capture') === '1';
  const engine = await loadGameCompose(sim);
  api.gameCompose = engine;

  // ---- look: softer shadows, a lower cinematic camera, the garden
  viewer.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewer.key.shadow.mapSize.set(4096, 4096); viewer.key.shadow.radius = 2; viewer.key.shadow.camera.left = -5; viewer.key.shadow.camera.right = 5; viewer.key.shadow.camera.top = 5; viewer.key.shadow.camera.bottom = -5;
  viewer.key.shadow.camera.updateProjectionMatrix(); viewer.key.shadow.map?.dispose(); viewer.key.shadow.map = null;
  viewer.key.intensity = 2.15; viewer.hemi.intensity = .45; viewer.hemi.color.set(0xeaf4ff); viewer.hemi.groundColor.set(0x9fb08a);
  viewer.floorMat.opacity = .28; viewer.contactMat.opacity = .35;
  viewer.camera.fov = 31; viewer.camera.updateProjectionMatrix();
  viewer.controls.enabled = false;
  const garden = installGarden(viewer);
  const INSET_SLOTS = [{ x: 56, y: 268, w: 340, h: 250 }, { x: 56, y: 536, w: 340, h: 250 }];
  const insets = installInsets(api, engine, INSET_SLOTS);
  await insets.load();
  viewer.afterRender = () => { if (ui.classList.contains('scripted') || liveInsets) insets.render(); };
  let liveInsets = true;

  // ---- camera rig: third person, 3/4 rear, world-fixed azimuth that the script can orbit, lagged follow
  const cam = { azimuth: 0, distance: 4.5, height: 1.35, look: .78, lag: .45, pos: new THREE.Vector3(), aim: new THREE.Vector3(), init: false };
  const camMoves = {}; // key -> {from, to, at, ticks}
  const smooth = (s) => s <= 0 ? 0 : s >= 1 ? 1 : s * s * (3 - 2 * s);
  const camValue = (k) => { const q = camMoves[k]; if (!q) return cam[k]; return q.from + (q.to - q.from) * smooth((sim.tick - q.at) / q.ticks); };
  function moveCamera(spec) {
    if (spec.dazimuth != null) spec = { ...spec, azimuth: (camValue('azimuth') + spec.dazimuth * Math.PI / 180) * 180 / Math.PI };
    for (const k of ['azimuth', 'distance', 'height', 'look']) if (spec[k] != null) camMoves[k] = { from: camValue(k), to: k === 'azimuth' ? spec[k] * Math.PI / 180 : spec[k], at: sim.tick, ticks: Math.max(1, Math.round((spec.seconds ?? 2) * hz)) };
  }
  function pelvisHeading() { const q = sim.robot.qpos; const w = q[3], x = q[4], y = q[5], zz = q[6]; return Math.atan2(2 * (w * zz + x * y), 1 - 2 * (y * y + zz * zz)); }
  function rig(dt) {
    const p = sim.robot.pelvis, xpos = sim.robot.xpos;
    const px = xpos[3 * p], py = xpos[3 * p + 1];
    const k = cam.init ? 1 - Math.exp(-dt / cam.lag) : 1;
    cam.aim.x += (px - cam.aim.x) * k; cam.aim.y += (py - cam.aim.y) * k; cam.aim.z = camValue('look');
    const az = camValue('azimuth'), d = camValue('distance');
    cam.pos.set(cam.aim.x + d * Math.cos(az), cam.aim.y + d * Math.sin(az), camValue('height'));
    viewer.camera.position.copy(cam.pos); viewer.controls.target.copy(cam.aim); viewer.camera.lookAt(cam.aim);
    const t = viewer.controls.target;
    viewer.key.position.set(t.x + 2.5, t.y - 3.0, 5.0); viewer.key.target.position.set(t.x, t.y, 0);
    viewer.fill.position.set(t.x - 3.0, t.y + 2.0, 2.0); viewer.fill.target.position.set(t.x, t.y, .8);
    viewer.rim.position.set(t.x - 1.5, t.y - 3.5, 3.0); viewer.rim.target.position.set(t.x, t.y, .8);
    cam.init = true;
  }
  viewer.beforeRender = (_sim, dt) => { rig(dt); garden.userData.occlude(sim, dt); };

  // ---- HUD
  const stage = document.querySelector('.demo-stage');
  const ui = document.createElement('section'); ui.className = 'game-ui'; ui.setAttribute('aria-label', 'Spectral Skills playground'); stage.append(ui);
  const PILLARS = { CHAIN: '#b18cff', MIX: '#7be07b', STEER: '#ff8a3d', 'ALL THREE': '#ffd447', 'LIMIT TEST': '#ff7a7a' };
  const LAYER_KEYS = [['1', 'boxing'], ['2', 'airplane'], ['3', 'wave_arms'], ['4', 'bow']];
  const KNOB_NAMES = { turn: 'turn', speed: 'speed', arms_out: 'arms out', clearance: 'high steps', height: 'height', rarm: 'right arm', larm: 'left arm', both: 'both arms', lateral: 'drift', stand: 'stand' };
  const skillLabel = (id) => engine.streams.find((m) => m.id === id)?.label ?? id;
  ui.innerHTML = `
  <div class="hud-top">
    <div class="hud-pillar" id="h-pillar"><span class="hud-chip" id="h-chip">CHAIN</span><div class="hud-op" id="h-op">stand</div></div>
    <div class="hud-corner"><span class="hud-tag">live policy · browser physics · 1×</span><span class="hud-clock" id="h-clock">00:00.00</span></div>
  </div>
  <aside class="hud-stack" id="h-stack"></aside>
  <div class="hud-insets" id="h-insets">${INSET_SLOTS.map((p, i) => `<div class="inset" data-inset="${i}" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px" hidden><div class="inset-head"><span class="inset-name"></span><b class="inset-w"></b></div><i class="inset-bar"></i></div>`).join('')}</div>
  <div class="hud-keys" id="h-keys">
    <div class="hud-wasd"><button data-key="w"><kbd>W</kbd><small>faster</small></button><button data-key="a"><kbd>A</kbd><small>left</small></button><button data-key="s"><kbd>S</kbd><small>slower</small></button><button data-key="d"><kbd>D</kbd><small>right</small></button></div>
    <div class="hud-buttons">${LAYER_KEYS.map(([key, id]) => `<button data-layer="${id}"><kbd>${key}</kbd><span>${id.replace('_arms', '').toUpperCase()}</span></button>`).join('')}</div>
  </div>
  <div class="hud-timeline" id="h-timeline"></div>
  <section class="game-panel" id="g-panel">
    <nav class="panel-tabs"><button data-tab="chain">CHAIN</button><button data-tab="mix">MIX</button><button data-tab="steer">STEER</button><span>no resets · one live command</span></nav>
    <div class="panel-body">
      <div data-pane="chain" class="pane"><div class="pane-note">tap a skill: 30-tick crossfade</div><div class="palette">${engine.bases.map((id) => `<button data-chain="${id}">${skillLabel(id)}</button>`).join('')}</div></div>
      <div data-pane="mix" class="pane" hidden><div class="pane-note">toggle skills: equal weights, all clocks running</div><div class="palette">${engine.bases.map((id) => `<button data-mixin="${id}">${skillLabel(id)}</button>`).join('')}</div></div>
      <div data-pane="steer" class="pane" hidden><div class="pane-note">hold WASD · 1-4 arm layers, bow · sliders are spectral directions</div>${['turn', 'speed', 'arms_out', 'clearance', 'height', 'rarm', 'larm', 'both'].map((k) => `<label class="knob"><span>${KNOB_NAMES[k]}</span><output data-knob-out="${k}">0.00</output><input data-knob="${k}" type="range" min="-1.8" max="1.8" step=".05" value="0"></label>`).join('')}</div>
    </div>
    <footer class="panel-foot"><button id="g-play">PAUSE</button><button id="g-reset">↺ RESET</button><button id="g-rehearse">▶ DEMO TAKE</button><button id="g-download">↓ LOG</button><span id="g-health">live</span></footer>
  </section>`;
  const $ = (s) => ui.querySelector(s), all = (s) => [...ui.querySelectorAll(s)];

  // ---- state
  let take = null, schedule = [], next = 0, events = [], resetOrigin = 0, starting = false, tab = 'chain';
  let acts = [], pillar = 'CHAIN', opText = 'stand', keys = new Set(), mixSet = new Set(['walk']), captions = [];
  const log = (action, origin) => events.push({ tick: sim.tick, time_s: sim.tick / hz, origin, ...action });
  const fmt = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;

  function autoOp() {
    const s = engine.state();
    if (s.oneshot) return `${s.oneshot.label.toLowerCase()} (once)`;
    const op = s.lastOp;
    if (op?.type === 'chain') { const from = s.bases.filter((b) => b.id !== op.to && b.target === 0).map((b) => b.label.toLowerCase()); return from.length ? `${from.join('+')} → ${skillLabel(op.to).toLowerCase()}` : skillLabel(op.to).toLowerCase(); }
    if (op?.type === 'mix') return Object.entries(op.weights).map(([id, w]) => `${skillLabel(id).toLowerCase()} ${Math.round(w * 100)}%`).join(' + ');
    if (op?.type === 'steer') return `${op.value === 0 ? '−' : '+'} ${KNOB_NAMES[op.knob]}${op.value === 0 ? ' released' : ' ' + fmt(op.value)}`;
    if (op?.type === 'layer') return `${op.on ? '+' : '−'} ${skillLabel(op.id).toLowerCase()}${op.on ? '' : ' released'}`;
    return s.bases.map((b) => b.label.toLowerCase()).join(' + ');
  }
  function dispatch(action, origin = 'live') {
    if (origin === 'live' && take) { schedule = []; take = null; }
    switch (action.type) {
      case 'chain': engine.chain(action.to, { fade: action.fade, restart: action.restart }); break;
      case 'mix': engine.mix(action.weights, { fade: action.fade, restart: action.restart }); break;
      case 'steer': engine.steer(action.knob, action.value, { ramp: action.ramp }); break;
      case 'layer': engine.layer(action.id, action.on, { strength: action.strength, fade: action.fade }); break;
      case 'oneshot': engine.shot(action.id, { strength: action.strength }); break;
      case 'key': { action.down ? keys.add(action.key) : keys.delete(action.key); applyKeys(); break; }
      case 'pillar': pillar = action.name; break;
      case 'caption': opText = action.text; captions.push({ tick: sim.tick, text: action.text }); break;
      case 'camera': moveCamera(action); break;
      default: throw new Error(`Unknown action: ${action.type}`);
    }
    if (['chain', 'mix', 'steer', 'layer', 'oneshot'].includes(action.type) && action.caption !== false) opText = action.caption ?? autoOp();
    log(action, origin); paint();
  }
  function applyKeys() {
    engine.steer('turn', keys.has('a') ? 1.0 : keys.has('d') ? -1.0 : 0, { ramp: 40 });
    engine.steer('speed', keys.has('w') ? 1.0 : keys.has('s') ? -1.0 : 0, { ramp: 40 });
  }

  // ---- paint
  function paint() {
    const s = engine.state(), t = sim.tick;
    $('#h-clock').textContent = `${String(Math.floor(t / hz / 60)).padStart(2, '0')}:${(t / hz % 60).toFixed(2).padStart(5, '0')}`;
    const chip = $('#h-chip'); chip.textContent = pillar; chip.style.setProperty('--pillar', PILLARS[pillar] || '#ffd447');
    $('#h-op').textContent = opText;
    const switching = s.lastOp?.type === 'chain' && s.bases.some((b) => b.target === 1 && b.w < .995);
    $('#h-op').classList.toggle('switching', !!switching);
    // live command stack: what the command is made of right now
    const rows = [];
    for (const b of s.bases) rows.push(`<div class="row base"><span>${b.label.toLowerCase()}</span><i style="width:${Math.round(b.w * 100)}%"></i><b>${Math.round(b.w * 100)}%</b></div>`);
    if (s.oneshot) rows.push(`<div class="row shot"><span>${s.oneshot.label.toLowerCase()}</span><i style="width:${Math.round(s.oneshot.a * 100)}%"></i><b>once</b></div>`);
    for (const m of s.layers) rows.push(`<div class="row layer"><span>+ ${m.label.toLowerCase()}</span><i style="width:${Math.round(Math.min(1, m.a) * 100)}%"></i><b>${m.a.toFixed(2)}</b></div>`);
    for (const [k, q] of Object.entries(s.knobs)) if (Math.abs(q.value) > .01 || Math.abs(q.target) > .01) {
      const label = k === 'turn' ? (q.target >= 0 ? 'turn left' : 'turn right') : KNOB_NAMES[k];
      rows.push(`<div class="row knob"><span>+ ${label}</span><i style="width:${Math.round(Math.min(1, Math.abs(q.value) / 2) * 100)}%"></i><b>${Math.abs(q.value).toFixed(2)}</b></div>`);
    }
    $('#h-stack').innerHTML = `<div class="stack-head">live command</div>${rows.join('')}`;
    const shown = (ui.classList.contains('scripted') || liveInsets) ? insets.active : [];
    all('[data-inset]').forEach((el, i) => { const b = shown[i]; el.hidden = !b; if (b) { el.querySelector('.inset-name').textContent = b.label.toLowerCase(); el.querySelector('.inset-w').textContent = `${Math.round(b.w * 100)}%`; el.querySelector('.inset-bar').style.width = `${Math.round(b.w * 100)}%`; } });
    // keycaps light from the actual eased directions; buttons from the actual layer weights
    const turn = s.knobs.turn, speed = s.knobs.speed;
    all('[data-key]').forEach((b) => { const k = b.dataset.key; b.classList.toggle('active', keys.has(k) || (k === 'a' && turn.target > .01) || (k === 'd' && turn.target < -.01) || (k === 'w' && speed.target > .01) || (k === 's' && speed.target < -.01)); });
    all('[data-layer]').forEach((b) => { const id = b.dataset.layer; b.classList.toggle('active', s.layers.some((m) => m.id === id && m.target > 0) || s.oneshot?.id === id); });
    // act timeline
    const tl = $('#h-timeline');
    if (acts.length) tl.innerHTML = acts.map((a, i) => { const now = t >= a.start && t < a.end; const f = Math.max(0, Math.min(1, (t - a.start) / Math.max(1, a.end - a.start))); return `<div class="act${now ? ' now' : ''}" style="flex:${a.end - a.start};--pillar:${PILLARS[a.pillar] || '#ffd447'}"><span>${now ? `${i + 1} · ${a.name}` : i + 1}</span><i style="width:${(f * 100).toFixed(1)}%"></i></div>`; }).join('');
    else tl.innerHTML = '';
    ui.classList.toggle('scripted', !!take);
    all('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    all('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== tab; });
    all('[data-chain]').forEach((b) => b.classList.toggle('active', s.bases.some((x) => x.id === b.dataset.chain && x.target > 0)));
    all('[data-mixin]').forEach((b) => b.classList.toggle('active', mixSet.has(b.dataset.mixin)));
    for (const k of Object.keys(KNOB_NAMES)) { const o = $(`[data-knob-out="${k}"]`); if (o) o.textContent = fmt(s.knobs[k].value); const i = $(`[data-knob="${k}"]`); if (i && document.activeElement !== i) i.value = s.knobs[k].target; }
    $('#g-play').textContent = api.playing ? 'PAUSE' : 'PLAY';
    $('#g-health').textContent = sim.fell ? 'ROBOT FELL · RESET' : take ? 'scripted inputs · 1× simulation' : 'live';
    ui.classList.toggle('has-fallen', sim.fell);
  }

  // ---- setup / takes
  async function setup({ start = 'stand', scripted = false, azimuth = null } = {}) {
    if (starting) throw new Error('Game setup is already running'); starting = true;
    try {
      await api.pause(); keys.clear(); mixSet = new Set([start]); captions = [];
      if (sim.mode !== 'knobs') sim.setRow('r9_walk_steer');
      sim.restart(); sim.autoRestart = false; sim.sweep = false;
      const pose = engine.startPose(start); if (pose) sim.robot.setPose(Float32Array.from(pose));
      engine.reset(start);
      for (const k of Object.keys(sim.manual)) sim.manual[k] = 0;
      resetOrigin = sim.restartCount; events = []; schedule = []; next = 0; take = scripted ? scripted : null; acts = []; pillar = 'CHAIN'; opText = start;
      for (const k of Object.keys(camMoves)) delete camMoves[k];
      cam.init = false; cam.azimuth = pelvisHeading() + Math.PI + (azimuth ?? 38) * Math.PI / 180; cam.distance = 4.5; cam.height = 1.35; cam.look = .78;
      log({ type: 'reset', start }, scripted ? 'script' : 'live'); api.render(); paint();
    } finally { starting = false; }
  }
  let durationTicks = 0;
  /** A take is {name, start, duration_s, acts:[{name,start_s,end_s}], camera:{azimuth}, events:[{t, ...action}]}. */
  async function startTake(spec = 'demo') {
    if (typeof spec === 'string') spec = spec === 'demo' ? demoTake() : await (await fetch(spec)).json();
    await setup({ start: spec.start || 'stand', scripted: spec.name || 'take', azimuth: spec.camera?.azimuth ?? null });
    garden.userData.build(spec.scenery || null);
    acts = (spec.acts || []).map((a) => ({ name: a.name, pillar: a.pillar || a.name, start: Math.round(a.start_s * hz), end: Math.round(a.end_s * hz) }));
    schedule = spec.events.map(({ t, ...action }) => ({ tick: Math.round(t * hz), action })).sort((a, b) => a.tick - b.tick);
    durationTicks = Math.round(spec.duration_s * hz);
        paint();
    return snapshot();
  }
  function demoTake() {
    return { name: 'demo', start: 'stand', duration_s: 20, acts: [{ name: 'CHAIN', start_s: 0, end_s: 7 }, { name: 'STEER', start_s: 7, end_s: 13 }, { name: 'MIX', start_s: 13, end_s: 20 }], events: [
      { t: 1, type: 'chain', to: 'walk' }, { t: 4, type: 'chain', to: 'jog' }, { t: 7, type: 'pillar', name: 'STEER' }, { t: 7, type: 'steer', knob: 'turn', value: .35, ramp: 50 },
      { t: 10, type: 'steer', knob: 'turn', value: 0, ramp: 50 }, { t: 10.5, type: 'layer', id: 'boxing', on: true }, { t: 13, type: 'layer', id: 'boxing', on: false }, { t: 13, type: 'pillar', name: 'MIX' },
      { t: 13.5, type: 'mix', weights: { jog: .6, crouch: .4 }, fade: 50 }, { t: 17.5, type: 'mix', weights: { walk: 1 }, fade: 40 },
    ] };
  }
  function beforeStep() {
    while (next < schedule.length && schedule[next].tick <= sim.tick) dispatch(schedule[next++].action, 'script');
    engine.beforeStep();
  }
  function snapshot() {
    return { take, tick: sim.tick, time_s: sim.tick / hz, durationTicks, playing: api.playing, fell: sim.fell, restartCount: sim.restartCount, resetsDuringTake: sim.restartCount - resetOrigin,
      pillar, op: opText, compose: engine.state(), camera: { azimuth: camValue('azimuth'), distance: camValue('distance'), height: camValue('height') }, heading: pelvisHeading(), occlusion: garden.userData.occlusion ?? null, events: structuredClone(events) };
  }
  api.beforeStep = beforeStep;
  api.afterStep = () => { if (take && durationTicks && sim.tick >= durationTicks) api.pause(); };
  api.onRender = paint;

  // ---- live controls (never reset)
  all('[data-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; paint(); }; });
  all('[data-chain]').forEach((b) => { b.onclick = () => { mixSet = new Set([b.dataset.chain]); dispatch({ type: 'chain', to: b.dataset.chain }); }; });
  all('[data-mixin]').forEach((b) => { b.onclick = () => { const id = b.dataset.mixin; if (mixSet.has(id) && mixSet.size > 1) mixSet.delete(id); else mixSet.add(id); dispatch({ type: 'mix', weights: Object.fromEntries([...mixSet].map((k) => [k, 1])) }); }; });
  all('[data-knob]').forEach((b) => { b.oninput = () => dispatch({ type: 'steer', knob: b.dataset.knob, value: Number(b.value), ramp: 25 }); });
  all('[data-layer]').forEach((b) => { b.onclick = () => { const id = b.dataset.layer; if (engine.oneshots.includes(id)) dispatch({ type: 'oneshot', id }); else dispatch({ type: 'layer', id, on: !engine.state().layers.some((m) => m.id === id && m.target > 0) }); }; });
  all('[data-key]').forEach((b) => { b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); dispatch({ type: 'key', key: b.dataset.key, down: true }); }; b.onpointerup = b.onpointercancel = () => dispatch({ type: 'key', key: b.dataset.key, down: false }); });
  const editable = (e) => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
  window.addEventListener('keydown', (e) => {
    if (editable(e) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if ('wasd'.includes(key) && key.length === 1) { e.preventDefault(); dispatch({ type: 'key', key, down: true }); }
    const hit = LAYER_KEYS.find(([k]) => k === key); if (hit) { e.preventDefault(); $(`[data-layer="${hit[1]}"]`).click(); }
  });
  window.addEventListener('keyup', (e) => { const key = e.key.toLowerCase(); if (keys.has(key)) { e.preventDefault(); dispatch({ type: 'key', key, down: false }); } });
  window.addEventListener('blur', () => { for (const key of [...keys]) dispatch({ type: 'key', key, down: false }); });
  $('#g-play').onclick = async () => { api.playing ? await api.pause() : api.play(); paint(); };
  $('#g-reset').onclick = async () => { await setup(); api.play(); };
  $('#g-rehearse').onclick = async () => { await startTake('demo'); api.play(); };
  $('#g-download').onclick = () => { const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'spectral-skills-inputs.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };

  const game = { startTake, beforeStep, dispatch, snapshot, setup, engine, camera: moveCamera, get durationTicks() { return durationTicks; }, async advance(ticks) { await api.advance(ticks); paint(); return snapshot(); } };
  await setup(); window.spectralGame = game; if (!capture) api.play();
  return game;
}
