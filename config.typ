#import "tufted-lib/tufted.typ" as tufted

/// Global site template for the project page.
///
/// Built with the Typst + Tufted toolchain (tufted.css, theme.css,
/// custom.css). The page-specific full-width layout lives in
/// `assets/project.css`.
#let template = tufted.tufted-web.with(
  /// In-page navigation. The page is a single scroll, so every link is an
  /// anchor to a section label in `content/index.typ`.
  header-links: (
    "#demo": "Demo",
    "#hardware": "Robot",
    "#method": "Method",
    "#tracking": "Tracking",
    "#structure": "Skill space",
    "#composition": "Composition",
    "#planning": "Planning",
    "#ablations": "Ablations",
    "#bibtex": "BibTeX",
  ),

  nav-brand: "Spectral Skills",

  website-title: "Learning Expressive and Compositional Motion Representation via Spectral Skills",
  /// Kept empty while the submission is under double-blind review.
  author: none,
  description: "Spectral skills: a latent command interface for humanoid whole-body control, learned by predicting how motion continues. One frozen controller tracks, plans from language and composes skills.",
  /// Set to the deployed origin (for example "https://spectral-skills.github.io")
  /// once the site has a home; it enables canonical and Open Graph URLs.
  website-url: none,
  lang: "en",
  feed-dir: (),

  header-elements: (),
  footer-elements: (
    [#html.span(class: "footer-note")[Spectral Skills #html.span(class: "dot")[·] Submitted, under review] #html.a(class: "footer-top", href: "#top")[Back to top ↑]],
  ),

  /// Site-wide stylesheets on top of the Tufted base (tufte.css, tufted.css,
  /// theme.css are always loaded by the template).
  css: ("/assets/custom.css", "/assets/project.css"),
)
