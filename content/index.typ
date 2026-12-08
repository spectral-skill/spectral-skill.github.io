#import "../config.typ": template, tufted

// Double-blind review: the page names no authors, affiliations or links that
// identify them, and no venue. Both are added back for the camera-ready version.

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
  js-scripts: ("/assets/page-nav.js", "/assets/media-lazy.js", "/assets/demo-embed.js", "/assets/clip-picker.js", "/assets/lightbox.js"),
)

// ---------------------------------------------------------------------------
// Page components
// ---------------------------------------------------------------------------

#let action(href, label, icon: none, secondary: false, primary: false) = {
  let cls = "paper-btn" + if secondary { " is-secondary" } else { "" } + if primary { " is-primary" } else { "" }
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

// A chapter: heading on the left, a one-sentence lede on the right. The lede
// carries the claim of the section, so a reader who only skims headings and
// ledes gets the story. The id sits on the wrapper; assets/page-nav.js marks
// the matching navigation link while the chapter is being read.
#let section(id, title, lede: none) = html.div(class: "section-head" + if lede == none { " is-plain" } else { "" }, id: id)[
  #html.h2[#title]
  #if lede != none { html.p(class: "lede")[#lede] }
]

// Headline number with its comparison line. `pair` is (ours, baseline) in the
// same unit; it draws two bars to scale, in the colours the paper's figures
// use for the two methods.
#let stat(value, unit, label, versus, pair: none, baseline: "SONIC") = html.div(class: "stat")[
  #html.div(class: "stat-value")[#value#html.small[#unit]]
  #html.div(class: "stat-label")[#label]
  #if pair != none {
    let top = calc.max(pair.at(0), pair.at(1))
    let width(v) = "--w: " + str(calc.round(100 * v / top, digits: 1)) + "%;"
    html.elem("div", attrs: (class: "stat-bars", "aria-hidden": "true"))[
      #html.div(class: "stat-bar is-ours")[#html.span(class: "stat-bar-name")[Ours]#html.span(class: "stat-bar-track")[#html.span(class: "stat-bar-fill", style: width(pair.at(0)))[]]]
      #html.div(class: "stat-bar is-other")[#html.span(class: "stat-bar-name")[#baseline]#html.span(class: "stat-bar-track")[#html.span(class: "stat-bar-fill", style: width(pair.at(1)))[]]]
    ]
  }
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

// Studio-lit showcase clip (Isaac PhysX replay of a deployment-simulator run). The caption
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

#let bibtex = "@misc{anonymous2027spectralskills,
  title  = {Learning Expressive and Compositional Motion Representation via Spectral Skills},
  author = {Anonymous},
  year   = {2027},
  note   = {Submitted, under review}
}"

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

#set math.equation(numbering: none)

#tufted.full-width[
  #html.div(class: "paper-page")[

    // ----------------------------------------------------------------- hero
    #html.div(class: "paper-hero")[
      #html.span(class: "paper-kicker")[Submitted #html.span(class: "dot")[·] under review]
      #html.h1(class: "paper-title")[Learning Expressive and Compositional Motion Representation via #html.span(class: "title-accent")[Spectral Skills]]
      #html.p(class: "paper-subtitle")[
        What should a high-level behavior model send to a whole-body controller? We learn the command, a spectral skill, by predicting how motion continues. One frozen controller then tracks diverse motion, follows a language planner, and composes new behaviors by steering a base skill along spectral directions.
      ]
      #html.p(class: "paper-byline")[Anonymous authors #html.span(class: "dot")[·] double-blind review]
      #html.div(class: "paper-actions")[
        #action("#demo", [Live demo], icon: "icon-play", primary: true)
        #action("#hardware", [Robot videos], icon: "icon-video")
        #action(paper-url, [Paper], icon: "icon-paper")
        #action(arxiv-url, [arXiv], icon: "icon-arxiv")
        #action(code-url, [Code], icon: "icon-project")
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
      alt: "Method overview. (a) Along time, three consecutive windows: a context X spanning P frames, a segment B spanning H frames and a continuation Y spanning L frames; F_theta embeds X, the encoder E_psi maps B to the skill z, mu_theta embeds Y, and the model scores the continuation with P_theta(dY | X, Z) proportional to exp of the inner product of F_theta(X) transposed times (A Z + b) with mu_theta(Y), times nu(dY), affine in Z. (b) One interface: a skill from a reference motion through the encoder, a chunk of skills from a language planner, or a base skill steered along spectral directions (arm, speed, turn) goes to one controller that outputs actions a from observations o.",
      title: [Predictive spectral skills as a shared command interface],
      caption: [(a) A context $X$ ($P$ frames), a segment $B$ ($H$ frames) and a continuation $Y$ ($L$ frames). The encoder maps $B$ to a skill $z$ and is trained with a factorized diffusion model that predicts $Y$ from $X$ and $z$. (b) The same frozen controller takes skills from reference tracking, from a language planner, or from a base skill steered along spectral directions.],
      size: (2600, 834),
    )
    #html.div(class: "split golden")[
      #html.div(class: "prose")[
        #html.p[Each sample cuts a motion into a context $X$ of $P$ frames, a segment $B$ of $H$ frames and a continuation $Y$ of $L$ frames; the encoder maps the segment to a skill:]
        $ X_k &= x_(t_k - P + 1 : t_k), quad B_k = x_(t_k : t_k + H - 1), \
          Y_k &= x_(t_k + H : t_k + H + L), quad z_k = E_psi (B_k) $
        #html.p[A spectral model scores the continuation given the context and the skill:]
        $ & bb(P)_theta (d Y mid(|) X, cal(Z)) \
          & quad prop exp lr(chevron.l F_theta (X)^top (bold(A) cal(Z) + bold(b)), mu_theta (Y) chevron.r) nu(d Y) $
        #html.p[It is learned by denoising $Y^tau = alpha_tau Y + sigma_tau epsilon$ with a noise predictor of the same factorized form:]
        $ D_theta (X, z, Y^tau, tau) &= M_theta (Y^tau, tau)^top F_theta (X)^top (bold(A) z + bold(b)), \
          cal(L)_"pred" &= bb(E) [ norm(D_theta (X, z, Y^tau, tau) - epsilon)^2 ] $
        #html.p[The skill enters only through $bold(A) z + bold(b)$. At a fixed context $xi = (X, Y^tau, tau)$, the response of the denoised prediction $hat(Y)_xi$ to the skill is therefore exact and does not depend on $z$:]
        $ J_xi = (partial hat(Y)_xi) / (partial z) = - sigma_tau / alpha_tau M_theta (Y^tau, tau)^top F_theta (X)^top bold(A) $
        #html.p[The eigenvectors $v_k$ of the response Gram $C$ over $N$ contexts are the spectral directions: orthonormal, each maximizing the mean squared predicted response $v^top C v$ among the directions orthogonal to the earlier ones. They are ranked by predicted response, not by usefulness.]
        $ C = 1/N sum_(i=1)^N J_(xi_i)^top J_(xi_i), quad C v_k = lambda_k v_k $
        #html.p[A base skill is steered by adding directions with time-varying amplitudes:]
        $ z_t^"steer" = z_t^"base" + V_cal(K) eta(t) $
        #html.p[A 50 Hz controller, trained with PPO on the frozen encoder, executes skills. The exactness holds for the predictor; how the robot responds is measured.]
      ]
      #html.dl(class: "kv")[
        #html.dt[Robot]#html.dd[29-DoF Unitree G1; Isaac Lab, 200 Hz physics, 50 Hz control]
        #html.dt[Skill]#html.dd[one 64-D continuous skill per 10-frame window, encoder frozen after pretraining]
        #html.dt[Predictor]#html.dd[bilinearly factorized conditional diffusion model]
        #html.dt[Controller]#html.dd[PPO, $5 times 10^10$ simulated frames for the tracking results; composition, chaining, the robot and the demo use a deployment version trained further, to $8.95 times 10^10$ frames, with hardware-oriented regularization and extra domain randomization (encoder unchanged); the planning study uses an earlier 256-D skill controller and a 38-D explicit controller from an interface study, not the affine spectral model]
        #html.dt[Planner]#html.dd[conditional flow matching (GR00T action-head architecture) over skill chunks, from language and robot history]
      ]
    ]

    // ------------------------------------------------------------- tracking
    #section("tracking", [Tracking], lede: [Against the released SONIC tracker on 4,096 motions, spectral skills cut global joint error by 62 % at comparable success.])
    #html.div(class: "stat-band")[
      #html.p(class: "stat-band-label")[Same setting and clips as SONIC v1.1, 4,096-motion set]
      #html.div(class: "stat-row")[
        #stat([70.5], [mm], [global joint error, MPJPE-G], [SONIC: 187.9 mm], pair: (70.5, 187.9))
        #stat([20.5], [mm], [local joint error, MPJPE-L], [SONIC: 26.7 mm], pair: (20.5, 26.7))
        #stat([98.3], [%], [success rate], [SONIC: 98.9 %], pair: (98.3, 98.9))
        #stat([≈12], [×], [fewer simulated frames], [5×10¹⁰ vs 6.3×10¹¹ reported for SONIC's largest tracker], pair: (5, 63))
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
    #section("structure", [The skill space], lede: [The skills of 129,785 motions group by behavior. Steering along spectral directions moves a walk away from the data, step by step, and the walk returns to the data when the steering is released.])
    #figure-card(
      "/assets/figures/skill_space.png",
      alt: "Four panels. (a) t-SNE map of the skills of all 129,785 clips, colored by motion kind (walk, jog, jump, dance, crawl, stand). (b) The walking corner of the map, with forward, sideways, turning and arm-action walks. (c) A walk steered along the arm, turn and high-step directions, projected onto the arm and turn directions, over contours of corpus walks that raise an arm, turn, or both. (d) Distance from the robot's motion, encoded again, to the nearest corpus skill over time; it rises with each added direction and drops back when the steering is released, while the unsteered walk (dashed) stays flat.",
      title: [Steering composes skills rarely seen in the data],
      caption: [(a) Map of all 129,785 clips (t-SNE), colored by motion kind. (b) Walking corner. (c) A walk steered along the arm, turn and high-step directions in sequence, shown on the arm and turn directions; contours: corpus walks that raise an arm or turn. (d) Distance from the robot's motion, encoded again, to the nearest corpus skill over time; dashed: unsteered.],
      size: (2000, 413),
    )
    #html.div(class: "video-pair")[
      #video-card("walk_ladder", "1280 / 966", [Walk: directions added, then released], [Right arm, turn and high steps are added to a 20 s walk one at a time (a = 2, 1.2, 1.2) and released together.])
      #video-card("jog_ladder", "1280 / 966", [Jog: the same steering ladder], [The same steering schedule on a jog.])
    ]

    // ---------------------------------------------------------- composition
    #section("composition", [Composition], lede: [Steering a base skill along one spectral direction changes one attribute while the base skill continues. The directions are computed from the trained model, without labels or retraining; what each one does is measured by running it.])
    #figure-card(
      "/assets/figures/composition_tiles.png",
      alt: "Tiles of rendered motion: rows walk, jog, squat and backward walk; columns base, right arm, high steps, turn, and arm plus turn.",
      title: [One controller, many composed skills],
      caption: [Four base skills, each steered along the right-arm direction, high steps, a turn, and arm and turn together. Three poses from each executed run, older ones faded. Isaac PhysX.],
      size: (2600, 497),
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
    #section("planning", [Language planning], lede: [A language planner that predicts skills reaches 91.1~% closed-loop success against 77.1~% for a planner whose predicted frames are re-encoded, at matched N~=~10 with the same planner architecture and budget; at N~=~1 the order reverses. The controllers come from an earlier interface study, not the affine spectral model.])
    #finding(none, [Skills or frames as the planner's output], [A language-conditioned planner sees the instruction and the achieved robot states and samples 30 skills; the controller executes the first $N$, then the planner is called again. Predicting skills is compared with predicting explicit frames that the frozen encoder re-encodes, and with an explicit controller without encoder. At matched $N = 10$, skills lower MPJPE-L by 29~% and raise success from 77.1~% to 91.1~% relative to re-encoded frames. At $N = 1$ the order reverses: 50.76 against 41.64~mm and 84.3~% against 94.5~%. The controllers are from an earlier interface study, not the affine spectral model. 560 episodes on the 28 training instruction-motion pairs.])[
      #table(
        columns: 4,
        table.header([Route], [$N$], [MPJPE-L ↓], [SR ↑]),
        table.cell(colspan: 4)[_Skill controller (256-D)_],
        [Oracle], [–], [17.19], [1.000],
        ..ours([Skills (140 episodes)], [1], [50.76], [0.843]),
        ..ours([Skills], [10], [42.83], [0.911]),
        ..ours([Skills], [30], [38.41], [0.914]),
        [Re-encoded frames], [1], [41.64], [0.945],
        [Re-encoded frames], [10], [60.18], [0.771],
        [Re-encoded frames], [21], [88.64], [0.546],
        table.cell(colspan: 4)[_Explicit controller (38-D frame, no encoder)_],
        [Explicit frames], [10], [116.46], [0.525],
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
