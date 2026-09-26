/**
 * Lazy embed for the interactive demo. The demo downloads about 45 MB
 * (policy, simulator, model), so it only loads after a click. The box has a
 * fixed size set in project.css; the demo lays itself out inside it, so
 * switching modes never moves the page.
 */
(function () {
    function init() {
        for (const box of document.querySelectorAll('.demo-embed')) {
            const button = box.querySelector('.demo-launch');
            const src = box.dataset.src;
            if (!button || !src) continue;
            button.addEventListener('click', () => {
                const frame = document.createElement('iframe');
                frame.src = src;
                frame.title = 'Interactive skill composition demo';
                frame.loading = 'eager';
                frame.allow = 'fullscreen';
                frame.className = 'demo-frame';
                box.classList.add('is-live');
                box.appendChild(frame);
                // Tell the demo when it scrolls off screen so it stops simulating.
                if ('IntersectionObserver' in window) {
                    new IntersectionObserver((entries) => {
                        for (const entry of entries) {
                            frame.contentWindow?.postMessage({ type: 'spectral-demo-visibility', visible: entry.isIntersecting }, '*');
                        }
                    }, { threshold: 0.05 }).observe(frame);
                }
                const cover = box.querySelector('.demo-cover');
                if (cover) cover.remove();
            });
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
})();
