// TODO: figures and figures with captions inside margin notes

#let margin-note(content) = {
  html.span(class: "marginnote", content)
}

// TODO: implement <figure class="fullwidth">
// possible requires introspection or `set html.figure(class: "fullwidth")` support

#let full-width(content) = {
  html.div(class: "fullwidth", content)
}

/// Framed article block that follows the shared Tufte layout rails.
///
/// - kind:      semantic block type, for CSS hooks ("figure" or "table")
/// - placement: "text", "medium", "wide", or "note"
/// - caption:   optional caption rendered below the frame
#let framed-block(body, kind: "figure", placement: "text", caption: none) = {
  let class-name = "tufted-framed tufted-framed-" + kind + " tufted-placement-" + placement

  html.figure(class: class-name)[
    #html.div(class: "tufted-frame")[#body]
    #if caption != none {
      html.figcaption[#caption]
    }
  ]
}

/// Framed figure content using the shared article layout rails.
#let framed-figure(body, caption, placement: "text") = {
  framed-block(
    body,
    kind: "figure",
    placement: placement,
    caption: caption,
  )
}

/// Framed table using the shared article layout rails.
#let framed-table(caption, body, placement: "text") = {
  framed-block(
    body,
    kind: "table",
    placement: placement,
    caption: caption,
  )
}

/// Embed a YouTube (or other) video in a responsive 16:9 container.
///
/// The container matches the Tufte text-column width on desktop and
/// expands to full width on mobile (controlled via CSS).
///
/// - url:   embed URL, e.g. "https://www.youtube.com/embed/VIDEO_ID"
/// - title: accessible iframe title (default "Video")
#let video-embed(url, title: "Video") = {
  html.div(
    class: "video-embed",
    html.iframe(
      src: url,
      title: title,
      loading: "lazy",
      referrerpolicy: "strict-origin-when-cross-origin",
      allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
      allowfullscreen: true,
    ),
  )
}

/// Embed a local video file in a responsive 16:9 container.
///
/// - src:      path to the video file, e.g. "/assets/videos/demo.mp4"
/// - autoplay: start playing automatically (requires muted: true in most browsers)
/// - loop:     whether the video loops (default false)
/// - muted:    whether the video starts muted (default false)
/// - poster:   optional poster image shown before playback starts
#let local-video(src, autoplay: false, loop: false, muted: false, poster: none) = {
  html.div(
    class: "video-embed",
    html.video(
      src: src,
      controls: true,
      autoplay: autoplay,
      loop: loop,
      muted: muted,
      playsinline: true,
      poster: poster,
      preload: "metadata",
    ),
  )
}
