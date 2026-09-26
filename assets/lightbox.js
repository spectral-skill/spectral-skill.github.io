/**
 * Click (or Enter on) a video marked data-lightbox to watch it large, with
 * controls. Escape, the close button or a click outside the video closes it.
 */
(function () {
    let opener = null;

    function caption(video) {
        const fig = video.closest("figure");
        if (!fig) return "";
        return Array.from(fig.querySelectorAll("figcaption span"))
            .map((s) => s.textContent.trim())
            .filter(Boolean)
            .join(" · ");
    }

    function open(video) {
        opener = video;
        const box = document.createElement("div");
        box.className = "lightbox";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        const fig = document.createElement("figure");
        fig.className = "lightbox-figure";
        const big = document.createElement("video");
        big.src = video.currentSrc || video.src;
        if (video.poster) big.poster = video.poster;
        big.controls = true; big.autoplay = true; big.muted = true; big.loop = true; big.playsInline = true;
        const cap = document.createElement("figcaption");
        cap.className = "lightbox-caption";
        cap.textContent = caption(video);
        box.setAttribute("aria-label", cap.textContent || "Video");
        fig.append(big, cap);
        const close = document.createElement("button");
        close.className = "lightbox-close";
        close.type = "button";
        close.setAttribute("aria-label", "Close");
        close.textContent = "×";
        box.append(fig, close);

        const shut = () => {
            document.removeEventListener("keydown", onKey);
            box.remove();
            document.documentElement.classList.remove("has-lightbox");
            opener?.focus({ preventScroll: true });
        };
        const onKey = (e) => { if (e.key === "Escape") shut(); };
        box.addEventListener("click", (e) => { if (e.target === box || e.target === close) shut(); });
        document.addEventListener("keydown", onKey);
        document.body.appendChild(box);
        document.documentElement.classList.add("has-lightbox");
        close.focus();
    }

    function init() {
        for (const v of document.querySelectorAll("video[data-lightbox]")) {
            v.tabIndex = 0;
            v.setAttribute("role", "button");
            v.setAttribute("aria-label", `Enlarge: ${caption(v)}`);
            v.addEventListener("click", (e) => { e.preventDefault(); open(v); });
            v.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(v); }
            });
        }
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
})();
