(function (root) {
    "use strict";
    // The port owns persistence and presentation. No DOM or native bridge is
    // needed to exercise the start -> preview -> commit ordering.
    async function execute(port) {
        const plans = port.begin();
        if (!plans) return;
        try {
            const started = await port.start(plans);
            if (!port.isCurrent()) return;
            if (!started?.ok) throw new Error(started?.error || "Rotalar başlatılamadı.");
            port.consumePlans(plans);
            const preview = port.preview();
            if (!preview?.ok) {
                port.unavailable(preview);
                return;
            }
            const animated = await port.animate(preview);
            if (!port.isCurrent() || !animated?.completed) return;
            const result = await port.commit(preview);
            if (!port.isCurrent()) return;
            if (!result?.ok) throw new Error(result?.error || "Seyahat kesinleştirilemedi.");
            port.committed(result, preview);
            return result;
        } catch (error) {
            if (port.isCurrent()) port.failed(error);
        } finally {
            port.finish();
        }
    }
    root.AlekrythaeJourneyExecution = Object.freeze({ execute });
})(window);
