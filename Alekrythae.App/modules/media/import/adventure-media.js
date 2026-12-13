(function (root) {
    "use strict";
    function create(port) {
        async function copy(source, bucket, base, current) {
            if (!current() || !source) return "";
            if (!port.isExternal(source)) return source;
            const directory = `${base}/${
                String(bucket || "Images")
                    .replace(/[^\p{L}\p{N}_ -]/gu, "-")
                    .trim() || "Images"
            }`;
            const name = port.fileName(source),
                dot = name.lastIndexOf(".");
            const stem = (dot > 0 ? name.slice(0, dot) : name).slice(0, 80);
            const extension = dot > 0 ? name.slice(dot).toLowerCase() : "";
            const destination = `${directory}/${port.id()}_${stem}${extension}`;
            await port.mkdir(directory);
            if (!current()) return "";
            const response = await port.fetch(port.url(source));
            if (!current()) return "";
            if (!response.ok) throw new Error(`Dosya okunamadı (${response.status}): ${name}`);
            const bytes = await response.arrayBuffer();
            if (!current()) return "";
            await port.write(destination, bytes);
            return current() ? destination : "";
        }
        async function pick(mode, callback, options = {}) {
            const opts = typeof options === "boolean" ? { multiple: options } : options || {};
            const owner = port.session.capture(),
                current = () => port.session.isSameVisit(owner);
            const base = String(opts.mediaBase || port.mediaBase() || "");
            const bucket = opts.bucket || (mode === "audio" ? "Audio" : mode === "bg" ? "Backgrounds" : "Images");
            if (!current()) return false;
            try {
                if (!base) throw new Error("Hedef macera medya klasörü bulunamadı.");
                const refs = await port.select(mode, { multiple: !!opts.multiple });
                if (!current() || !refs.length) return false;
                // Folder moves/deletes and adventure loads share this queue. The callback
                // runs outside it because saving a cover may itself enter that queue.
                const stored = await port.session.transition(async () => {
                    const paths = [];
                    for (const ref of refs) {
                        if (!current()) return [];
                        const path = await copy(ref, bucket, base, current);
                        if (!path || !current()) return [];
                        paths.push(path);
                    }
                    return paths;
                });
                if (!current() || !stored.length) return false;
                port.notice(`💾 ${stored.length} medya dosyası macera klasörüne kopyalandı.`);
                await callback(opts.multiple ? stored : stored[0]);
                return true;
            } catch (error) {
                if (current()) {
                    port.report(error);
                    port.notice(`🛑 Medya işlemi başarısız: ${error?.message || error}`);
                }
                return false;
            }
        }
        return Object.freeze({ pick });
    }
    root.AlekrythaeAdventureMedia = Object.freeze({ create });
})(typeof window === "undefined" ? globalThis : window);
