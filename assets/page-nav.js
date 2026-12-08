/**
 * Navigation bar of the project page.
 *
 * The bar stays at the top of the window. It gets a hairline once the page
 * has scrolled, and the link of the chapter being read is marked with
 * aria-current. A chapter counts as being read from the moment its heading
 * passes a line a quarter of the way down the window.
 *
 * Without JavaScript the links are plain anchors.
 */
(function () {
    function init() {
        const nav = document.querySelector("header.site-header nav");
        if (!nav) return;
        const header = nav.parentElement;

        const links = new Map();
        nav.querySelectorAll('a[href^="#"]:not(.nav-brand)').forEach((a) => {
            const target = document.getElementById(a.getAttribute("href").slice(1));
            if (target) links.set(target, a);
        });
        const targets = Array.from(links.keys());
        let current = null;

        function mark(target) {
            if (target === current) return;
            if (current) links.get(current).removeAttribute("aria-current");
            current = target;
            if (!target) return;
            const a = links.get(target);
            a.setAttribute("aria-current", "true");
            // On narrow screens the links scroll sideways: keep the marked one in view.
            if (nav.scrollWidth > nav.clientWidth) {
                nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: "auto" });
            }
        }

        function update() {
            header.classList.toggle("is-scrolled", window.scrollY > 8);
            const line = header.offsetHeight + window.innerHeight * 0.25;
            let active = null;
            for (const target of targets) {
                if (target.getBoundingClientRect().top <= line) active = target;
                else break;
            }
            // At the very end of the page the last chapter is the one in view.
            if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2 && targets.length) {
                active = targets[targets.length - 1];
            }
            mark(active);
        }

        let queued = false;
        function schedule() {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; update(); });
        }

        window.addEventListener("scroll", schedule, { passive: true });
        window.addEventListener("resize", schedule);
        update();
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
})();
