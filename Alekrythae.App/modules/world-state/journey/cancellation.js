(function (root) {
    "use strict";
    function requireSuccess(result, message) {
        if (!result?.ok) throw new Error(result?.error || message);
        return result;
    }
    async function cancel(port) {
        const initial = port.begin();
        if (!initial) return false;
        try {
            // A failed start may still leave routes to cancel. Its own execution
            // reports the error; cancellation must wait for it to settle first.
            if (initial.start) await initial.start.catch(() => {});
            if (!port.isCurrent()) return false;
            if (initial.commit) {
                requireSuccess(await initial.commit, "Seyahat kesinleştirilemedi.");
                if (!port.isCurrent()) return false;
            } else if (initial.snapshot?.positions?.length) {
                const fraction = Math.max(0, Math.min(0.999999, Number(initial.snapshot.progress) || 0));
                const seconds = Math.max(0, Number(initial.preview?.seconds || initial.snapshot.gameSeconds) || 0);
                const elapsed = Math.max(0, Math.floor(seconds * fraction));
                if (elapsed > 0) {
                    requireSuccess(await port.advance(elapsed), "Geçen seyahat süresi kaydedilemedi.");
                    if (!port.isCurrent()) return false;
                }
                requireSuccess(await port.positions(initial.snapshot.positions), "Seyahat konumları kaydedilemedi.");
                if (!port.isCurrent()) return false;
            }
            const result = requireSuccess(await port.removeRoutes(), "Seyahat rotaları silinemedi.");
            if (!port.isCurrent()) return false;
            port.cancelled(result, initial);
            return true;
        } catch (error) {
            if (port.isCurrent()) port.failed(error);
            return false;
        } finally {
            port.finish();
        }
    }
    root.AlekrythaeJourneyCancellation = Object.freeze({ cancel });
})(window);
