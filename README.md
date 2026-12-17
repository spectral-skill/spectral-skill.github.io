# Learning Expressive and Compositional Motion Representation via Spectral Skills — project page

Companion website for the ICLR 2027 submission. A single full-width page
built with the Typst + Tufted toolchain.

## Build and preview

The build needs the `typst` CLI and Python 3.10+:

```bash
python build.py build -f
python build.py preview -p 8767
```

Output goes to `_site/`, which is ignored by git. The Claude Code preview
config in `.claude/launch.json` runs the same preview command.

## Layout

The page follows the ICLR 2027 submission: the teaser loop, try it (the
in-browser demo), see it on the robot (four results), how it works (the
overview figure, the spectral density, the exact linear response of the
predictor and the steering equation), tracking against SONIC (headline numbers, the tracking
table, global root drift, the LAFAN1 comparison with BFM-Zero), the skill
space (the skills of all clips and a steered walk whose combination is rare in
the data, with the steering ladders), composition (the tiles figure, the
catalog of spectral directions, four-way steering against SONIC token
directions, joint offsets and BFM-Zero prompts, spectral directions against
joint-space forcing, chaining against SONIC, choreographies), language planning
(predicted skills against re-encoded explicit frames at a matched re-plan
interval), and interface ablations. Each section opens with a
one-sentence lede that carries its claim. Proportions follow the golden ratio: the column
is φ/2 of the viewport and splits are 1 : 1.618.

- `content/index.typ`: the page, with its components defined at the top
  (`section`, `hw-panel`, `compare-panel`, `video-card`, `showcase`,
  `cluster-card`, `finding`, `stat`). The page is anonymous for double-blind
  review; author information is added back for the camera-ready version.
  `paper-url`, `arxiv-url` and `code-url` are `none` until the artifacts
  exist; the buttons render disabled until then.
- `config.typ`: site title, in-page navigation, footer, stylesheet list.
- `assets/project.css`: the page-specific layout on top of the base theme: page frame, hero, demo embed, robot panels, stat band, skill space,
  comparisons, showcase grid, ablation findings, lightbox, on top of
  `tufted.css`, `theme.css` and `custom.css`.
- `assets/media-lazy.js`: viewport-driven autoplay (nothing autoplays under
  `prefers-reduced-motion`). `assets/clip-picker.js`: the robot panels'
  thumbnail rails (clips play in turn) and the comparison tabs.
  `assets/lightbox.js`: click or Enter on a showcase clip to watch it large.
  `assets/demo-embed.js`: loads the demo into its fixed box on click.
- `assets/videos/hardware/`: real-robot clips (1080p H.264, no audio),
  `-poster.jpg` first frames and `thumbs/` crops centered on the robot.
  `manifest.json` maps each panel (`tracking`, `chaining`, `composition`,
  `language`) to `[{file, label, poster, thumb}]`; an empty list renders a
  slim placeholder. Rebuild after editing it.
- `assets/videos/compare/manifest.json`: three comparison players, one tab
  per case: `steer` (ours, a SONIC token direction, joint offset, BFM-Zero
  steering the same walk toward the same targets, 2560x860), `forcing`
  (spectral direction, joint offset on the action, on the servo target,
  3840x720) and `chaining` (ours and SONIC, 0.04 s switches,
  1280x520). Every video carries its own panel labels; `aspect` is the
  video's width / height. Cases without a file render a placeholder.
- `assets/videos/showcase/`: Isaac PhysX renders of the four choreographies
  (`seq_*.mp4`: skills chained by switching the commanded skill, spectral
  directions added and removed, command labels burned in) and the steering
  ladders
  (`video-card`, shown at their own aspect ratio). The source rollout of
  every comparison and showcase clip is recorded outside this repository.
  `assets/videos/demo-cover.mp4`: a seamless 15 s loop recorded from the demo
  itself (three passes of the walking clip, steering back at zero at the seam).
- `assets/figures/`: the paper's teaser, overview, tracking, skill-space,
  composition-tiles and BFM-Zero figures (`teaser.png`, `overview.png`,
  `global_tracking.png`, `skill_space.png`, `composition_tiles.png`,
  `bfm_vs_ours.png`); the older pipeline figure, t-SNE map and cluster strips
  are no longer on the page.
- `build.py` copies `assets/` wholesale, so anything there is reachable by
  URL once deployed. Media not cleared for public view stays out of the
  repository.
- `tufted-lib/`, `build.py`: the site toolchain. Bump
  `asset-version` in `tufted-lib/tufted.typ` when CSS or JS changes.

## Interactive demo

`assets/demo/index.html` runs the frozen c1l1j1p1 tracker in the browser:
the policy through ONNX Runtime Web (WASM, single-threaded) and a Unitree G1
in MuJoCo compiled to WebAssembly (`@mujoco/mujoco` 3.13), rendered with
three.js. It fills a fixed box: the stage at the golden major width with the
instruction bar at its foot, and a panel whose tabs and footer stay put while
its body scrolls, so switching modes never resizes anything. Three modes.
*Steer*: pick a base skill (walk, jog, run, walk back, squat, turn, carry,
stand), then one of the seventeen compositions; one robot follows the clip's
recorded skill stream steered along spectral directions, `z' = z + Σ aₖ uₖ`,
and the visitor drags a direction's slider or lets it follow the row's schedule (rows on short loops carry
a `period` so the schedule runs on row time). *Mix*: up to three skills
mixed as `z = Σ wᵢ zᵢ(t)`, weights set on a triangle pad. *Chain*: click
motions to append them; each blends in over the switch overlap (a slider from
a 2-tick cut to a 60-tick fade), and "loop the sequence" cycles through the
chain. In every mode a push row shoves the pelvis at 0.3 to 2.0 m/s and the
instruction bar maps a few words to spectral directions, a composition or a queued skill
(`phrases` in `rows.json`). Every row, mix preset and push was rehearsed in
the noise-free MuJoCo deployment simulator with `work/compose_test.py`; the jog and run loops
(`jog_ff_loop_180_R_002_A259`, 135 ticks, 1.5 m/s; `run_loop_180_R_002_A332`,
62 ticks, 2.3 m/s) were chosen with `work/jog_eval.py` and checked against
every demo use with `work/jog_check.py`. Data and model fetches carry the
script's `?v=` version, so bumping it in `index.html` refreshes them too. Libraries
load from jsDelivr, pinned by version; everything else is static under
`assets/demo/`:

- `data/bundle.json`: observation and action contracts of the bundle, with
  provenance stripped. `data/policy.onnx`: fp16 weights, fp32 io (20 MB).
- `data/base_*.f32`: per-tick skill `[T, 64]` per base clip (`walk` is
  `walk_ff_loop_180_R_002_A256_M`; `walkA`, `walkB` and `walkstop` are the
  alternatives);
  `data/ref_*.f32`: the reference pose `[T, 36]` per tick (root pos, root quat
  XYZW, 29 joints), kept for a future ghost view; the start pose is in
  `rows.json`.
- `data/skills.json` + `data/skills/*.f32`: the chaining palette, fifteen
  clips encoded offline the same way (walk, jog, run, sprint, walk backward,
  side steps, turn, carry, stand, crouch, squat, wave, salute, clap, reach).
- `data/rows.json`, `data/knobs.json`: the seventeen rows with their steering
  schedules and slider limits, and the ten unit spectral directions.
- `model/g1_29dof.xml` + `model/meshes/`: the G1 MJCF with motor actuators
  rewritten as general actuators (unit gain at compile time; force limits and
  ctrl limits baked in because the WASM bindings cannot set byte arrays), and
  the STL meshes decimated to 15 % and stored binary (3 MB).

The tick loop in `demo.js` ports the deployment runtime (simulation backend,
observation assembly, skill publisher at hold 1, phase `[0, 1]`, and the
low-level tracker). `work/refsim.py` is the same port in Python; it reproduces
the runtime's reference rollout exactly, `work/bake_model.py`
regenerates the web MJCF and checks it, and the browser rollout matches the
Python fp16 rollout to five decimals. `work/chain_test.py` runs chains in the
same simulator (all fifteen skills loop and enter or leave walking without a fall
at overlaps 5, 15 and 30). Regenerate the data files with the scripts in
`work/`; the source tables are kept outside this repository.

Simulator parameters (kp/kd, armature, joint-limit solref/solimp, zero joint
damping) are written after compiling, as the runtime does: baking them into
the XML changes MuJoCo's compile-time derived terms and drifts the rollout.

## Game view and recording

Open `assets/demo/index.html?game=1` for the optional game view. It reuses the
same ONNX tracker, MuJoCo simulator, skill tables and renderer as the research
demo; `game.js` and `game.css` add the controls and decorative scenery.

- Hold A/D to steer and W/S to change speed. Numbered buttons use Claude's
  original pixel fonts, cream keycaps and colored activation effects:
  1 Boxing, 2 Airplane, 3 Crouch, 4 Confident, 5 Tired, and 6 Bow.
  Keys 1–5 toggle; Bow plays once and returns. Meters show actual applied
  weights, including transitions. Clapping is excluded.
- `game-motions.js` loads the cached motion streams in `data/game-motions.json`.
  Boxing and Airplane are alternative projected arm layers; Crouch is a
  convex blend with the current base; Confident and Tired select alternative
  base streams. Bow temporarily replaces the base and fades back. These
  operations change commands without resetting the physical robot or tracker.
  They are distinct from the original demo's generic spectral sliders.
- Mix keeps walk, jog and turn streams running while their normalized weights
  change. Game mode also permits manual spectral directions over the mixture.
- Switching mode or pressing Reset starts a new physical rollout. These
  actions are explicit; a fall stops playback and is not automatically hidden
  by a restart. The default research view retains its original behavior.
- Rehearse executes a labeled 24-second input schedule through the same control
  handlers. Input Log downloads the selected mode, events and actual final
  coefficients. Scripted inputs are identified separately from live controls.

For deterministic browser capture, use `?game=1&capture=1`. This starts paused
and exposes `spectralGame.startTake('steering' | 'mixing')`, `advance(ticks)`
and `snapshot()`. At 50 Hz, two ticks per captured frame produce 25 fps video
at simulation speed. This does not claim wall-clock inference performance.
Capture the complete browser viewport to include the actual controls. The
runtime refuses concurrent stepping; `spectralDemo.pause()` waits for an
in-flight step before returning. The recorder should reject falls, unexpected
resets and non-monotonic tick counts, and retain complete numerical traces.

Low-poly trees, shrubs, rocks, flower clusters and the ground grid provide
world-fixed visual landmarks. Foreground trees become translucent when their
projected bounds overlap the robot, then fade back as the view clears. Small
repeated decorations use instanced rendering. Scenery is visual, not physical
obstacles. These changes do not publish or deploy the site.

## Sharing a private preview as claude.ai Artifacts

`work/build_artifacts.py` stages the built site as two Artifacts, because an
Artifact caps a file at 15 MB and a version at 64 MB, serves only web file
types, wraps the page in its own html/head/body skeleton and blocks runtime
fetches from CDNs:

- *Playground* (about 58 MB): the demo as its own page, with MuJoCo and ONNX
  Runtime Web bundled, and the skill tables, meshes and policy packed as
  base64 text that a shim in the staged `demo.js` decodes.
- *Page* (about 29 MB): the project page with the robot clips at 720p; the
  demo cover links to the playground instead of embedding it, and the theme
  toggle is left out because the viewer sets the theme.

```bash
python build.py build -f
python work/build_artifacts.py <out_dir> <vendor_dir> <playground_url>
```

`vendor_dir` holds the pinned runtime files (listed in the script's
docstring). Preview links are kept out of this repository.

## Deploy

`.github/workflows/deploy.yml` builds with Typst on GitHub Actions and
publishes `_site` to GitHub Pages when run by hand (`workflow_dispatch`);
restore the `push` trigger to publish on every commit to `main`. In the repository
settings set Pages → Source to "GitHub Actions". For an anonymous submission
create the repository under a throwaway GitHub account or organization.

The videos and the demo assets are committed directly, not through Git LFS:
`.gitattributes` routes only `.mov`, `.webm` and `.m4v` to LFS. Every file is
far below GitHub's 100 MB limit.

## Provenance of the numbers

Numbers and tables are transcribed from the ICLR 2027 submission
(`iclr27/text/results.tex`, `appendix.tex` and the `app_*.tex` appendix
sections of the paper repo): tracking (tab:tracking_main), catalog of spectral
directions (tab:knob-catalogue), language planning (tab:planner-interface), ablations
(sec:ablation), LAFAN1 against BFM-Zero (app_lafan1), joint-offset forcing
(app_composition_baselines, app_composition_rigor). Composition and
comparison videos are single-seed renders: ours and the joint offsets in Isaac
PhysX, SONIC's steering runs in a MuJoCo deployment simulator with sensor
noise (its chaining runs in Isaac PhysX), BFM-Zero in its own MuJoCo
simulator.
