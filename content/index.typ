#import "../config.typ": template, tufted

// Double-blind review: the page names no authors, affiliations or links that
// identify them. Author information is added back for the camera-ready version.

// Placeholder links; fill in when the artifacts exist.
#let paper-url = none
#let arxiv-url = none
#let code-url = none

#show: template.with(
  title: "Learning Expressive and Compositional Motion Representation via Spectral Skills",
  description: "Spectral skills: a latent command interface for humanoid whole-body control, learned by predicting how motion continues. One frozen controller tracks, plans from language and composes skills.",
  lang: "en",
  full-width-page: true,
  image-path: "/assets/figures/banner.png",
  js-scripts: ("/assets/media-lazy.js", "/assets/demo-embed.js", "/assets/clip-picker.js", "/assets/lightbox.js"),
)

// ---------------------------------------------------------------------------
// Page components
// ---------------------------------------------------------------------------

#let action(href, label, icon: none, secondary: false) = {
  let cls = "paper-btn" + if secondary { " is-secondary" } else { "" }
  if href == none {
    html.span(class: cls + " is-disabled", title: "Coming soon")[
      #if icon != none { html.span(class: "proj-icon " + icon)[] }
      #label
    ]
  } else if href.starts-with("#") {
    html.a(href: href, class: cls)[
      #if icon != none { html.span(class: "proj-icon " + icon)[] }
      #label
    ]
  } else {
    html.a(href: href, class: cls, target: "_blank", rel: ("noopener", "noreferrer"))[
      #if icon != none { html.span(class: "proj-icon " + icon)[] }
      #label
    ]
  }
}

// A chapter: heading plus a one-sentence lede. The lede carries the claim of
// the section, so a reader who only skims headings and ledes gets the story.
#let section(id, title, lede: none) = {
  html.h2(id: id)[#title]
  if lede != none { html.p(class: "lede")[#lede] }
}

// Headline number with its comparison line.
#let stat(value, unit, label, versus) = html.div(class: "stat")[
  #html.div(class: "stat-value")[#value#html.small[#unit]]
  #html.div(class: "stat-label")[#label]
  #html.div(class: "stat-versus")[#versus]
]

// Figure on a paper-coloured frame. `size` is the image's pixel size, written
// as width/height attributes so the page does not jump when it loads.
#let figure-card(src, alt: "", title: none, caption: none, size: none) = html.figure(class: "media-card")[
  #html.div(class: "media-frame is-paper")[
    #{
      let attrs = (src: src, alt: alt, loading: "lazy", decoding: "async")
      if size != none { attrs.insert("width", str(size.at(0))); attrs.insert("height", str(size.at(1))) }
      html.elem("img", attrs: attrs)
    }
  ]
  #if title != none or caption != none {
    html.figcaption[
      #if title != none { html.span(class: "media-title")[#title] }
      #if caption != none { html.span(class: "media-caption")[#caption] }
    ]
  }
]

// Robot panel. Clips come from assets/videos/hardware/manifest.json
// ({panel: [{file, label, poster?, thumb?}]}); an empty list renders a slim
// pending frame with the given status, a filled one a player with a
// thumbnail rail (assets/clip-picker.js plays the clips in turn).
#let hw-clips = json("../assets/videos/hardware/manifest.json")
#let hw-panel(key, number, title, claim, status: "Recording this week") = {
  let clips = hw-clips.at(key, default: ())
  let base = "/assets/videos/hardware/"
  let pending = clips.len() == 0
  html.elem("section", attrs: (class: "hw-panel" + if pending { " is-pending" } else { "" }, id: "hw-" + key))[
    #html.div(class: "hw-head")[
      #html.span(class: "hw-num")[#number]
      #html.div(class: "hw-titles")[
        #html.h3[#title]
        #html.p(class: "hw-claim")[#claim]
      ]
      #if pending {
        html.span(class: "hw-status")[#status]
      } else {
        html.elem("span", attrs: (class: "hw-count", "aria-live": "polite"))[#str(clips.len()) clips]
      }
    ]
    #if pending {
      html.div(class: "media-frame is-pending", style: "--aspect: 5 / 1;")[
        #html.span(class: "pending-label")[#status]
      ]
    } else {
      let first = clips.at(0)
      let vattrs = (src: base + first.file, muted: "", playsinline: "", controls: "", preload: "none", "data-autoplay": "true")
      if "poster" in first { vattrs.insert("poster", base + first.poster) }
      html.elem("div", attrs: (class: "clip-picker", "data-panel": key))[
        #html.div(class: "media-frame", style: "--aspect: 16 / 9;")[
          #html.elem("video", attrs: vattrs)
        ]
        #html.div(class: "clip-rail-wrap")[
          #html.elem("button", attrs: (class: "rail-nav is-prev", type: "button", "aria-label": "Previous clip"))[‹]
          #html.div(class: "clip-rail")[
            #for c in clips {
              let a = (class: "clip-thumb", type: "button", "data-src": base + c.file, "aria-label": c.label)
              if "poster" in c { a.insert("data-poster", base + c.poster) }
              html.elem("button", attrs: a)[
                #html.elem("img", attrs: (src: base + c.at("thumb", default: c.at("poster", default: "")), alt: "", loading: "lazy", decoding: "async", width: "320", height: "180"))
                #html.span(class: "clip-label")[#c.label]
              ]
            }
          ]
          #html.elem("button", attrs: (class: "rail-nav is-next", type: "button", "aria-label": "Next clip"))[›]
        ]
      ]
    }
  ]
}

// Comparison player with one tab per case. Cases come from
// assets/videos/compare/manifest.json; every video carries its own panel
// labels, and `aspect` is the video's width / height. A case without a file
// renders a placeholder in the final format.
#let compare-spec = json("../assets/videos/compare/manifest.json")
#let compare-panel(key, title, claim) = {
  let spec = compare-spec.at(key)
  let base = "/assets/videos/compare/"
  let aspect = spec.at("aspect", default: "32 / 9")
  html.elem("div", attrs: (class: "compare", id: "compare-" + key))[
    #html.div(class: "compare-head")[
      #html.h3[#title]
      #html.p(class: "compare-claim")[#claim]
    ]
    #html.div(class: "compare-stage")[
      #for (i, c) in spec.cases.enumerate() {
        let attrs = (class: "compare-case", "data-case": str(i))
        if i > 0 { attrs.insert("hidden", "") }
        html.elem("figure", attrs: attrs)[
          #if c.at("file", default: none) != none {
            let vattrs = (src: base + c.file, muted: "", loop: "", playsinline: "", controls: "", preload: "none", "data-autoplay": "true")
            if c.at("poster", default: none) != none { vattrs.insert("poster", base + c.poster) }
            html.div(class: "media-frame", style: "--aspect: " + aspect + ";")[#html.elem("video", attrs: vattrs)]
          } else {
            html.div(class: "media-frame is-pending", style: "--aspect: " + aspect + ";")[
              #html.span(class: "pending-label")[Video coming soon]
            ]
          }
          #html.figcaption[#html.span(class: "media-caption")[#c.caption]]
        ]
      }
    ]
    #html.elem("div", attrs: (class: "compare-tabs", role: "tablist", "aria-label": title.text))[
      #for (i, c) in spec.cases.enumerate() {
        html.elem("button", attrs: (class: "compare-tab" + if i == 0 { " is-active" } else { "" }, type: "button", role: "tab", "aria-selected": if i == 0 { "true" } else { "false" }, "data-case": str(i)))[#c.title]
      }
    ]
  ]
}

// A single video on a frame at its own aspect ratio, with a caption below.
#let video-card(name, aspect, title, caption) = html.figure(class: "media-card")[
  #html.div(class: "media-frame", style: "--aspect: " + aspect + ";")[
    #html.elem("video", attrs: (src: "/assets/videos/showcase/" + name + ".mp4", poster: "/assets/videos/showcase/" + name + "-poster.jpg", muted: "", loop: "", playsinline: "", controls: "", preload: "none", "data-autoplay": "true"))
  ]
  #html.figcaption[
    #html.span(class: "media-title")[#title]
    #html.span(class: "media-caption")[#caption]
  ]
]

// Studio-lit showcase clip (Isaac PhysX replay of a plant take). The caption
// sits on the video; a click opens it large (assets/lightbox.js).
#let showcase(name, title, caption, feature: false) = html.figure(class: "show-card" + if feature { " is-feature" } else { "" })[
  #html.elem("video", attrs: (src: "/assets/videos/showcase/" + name + ".mp4", poster: "/assets/videos/showcase/" + name + "-poster.jpg", muted: "", loop: "", playsinline: "", preload: "none", "data-autoplay": "true", "data-lightbox": "true", title: "Click to enlarge"))
  #html.figcaption[
    #html.span(class: "show-title")[#title]
    #html.span(class: "show-caption")[#caption]
  ]
]

#let cluster-card(id, name, note) = html.figure(class: "cluster-card")[
  #html.div(class: "cluster-strip")[
    #html.elem("img", attrs: (src: "/assets/figures/cluster_" + id + ".jpg", alt: name + ": five frames of a motion from this cluster", loading: "lazy", decoding: "async", width: "806", height: "304"))
  ]
  #html.figcaption[
    #html.span(class: "cluster-name")[#name]
    #html.span(class: "cluster-note")[#note]
  ]
]

// One ablation: the takeaway on the left, the evidence on the right.
#let finding(letter, title, body, tbl) = html.div(class: "finding")[
  #html.div(class: "finding-text")[
    #if letter != none { html.span(class: "finding-letter")[#letter] }
    #html.h3[#title]
    #html.p[#body]
  ]
  #html.div(class: "finding-table")[#tufted.framed-table(none, tbl)]
]

// Bold every cell of a table row.
#let ours(..cells) = cells.pos().map(c => [*#c*])

#let bibtex = "@inproceedings{anonymous2027spectralskills,
  title     = {Learning Expressive and Compositional Motion Representation via Spectral Skills},
  author    = {Anonymous},
  booktitle = {Submitted to the International Conference on Learning Representations (ICLR)},
  year      = {2027},
  note      = {Under review}
}"

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

#set math.equation(numbering: none)

#tufted.full-width[
  #html.div(class: "paper-page")[

    // ----------------------------------------------------------------- hero
    #html.div(class: "paper-hero")[
      #html.span(class: "paper-kicker")[Under review at ICLR 2027]
      #html.h1(class: "paper-title")[Learning Expressive and Compositional Motion Representation via Spectral Skills]
      #html.p(class: "paper-subtitle")[
        What should a high-level behavior model send to a whole-body controller? We learn the command, a spectral skill, by predicting how motion continues. One frozen controller then tracks diverse motion, follows a language planner, and composes new behaviors by steering a base skill along spectral directions.
      ]
      #html.p(class: "paper-byline")[Anonymous authors #html.span(class: "dot")[·] double-blind review]
      #html.div(class: "paper-actions")[
        #action(paper-url, [Paper], icon: "icon-paper")
        #action(arxiv-url, [arXiv], icon: "icon-arxiv")
        #action(code-url, [Code], icon: "icon-project")
        #action("#hardware", [Robot videos], icon: "icon-video", secondary: true)
        #action("#bibtex", [BibTeX], secondary: true)
      ]
    ]

    #figure-card(
      "/assets/figures/teaser.png",
      alt: "One simulated Unitree G1 walks a loop, switching skills (stand, walk, jog, turning walk) and adding or removing steering (right arm up, turn, fast, slow, arms down) along the way.",
      title: [One frozen controller, one loop],
      caption: [The robot switches skills (→) and adds or removes steering (+ / −) without retraining. Physics simulation.],
      size: (2400, 984),
    )

    // ----------------------------------------------------------------- demo
    #section("demo", [Try it], lede: [Steer, mix and chain skills on a simulated G1. The frozen tracker runs live in your browser.])

    #html.elem("div", attrs: (class: "demo-embed", "data-src": "/assets/demo/index.html"))[
      #html.div(class: "demo-cover")[
        #html.elem("video", attrs: (class: "demo-cover-video", src: "/assets/videos/demo-cover.mp4", poster: "/assets/videos/demo-cover-poster.jpg", muted: "", loop: "", playsinline: "", preload: "none", "data-autoplay": "true", "aria-hidden": "true"))
        #html.div(class: "demo-cover-body")[
          #html.span(class: "demo-cover-kicker")[Interactive demo]
          #html.div(class: "demo-cover-title")[Steer the tracker along spectral directions]
          #html.p(class: "demo-cover-text")[Spectral directions, skill mixing, chaining and pushes on one frozen policy. About 45 MB on launch.]
          #html.div(class: "demo-cover-actions")[
            #html.button(class: "paper-btn demo-launch", type: "button")[#html.span(class: "proj-icon icon-video")[] Launch the demo]
            #html.a(class: "paper-btn is-secondary", href: "/assets/demo/index.html", target: "_blank", rel: "noopener")[Open in a new tab]
          ]
        ]
      ]
    ]

    #html.p(class: "demo-note")[The policy runs in ONNX Runtime Web and the physics in MuJoCo compiled to WebAssembly, 50 Hz control on 200 Hz physics. A demonstration, not a benchmark.]

    // ------------------------------------------------------------- hardware
    #section("hardware", [On the robot], lede: [One frozen controller on a Unitree G1: tracking, chaining, composition and language-directed control.])
    #hw-panel("tracking", "01", [Tracking], [Diverse whole-body motions from retargeted motion capture.], status: "Clips being prepared")
    #hw-panel("chaining", "02", [Skill chaining], [Skills switched at run time by changing the commanded skill.])
    #hw-panel("composition", "03", [Skill composition], [A base skill steered along spectral directions on the robot.])
    #hw-panel("language", "04", [Language-directed control], [A language-conditioned planner predicts skills; the controller executes them.], status: "Planned")

    // --------------------------------------------------------------- method
    #section("method", [Method], lede: [A spectral skill is a 64-D summary of a 0.2 s motion segment, learned by predicting the motion that follows. It enters the predictor only through an affine map.])
    #figure-card(
      "/assets/figures/overview.png",
      alt: "Method overview. (a) Along time, a past context X, an encoded segment B and a future Y; F_theta embeds X, the encoder maps B to the skill, mu_theta embeds Y, and the model scores the future with P_theta(dY | X, Z) proportional to exp of the inner product of F_theta(X) transposed times (A Z + b) with mu_theta(Y), times nu(dY). (b) One interface for tracking, language-conditioned planning and steering.",
      title: [Predictive spectral skills as a shared command interface],
      caption: [(a) The encoder is trained with a factorized diffusion model that predicts the next motion from the current context and the skill. (b) The same frozen controller takes skills from reference tracking, from a language planner, or from a base skill steered along spectral directions.],
      size: (2600, 834),
    )
    #html.div(class: "split golden")[
      #html.div(class: "prose")[
        #html.p[An encoder $E_psi$ maps a 10-frame segment $B$ to a skill $z$. A spectral model scores the motion $Y$ that follows a context $X$:]
        $ bb(P)_theta (d Y mid(|) X, cal(Z)) prop exp lr(chevron.l F_theta (X)^top (bold(A) cal(Z) + bold(b)), mu_theta (Y) chevron.r) nu(d Y) $
        #html.p[The skill enters only through $bold(A) cal(Z) + bold(b)$, so the predictor's response to steering the skill is exactly linear. At a fixed context $xi$ the Jacobian $J_xi = partial hat(Y)_xi slash partial z$ does not depend on $z$, and the eigenvectors $v_k$ of the response Gram $C = 1/N sum_i J_(xi_i)^top J_(xi_i)$, ranked by predicted response energy rather than behavioral importance, are the spectral directions along which a skill is steered:]
        $ z_t^"steer" = z_t^"base" + V_cal(K) eta(t) $
        #html.p[A 50 Hz controller, trained with PPO on the frozen encoder, executes skills. The exactness holds for the predictor; how the robot responds is measured.]
      ]
      #html.dl(class: "kv")[
        #html.dt[Robot]#html.dd[29-DoF Unitree G1; Isaac Lab, 200 Hz physics, 50 Hz control]
        #html.dt[Skill]#html.dd[one 64-D continuous skill per 10-frame window, encoder frozen after pretraining]
        #html.dt[Predictor]#html.dd[bilinearly factorized conditional diffusion model]
        #html.dt[Controller]#html.dd[PPO, $5 times 10^10$ simulated frames for the tracking results; composition, chaining, the robot and the demo use a deployment version trained further, to $8.95 times 10^10$ frames, with hardware-oriented regularization and extra domain randomization (encoder unchanged); the planning study uses earlier 256-D and 64-D FSQ skill controllers from an interface study, not the affine spectral model]
        #html.dt[Planner]#html.dd[conditional flow matching (GR00T action-head architecture) over skill chunks, from language and robot history]
      ]
    ]

    // ------------------------------------------------------------- tracking
    #section("tracking", [Tracking], lede: [Against the released SONIC tracker on 4,096 motions, spectral skills cut global joint error by 62 % at comparable success.])
    #html.div(class: "stat-band")[
      #html.p(class: "stat-band-label")[Same setting and clips as SONIC v1.1, 4,096-motion set]
      #html.div(class: "stat-row")[
        #stat([70.5], [mm], [global joint error, MPJPE-G], [SONIC: 187.9 mm])
        #stat([20.5], [mm], [local joint error, MPJPE-L], [SONIC: 26.7 mm])
        #stat([98.3], [%], [success rate], [SONIC: 98.9 %])
        #stat([≈12], [×], [fewer simulated frames], [5×10¹⁰ vs 6.3×10¹¹ reported for SONIC's largest tracker])
      ]
    ]
    #finding(none, [Where the gap comes from], [SONIC reproduces body configurations well but drifts from the commanded trajectory: root drift is 98 % of its squared global error, and its root error grows at 36 mm/s against 10 mm/s for ours. Matched-budget ablations point to predictive supervision as the main source of the gain: an encoder of the same architecture trained by reconstruction keeps local accuracy but has 2.8 times the global error.])[
      #table(
        columns: 4,
        table.header([Method], [SR ↑], [MPJPE-L ↓], [MPJPE-G ↓]),
        table.cell(colspan: 4)[_124-motion capability set_],
        [SONIC], [100.00], [23.79], [173.92],
        ..ours([Ours], [100.00], [18.22], [65.06]),
        table.cell(colspan: 4)[_4,096-motion evaluation set_],
        [SONIC], [*98.88*], [26.74], [187.86],
        [*Ours*], [98.27], [*20.54*], [*70.51*],
      )
    ]
    #figure-card(
      "/assets/figures/global_tracking.png",
      alt: "Root position error over the first 8 seconds for ours and SONIC, error decomposition over successful clips, and per-clip mean root error with ours below the equality line.",
      title: [Global root tracking, ours vs SONIC],
      caption: [(a, b) Root position error over the first 8 s of every clip both methods complete that lasts at least 8 s (35 of the 124-motion set, 1,057 of the 4,096-motion set): mean and interquartile range. (c) MPJPE-L, root drift and MPJPE-G. (d) Mean root error per clip; the dashed line is equality.],
      size: (1093, 859),
    )
    #html.p(class: "demo-note")[On LAFAN1, trained on the same 40 clips as BFM-Zero, our controller completes 17 of the 40 clips against none for BFM-Zero, with 35.7 against 72.0 mm local error over the first 15 s. Each method runs in its own simulator.]

    // ------------------------------------------------------------ structure
    #section("structure", [The skill space], lede: [The skills of 129,785 motions group by behavior. Steering along spectral directions moves a walk out of every walking group, while its nearest data stay plain walks: the composition is not retrieved.])
    #figure-card(
      "/assets/figures/skill_space.png",
      alt: "Five panels: t-SNE of the skills of all clips, colored by action; the walking region; a walk projected onto the arm and turn directions as it is steered along arm, turn and foot-clearance directions; the nearest corpus motions per stage; and the distance of the executed motion to the corpus.",
      title: [Steering composes skills that are rare in the data],
      caption: [(a) Skills of all 129,785 clips (t-SNE), colored by action. (b) Walking region. (c) A walk steered along arm, turn and foot-clearance directions in sequence. (d) Nearest 20 corpus motions per stage; hatched: executed motion. (e) Distance of the executed motion to the corpus; numbers: corpus windows that show the combination, of 1.7 million.],
      size: (1655, 345),
    )
    #html.div(class: "video-pair")[
      #video-card("walk_ladder", "1280 / 966", [Walk: directions added, then released], [Right arm, turn and high steps are added to a 20 s walk one at a time (a = 2, 1.2, 1.2) and released together. Only 21 of 1.7 million one-second data windows show all three at once.])
      #video-card("jog_ladder", "1280 / 966", [Jog: the same steering ladder], [The same steering schedule on a jog.])
    ]

    // ---------------------------------------------------------- composition
    #section("composition", [Composition], lede: [Steering a base skill along one spectral direction changes one attribute while the base skill continues. The directions are computed from the trained model, without labels or retraining; what each one does is measured by running it.])
    #figure-card(
      "/assets/figures/composition_tiles.png",
      alt: "Tiles of rendered motion: rows walk, jog, squat and backward walk; columns base, right arm up, high steps, turn, and arm plus turn.",
      title: [One controller, many composed skills],
      caption: [Four base skills, each steered along the right-arm direction, high steps, a turn, and arm and turn together. Three poses from each executed run, older ones faded. Isaac PhysX.],
      size: (3394, 638),
    )
    #finding(none, [Catalog of spectral directions], [Of the 64 directions, the leading ones are arm gestures and later ones mostly turn the robot. Under a strict test (both signs, correlation with the prediction at least 0.7, at least 60 % of the change on the intended body part), 8 to 12 directions qualify per base and amplitude in a MuJoCo deployment simulator with sensor noise. For three tested pairs, the response to a pair agrees with the sum of the single responses (cosine 0.992 to 0.996; 0.976 for a three-direction case); additivity degrades when several directions overlap.])[
      #table(
        columns: 2,
        table.header([Direction (walk, a = 2)], [Measured effect]),
        [Left arm raise], [shoulder pitch ±0.86 rad],
        [Right arm raise], [shoulder pitch ±0.90 rad],
        [Both arms], [shoulder pitch ±0.67 rad],
        [Right arm yaw], [shoulder yaw ±0.43 to 0.51 rad (a = 2.5 to 3.5, some turning)],
        [Arms out], [roll +0.45 rad per side, +0.43 (carry)],
        [High steps], [swing apex 15 → 36 cm (left), 14 → 32 cm (right)],
        [Turn], [±130° in 4 s, stride unchanged (deployment simulator)],
        [Speed], [+0.33 m/s, 6° heading change (a = 3)],
      )
    ]

    #compare-panel("steer", [The same targets, four interfaces], [Ours, a SONIC token direction, a matched joint offset under our policy, and BFM-Zero's reward prompts, each steering a walk. Kinematic replays of each method's own rollout in one renderer, synced at the onset of steering. Ours and the joint offset run in Isaac PhysX, SONIC in a MuJoCo deployment simulator with measured sensor noise, BFM-Zero in its own MuJoCo simulator; one seed each.])
    #figure-card(
      "/assets/figures/bfm_vs_ours.png",
      alt: "Ours (top) and BFM-Zero (middle) steering a walk to raise the right arm, spread the arms, speed up and turn, with executed poses, ground paths and a top view of each path.",
      title: [Ours vs BFM-Zero: executed poses and paths],
      caption: [Both reach single targets, and both arm raises also turn the walk beyond that method's plain walk (ours +22°, BFM-Zero +59°). BFM-Zero depends on the states its reward prompt retrieves: without the 0.85 % of its motion bank that shows walking with raised arms, its walk-and-raise prompt stops walking. Our arm direction, rebuilt from a Gram without every such clip (the model itself was still trained on them), barely changes. The two ablations act at different stages, and the methods run in different simulators on different base walks.],
      size: (1650, 1193),
    )
    #compare-panel("forcing", [Spectral directions vs joint-space forcing], [Left: steering along a spectral direction. Middle and right: the same change as a joint offset under the same policy, on the action and on the servo target. The offsets can pose an arm but act outside the policy: on the action they fall in 14 of 66 matched runs over three seeds, against none of the matched steering runs (three steered high-step runs that fell are left out of the set), and they do not carry gait changes.])
    #compare-panel("chaining", [Chaining against SONIC], [Skills switched by changing the commanded skill, with 0.04 s transitions. Same source segments, initial pose and timing for both controllers. Switches are smoother with spectral skills than with SONIC's token: lower RMS joint acceleration in 36 of 42 chained runs and in all 13 two-step switches.])

    #html.div(class: "compare-head")[
      #html.h3[Choreographies]
      #html.p(class: "compare-claim")[Four short pieces from expressive motion-capture skills, chained by switching the commanded skill and steered along spectral directions, on one frozen controller. Each shown run is open loop in Isaac PhysX and does not fall; labels mark each command (→ switch skill, + add a direction, − remove it).]
    ]
    #html.div(class: "video-grid")[
      #video-card("seq_matchday", "16 / 9", [Match day], [Side stretch, high knees, jog, kick, fist pump. While jogging, the right arm rises and the run turns about 80°; both directions are released before the kick.])
      #video-card("seq_movingday", "16 / 9", [Moving day], [A walk with the right arm up and high steps, a box picked up, carried around a corner along the turn direction, placed high, then the hands dusted off.])
      #video-card("seq_party", "16 / 9", [Party guest], [Walk on with a brief right-arm raise and a turn to face the room, YMCA, Macarena, a bow, then walk off waving with the left arm while turning.])
      #video-card("seq_boxing", "16 / 9", [Title bout], [Shadow boxing; mid-bout the turn direction pivots the boxer about 140° to a new opponent. Then a victory pose and a fist to the chest with the right arm raised.])
    ]

    // -------------------------------------------------------------- planning
    #section("planning", [Language planning], lede: [In a planning study with an earlier 256-D skill controller (not the affine spectral model), a language planner that predicts skills reaches 91.1 % closed-loop success against 77.1 % when it predicts explicit frames that are re-encoded, at the same re-plan interval (N = 10) and with the same planner, data and budget. Global error is 230 against 425 mm.])
    #finding(none, [Predict the skill, not the trajectory], [A language-conditioned planner sees the instruction and the achieved robot states and predicts the next skill chunk. Predicting skills is compared with predicting an explicit root-and-joint trajectory that the frozen encoder re-encodes, and with an explicit tracker without encoder. $N$: re-plan interval in control steps; compare routes at the same $N$. These rows use an earlier 256-D continuous skill controller from an interface study, not the affine spectral model; with a 64-D FSQ skill controller from the same study (hold 10) the gap is smaller: 90.4 % success for predicted skills with temporal ensembling (87.7 % without) against 90.2 % for explicit re-encoding.])[
      #table(
        columns: 5,
        table.header([Route], [$N$], [MPJPE-L ↓], [MPJPE-G ↓], [SR ↑]),
        table.cell(colspan: 5)[_Earlier continuous skill controller (256-D)_],
        [Oracle skills], [–], [17.19], [51.7], [1.000],
        ..ours([Skills], [30], [38.41], [251.2], [0.914]),
        ..ours([Skills], [10], [42.83], [230.2], [0.911]),
        [Explicit, re-encoded], [10], [60.19], [425.1], [0.771],
        [Explicit, re-encoded], [21], [88.64], [796.8], [0.546],
        table.cell(colspan: 5)[_Explicit tracker (38-D × 30, no encoder)_],
        [Oracle], [–], [17.64], [–], [1.000],
        [Explicit → explicit], [10], [116.46], [704.9], [0.525],
        [Explicit → explicit], [30], [117.42], [707.1], [0.516],
      )
    ]

    // ------------------------------------------------------------ ablations
    #section("ablations", [Interface ablations], lede: [What makes a skill a good command. Every arm shares one tracker recipe and 2×10⁹ simulated frames and is scored on the same 4,096 clips.])
    #html.p(class: "metric-key")[SR: success rate, % #html.span(class: "dot")[·] MPJPE-L, MPJPE-G: local and global mean per-joint position error, mm #html.span(class: "dot")[·] ours in bold]

    #finding("A", [Predict the whole future chunk], [Supervising with the motion over the full prediction interval beats compressing the future into one state or one skill.])[
      #table(
        columns: 4,
        table.header([Prediction target], [SR ↑], [MPJPE-L ↓], [MPJPE-G ↓]),
        ..ours([Ours (future chunk)], [92.85], [24.47], [99.51]),
        [End-point], [91.48], [26.24], [128.32],
        [End-point, deterministic], [91.92], [26.25], [110.77],
        [Next skill], [92.46], [25.32], [102.42],
      )
    ]
    #finding("B", [Pretrain offline, predictively], [Offline predictive pretraining gives the best global tracking; reconstruction keeps local pose but drifts; learning the encoder jointly with the policy is weakest among the viable continuous and FSQ bottlenecks.])[
      #table(
        columns: 5,
        table.header([Representation], [Training], [SR ↑], [MPJPE-L ↓], [MPJPE-G ↓]),
        ..ours([Ours], [offline, cont. 64], [92.85], [24.47], [99.51]),
        [Ours], [offline, cont. 256], [92.77], [24.68], [104.02],
        [Ours], [offline, FSQ], [89.28], [31.19], [108.87],
        [Ours], [offline, categorical], [68.48], [46.97], [273.29],
        [Reconstruction], [offline, cont.], [93.53], [22.93], [278.98],
        [Reconstruction], [offline, FSQ], [93.68], [22.50], [238.12],
        [Reconstruction], [offline, VQ], [5.10], [62.79], [909.34],
        [Reconstruction], [joint, cont.], [84.69], [35.68], [387.05],
        [Reconstruction + PG], [joint, cont.], [88.92], [30.82], [418.26],
        [Reconstruction + PG], [joint, FSQ], [86.67], [30.69], [420.71],
        [Reconstruction + PG], [joint, VQ], [87.48], [32.29], [390.04],
      )
    ]
    #finding("C", [Continuous, dense, robot-centered], [Width barely matters; learned codebooks are unstable; the encoder wants a dense, finite window of positions in the robot's heading frame.])[
      #table(
        columns: 5,
        table.header([Design axis], [Variant], [SR ↑], [MPJPE-L ↓], [MPJPE-G ↓]),
        ..ours([Ours], [cont. 64-D, horizon 10, robot heading], [92.85], [24.47], [99.51]),
        [Skill width], [cont. 128-D], [92.90], [24.79], [99.81],
        [Skill width], [cont. 256-D], [92.77], [24.68], [104.02],
        [Bottleneck], [FSQ 64×32], [89.28], [31.19], [108.87],
        [Codebook], [Gumbel 64×32], [69.60], [44.03], [180.60],
        [Codebook], [categorical 64×32], [68.48], [46.97], [273.29],
        [Codebook], [VQ-EMA], [0.78], [125.21], [678.48],
        [Encoder input], [\+ joint velocity], [53.30], [54.85], [528.55],
        [Encoder input], [stride 5], [73.56], [37.17], [147.36],
        [Encoder input], [full window], [92.63], [24.97], [111.85],
        [Encoder input], [horizon 5], [91.58], [25.93], [96.84],
        [Encoder input], [horizon 20], [56.69], [54.93], [635.31],
        [Anchoring], [robot frame], [92.68], [24.60], [109.21],
        [Anchoring], [expert heading], [91.82], [31.57], [292.63],
      )
    ]

    // --------------------------------------------------------------- bibtex
    #section("bibtex", [BibTeX])
    #html.div(class: "bibtex")[
      #raw(bibtex, block: true, lang: "bibtex")
    ]
  ]
]
