const MOBILE_MEDIA_QUERY = "(max-width: 760px)";
const MAX_MEDIA_WIDTH_RATIO = 0.42;
const MAX_MEDIA_WIDTH_REM = 32;

function setProjectEntryMediaLoading(video, isLoading) {
    const media = video.closest(".project-entry-media");
    if (!media) {
        return;
    }

    media.classList.toggle("is-loading", isLoading);
    media.classList.toggle("is-ready", !isLoading);
}

function updateProjectEntryMedia(video) {
    const media = video.closest(".project-entry-media");
    const layout = video.closest(".project-entry-layout");

    if (!media || !layout) {
        return;
    }

    if (window.matchMedia(MOBILE_MEDIA_QUERY).matches) {
        media.style.removeProperty("--project-entry-media-width");
        return;
    }

    // Every card gets the same media width regardless of how tall its text
    // column is, so the video thumbnails line up across the project list.
    const layoutWidth = layout.getBoundingClientRect().width;
    const rootFontSize = parseFloat(
        getComputedStyle(document.documentElement).fontSize,
    );
    const width = Math.min(
        layoutWidth * MAX_MEDIA_WIDTH_RATIO,
        rootFontSize * MAX_MEDIA_WIDTH_REM,
    );

    media.style.setProperty("--project-entry-media-width", `${width}px`);
}

function updateAllProjectEntryMedia() {
    const videos = document.querySelectorAll(".project-entry-media video");

    for (const video of videos) {
        updateProjectEntryMedia(video);
    }
}

function initProjectEntryMedia() {
    const videos = document.querySelectorAll(".project-entry-media video");

    for (const video of videos) {
        setProjectEntryMediaLoading(video, video.readyState < 2);

        if (video.readyState >= 1) {
            updateProjectEntryMedia(video);
        } else {
            video.addEventListener(
                "loadedmetadata",
                () => updateProjectEntryMedia(video),
                { once: true },
            );
        }

        if (video.readyState >= 2) {
            setProjectEntryMediaLoading(video, false);
        } else {
            video.addEventListener(
                "loadeddata",
                () => setProjectEntryMediaLoading(video, false),
                { once: true },
            );

            video.addEventListener(
                "error",
                () => setProjectEntryMediaLoading(video, false),
                { once: true },
            );
        }
    }

    window.addEventListener("load", updateAllProjectEntryMedia, { once: true });
    window.addEventListener("resize", updateAllProjectEntryMedia);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initProjectEntryMedia, {
        once: true,
    });
} else {
    initProjectEntryMedia();
}
