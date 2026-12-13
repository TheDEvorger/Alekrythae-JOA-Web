(function (root) {
    "use strict";
    function create(port) {
        let busy = false;
        async function run(kind, transfer, owner = port.session.capture()) {
            if (busy || port.locked()) return false;
            busy = true;
            port.busy(true, kind);
            try {
                return await port.operations.run(
                    async () => {
                        port.lock();
                        let reload = false;
                        try {
                            const result = await transfer();
                            if (!result?.ok) throw new Error(result?.error || "Bilinmeyen veri taşıma hatası");
                            if (result.cancelled) return true;
                            if (kind === "import") {
                                reload = true;
                                port.notice(
                                    `✦ ${Number(result.importedAdventures) || 0} macera içeri alındı. Meggy yenileniyor…`,
                                );
                                port.reload();
                            } else {
                                port.notice(
                                    `✦ ${Number(result.games) || 0} macera ve ${Number(result.files) || 0} veri dosyası aktarıldı.`,
                                );
                            }
                            return true;
                        } finally {
                            if (!reload) port.unlock();
                        }
                    },
                    { owner },
                );
            } catch (error) {
                port.report(error);
                port.notice(`Veri ${kind === "import" ? "içeri" : "dışarı"} aktarılamadı: ${error?.message || error}`);
                return false;
            } finally {
                busy = false;
                if (!port.locked()) port.busy(false);
            }
        }
        return Object.freeze({ run });
    }
    root.AlekrythaeAdventureTransfers = Object.freeze({ create });
})(typeof window === "undefined" ? globalThis : window);
