(function (root) {
    "use strict";
    // The stat wheel lays an 86 %-dark full-screen tint over the character sheet. The resource bars behind it kept
    // drawing 60 frames per second although they are barely visible there. While the wheel is open the sheet is a
    // paused render scope (the resource governor's existing path: bars hold their last frame, CSS animations pause);
    // it continues when the wheel closes.
    const COVER = ".alek-stat-modal-overlay", COVERED = ".character-detail-panel";
    function start() {
        if (!root.document?.body) return null;
        let paused = null;
        const governor = () => root.__ALEK_RESOURCE_GOVERNOR__;
        const update = () => {
            const open = document.querySelector(`body > ${COVER}`);
            if (open && !paused) {
                paused = document.querySelector(COVERED);
                if (paused && !paused.contains(open)) governor()?.pauseScope(paused);
                else paused = null;
            } else if (!open && paused) {
                const scope = paused;
                paused = null;
                governor()?.resumeScope(scope);
            }
        };
        const observer = new MutationObserver(update);
        observer.observe(document.body, { childList: true });
        update();
        return () => {
            observer.disconnect();
            if (paused) governor()?.resumeScope(paused);
            paused = null;
        };
    }
    root.AlekrythaeModalCover = Object.freeze({ start, cover: COVER, covered: COVERED });
    const app = root.Alekrythae;
    if (app?.registerModule) app.registerModule({
        id: "application.modal-cover", order: 19,
        async start() { this.stopCover = start(); },
        async stop() { this.stopCover?.(); this.stopCover = null; },
    });
})(typeof window === "undefined" ? globalThis : window);
