(function (root) {
    "use strict";
    const same = (a, b) =>
        !!a && !!b && a.adventureId === b.adventureId && a.folder === b.folder && a.generation === b.generation;

    function create(port) {
        let generation = 0,
            loading = false,
            queue = Promise.resolve();
        const invalidations = new Set();
        function capture() {
            const identity = port.identity();
            return Object.freeze({
                adventureId: String(identity?.id || ""),
                folder: String(identity?.folder || ""),
                generation,
                ready: !loading,
            });
        }
        function isSameVisit(owner) {
            return !loading && owner?.ready === true && same(owner, capture());
        }
        function isCurrent(owner) {
            return !!owner?.adventureId && isSameVisit(owner);
        }
        function emit(type, detail, owner = capture()) {
            if (!isCurrent(owner)) return false;
            port.dispatch(type, { ...detail, adventureId: owner.adventureId, adventureSession: owner });
            return true;
        }
        function transition(task) {
            const pending = queue.then(task, task);
            queue = pending.then(
                () => undefined,
                () => undefined,
            );
            return pending;
        }
        return Object.freeze({
            capture,
            isCurrent,
            isSameVisit,
            onInvalidate(callback, owner = capture()) {
                if (!isSameVisit(owner)) {
                    callback();
                    return () => {};
                }
                invalidations.add(callback);
                return () => invalidations.delete(callback);
            },
            emit,
            transition,
            begin() {
                generation++;
                loading = true;
                const callbacks = [...invalidations];
                invalidations.clear();
                for (const callback of callbacks) {
                    try {
                        callback();
                    } catch (error) {
                        port.report?.(error);
                    }
                }
            },
            ready() {
                loading = false;
            },
        });
    }
    root.AlekrythaeAdventureSession = Object.freeze({ create, same });
})(typeof window === "undefined" ? globalThis : window);
