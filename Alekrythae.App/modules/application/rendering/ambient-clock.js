(function (root) {
    "use strict";
    // Decorative infinite CSS animations run on the compositor at the display rate. In the efficient profile the
    // canvases of the same scene draw at 30 Hz, so the scene still presented 60 frames per second, and the number of
    // presented frames is what dominates this app's GPU load. Inside the listed scopes such animations are paused and
    // advanced by the shared renderer at the profile rate, on the same display frames as the canvases. They keep their
    // keyframes, easing and timeline; transitions and finite animations (clicks, closing sequences) stay native.
    // Measured per scope: the opening/farewell scene saves ~8 % GPU; the stat wheel (canvas at the profile rate, pulses as
    // their own layers in basic-render-budget.css) drops from ~23 % to ~12 %. Meggy (Tavern) stays native: stepping her
    // compositor-driven idle cost more main-thread time than the GPU it saved.
    const SCOPES = [".alek-cosmic-opening", ".alek-stat-modal-overlay"];
    const SELECTOR = SCOPES.join(",");
    const infinite = animation => animation.effect?.getTiming?.().iterations === Infinity;
    function drive(scope, renderer = root.__ALEK_RENDERER__) {
        if (!scope?.getAnimations || !renderer?.addTask || scope.__alekAmbient) return scope?.__alekAmbient || null;
        const held = new Map();
        let elapsed = 0, queued = 0, released = false, dirty = false, observer = null;
        // Reading playState of a CSS animation flushes style. It is read only after a DOM change, before any time is set,
        // so one frame costs one style update; a cancelled animation (replaced by a new class) is never revived.
        const validate = () => {
            dirty = false;
            for (const animation of held.keys())
                if (animation.playState !== "paused" || !animation.effect?.target?.isConnected) held.delete(animation);
        };
        const step = (now, delta) => {
            elapsed += delta;
            if (dirty) validate();
            for (const [animation, base] of held) animation.currentTime = base + elapsed;
            if (!held.size) task.setEnabled(false);
        };
        const release = () => {
            if (released) return;
            released = true; cancelAnimationFrame(queued); observer?.disconnect();
            for (const [animation, base] of held) {
                if (animation.playState !== "paused") continue;
                animation.currentTime = base + elapsed; animation.play();
            }
            held.clear(); delete scope.__alekAmbient;
        };
        const task = renderer.addTask(scope, step, { fps: 60, enabled: false, dispose: release });
        const adopt = () => {
            queued = 0;
            if (released) return;
            validate();
            for (const animation of scope.getAnimations({ subtree: true })) {
                if (held.has(animation) || animation.playState !== "running" || !infinite(animation)) continue;
                held.set(animation, (Number(animation.currentTime) || 0) - elapsed);
                animation.pause();
            }
            task.setEnabled(held.size > 0);
        };
        // Class or style changes can start new infinite animations (Meggy speaking and returning to idle).
        observer = new MutationObserver(() => { dirty = true; if (!queued && !released) queued = requestAnimationFrame(adopt); });
        observer.observe(scope, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] });
        adopt();
        const controller = { adopt, size: () => held.size, release: () => { task.dispose(); release(); } };
        scope.__alekAmbient = controller;
        return controller;
    }
    function start() {
        if (!root.document?.body) return null;
        const attach = node => {
            if (node.nodeType !== 1) return;
            if (node.matches(SELECTOR)) drive(node);
            if (node.firstElementChild) node.querySelectorAll(SELECTOR).forEach(scope => drive(scope));
        };
        const detach = node => {
            if (node.nodeType !== 1) return;
            if (node.__alekAmbient) node.__alekAmbient.release();
            if (node.firstElementChild) node.querySelectorAll(SELECTOR).forEach(scope => scope.__alekAmbient?.release());
        };
        const observer = new MutationObserver(records => {
            for (const record of records) { record.removedNodes.forEach(detach); record.addedNodes.forEach(attach); }
        });
        observer.observe(document.body, { childList: true, subtree: true });
        document.querySelectorAll(SELECTOR).forEach(scope => drive(scope));
        return () => { observer.disconnect(); document.querySelectorAll(SELECTOR).forEach(scope => scope.__alekAmbient?.release()); };
    }
    root.AlekrythaeAmbientClock = Object.freeze({ drive, start, scopes: SCOPES });
    const app = root.Alekrythae;
    if (app?.registerModule) app.registerModule({
        id: "application.ambient-clock", order: 18,
        async start() { this.stopAmbient = start(); },
        async stop() { this.stopAmbient?.(); this.stopAmbient = null; },
    });
})(typeof window === "undefined" ? globalThis : window);
