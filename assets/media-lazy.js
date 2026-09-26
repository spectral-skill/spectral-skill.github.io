/**
 * Viewport-driven autoplay for the clip grids.
 *
 * Every <video data-autoplay> starts paused with preload="none", so the page
 * shows posters at load. A clip begins fetching shortly before it scrolls into
 * view, plays while at least a quarter of it is visible, and pauses when it
 * leaves. This keeps a page with twenty clips inside the handful of hardware
 * video decoders a browser hands out at once; with plain autoplay the
 * off-screen clips render as black frames.
 *
 * A clip the reader pauses by hand stays paused until they press play. With
 * prefers-reduced-motion nothing autoplays.
 * Without JavaScript the videos keep their poster and native controls.
 */
(function () {
    const VISIBLE_RATIO = 0.25;
    const PRELOAD_MARGIN = "300px 0px";

    // Pauses issued by the observer, so the pause event can tell them apart
    // from a pause the reader made through the controls.
    const scriptedPauses = new WeakSet();

    // Visitors who ask for less motion get posters and controls, no autoplay.
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function play(video) {
        if (reduceMotion.matches || video.dataset.userPaused === "true" || !video.paused) {
            return;
        }
        if (video.preload === "none") {
            video.preload = "auto";
        }
        const promise = video.play();
        if (promise && typeof promise.catch === "function") {
            promise.catch(() => {
                /* autoplay blocked: poster and controls stay usable */
            });
        }
    }

    function pause(video) {
        if (video.paused) {
            return;
        }
        scriptedPauses.add(video);
        video.pause();
    }

    function init() {
        const videos = Array.from(document.querySelectorAll("video[data-autoplay]"));
        if (videos.length === 0) {
            return;
        }

        if (!("IntersectionObserver" in window)) {
            for (const video of videos) {
                play(video);
            }
            return;
        }

        const preloader = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting) {
                        if (entry.target.preload === "none") {
                            entry.target.preload = "auto";
                        }
                        preloader.unobserve(entry.target);
                    }
                }
            },
            { rootMargin: PRELOAD_MARGIN },
        );

        const player = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting && entry.intersectionRatio >= VISIBLE_RATIO) {
                        play(entry.target);
                    } else {
                        pause(entry.target);
                    }
                }
            },
            { threshold: [0, VISIBLE_RATIO, 0.6] },
        );

        for (const video of videos) {
            video.addEventListener("pause", () => {
                if (scriptedPauses.has(video)) {
                    scriptedPauses.delete(video);
                } else if (!video.ended) {
                    video.dataset.userPaused = "true";
                }
            });
            video.addEventListener("play", () => {
                video.dataset.userPaused = "false";
            });
            preloader.observe(video);
            player.observe(video);
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
        init();
    }
})();
