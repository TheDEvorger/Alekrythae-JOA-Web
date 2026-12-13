(function (root) {
    "use strict";
    function create({ now, requestFrame, cancelFrame }) {
        return function run({ duration, cadence, onFrame, isCancelled }) {
            const start = now();
            let handle = null,
                settled = false,
                lastVisualAt = -Infinity,
                finish,
                fail;
            const finished = new Promise((resolve, reject) => {
                finish = resolve;
                fail = reject;
            });
            const settle = (completed, error) => {
                if (settled) return;
                settled = true;
                if (handle !== null) cancelFrame(handle);
                handle = null;
                if (error) fail(error);
                else finish({ completed });
            };
            const step = (time) => {
                handle = null;
                if (settled) return;
                try {
                    if (isCancelled()) return settle(false);
                    const progress = Math.max(0, Math.min(1, (time - start) / duration));
                    const timing = cadence();
                    if (progress >= 1 || time - lastVisualAt >= timing.interval) {
                        lastVisualAt = time;
                        onFrame({ time, progress, cadence: timing });
                    }
                    if (settled) return;
                    if (progress >= 1) return settle(true);
                    handle = requestFrame(step);
                } catch (error) {
                    settle(false, error);
                }
            };
            try {
                handle = requestFrame(step);
            } catch (error) {
                settle(false, error);
            }
            return { finished, cancel: () => settle(false) };
        };
    }
    root.AlekrythaeAnimationClock = Object.freeze({ create });
})(window);
