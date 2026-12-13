(function (root) {
    "use strict";
    function create(port) {
        function run(task, { owner = port.session.capture(), persist = true } = {}) {
            return port.session.transition(async () => {
                if (port.locked() || !port.session.isSameVisit(owner)) return false;
                const view = port.view?.();
                let begun = false;
                try {
                    await port.idle();
                    port.cancel();
                    await port.close(persist);
                    if (persist) await port.persist();
                    await port.drain();
                    if (!port.session.isSameVisit(owner)) return false;
                    port.cancel();
                    port.session.begin();
                    begun = true;
                    return await task();
                } finally {
                    // A completed import must keep the old runtime unwritable until reload.
                    if (!port.locked() && (begun || port.session.isSameVisit(owner))) {
                        if (begun) port.session.ready();
                        try {
                            await port.resume?.(view);
                        } catch (error) {
                            port.report?.(error);
                        }
                    }
                }
            });
        }
        return Object.freeze({ run });
    }
    root.AlekrythaeAdventureOperations = Object.freeze({ create });
})(typeof window === "undefined" ? globalThis : window);
