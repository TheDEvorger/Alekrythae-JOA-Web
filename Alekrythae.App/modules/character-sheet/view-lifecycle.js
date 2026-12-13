(function (root) {
    "use strict";
    function dispose(host) {
        if (!host) return;
        host.__alekSheetViewVisit = {};
        for (const key of ["__hybridRaceCleanup", "__alekInventorySessionCleanup"]) {
            const cleanup = host[key];
            host[key] = null;
            try {
                cleanup?.();
            } catch (error) {
                console.warn("Kağıt görünümü temizlenemedi", error);
            }
        }
        host.querySelectorAll?.("canvas").forEach((canvas) => canvas.__alekDisposeRenderer?.());
    }
    root.AlekrythaeCharacterViewLifecycle = Object.freeze({ dispose });
})(typeof window === "undefined" ? globalThis : window);
