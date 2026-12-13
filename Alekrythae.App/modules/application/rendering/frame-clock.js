(function (root) {
    "use strict";
    function advance(task, now, fps) {
        const interval = 1000 / Math.max(1, Number(fps) || 60);
        const reset = !task.nextFrame || task.interval !== interval;
        // Display timestamps fluctuate slightly. Preserve the cadence instead
        // of restarting the entire interval after each late/early callback.
        const tolerance = Math.min(1, interval * 0.06);
        if (reset) {
            // Every task of one rate shares a single grid of deadlines. Two 30 Hz tasks started at different moments
            // otherwise drew on alternating display frames and the compositor still presented 60 frames per second.
            const grid = Math.floor((now + tolerance) / interval) * interval;
            task.nextFrame = grid > 0 ? grid : now;
            task.interval = interval;
        }
        if (now + tolerance < task.nextFrame) return null;
        const delta = reset ? interval : Math.max(0, Math.min(100, now - task.lastFrame));
        task.lastFrame = now;
        task.nextFrame += Math.max(1, Math.floor((now + tolerance - task.nextFrame) / interval) + 1) * interval;
        return delta;
    }
    root.AlekrythaeFrameClock = Object.freeze({ advance });
})(window);
