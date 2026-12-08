#import "math.typ": template-math
#import "refs.typ": template-refs
#import "notes.typ": template-notes
#import "figures.typ": template-figures
#import "layout.typ": full-width, margin-note, framed-block, framed-figure, framed-table, video-embed, local-video
#import "links.typ": template-links
#import "metadata.typ": metadata

/// Main wrapper function for the Tufted blog template.
///
/// Generates the complete HTML page structure including SEO metadata,
/// CSS/JS loading, and header/footer layout.
#let tufted-web(
  header-links: (:),

  /// Short site name shown at the left of the navigation; links to the top.
  nav-brand: none,

  // Meta data
  title: "",
  author: none,
  description: "",
  lang: "zh",
  date: none,
  website-title: "",
  website-url: none,

  // For SEO
  image-path: none,

  // For RSS
  feed-dir: (),

  // Custom header and footer
  header-elements: (),
  footer-elements: (),

  // Custom CSS and JS Scripts
  css: ("/assets/custom.css",),
  js-scripts: (),

  /// Set to true for catalog/CV-style pages whose primary content should use
  /// the broad page area instead of the Tufte text rail.
  full-width-page: false,

  /// Legacy alias for `full-width-page`; keep for older local drafts.
  wide: false,

  /// Set to true for unpublished local drafts. Production builds skip
  /// draft blog posts; draft previews render with noindex metadata.
  draft: false,

  content,
) = {
  // Apply styling
  show: template-math
  show: template-refs
  show: template-notes
  show: template-figures
  show: template-links

  set text(lang: lang)

  let asset-version = "20261208a"
  let is-full-width-page = full-width-page or wide
  let versioned-asset(path) = {
    if path.starts-with("/") and not path.contains("?v=") {
      if path.contains("?") {
        path + "&v=" + asset-version
      } else {
        path + "?v=" + asset-version
      }
    } else {
      path
    }
  }

  html.html(
    lang: lang,
    {
      // Head
      html.head({
        // All metadata
        metadata(
          title: title,
          author: author,
          description: description,
          lang: lang,
          date: date,
          website-title: website-title,
          website-url: website-url,
          image-path: image-path,
          feed-dir: feed-dir,
          draft: draft,
        )

        // load CSS
        let base-css = (
          "https://cdnjs.cloudflare.com/ajax/libs/tufte-css/1.8.0/tufte.min.css",
          "/assets/tufted.css",
          "/assets/theme.css",
        )
        for (css-link) in (base-css + css).dedup() {
          html.link(rel: "stylesheet", href: versioned-asset(css-link))
        }

        // load JS scripts
        let base-js = (
          "/assets/code-blocks.js",
          "/assets/format-headings.js",
          "/assets/theme-toggle.js",
          "/assets/marginnote-toggle.js",
        )
        for (js-src) in (base-js + js-scripts).dedup() {
          html.script(src: versioned-asset(js-src))
        }
      })

      // Body
      html.body({
        // Custom header elements (site header, not navigation)
        html.header(
          class: "site-header",
          {
            for (i, element) in header-elements.enumerate() {
              element
              if i < header-elements.len() - 1 {
                html.br()
              }
            }
          },
        )

        // Add website navigation
        html.header(
          class: "site-header",
          if header-links != none and header-links.len() > 0 {
            html.nav(
              class: "site-nav",
              {
                if nav-brand != none {
                  html.a(href: "#top", class: "nav-brand", nav-brand)
                }
                for (href, title) in header-links {
                  html.a(href: href, title)
                }
              },
            )
          }
        )

        // Main content
        html.article(
          class: if draft {
            if is-full-width-page { "full-width-page draft" } else { "draft" }
          } else if is-full-width-page {
            "full-width-page"
          } else {
            ""
          },
          {
            if draft {
              html.div(class: "draft-banner")[Draft]
            }
            html.section(content)
          },
        )

        // Custom footer elements
        html.footer({
          for (i, element) in footer-elements.enumerate() {
            element
            if i < footer-elements.len() - 1 {
              html.br()
            }
          }
        })
      })
    },
  )
}
