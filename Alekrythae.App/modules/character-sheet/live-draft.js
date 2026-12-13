(function (root) {
    "use strict";
    const bindings = new WeakMap();
    function dispose(host, { flush = false } = {}) {
        const binding = host && bindings.get(host);
        if (!binding) return;
        if (flush) binding.flush();
        binding.dispose();
        bindings.delete(host);
    }
    function mount(host, options) {
        if (!host) return;
        dispose(host);
        const { character, isCurrent, collect, committed } = options;
        let timer = 0, pending = false, alive = true;
        const editable = () => alive && host.isConnected && isCurrent() && !character.isLocked;
        function publish(detail) {
            character.updatedAt = new Date().toISOString();
            committed(detail);
        }
        function flush() {
            clearTimeout(timer);
            timer = 0;
            if (!pending) return;
            pending = false;
            if (!editable()) return;
            try {
                if (collect() !== false) publish({ identityOnly: true });
            } catch (error) {
                console.warn("Anlık kart kaydı hazırlanamadı", error);
            }
        }
        function input(event) {
            const target = event.target;
            if (!editable() || target?.disabled || !target?.matches?.("input,textarea,select")) return;
            const immediate = root.AlekrythaeJourneyFields.readTarget(character, target);
            if (immediate) {
                if (immediate.changed) publish({ journeyOnly: true, changedField: immediate.field });
                return;
            }
            pending = true;
            clearTimeout(timer);
            timer = setTimeout(flush, 150);
        }
        host.addEventListener("input", input, true);
        host.addEventListener("change", input, true);
        bindings.set(host, {
            flush,
            dispose() {
                alive = false;
                clearTimeout(timer);
                host.removeEventListener("input", input, true);
                host.removeEventListener("change", input, true);
            },
        });
    }
    // Commits a pending edit at once and keeps the binding (a live table update is about to install).
    function flush(host) {
        bindings.get(host)?.flush();
    }
    root.AlekrythaeCharacterDraft = Object.freeze({ mount, dispose, flush });
})(typeof window === "undefined" ? globalThis : window);
