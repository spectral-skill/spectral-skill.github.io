/**
 * Pickers on the project page.
 *
 * Robot panels (.clip-picker): one player and a rail of thumbnails. A click
 * plays that clip; when a clip ends the next one starts, so the panel plays
 * through its clips while it is on screen (media-lazy.js pauses it off
 * screen). Arrow keys and the rail buttons step through the clips.
 *
 * Comparisons (.compare): one case visible at a time, a tab per case.
 *
 * Without JavaScript the first clip and each case's figure stay usable.
 */
(function () {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

    function play(video) {
        const p = video.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
    }

    function initPicker(picker) {
        const video = picker.querySelector("video");
        const rail = picker.querySelector(".clip-rail");
        const thumbs = Array.from(picker.querySelectorAll(".clip-thumb"));
        const count = picker.closest(".hw-panel")?.querySelector(".hw-count");
        if (!video || !rail || thumbs.length === 0) return;
        let index = 0;

        function reveal(thumb) {
            const r = rail.getBoundingClientRect();
            const b = thumb.getBoundingClientRect();
            if (b.left >= r.left && b.right <= r.right) return;
            rail.scrollBy({ left: b.left - r.left - (r.width - b.width) / 2, behavior: reduce.matches ? "auto" : "smooth" });
        }

        function show(i, autoplay) {
            index = (i + thumbs.length) % thumbs.length;
            const thumb = thumbs[index];
            thumbs.forEach((t, j) => {
                t.classList.toggle("is-active", j === index);
                t.setAttribute("aria-pressed", j === index ? "true" : "false");
            });
            if (count) count.textContent = `${index + 1} / ${thumbs.length}`;
            if (video.getAttribute("src") !== thumb.dataset.src) {
                video.pause();
                if (thumb.dataset.poster) video.poster = thumb.dataset.poster;
                else video.removeAttribute("poster");
                video.src = thumb.dataset.src;
                video.preload = "auto";
                video.load();
            }
            if (autoplay) play(video);
            reveal(thumb);
        }

        thumbs.forEach((t, i) => t.addEventListener("click", () => show(i, true)));
        picker.querySelector(".rail-nav.is-prev")?.addEventListener("click", () => show(index - 1, true));
        picker.querySelector(".rail-nav.is-next")?.addEventListener("click", () => show(index + 1, true));
        video.addEventListener("ended", () => show(index + 1, true));
        picker.addEventListener("keydown", (e) => {
            if (e.key === "ArrowRight") { show(index + 1, true); e.preventDefault(); }
            else if (e.key === "ArrowLeft") { show(index - 1, true); e.preventDefault(); }
        });
        show(0, false);
    }

    function initCompare(box) {
        const tabs = Array.from(box.querySelectorAll(".compare-tab"));
        const cases = Array.from(box.querySelectorAll(".compare-case"));
        tabs.forEach((tab) => tab.addEventListener("click", () => {
            const key = tab.dataset.case;
            tabs.forEach((t) => {
                const on = t === tab;
                t.classList.toggle("is-active", on);
                t.setAttribute("aria-selected", on ? "true" : "false");
            });
            cases.forEach((c) => {
                const on = c.dataset.case === key;
                c.hidden = !on;
                const v = c.querySelector("video");
                if (!v) return;
                if (on) { v.preload = "auto"; if (!reduce.matches) play(v); }
                else v.pause();
            });
        }));
    }

    function init() {
        document.querySelectorAll(".clip-picker").forEach(initPicker);
        document.querySelectorAll(".compare").forEach(initCompare);
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
})();
