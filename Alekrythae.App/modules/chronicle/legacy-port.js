(function (root) {
    "use strict";
    function create(port) {
        const seconds = values => {
            let total = 0;
            for (const [key, multiplier] of Object.entries(port.units)) {
                const amount = Number(values[key] || 0);
                if (!Number.isInteger(amount) || amount < 0 || amount > 999999) throw new Error("Geçersiz süre.");
                total += amount * multiplier;
            }
            if (!Number.isSafeInteger(total)) throw new Error("Bu süre güvenli hesaplama sınırını aşıyor.");
            return total;
        };
        return Object.freeze({
            ...port,
            seconds,
            preview: values => port.shift(port.clock(), seconds(values)),
            async advance(values, owner) {
                const delta = seconds(values);
                if (!port.current(owner)) return false;
                if (!delta) throw new Error("İlerletmek için en az bir süre gir.");
                port.advanceSeconds(delta, { persist: false, reason: "T · Vakti ilerlet" });
                const saved = await port.save("Oyun vakti ilerletildi.");
                if (saved && port.current(owner)) port.refresh();
                return saved && port.current(owner);
            },
            async export({ owner, start, end, progress }) {
                if (!port.current(owner) || !await port.save(null)) throw new Error("Macera kaydedilemedi.");
                if (!port.current(owner)) throw new Error("Macera değişti; dışa aktarım iptal edildi.");
                const info = port.info(), events = await port.events(owner.folder);
                if (!port.current(owner)) throw new Error("Macera değişti; önceki dışa aktarım iptal edildi.");
                const parts = await root.AlekrythaeChronicleMarkdown.renderParts({ name: info.name, events, start, end },
                    { current: () => port.current(owner), progress });
                const file = String(info.name || "Macera").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
                port.download(new Blob(["\uFEFF", ...parts], { type: "text/markdown;charset=utf-8" }), `${file}-Akis-${port.stamp()}.md`);
            },
        });
    }
    root.AlekrythaeChronicleLegacyPort = Object.freeze({ create });
})(typeof window === "undefined" ? globalThis : window);
